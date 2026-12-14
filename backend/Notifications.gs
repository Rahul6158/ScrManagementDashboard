/**
 * Notifications.gs
 * Reassignment alerts for OWNER and ADMIN users stored in the Notifications sheet.
 */

function createReassignmentNotification_(params) {
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName(CONFIG.SHEETS.NOTIFICATIONS);
  if (!sheet) {
    ensureSheetWithHeaders_(ss, CONFIG.SHEETS.NOTIFICATIONS, CONFIG.NOTIFICATION_HEADERS);
    sheet = ss.getSheetByName(CONFIG.SHEETS.NOTIFICATIONS);
  }

  var ntfId = 'NTF-' + Utilities.formatDate(new Date(), 'UTC', 'yyyyMMddHHmmss') + '-' + Math.floor(1000 + Math.random() * 9000);
  sheet.appendRow([
    ntfId,
    'REASSIGNMENT',
    params.recordId || '',
    params.fileNo || '',
    params.fromUser || '',
    params.toUser || '',
    params.reason || '',
    'OWNER',
    '[]',
    formatTimestamp(new Date())
  ]);
  return ntfId;
}

function handleGetNotifications(user) {
  if (!user || (user.role !== 'OWNER' && user.role !== 'ADMIN')) {
    return { notifications: [] };
  }

  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName(CONFIG.SHEETS.NOTIFICATIONS);
  if (!sheet || sheet.getLastRow() <= 1) {
    return { notifications: [] };
  }

  var data = sheet.getDataRange().getValues();
  var h = buildHeaderMap(data[0]);
  var list = [];

  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    var id = String(row[h['notification id']] || '').trim();
    if (!id) continue;
    var readBy = safeJsonArray_(row[h['read by']]);
    list.push({
      notificationId: id,
      type: String(row[h['type']] || 'REASSIGNMENT'),
      recordId: String(row[h['record id']] || ''),
      fileNo: String(row[h['file no.']] || ''),
      fromUser: String(row[h['from user']] || ''),
      toUser: String(row[h['to user']] || ''),
      reason: String(row[h['reason']] || ''),
      createdAt: String(row[h['created at']] || ''),
      unread: readBy.indexOf(user.email) === -1
    });
  }

  list.reverse();
  return { notifications: list };
}

function handleMarkNotificationRead(user, payload) {
  if (!user || (user.role !== 'OWNER' && user.role !== 'ADMIN')) {
    throw new Error('403 Forbidden: Only OWNER or ADMIN can manage notifications.');
  }
  var targetId = String((payload && payload.notificationId) || '').trim();
  if (!targetId) throw new Error('notificationId is required.');

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = getSpreadsheet();
    var sheet = ss.getSheetByName(CONFIG.SHEETS.NOTIFICATIONS);
    if (!sheet || sheet.getLastRow() <= 1) return { ok: true };

    var data = sheet.getDataRange().getValues();
    var h = buildHeaderMap(data[0]);
    var readCol = h['read by'];
    var idCol = h['notification id'];

    for (var i = 1; i < data.length; i++) {
      if (String(data[i][idCol] || '').trim() === targetId) {
        var readBy = safeJsonArray_(data[i][readCol]);
        if (readBy.indexOf(user.email) === -1) {
          readBy.push(user.email);
          sheet.getRange(i + 1, readCol + 1).setValue(JSON.stringify(readBy));
        }
        break;
      }
    }
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}
