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
      employeesSheet: ensureEmployeesSheet_(ss),
      seededEmployees: seedEmployeesFromRecords_(ss),
      rolePermissionsSheet: ensureRolePermissionsSheet_(ss),
      notificationsSheet: ensureSheetWithHeaders_(ss, CONFIG.SHEETS.NOTIFICATIONS, CONFIG.NOTIFICATION_HEADERS),
      dropdownSheet: ensureDropdownMaster_(ss),
      auditSheet: ensureSheetWithHeaders_(ss, CONFIG.SHEETS.AUDIT_LOG, CONFIG.AUDIT_HEADERS),
      slaConfigSheet: ensureSLAConfigSheet_(ss),
      dashboardDataSheet: ensureSheetWithHeaders_(ss, CONFIG.SHEETS.DASHBOARD_DATA, ['Metric Key', 'Metric Value', 'Updated At'])
    };
    invalidateRecordsCache_();
    if (typeof invalidateEmployeesCache_ === 'function') invalidateEmployeesCache_();
    CacheService.getScriptCache().remove('ROLE_PERMISSIONS_V2');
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
  var sheet = getRecordsSheet_(ss);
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

function ensureEmployeesSheet_(ss) {
  var info = ensureSheetWithHeaders_(ss, CONFIG.SHEETS.EMPLOYEES, CONFIG.EMPLOYEE_HEADERS);
  var sheet = ss.getSheetByName(CONFIG.SHEETS.EMPLOYEES);
  var lastCol = sheet.getLastColumn();
  if (lastCol > 0) {
    var existing = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
      return String(h || '').trim();
    });
    var lower = {};
    for (var i = 0; i < existing.length; i++) {
      if (existing[i]) lower[existing[i].toLowerCase()] = true;
    }
    var missing = [];
    for (var j = 0; j < CONFIG.EMPLOYEE_HEADERS.length; j++) {
      var col = CONFIG.EMPLOYEE_HEADERS[j];
      if (!lower[col.toLowerCase()]) missing.push(col);
    }
    if (missing.length > 0) {
      sheet.getRange(1, lastCol + 1, 1, missing.length).setValues([missing]);
      info.addedColumns = missing;
    }
  }
  return info;
}

/**
 * Scans Sheet1 (Supported By & Assigned To) and seeds any missing people into Employees
 * as SUPPORT_ENGINEER users so all existing team members are immediately available.
 */
function seedEmployeesFromRecords_(ss) {
  var recSheet = getRecordsSheet_(ss);
  var empSheet = ss.getSheetByName(CONFIG.SHEETS.EMPLOYEES);
  if (!recSheet || !empSheet || recSheet.getLastRow() <= 1) {
    return { added: 0 };
  }

  var recData = recSheet.getDataRange().getValues();
  var recH = buildHeaderMap(recData[0]);
  var supIdx = recH['supported by'];
  var asgIdx = recH['assigned to'];
  if (supIdx === undefined && asgIdx === undefined) {
    return { added: 0 };
  }

  var namesMap = {};
  for (var i = 1; i < recData.length; i++) {
    if (supIdx !== undefined) {
      var sName = String(recData[i][supIdx] || '').trim();
      if (sName) namesMap[sName.toLowerCase()] = sName;
    }
    if (asgIdx !== undefined) {
      var aName = String(recData[i][asgIdx] || '').trim();
      if (aName) namesMap[aName.toLowerCase()] = aName;
    }
  }

  var empData = empSheet.getDataRange().getValues();
  var empH = buildHeaderMap(empData[0]);
  var existingNames = {};
  for (var j = 1; j < empData.length; j++) {
    var en = String(empData[j][empH['name']] || '').trim().toLowerCase();
    if (en) existingNames[en] = true;
  }

  var defaultPass = PropertiesService.getScriptProperties().getProperty('DEFAULT_USER_PASSCODE') || '1234';
  var defaultHash = hashPasscode_(defaultPass);
  var now = formatTimestamp(new Date());
  var colCount = empData[0].length;
  var newRows = [];
  var seq = Math.max(100, empData.length);

  var keys = Object.keys(namesMap).sort();
  for (var k = 0; k < keys.length; k++) {
    var lowerName = keys[k];
    if (existingNames[lowerName]) continue;
    var displayName = namesMap[lowerName];
    var cleanSlug = lowerName.replace(/[^a-z0-9]/g, '') || ('user' + seq);
    seq++;

    var rowArr = new Array(colCount);
    for (var c = 0; c < colCount; c++) rowArr[c] = '';
    if (empH['employee id'] !== undefined) rowArr[empH['employee id']] = 'EMP-' + seq;
    if (empH['name'] !== undefined) rowArr[empH['name']] = displayName;
    if (empH['email'] !== undefined) rowArr[empH['email']] = cleanSlug + '@apdpms.local';
    if (empH['role'] !== undefined) rowArr[empH['role']] = 'SUPPORT_ENGINEER';
    if (empH['department'] !== undefined) rowArr[empH['department']] = 'Scrutiny Support';
    if (empH['status'] !== undefined) rowArr[empH['status']] = 'Active';
    if (empH['created at'] !== undefined) rowArr[empH['created at']] = now;
    if (empH['updated at'] !== undefined) rowArr[empH['updated at']] = now;
    if (empH['allowed permits'] !== undefined) rowArr[empH['allowed permits']] = 'ALL';
    if (empH['custom actions'] !== undefined) rowArr[empH['custom actions']] = '[]';
    if (empH['created by'] !== undefined) rowArr[empH['created by']] = 'SYSTEM_SEED';
    if (empH['passcode hash'] !== undefined) rowArr[empH['passcode hash']] = defaultHash;
    newRows.push(rowArr);
  }

  if (newRows.length > 0) {
    empSheet.getRange(empSheet.getLastRow() + 1, 1, newRows.length, colCount).setValues(newRows);
  }
  return { added: newRows.length };
}

function ensureRolePermissionsSheet_(ss) {
  var info = ensureSheetWithHeaders_(ss, CONFIG.SHEETS.ROLE_PERMISSIONS, CONFIG.ROLE_PERMISSIONS_HEADERS);
  var sheet = ss.getSheetByName(CONFIG.SHEETS.ROLE_PERMISSIONS);
  if (sheet.getLastRow() <= 1) {
    var now = formatTimestamp(new Date());
    var adminEmail = PropertiesService.getScriptProperties().getProperty(CONFIG.BOOTSTRAP_ADMIN_PROP) || 'SYSTEM';
    var roles = Object.keys(CONFIG.DEFAULT_ROLE_PERMISSIONS);
    var rows = roles.map(function (role) {
      return [role, JSON.stringify(CONFIG.DEFAULT_ROLE_PERMISSIONS[role]), adminEmail, now];
    });
    if (rows.length > 0) {
      sheet.getRange(2, 1, rows.length, CONFIG.ROLE_PERMISSIONS_HEADERS.length).setValues(rows);
      info.seeded = rows.length;
    }
  }
  return info;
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
