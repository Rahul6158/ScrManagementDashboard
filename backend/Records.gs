/**
 * Records.gs
 * CRUD, dynamic header mapping, duplicate prevention, linked-activity preservation,
 * search, filtering, pagination, and ticket details.
 */

var RECORD_COLUMN_KEYS = {
  sNo: 'S.No.',
  fileNo: 'File No.',
  fileSentDate: 'File Sent to Scrutiny Date',
  fileAssignedConsole: 'File Assigned to Scrutiny Console',
  startDate: 'Start Date',
  startTime: 'Start Time',
  ticketNo: 'Ticket No./Tracker No.',
  permitType: 'Permit Type',
  application: 'Application',
  proposalCategory: 'Proposal Category',
  supportReason: 'Scrutiny Support Reason',
  supportedBy: 'Supported By',
  fileStatus: 'File Status',
  endDate: 'End Date',
  endTime: 'End Time',
  totalHours: 'Total Hours',
  remarks: 'Remarks',
  sla: 'Time Taken (SLA)',
  resubmissionCount: 'File Resubmission Count',
  assignedTo: 'Assigned To',
  recordId: 'Record ID',
  parentRecordId: 'Parent Record ID',
  activityType: 'Activity Type',
  createdAt: 'Created At',
  updatedAt: 'Updated At',
  createdBy: 'Created By',
  updatedBy: 'Updated By'
};

var RECORD_COLUMN_ALIASES = {
  sNo: ['S.No.', 'S.No'],
  supportReason: ['Scrutiny Support Reason', 'Scruitny Support Reason'],
  resubmissionCount: ['File Resubmission Count', 'File Rubmission Count'],
  assignedTo: ['Assigned To', 'Assigned to']
};

function getCachedRecords_() {
  try {
    var cache = CacheService.getScriptCache();
    var metaRaw = cache.get('REC_CACHE_META');
    if (!metaRaw) return null;
    var meta = JSON.parse(metaRaw);
    if (!meta || !meta.chunks) return null;
    var keys = [];
    for (var i = 0; i < meta.chunks; i++) {
      keys.push('REC_CACHE_' + i);
    }
    var parts = cache.getAll(keys);
    var jsonStr = '';
    for (var j = 0; j < keys.length; j++) {
      if (!parts[keys[j]]) return null;
      jsonStr += parts[keys[j]];
    }
    return JSON.parse(jsonStr);
  } catch (e) {
    return null;
  }
}

function setCachedRecords_(records) {
  try {
    var cache = CacheService.getScriptCache();
    var jsonStr = JSON.stringify(records);
    var chunkSize = 85000;
    var chunks = Math.ceil(jsonStr.length / chunkSize);
    if (chunks > 20) return;
    var toPut = {
      REC_CACHE_META: JSON.stringify({ chunks: chunks, count: records.length })
    };
    for (var i = 0; i < chunks; i++) {
      toPut['REC_CACHE_' + i] = jsonStr.slice(i * chunkSize, (i + 1) * chunkSize);
    }
    cache.putAll(toPut, CONFIG.CACHE_TTL_SECONDS);
  } catch (e) {}
}

function invalidateRecordsCache_() {
  try {
    var cache = CacheService.getScriptCache();
    var metaRaw = cache.get('REC_CACHE_META');
    if (metaRaw) {
      var meta = JSON.parse(metaRaw);
      var keys = ['REC_CACHE_META', 'DASH_BUNDLE_ALL'];
      for (var i = 0; i < (meta.chunks || 0); i++) {
        keys.push('REC_CACHE_' + i);
      }
      cache.removeAll(keys);
    } else {
      cache.removeAll(['REC_CACHE_META', 'DASH_BUNDLE_ALL']);
    }
  } catch (e) {}
}

/**
 * Reads all rows from Scrutiny_Records once (or from chunked ScriptCache) and maps them using dynamic header detection.
 */
function readAllRecords_(skipCache) {
  if (!skipCache) {
    var cached = getCachedRecords_();
    if (cached) {
      return { sheet: null, headers: [], headerMap: {}, records: cached };
    }
  }

  var ss = getSpreadsheet();
  var sheet = getRecordsSheet_(ss);
  if (!sheet || sheet.getLastRow() <= 1) {
    return { sheet: sheet, headers: [], headerMap: {}, records: [] };
  }

  var tz = ss.getSpreadsheetTimeZone() || CONFIG.DEFAULT_TIMEZONE;
  var slaBands = getSLAConfig();
  var data = sheet.getDataRange().getValues();
  var rawHeaders = data[0].map(function (h) { return String(h || '').trim(); });
  var hMap = buildHeaderMap(rawHeaders);
  var now = new Date();
  var records = [];

  function getCol(row, colName, aliases) {
    var idx = hMap[colName.toLowerCase()];
    if (idx === undefined && aliases) {
      for (var a = 0; a < aliases.length; a++) {
        idx = hMap[aliases[a].toLowerCase()];
        if (idx !== undefined) break;
      }
    }
    return idx !== undefined ? row[idx] : '';
  }

  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    // Skip completely empty rows
    var hasAny = false;
    for (var c = 0; c < row.length; c++) {
      if (row[c] !== '' && row[c] !== null && row[c] !== undefined) {
        hasAny = true;
        break;
      }
    }
    if (!hasAny) continue;

    var rec = {
      rowIndex: i + 1,
      sNo: getCol(row, RECORD_COLUMN_KEYS.sNo, RECORD_COLUMN_ALIASES.sNo),
      fileNo: String(getCol(row, RECORD_COLUMN_KEYS.fileNo) || '').trim(),
      fileSentDate: formatDateOnly(getCol(row, RECORD_COLUMN_KEYS.fileSentDate), tz),
      fileAssignedConsole: formatDateOnly(getCol(row, RECORD_COLUMN_KEYS.fileAssignedConsole), tz),
      startDate: formatDateOnly(getCol(row, RECORD_COLUMN_KEYS.startDate), tz),
      startTime: formatTimeOnly(getCol(row, RECORD_COLUMN_KEYS.startTime), tz),
      ticketNo: String(getCol(row, RECORD_COLUMN_KEYS.ticketNo) || '').trim(),
      permitType: normalizePermitType(getCol(row, RECORD_COLUMN_KEYS.permitType)),
      application: String(getCol(row, RECORD_COLUMN_KEYS.application) || '').trim(),
      proposalCategory: String(getCol(row, RECORD_COLUMN_KEYS.proposalCategory) || '').trim(),
      supportReason: String(getCol(row, RECORD_COLUMN_KEYS.supportReason, RECORD_COLUMN_ALIASES.supportReason) || '').trim(),
      supportedBy: String(getCol(row, RECORD_COLUMN_KEYS.supportedBy) || '').trim(),
      fileStatus: String(getCol(row, RECORD_COLUMN_KEYS.fileStatus) || '').trim(),
      endDate: formatDateOnly(getCol(row, RECORD_COLUMN_KEYS.endDate), tz),
      endTime: formatTimeOnly(getCol(row, RECORD_COLUMN_KEYS.endTime), tz),
      totalHours: getCol(row, RECORD_COLUMN_KEYS.totalHours),
      remarks: String(getCol(row, RECORD_COLUMN_KEYS.remarks) || '').trim(),
      sla: String(getCol(row, RECORD_COLUMN_KEYS.sla) || '').trim(),
      resubmissionCount: Number(getCol(row, RECORD_COLUMN_KEYS.resubmissionCount, RECORD_COLUMN_ALIASES.resubmissionCount)) || 0,
      assignedTo: String(getCol(row, RECORD_COLUMN_KEYS.assignedTo, RECORD_COLUMN_ALIASES.assignedTo) || '').trim(),
      recordId: String(getCol(row, RECORD_COLUMN_KEYS.recordId) || '').trim(),
      parentRecordId: String(getCol(row, RECORD_COLUMN_KEYS.parentRecordId) || '').trim(),
      activityType: String(getCol(row, RECORD_COLUMN_KEYS.activityType) || 'Initial').trim(),
      createdAt: String(getCol(row, RECORD_COLUMN_KEYS.createdAt) || ''),
      updatedAt: String(getCol(row, RECORD_COLUMN_KEYS.updatedAt) || ''),
      createdBy: String(getCol(row, RECORD_COLUMN_KEYS.createdBy) || '').trim(),
      updatedBy: String(getCol(row, RECORD_COLUMN_KEYS.updatedBy) || '').trim()
    };

    if (!rec.recordId) {
      rec.recordId = 'ROW-' + (i + 1);
    }

    // Compute live SLA/aging metadata consistently
    var slaEval = evaluateRecordSLA(rec, now, slaBands);
    rec.computedHours = slaEval.totalHours;
    rec.slaCompliant = slaEval.slaCompliant;
    rec.slaBreached = slaEval.breached;
    rec.pendingAgingHours = slaEval.pendingAgingHours;
    if (rec.fileStatus.toLowerCase() === 'resolved' && slaEval.totalHours !== null) {
      rec.totalHours = slaEval.totalHours;
      rec.sla = slaEval.slaCategory;
    } else if (!rec.sla) {
      rec.sla = slaEval.slaCategory;
    }

    records.push(rec);
  }

  setCachedRecords_(records);
  return { sheet: sheet, headers: rawHeaders, headerMap: hMap, records: records };
}

function validateRecordInput_(payload, isUpdate) {
  if (!payload) throw new Error('Request payload is required.');
  var required = [
    ['fileNo', 'File No.'],
    ['permitType', 'Permit Type'],
    ['supportedBy', 'Supported By'],
    ['fileStatus', 'File Status'],
    ['startDate', 'Start Date'],
    ['startTime', 'Start Time']
  ];
  for (var i = 0; i < required.length; i++) {
    var field = required[i][0];
    var label = required[i][1];
    if (!payload[field] || String(payload[field]).trim() === '') {
      throw new Error(label + ' is required.');
    }
  }

  var startDt = parseDateTime(payload.startDate, payload.startTime);
  if (!startDt) {
    throw new Error('Invalid Start Date or Start Time.');
  }

  var status = String(payload.fileStatus).trim();
  if (status.toLowerCase() === 'resolved') {
    if (!payload.endDate || !payload.endTime) {
      throw new Error('End Date and End Time are required when File Status is Resolved.');
    }
    var endDt = parseDateTime(payload.endDate, payload.endTime);
    if (!endDt) {
      throw new Error('Invalid End Date or End Time.');
    }
    if (endDt.getTime() < startDt.getTime()) {
      throw new Error('End Date/Time cannot be earlier than Start Date/Time.');
    }
  } else if (payload.endDate && payload.endTime) {
    var optEnd = parseDateTime(payload.endDate, payload.endTime);
    if (optEnd && optEnd.getTime() < startDt.getTime()) {
      throw new Error('End Date/Time cannot be earlier than Start Date/Time.');
    }
  }
}

function buildRowArrayFromRecord_(rawHeaders, hMap, rec) {
  var row = new Array(rawHeaders.length);
  for (var i = 0; i < row.length; i++) row[i] = '';

  function setCol(colName, val, aliases) {
    var idx = hMap[colName.toLowerCase()];
    if (idx === undefined && aliases) {
      for (var a = 0; a < aliases.length; a++) {
        idx = hMap[aliases[a].toLowerCase()];
        if (idx !== undefined) break;
      }
    }
    if (idx !== undefined) {
      row[idx] = (val === null || val === undefined) ? '' : val;
    }
  }

  setCol(RECORD_COLUMN_KEYS.sNo, rec.sNo, RECORD_COLUMN_ALIASES.sNo);
  setCol(RECORD_COLUMN_KEYS.fileNo, rec.fileNo);
  setCol(RECORD_COLUMN_KEYS.fileSentDate, rec.fileSentDate);
  setCol(RECORD_COLUMN_KEYS.fileAssignedConsole, rec.fileAssignedConsole);
  setCol(RECORD_COLUMN_KEYS.startDate, rec.startDate);
  setCol(RECORD_COLUMN_KEYS.startTime, rec.startTime);
  setCol(RECORD_COLUMN_KEYS.ticketNo, rec.ticketNo);
  setCol(RECORD_COLUMN_KEYS.permitType, rec.permitType);
  setCol(RECORD_COLUMN_KEYS.application, rec.application);
  setCol(RECORD_COLUMN_KEYS.proposalCategory, rec.proposalCategory);
  setCol(RECORD_COLUMN_KEYS.supportReason, rec.supportReason, RECORD_COLUMN_ALIASES.supportReason);
  setCol(RECORD_COLUMN_KEYS.supportedBy, rec.supportedBy);
  setCol(RECORD_COLUMN_KEYS.fileStatus, rec.fileStatus);
  setCol(RECORD_COLUMN_KEYS.endDate, rec.endDate);
  setCol(RECORD_COLUMN_KEYS.endTime, rec.endTime);
  setCol(RECORD_COLUMN_KEYS.totalHours, rec.totalHours !== null && rec.totalHours !== undefined ? rec.totalHours : '');
  setCol(RECORD_COLUMN_KEYS.remarks, rec.remarks);
  setCol(RECORD_COLUMN_KEYS.sla, rec.sla);
  setCol(RECORD_COLUMN_KEYS.resubmissionCount, rec.resubmissionCount || 0, RECORD_COLUMN_ALIASES.resubmissionCount);
  setCol(RECORD_COLUMN_KEYS.assignedTo, rec.assignedTo, RECORD_COLUMN_ALIASES.assignedTo);
  setCol(RECORD_COLUMN_KEYS.recordId, rec.recordId);
  setCol(RECORD_COLUMN_KEYS.parentRecordId, rec.parentRecordId || '');
  setCol(RECORD_COLUMN_KEYS.activityType, rec.activityType || 'Initial');
  setCol(RECORD_COLUMN_KEYS.createdAt, rec.createdAt);
  setCol(RECORD_COLUMN_KEYS.updatedAt, rec.updatedAt);
  setCol(RECORD_COLUMN_KEYS.createdBy, rec.createdBy);
  setCol(RECORD_COLUMN_KEYS.updatedBy, rec.updatedBy);

  return row;
}

function handleCreateRecord(user, payload) {
  requireAction(user, 'CREATE_TICKET');
  validateRecordInput_(payload, false);

  // Duplicate submission guard
  var cache = CacheService.getScriptCache();
  if (payload.clientRequestId) {
    var reqKey = 'DUP_REQ_' + String(payload.clientRequestId).slice(0, 64);
    if (cache.get(reqKey)) {
      throw new Error('Duplicate submission detected. This request was already processed.');
    }
    cache.put(reqKey, '1', 120);
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var db = readAllRecords_(true);
    if (!db.sheet) {
      initializeDatabase();
      db = readAllRecords_(true);
    }

    // Also check recent identical payload within 60 seconds
    var now = new Date();
    var reqTicketNo = String(payload.ticketNo || '').trim();
    var recentDup = db.records.some(function (r) {
      if (!r.createdAt) return false;
      var ageMs = now.getTime() - new Date(r.createdAt).getTime();
      return ageMs >= 0 && ageMs < 60000 &&
        r.ticketNo === reqTicketNo &&
        r.fileNo === String(payload.fileNo).trim() &&
        r.startDate === String(payload.startDate).trim() &&
        r.startTime === String(payload.startTime).trim() &&
        r.supportedBy === String(payload.supportedBy).trim();
    });
    if (recentDup) {
      throw new Error('A matching support record was just submitted moments ago.');
    }

    var maxSNo = 0;
    for (var i = 0; i < db.records.length; i++) {
      var n = Number(db.records[i].sNo);
      if (!isNaN(n) && n > maxSNo) maxSNo = n;
    }

    var slaEval = evaluateRecordSLA(payload, now);
    var nowStr = formatTimestamp(now);
    var newRec = {
      sNo: maxSNo + 1,
      fileNo: sanitizeFormula_(payload.fileNo),
      fileSentDate: String(payload.fileSentDate || '').trim(),
      fileAssignedConsole: String(payload.fileAssignedConsole || '').trim(),
      startDate: String(payload.startDate).trim(),
      startTime: String(payload.startTime).trim(),
      ticketNo: sanitizeFormula_(reqTicketNo),
      permitType: normalizePermitType(payload.permitType),
      application: sanitizeFormula_(payload.application || ''),
      proposalCategory: sanitizeFormula_(payload.proposalCategory || ''),
      supportReason: sanitizeFormula_(payload.supportReason || ''),
      supportedBy: sanitizeFormula_(payload.supportedBy),
      fileStatus: sanitizeFormula_(payload.fileStatus),
      endDate: String(payload.endDate || '').trim(),
      endTime: String(payload.endTime || '').trim(),
      totalHours: slaEval.totalHours !== null ? slaEval.totalHours : '',
      remarks: sanitizeFormula_(payload.remarks || ''),
      sla: slaEval.slaCategory,
      resubmissionCount: Number(payload.resubmissionCount) || 0,
      assignedTo: sanitizeFormula_(payload.assignedTo || ''),
      recordId: generateRecordId('SCR'),
      parentRecordId: String(payload.parentRecordId || '').trim(),
      activityType: String(payload.activityType || 'Initial').trim(),
      createdAt: nowStr,
      updatedAt: nowStr,
      createdBy: user.email,
      updatedBy: user.email
    };

    var rowArr = buildRowArrayFromRecord_(db.headers, db.headerMap, newRec);
    db.sheet.appendRow(rowArr);
    invalidateRecordsCache_();

    writeAuditLog({
      recordId: newRec.recordId,
      action: newRec.parentRecordId ? 'LINKED_ACTIVITY' : 'CREATE',
      user: user.email,
      updatedValues: newRec,
      reason: payload.reason || 'New scrutiny support record created'
    });

    return newRec;
  } finally {
    lock.releaseLock();
  }
}

function handleUpdateRecord(user, payload) {
  if (!payload || !payload.recordId) {
    throw new Error('Record ID is required to update a ticket.');
  }
  validateRecordInput_(payload, true);

  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var db = readAllRecords_(true);
    var existing = null;
    for (var i = 0; i < db.records.length; i++) {
      if (db.records[i].recordId === String(payload.recordId).trim()) {
        existing = db.records[i];
        break;
      }
    }
    if (!existing) {
      throw new Error('Record not found: ' + payload.recordId);
    }
    if (!canModifyRecord(user, existing)) {
      throw new Error('Forbidden: You are not authorized to update this record.');
    }

    var isExistingResolved = String(existing.fileStatus).toLowerCase() === 'resolved';
    var forceLinked = Boolean(payload.createLinkedActivity);

    // Preserve completed support activity by creating a linked follow-up activity unless directEdit is explicitly requested
    if (!payload.directEdit && (isExistingResolved || forceLinked)) {
      var maxSNo = 0;
      for (var j = 0; j < db.records.length; j++) {
        var n = Number(db.records[j].sNo);
        if (!isNaN(n) && n > maxSNo) maxSNo = n;
      }
      var now = new Date();
      var nowStr = formatTimestamp(now);
      var slaEvalLinked = evaluateRecordSLA(payload, now);

      var linkedRec = {
        sNo: maxSNo + 1,
        fileNo: String(payload.fileNo).trim(),
        fileSentDate: String(payload.fileSentDate || existing.fileSentDate || '').trim(),
        fileAssignedConsole: String(payload.fileAssignedConsole || existing.fileAssignedConsole || '').trim(),
        startDate: String(payload.startDate).trim(),
        startTime: String(payload.startTime).trim(),
        ticketNo: String(payload.ticketNo || '').trim(),
        permitType: normalizePermitType(payload.permitType),
        application: String(payload.application || '').trim(),
        proposalCategory: String(payload.proposalCategory || '').trim(),
        supportReason: String(payload.supportReason || '').trim(),
        supportedBy: String(payload.supportedBy).trim(),
        fileStatus: String(payload.fileStatus).trim(),
        endDate: String(payload.endDate || '').trim(),
        endTime: String(payload.endTime || '').trim(),
        totalHours: slaEvalLinked.totalHours !== null ? slaEvalLinked.totalHours : '',
        remarks: String(payload.remarks || '').trim(),
        sla: slaEvalLinked.slaCategory,
        resubmissionCount: Number(payload.resubmissionCount) || 0,
        assignedTo: String(payload.assignedTo || '').trim(),
        recordId: generateRecordId('ACT'),
        parentRecordId: existing.parentRecordId || existing.recordId,
        activityType: String(payload.activityType || 'Follow-up').trim(),
        createdAt: nowStr,
        updatedAt: nowStr,
        createdBy: user.email,
        updatedBy: user.email
      };

      var linkedRow = buildRowArrayFromRecord_(db.headers, db.headerMap, linkedRec);
      db.sheet.appendRow(linkedRow);
      invalidateRecordsCache_();

      writeAuditLog({
        recordId: linkedRec.recordId,
        action: 'LINKED_ACTIVITY',
        user: user.email,
        previousValues: { parentRecordId: existing.recordId, parentStatus: existing.fileStatus },
        updatedValues: linkedRec,
        reason: payload.modificationReason || 'Linked follow-up support activity created without overwriting completed record'
      });

      return {
        mode: 'linked_activity_created',
        record: linkedRec,
        parentRecordId: linkedRec.parentRecordId
      };
    }

    // In-place update for active (Pending / In Progress / On Hold) or explicitly re-edited Resolved record
    var nowUpd = new Date();
    var nowUpdStr = formatTimestamp(nowUpd);
    var slaEvalUpd = evaluateRecordSLA(payload, nowUpd);

    var updatedRec = {
      sNo: existing.sNo,
      fileNo: String(payload.fileNo).trim(),
      fileSentDate: String(payload.fileSentDate || '').trim(),
      fileAssignedConsole: String(payload.fileAssignedConsole || '').trim(),
      startDate: String(payload.startDate).trim(),
      startTime: String(payload.startTime).trim(),
      ticketNo: String(payload.ticketNo || '').trim(),
      permitType: normalizePermitType(payload.permitType),
      application: String(payload.application || '').trim(),
      proposalCategory: String(payload.proposalCategory || '').trim(),
      supportReason: String(payload.supportReason || '').trim(),
      supportedBy: String(payload.supportedBy).trim(),
      fileStatus: String(payload.fileStatus).trim(),
      endDate: String(payload.endDate || '').trim(),
      endTime: String(payload.endTime || '').trim(),
      totalHours: slaEvalUpd.totalHours !== null ? slaEvalUpd.totalHours : '',
      remarks: String(payload.remarks || '').trim(),
      sla: slaEvalUpd.slaCategory,
      resubmissionCount: Number(payload.resubmissionCount) || 0,
      assignedTo: String(payload.assignedTo || '').trim(),
      recordId: existing.recordId,
      parentRecordId: existing.parentRecordId,
      activityType: existing.activityType || 'Initial',
      createdAt: existing.createdAt || nowUpdStr,
      updatedAt: nowUpdStr,
      createdBy: existing.createdBy || user.email,
      updatedBy: user.email
    };

    var diffFields = [
      ['fileNo', 'File No.'],
      ['ticketNo', 'Ticket No.'],
      ['permitType', 'Permit Type'],
      ['application', 'Application'],
      ['proposalCategory', 'Proposal Category'],
      ['supportReason', 'Support Reason'],
      ['supportedBy', 'Supported By'],
      ['assignedTo', 'Assigned To'],
      ['fileStatus', 'Status'],
      ['startDate', 'Start Date'],
      ['startTime', 'Start Time'],
      ['endDate', 'End Date'],
      ['endTime', 'End Time'],
      ['remarks', 'Remarks'],
      ['resubmissionCount', 'Resubmissions']
    ];
    var changesList = [];
    for (var d = 0; d < diffFields.length; d++) {
      var fk = diffFields[d][0];
      var fl = diffFields[d][1];
      var oldVal = String(existing[fk] === null || existing[fk] === undefined ? '' : existing[fk]).trim();
      var newVal = String(updatedRec[fk] === null || updatedRec[fk] === undefined ? '' : updatedRec[fk]).trim();
      if (oldVal !== newVal) {
        changesList.push(fl + ': "' + (oldVal || '—') + '" → "' + (newVal || '—') + '"');
      }
    }
    if (isExistingResolved && payload.directEdit) {
      updatedRec.activityType = changesList.length > 0
        ? 'Re-edited: ' + changesList.join('; ')
        : 'Re-edited';
    }

    var updRow = buildRowArrayFromRecord_(db.headers, db.headerMap, updatedRec);
    db.sheet.getRange(existing.rowIndex, 1, 1, db.headers.length).setValues([updRow]);
    invalidateRecordsCache_();

    var actionType = 'UPDATE';
    if (existing.fileStatus !== updatedRec.fileStatus) {
      actionType = 'STATUS_CHANGE';
    } else if (existing.assignedTo !== updatedRec.assignedTo || existing.supportedBy !== updatedRec.supportedBy) {
      actionType = 'REASSIGN';
    }

    writeAuditLog({
      recordId: updatedRec.recordId,
      action: actionType,
      user: user.email,
      previousValues: existing,
      updatedValues: updatedRec,
      reason: payload.modificationReason || 'Record updated'
    });

    return {
      mode: 'updated_in_place',
      record: updatedRec
    };
  } finally {
    lock.releaseLock();
  }
}

function filterRecords_(records, filters) {
  if (!filters) return records;
  var q = String(filters.query || '').trim().toLowerCase();
  var fromDate = filters.startDate ? parseDateTime(filters.startDate, '00:00') : null;
  var toDate = filters.endDate ? parseDateTime(filters.endDate, '23:59:59') : null;

  return records.filter(function (r) {
    if (q) {
      var hay = [r.recordId, r.ticketNo, r.fileNo, r.supportedBy, r.assignedTo, r.remarks].join(' ').toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    if (filters.ticketNo && r.ticketNo.toLowerCase().indexOf(String(filters.ticketNo).trim().toLowerCase()) === -1) return false;
    if (filters.fileNo && r.fileNo.toLowerCase().indexOf(String(filters.fileNo).trim().toLowerCase()) === -1) return false;
    if (filters.recordId && r.recordId.toLowerCase().indexOf(String(filters.recordId).trim().toLowerCase()) === -1) return false;
    if (filters.permitType && normalizePermitType(r.permitType) !== normalizePermitType(filters.permitType)) return false;
    if (filters.application && r.application !== filters.application) return false;
    if (filters.proposalCategory && r.proposalCategory !== filters.proposalCategory) return false;
    if (filters.supportReason && r.supportReason !== filters.supportReason) return false;
    if (filters.fileStatus && r.fileStatus !== filters.fileStatus) return false;
    if (filters.sla && r.sla !== filters.sla) return false;
    if (filters.supportedBy && r.supportedBy !== filters.supportedBy) return false;
    if (filters.assignedTo && r.assignedTo !== filters.assignedTo) return false;

    if (fromDate || toDate) {
      var recDt = parseDateTime(r.startDate, r.startTime || '00:00');
      if (!recDt) return false;
      if (fromDate && recDt.getTime() < fromDate.getTime()) return false;
      if (toDate && recDt.getTime() > toDate.getTime()) return false;
    }
    return true;
  });
}

function paginateAndSort_(records, payload) {
  var sortBy = (payload && payload.sortBy) || 'startDate';
  var sortDir = ((payload && payload.sortDir) || 'desc').toLowerCase();
  var page = Math.max(1, Number(payload && payload.page) || 1);
  var pageSize = Math.min(10000, Math.max(1, Number(payload && payload.pageSize) || 20));

  var sorted = records.slice().sort(function (a, b) {
    var va = a[sortBy];
    var vb = b[sortBy];
    if (va === null || va === undefined) va = '';
    if (vb === null || vb === undefined) vb = '';
    if (typeof va === 'number' && typeof vb === 'number') {
      return sortDir === 'asc' ? va - vb : vb - va;
    }
    var cmp = String(va).localeCompare(String(vb));
    return sortDir === 'asc' ? cmp : -cmp;
  });

  var total = sorted.length;
  var totalPages = Math.max(1, Math.ceil(total / pageSize));
  var safePage = Math.min(page, totalPages);
  var startIdx = (safePage - 1) * pageSize;
  var items = sorted.slice(startIdx, startIdx + pageSize);

  return {
    items: items,
    total: total,
    page: safePage,
    pageSize: pageSize,
    totalPages: totalPages
  };
}

function handleSearchTicket(user, payload) {
  if (
    !hasAction(user, 'VIEW_SOURCE_DATA') &&
    !hasAction(user, 'VIEW_ALL_TICKETS_READONLY') &&
    !hasAction(user, 'VIEW_OWN_TICKETS')
  ) {
    throw new Error('403 Forbidden: Missing permission to search tickets.');
  }
  var db = readAllRecords_();
  var accessible = db.records.filter(function (r) {
    return canAccessRecord(user, r);
  });
  var filtered = filterRecords_(accessible, payload || {});
  return paginateAndSort_(filtered, payload || {});
}

function handleReassignTicket(user, payload) {
  requireAction(user, 'REASSIGN_OWN_TICKET');
  var recordId = String((payload && payload.recordId) || '').trim();
  var toUser = sanitizeFormula_(payload && payload.toUser);
  var reason = sanitizeFormula_(payload && payload.reason);

  if (!recordId) throw new Error('Record ID is required.');
  if (!toUser) throw new Error('Target colleague is required.');
  if (reason.length < 5) throw new Error('Mandatory reassignment reason must be at least 5 characters.');

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var db = readAllRecords_(true);
    var existing = null;
    for (var i = 0; i < db.records.length; i++) {
      if (db.records[i].recordId === recordId) {
        existing = db.records[i];
        break;
      }
    }
    if (!existing) throw new Error('Record not found: ' + recordId);

    if (!hasAction(user, 'UPDATE_ANY_TICKET') && !isOwnRecord(user, existing)) {
      throw new Error('403 Forbidden: You can only reassign tickets handled by or assigned to you.');
    }

    var previousAssignee = existing.assignedTo;
    var nowStr = formatTimestamp(new Date());
    var updatedRec = {};
    var keys = Object.keys(existing);
    for (var k = 0; k < keys.length; k++) {
      updatedRec[keys[k]] = existing[keys[k]];
    }
    updatedRec.assignedTo = toUser;
    updatedRec.activityType = 'Reassigned to ' + toUser;
    updatedRec.updatedAt = nowStr;
    updatedRec.updatedBy = user.email;

    var rowArr = buildRowArrayFromRecord_(db.headers, db.headerMap, updatedRec);
    db.sheet.getRange(existing.rowIndex, 1, 1, db.headers.length).setValues([rowArr]);
    invalidateRecordsCache_();

    writeAuditLog({
      recordId: recordId,
      action: 'REASSIGN',
      user: user.email,
      previousValues: { assignedTo: previousAssignee },
      updatedValues: { assignedTo: toUser },
      reason: reason
    });

    createReassignmentNotification_({
      recordId: recordId,
      fileNo: existing.fileNo,
      fromUser: user.name,
      toUser: toUser,
      reason: reason
    });

    return { ok: true, assignedTo: toUser, record: updatedRec };
  } finally {
    lock.releaseLock();
  }
}

function handleGetMyRecords(user, payload) {
  var db = readAllRecords_();
  var mine = db.records.filter(function (r) {
    var uName = user.name.toLowerCase();
    var uEmail = user.email.toLowerCase();
    return (
      r.supportedBy.toLowerCase() === uName ||
      r.assignedTo.toLowerCase() === uName ||
      r.createdBy.toLowerCase() === uEmail ||
      r.updatedBy.toLowerCase() === uEmail
    );
  });
  var filtered = filterRecords_(mine, payload || {});
  return paginateAndSort_(filtered, payload || {});
}

function handleGetTicketDetails(user, payload) {
  if (!payload || !payload.recordId) {
    throw new Error('Record ID is required.');
  }
  var db = readAllRecords_();
  var target = null;
  for (var i = 0; i < db.records.length; i++) {
    if (db.records[i].recordId === String(payload.recordId).trim()) {
      target = db.records[i];
      break;
    }
  }
  if (!target) {
    throw new Error('Ticket record not found.');
  }
  if (!canAccessRecord(user, target)) {
    throw new Error('Forbidden: You do not have access to this ticket.');
  }

  var rootId = target.parentRecordId || target.recordId;
  var related = db.records.filter(function (r) {
    if (!canAccessRecord(user, r)) return false;
    if (r.recordId === target.recordId) return false;
    if (r.recordId === rootId || r.parentRecordId === rootId || r.parentRecordId === target.recordId) return true;
    if (target.ticketNo && r.ticketNo && r.ticketNo === target.ticketNo) return true;
    return false;
  });

  var allIds = [target.recordId].concat(related.map(function (r) { return r.recordId; }));
  var auditLogs = getAuditLogsForRecord(target.recordId, allIds);

  return {
    record: target,
    relatedActivities: related,
    auditLogs: auditLogs
  };
}
