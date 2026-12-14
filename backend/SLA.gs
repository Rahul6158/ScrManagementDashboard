/**
 * SLA.gs
 * Backend SLA Calculation Engine with configurable thresholds, overnight support,
 * unfinished ticket aging, and future business-hours extensibility.
 */

function getSLAConfig() {
  var cache = CacheService.getScriptCache();
  var cached = cache.get('SLA_CONFIG_BANDS');
  if (cached) {
    try {
      return JSON.parse(cached);
    } catch (e) {}
  }

  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName(CONFIG.SHEETS.SLA_CONFIG);
  if (!sheet || sheet.getLastRow() <= 1) {
    return CONFIG.DEFAULT_SLA_BANDS;
  }

  var data = sheet.getDataRange().getValues();
  var headers = buildHeaderMap(data[0]);
  var bands = [];
  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    var active = row[headers['active']];
    if (active === false || String(active).toLowerCase() === 'false') continue;
    var label = String(row[headers['label']] || '').trim();
    if (!label) continue;
    var minH = Number(row[headers['min hours']]) || 0;
    var maxRaw = row[headers['max hours']];
    var maxH = (maxRaw === '' || maxRaw === null || maxRaw === undefined) ? null : Number(maxRaw);
    var compliantVal = row[headers['target compliant']];
    var compliant = compliantVal === true || String(compliantVal).toLowerCase() === 'true';
    bands.push({
      key: String(row[headers['band key']] || label).trim(),
      label: label,
      minHours: minH,
      maxHours: maxH,
      compliant: compliant,
      order: Number(row[headers['sort order']]) || i
    });
  }

  bands.sort(function (a, b) { return a.order - b.order; });
  if (bands.length === 0) bands = CONFIG.DEFAULT_SLA_BANDS;

  try {
    cache.put('SLA_CONFIG_BANDS', JSON.stringify(bands), CONFIG.CACHE_TTL_SECONDS);
  } catch (e) {}
  return bands;
}

/**
 * Combines date value and time value into a JS Date object.
 * Returns null if date is invalid or missing.
 */
function parseDateTime(dateVal, timeVal) {
  if (!dateVal) return null;

  var baseDate = null;
  if (Object.prototype.toString.call(dateVal) === '[object Date]') {
    if (isNaN(dateVal.getTime())) return null;
    baseDate = new Date(dateVal.getFullYear(), dateVal.getMonth(), dateVal.getDate());
  } else {
    var ds = String(dateVal).trim();
    if (!ds) return null;
    // Handle YYYY-MM-DD
    var isoMatch = ds.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoMatch) {
      baseDate = new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
    } else {
      // Handle DD/MM/YYYY or DD-MM-YYYY
      var dmyMatch = ds.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
      if (dmyMatch) {
        baseDate = new Date(Number(dmyMatch[3]), Number(dmyMatch[2]) - 1, Number(dmyMatch[1]));
      } else {
        var parsed = new Date(ds);
        if (isNaN(parsed.getTime())) return null;
        baseDate = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
      }
    }
  }

  if (!baseDate || isNaN(baseDate.getTime())) return null;

  var hours = 0;
  var minutes = 0;
  var seconds = 0;

  if (timeVal !== null && timeVal !== undefined && timeVal !== '') {
    if (Object.prototype.toString.call(timeVal) === '[object Date]' && !isNaN(timeVal.getTime())) {
      hours = timeVal.getHours();
      minutes = timeVal.getMinutes();
      seconds = timeVal.getSeconds();
    } else {
      var ts = String(timeVal).trim().toUpperCase();
      var ampmMatch = ts.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/);
      if (ampmMatch) {
        hours = Number(ampmMatch[1]);
        minutes = Number(ampmMatch[2]);
        seconds = ampmMatch[3] ? Number(ampmMatch[3]) : 0;
        var mer = ampmMatch[4];
        if (mer === 'PM' && hours < 12) hours += 12;
        if (mer === 'AM' && hours === 12) hours = 0;
      }
    }
  }

  baseDate.setHours(hours, minutes, seconds, 0);
  return baseDate;
}

/**
 * Parses legacy duration strings like "20 min", "1 hr 0 min", "2 hrs 15 min", or numeric hours.
 */
function parseDurationHours_(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number' && !isNaN(raw) && raw >= 0) {
    return Math.round(raw * 100) / 100;
  }
  var s = String(raw).trim().toLowerCase();
  if (!s) return null;
  var hrMinMatch = s.match(/^(\d+(?:\.\d+)?)\s*(?:hr|hrs|hour|hours)\s*(\d+(?:\.\d+)?)\s*(?:min|mins|minute|minutes)?$/);
  if (hrMinMatch) {
    return Math.round((Number(hrMinMatch[1]) + Number(hrMinMatch[2]) / 60) * 100) / 100;
  }
  var minMatch = s.match(/^(\d+(?:\.\d+)?)\s*(?:min|mins|minute|minutes)$/);
  if (minMatch) {
    return Math.round((Number(minMatch[1]) / 60) * 100) / 100;
  }
  var hrMatch = s.match(/^(\d+(?:\.\d+)?)\s*(?:hr|hrs|hour|hours|h)$/);
  if (hrMatch) {
    return Math.round(Number(hrMatch[1]) * 100) / 100;
  }
  var num = Number(s);
  return (!isNaN(num) && num >= 0) ? Math.round(num * 100) / 100 : null;
}

/**
 * Evaluates SLA and duration for a ticket record.
 * - Unfinished tickets: do NOT compute final resolution duration or mark SLA success.
 * - Completed tickets: compute exact duration in hours (including overnight) and match SLA band,
 *   falling back to legacy Total Hours text if start/end timestamps are incomplete.
 */
function evaluateRecordSLA(record, nowOverride, bandsOverride) {
  var status = String(record.fileStatus || '').trim();
  var isResolved = status.toLowerCase() === 'resolved';
  var startDt = parseDateTime(record.startDate, record.startTime);
  var endDt = parseDateTime(record.endDate, record.endTime);
  var now = nowOverride || new Date();
  var bands = bandsOverride || getSLAConfig();

  function matchBand(hours) {
    var matched = bands[bands.length - 1];
    for (var i = 0; i < bands.length; i++) {
      var b = bands[i];
      var aboveMin = hours >= b.minHours;
      var belowMax = (b.maxHours === null || b.maxHours === undefined) ? true : hours < b.maxHours;
      if (aboveMin && belowMax) {
        matched = b;
        break;
      }
    }
    return matched;
  }

  if (!isResolved) {
    var agingHours = null;
    if (startDt) {
      var agingMs = Math.max(0, now.getTime() - startDt.getTime());
      agingHours = Math.round((agingMs / 3600000) * 100) / 100;
    }
    return {
      totalHours: null,
      slaCategory: status || 'Pending',
      slaCompliant: null,
      breached: false,
      pendingAgingHours: agingHours
    };
  }

  var totalHours = null;
  if (startDt && endDt) {
    var diffMs = endDt.getTime() - startDt.getTime();
    if (diffMs >= 0) {
      totalHours = Math.round((diffMs / 3600000) * 100) / 100;
    } else {
      // Historical row has End < Start (e.g., typo in Sheet1); fall back to Total Hours text instead of crashing
      totalHours = parseDurationHours_(record.totalHours);
    }
  } else {
    totalHours = parseDurationHours_(record.totalHours);
  }

  if (totalHours !== null) {
    var band = matchBand(totalHours);
    return {
      totalHours: totalHours,
      slaCategory: band.label,
      slaCompliant: Boolean(band.compliant),
      breached: !Boolean(band.compliant),
      pendingAgingHours: null
    };
  }

  var existingSla = String(record.sla || '').trim();
  if (existingSla) {
    var isBreached = existingSla.toLowerCase().indexOf('more than 8') !== -1;
    return {
      totalHours: null,
      slaCategory: existingSla,
      slaCompliant: !isBreached,
      breached: isBreached,
      pendingAgingHours: null
    };
  }

  return {
    totalHours: null,
    slaCategory: 'Unknown',
    slaCompliant: null,
    breached: false,
    pendingAgingHours: null
  };
}
