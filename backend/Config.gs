/**
 * Config.gs
 * Central configuration, sheet names, column definitions, and response helpers.
 */

var CONFIG = {
  SPREADSHEET_ID_PROP: 'SCRUTINY_SPREADSHEET_ID',
  GOOGLE_CLIENT_ID_PROP: 'GOOGLE_CLIENT_ID',
  CACHE_TTL_SECONDS: 300, // 5 minutes for reference data cache
  DEFAULT_TIMEZONE: 'Asia/Kolkata',

  SHEETS: {
    RECORDS: 'Scrutiny_Records',
    EMPLOYEES: 'Employees',
    DROPDOWN_MASTER: 'Dropdown_Master',
    AUDIT_LOG: 'Audit_Log',
    DASHBOARD_DATA: 'Dashboard_Data',
    SLA_CONFIG: 'SLA_Config'
  },

  // Original 20 columns in Scrutiny_Records (preserved in exact order/naming)
  ORIGINAL_RECORD_HEADERS: [
    'S.No.',
    'File No.',
    'File Sent to Scrutiny Date',
    'File Assigned to Scrutiny Console',
    'Start Date',
    'Start Time',
    'Ticket No./Tracker No.',
    'Permit Type',
    'Application',
    'Proposal Category',
    'Scrutiny Support Reason',
    'Supported By',
    'File Status',
    'End Date',
    'End Time',
    'Total Hours',
    'Remarks',
    'Time Taken (SLA)',
    'File Resubmission Count',
    'Assigned To'
  ],

  // System columns safely appended if missing
  SYSTEM_RECORD_HEADERS: [
    'Record ID',
    'Parent Record ID',
    'Activity Type',
    'Created At',
    'Updated At',
    'Created By',
    'Updated By'
  ],

  EMPLOYEE_HEADERS: [
    'Employee ID',
    'Name',
    'Email',
    'Role',
    'Department',
    'Status',
    'Created At',
    'Updated At'
  ],

  DROPDOWN_HEADERS: [
    'Category',
    'Value',
    'Sort Order',
    'Active',
    'Updated At'
  ],

  AUDIT_HEADERS: [
    'Log ID',
    'Record ID',
    'Action',
    'User',
    'Timestamp',
    'Previous Values',
    'Updated Values',
    'Reason'
  ],

  SLA_CONFIG_HEADERS: [
    'Band Key',
    'Label',
    'Min Hours',
    'Max Hours',
    'Target Compliant',
    'Sort Order',
    'Active'
  ],

  DEFAULT_SLA_BANDS: [
    { key: 'UNDER_2H', label: 'Less than 2 hours', minHours: 0, maxHours: 2, compliant: true, order: 1 },
    { key: '2_TO_4H', label: '2 to 4 hours', minHours: 2, maxHours: 4, compliant: true, order: 2 },
    { key: '4_TO_8H', label: '4 to 8 hours', minHours: 4, maxHours: 8, compliant: true, order: 3 },
    { key: 'OVER_8H', label: 'More than 8 hours', minHours: 8, maxHours: null, compliant: false, order: 4 }
  ],

  DEFAULT_DROPDOWNS: {
    'Permit Type': [
      'BP',
      'LP',
      'OC',
      'Other'
    ],
    'Application': [
      'APDPMS 1.0',
      'APDPMS2.0'
    ],
    'Proposal Category': [
      'Low rise building Single Building',
      'Low rise building Mutiple Building',
      'Layout Application (< =25 acres)',
      'Layout application (>=25 acres)',
      'Group development (>=4000 sqm (net plot area) , <=24 m height)'
    ],
    'Scrutiny Support Reason': [
      'Fatal Error during Printing',
      'Fatal Error during Scrutiny',
      'File Not Responding/ Scrutiny Stuck',
      'Large File Size Scrutiny',
      'PDF Editing',
      'Peripheral Rule Exemption',
      'Rule Check Error',
      'Scrutiny Failed Details',
      'Scrutiny Passed, Printing Failed',
      'Other'
    ],
    'File Status': [
      'Pending',
      'In Progress',
      'Resolved',
      'On Hold'
    ]
  }
};

/**
 * Returns the configured Spreadsheet instance.
 * Falls back to SpreadsheetApp.getActiveSpreadsheet() if bound.
 */
function getSpreadsheet() {
  var props = PropertiesService.getScriptProperties();
  var ssId = props.getProperty(CONFIG.SPREADSHEET_ID_PROP);
  if (ssId && ssId.trim() !== '') {
    return SpreadsheetApp.openById(ssId.trim());
  }
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) {
    throw new Error('Spreadsheet ID is not configured. Set SCRUTINY_SPREADSHEET_ID in Script Properties.');
  }
  return active;
}

/**
 * Standard JSON response helper.
 */
function jsonResponse(success, message, data) {
  var payload = {
    success: Boolean(success),
    message: message || (success ? 'Operation successful' : 'Operation failed'),
    data: data !== undefined ? data : {}
  };
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Normalizes Permit Type so Layout / LP / Layout Approval / Layout Permission are unified as 'LP'.
 */
function normalizePermitType(val) {
  var s = String(val || '').trim();
  if (!s) return '';
  var lower = s.toLowerCase();
  if (lower === 'layout' || lower === 'lp' || lower === 'layout approval' || lower === 'layout permission') {
    return 'LP';
  }
  if (lower === 'bp' || lower === 'building permit' || lower === 'building permission') {
    return 'BP';
  }
  if (lower === 'oc' || lower === 'occupancy' || lower === 'occupancy certificate') {
    return 'OC';
  }
  return s;
}

/**
 * Formats a Date object as ISO string or local date/time string.
 */
function formatTimestamp(date, tz) {
  var d = date || new Date();
  var zone = tz || CONFIG.DEFAULT_TIMEZONE;
  return Utilities.formatDate(d, zone, "yyyy-MM-dd'T'HH:mm:ssXXX");
}

function formatDateOnly(date, tz) {
  if (!date) return '';
  if (typeof date === 'string') return date.trim();
  if (Object.prototype.toString.call(date) === '[object Date]' && !isNaN(date.getTime())) {
    return Utilities.formatDate(date, tz || CONFIG.DEFAULT_TIMEZONE, 'yyyy-MM-dd');
  }
  return String(date);
}

function formatTimeOnly(val, tz) {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'string') return val.trim();
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, tz || CONFIG.DEFAULT_TIMEZONE, 'HH:mm');
  }
  return String(val);
}

/**
 * Builds a case-insensitive trimmed header -> 0-based column index map.
 */
function buildHeaderMap(headers) {
  var map = {};
  for (var i = 0; i < headers.length; i++) {
    var key = String(headers[i] || '').trim();
    if (key) {
      map[key] = i;
      map[key.toLowerCase()] = i;
    }
  }
  return map;
}

/**
 * Generates a unique Record ID.
 */
function generateRecordId(prefix) {
  var p = prefix || 'SCR';
  var now = new Date();
  var stamp = Utilities.formatDate(now, 'UTC', 'yyyyMMddHHmmss');
  var rand = Math.floor(1000 + Math.random() * 9000);
  return p + '-' + stamp + '-' + rand;
}
