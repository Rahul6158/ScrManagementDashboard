/**
 * Audit.gs
 * Maintains the Audit_Log sheet for all record creations, updates, status changes, and reassignments.
 */

function writeAuditLog(entry) {
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName(CONFIG.SHEETS.AUDIT_LOG);
  if (!sheet) {
    ensureSheetWithHeaders_(ss, CONFIG.SHEETS.AUDIT_LOG, CONFIG.AUDIT_HEADERS);
    sheet = ss.getSheetByName(CONFIG.SHEETS.AUDIT_LOG);
  }

  var logId = 'LOG-' + Utilities.formatDate(new Date(), 'UTC', 'yyyyMMddHHmmss') + '-' + Math.floor(1000 + Math.random() * 9000);
  var row = [
    logId,
    entry.recordId || '',
    entry.action || 'UPDATE',
    entry.user || '',
    formatTimestamp(new Date()),
    entry.previousValues ? JSON.stringify(entry.previousValues) : '',
    entry.updatedValues ? JSON.stringify(entry.updatedValues) : '',
    entry.reason || ''
  ];
  sheet.appendRow(row);
  return logId;
}

function getAuditLogsForRecord(recordId, relatedIds) {
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName(CONFIG.SHEETS.AUDIT_LOG);
  if (!sheet || sheet.getLastRow() <= 1) return [];

  var targetSet = {};
  if (recordId) targetSet[String(recordId).trim()] = true;
  if (relatedIds && relatedIds.length) {
    for (var i = 0; i < relatedIds.length; i++) {
      targetSet[String(relatedIds[i]).trim()] = true;
    }
  }

  var data = sheet.getDataRange().getValues();
  var headers = buildHeaderMap(data[0]);
  var logs = [];

  for (var r = 1; r < data.length; r++) {
    var row = data[r];
    var recId = String(row[headers['record id']] || '').trim();
    if (Object.keys(targetSet).length > 0 && !targetSet[recId]) continue;

    var prevParsed = null;
    var updParsed = null;
    try {
      var prevRaw = row[headers['previous values']];
      if (prevRaw) prevParsed = JSON.parse(prevRaw);
    } catch (e) { prevParsed = row[headers['previous values']]; }

    try {
      var updRaw = row[headers['updated values']];
      if (updRaw) updParsed = JSON.parse(updRaw);
    } catch (e) { updParsed = row[headers['updated values']]; }

    logs.push({
      logId: row[headers['log id']] || '',
      recordId: recId,
      action: row[headers['action']] || '',
      user: row[headers['user']] || '',
      timestamp: row[headers['timestamp']] || '',
      previousValues: prevParsed,
      updatedValues: updParsed,
      reason: row[headers['reason']] || ''
    });
  }

  logs.sort(function (a, b) {
    return String(b.timestamp).localeCompare(String(a.timestamp));
  });
  return logs;
}
