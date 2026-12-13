/**
 * DatabaseInit.gs
 * Safely inspects existing Google Spreadsheet structure and initializes missing
 * system columns and supporting sheets without deleting or overwriting existing data.
 */

/**
 * Main initialization entry point. Safe to run multiple times (idempotent).
 * Can be run manually from the Apps Script editor or via admin API.
 */
function initializeDatabase() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var ss = getSpreadsheet();
    var summary = {
      spreadsheetName: ss.getName(),
      spreadsheetId: ss.getId(),
      recordsSheet: ensureRecordsSheet_(ss),
      employeesSheet: ensureSheetWithHeaders_(ss, CONFIG.SHEETS.EMPLOYEES, CONFIG.EMPLOYEE_HEADERS),
      dropdownSheet: ensureDropdownMaster_(ss),
      auditSheet: ensureSheetWithHeaders_(ss, CONFIG.SHEETS.AUDIT_LOG, CONFIG.AUDIT_HEADERS),
      slaConfigSheet: ensureSLAConfigSheet_(ss),
      dashboardDataSheet: ensureSheetWithHeaders_(ss, CONFIG.SHEETS.DASHBOARD_DATA, ['Metric Key', 'Metric Value', 'Updated At'])
    };
    invalidateRecordsCache_();
    return summary;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Inspects Scrutiny_Records:
 * - If missing, creates it with original 20 + system headers.
 * - If present, preserves all existing columns & rows, detects headers dynamically,
 *   and safely appends any missing system columns to the right.
 * - Backfills Record ID for any historical rows that lack one.
 */
function ensureRecordsSheet_(ss) {
  var sheet = ss.getSheetByName(CONFIG.SHEETS.RECORDS);
  var created = false;
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.SHEETS.RECORDS);
    created = true;
    var allHeaders = CONFIG.ORIGINAL_RECORD_HEADERS.concat(CONFIG.SYSTEM_RECORD_HEADERS);
    sheet.getRange(1, 1, 1, allHeaders.length).setValues([allHeaders]);
    sheet.setFrozenRows(1);
    return { created: true, addedColumns: allHeaders, backfilledIds: 0 };
  }

  var lastCol = sheet.getLastColumn();
  var lastRow = sheet.getLastRow();

  if (lastCol === 0) {
    var initHeaders = CONFIG.ORIGINAL_RECORD_HEADERS.concat(CONFIG.SYSTEM_RECORD_HEADERS);
    sheet.getRange(1, 1, 1, initHeaders.length).setValues([initHeaders]);
    sheet.setFrozenRows(1);
    return { created: false, addedColumns: initHeaders, backfilledIds: 0 };
  }

  var existingHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h || '').trim();
  });
  var existingLower = {};
  for (var i = 0; i < existingHeaders.length; i++) {
    if (existingHeaders[i]) {
      existingLower[existingHeaders[i].toLowerCase()] = i;
    }
  }

  var missingColumns = [];
  // Check system columns first (and also check if any original header is missing, though we never reorder)
  var targetHeaders = CONFIG.SYSTEM_RECORD_HEADERS;
  for (var j = 0; j < targetHeaders.length; j++) {
    if (existingLower[targetHeaders[j].toLowerCase()] === undefined) {
      missingColumns.push(targetHeaders[j]);
    }
  }

  if (missingColumns.length > 0) {
    var startCol = lastCol + 1;
    sheet.getRange(1, startCol, 1, missingColumns.length).setValues([missingColumns]);
    // Refresh headers list
    for (var k = 0; k < missingColumns.length; k++) {
      existingHeaders.push(missingColumns[k]);
      existingLower[missingColumns[k].toLowerCase()] = startCol - 1 + k;
    }
  }

  // Safely backfill Record ID & Activity Type on historical rows that don't have a Record ID
  var backfilledCount = 0;
  if (lastRow > 1) {
    var recordIdIdx = existingLower['record id'];
    var activityTypeIdx = existingLower['activity type'];
    var createdAtIdx = existingLower['created at'];
    var totalCols = sheet.getLastColumn();
    var dataRange = sheet.getRange(2, 1, lastRow - 1, totalCols);
    var values = dataRange.getValues();
    var nowStr = formatTimestamp(new Date());
    var dirty = false;

    for (var r = 0; r < values.length; r++) {
      var row = values[r];
      // Check if row has any data in original columns
      var hasData = false;
      for (var c = 0; c < Math.min(20, row.length); c++) {
        if (row[c] !== '' && row[c] !== null && row[c] !== undefined) {
          hasData = true;
          break;
        }
      }
      if (!hasData) continue;

      if (recordIdIdx !== undefined && (!row[recordIdIdx] || String(row[recordIdIdx]).trim() === '')) {
        row[recordIdIdx] = 'HIST-' + (r + 2) + '-' + Math.floor(1000 + Math.random() * 9000);
        dirty = true;
        backfilledCount++;
      }
      if (activityTypeIdx !== undefined && (!row[activityTypeIdx] || String(row[activityTypeIdx]).trim() === '')) {
        row[activityTypeIdx] = 'Initial';
        dirty = true;
      }
      if (createdAtIdx !== undefined && (!row[createdAtIdx] || String(row[createdAtIdx]).trim() === '')) {
        row[createdAtIdx] = nowStr;
        dirty = true;
      }
    }

    if (dirty) {
      // Only write the system columns we touched so we never alter original columns
      if (recordIdIdx !== undefined) {
        var idColValues = values.map(function (row) { return [row[recordIdIdx]]; });
        sheet.getRange(2, recordIdIdx + 1, values.length, 1).setValues(idColValues);
      }
      if (activityTypeIdx !== undefined) {
        var actColValues = values.map(function (row) { return [row[activityTypeIdx]]; });
        sheet.getRange(2, activityTypeIdx + 1, values.length, 1).setValues(actColValues);
      }
      if (createdAtIdx !== undefined) {
        var crtColValues = values.map(function (row) { return [row[createdAtIdx]]; });
        sheet.getRange(2, createdAtIdx + 1, values.length, 1).setValues(crtColValues);
      }
    }
  }

  return {
    created: created,
    addedColumns: missingColumns,
    backfilledIds: backfilledCount,
    totalRows: Math.max(0, lastRow - 1)
  };
}

function ensureSheetWithHeaders_(ss, sheetName, headers) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    return { created: true, rows: 0 };
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  }
  return { created: false, rows: Math.max(0, sheet.getLastRow() - 1) };
}

function ensureDropdownMaster_(ss) {
  var info = ensureSheetWithHeaders_(ss, CONFIG.SHEETS.DROPDOWN_MASTER, CONFIG.DROPDOWN_HEADERS);
  var sheet = ss.getSheetByName(CONFIG.SHEETS.DROPDOWN_MASTER);
  if (sheet.getLastRow() <= 1) {
    var rows = [];
    var now = formatTimestamp(new Date());
    var categories = Object.keys(CONFIG.DEFAULT_DROPDOWNS);
    for (var i = 0; i < categories.length; i++) {
      var cat = categories[i];
      var vals = CONFIG.DEFAULT_DROPDOWNS[cat];
      for (var j = 0; j < vals.length; j++) {
        rows.push([cat, vals[j], j + 1, true, now]);
      }
    }
    if (rows.length > 0) {
      sheet.getRange(2, 1, rows.length, CONFIG.DROPDOWN_HEADERS.length).setValues(rows);
    }
    info.seeded = rows.length;
  }
  return info;
}

function ensureSLAConfigSheet_(ss) {
  var info = ensureSheetWithHeaders_(ss, CONFIG.SHEETS.SLA_CONFIG, CONFIG.SLA_CONFIG_HEADERS);
  var sheet = ss.getSheetByName(CONFIG.SHEETS.SLA_CONFIG);
  if (sheet.getLastRow() <= 1) {
    var rows = CONFIG.DEFAULT_SLA_BANDS.map(function (b) {
      return [b.key, b.label, b.minHours, b.maxHours === null ? '' : b.maxHours, b.compliant, b.order, true];
    });
    sheet.getRange(2, 1, rows.length, CONFIG.SLA_CONFIG_HEADERS.length).setValues(rows);
    info.seeded = rows.length;
  }
  return info;
}
