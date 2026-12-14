/**
 * Code.gs
 * Google Apps Script Web App entry point and action router.
 * Expects POST requests with text/plain JSON body: { action, idToken, payload }.
 */

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) || '';
  if (action === 'health') {
    return jsonResponse(true, 'Scrutiny Support Management System API is running.', {
      version: '1.0.0',
      timestamp: formatTimestamp(new Date())
    });
  }
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('APDPMS Scrutiny Management System')
    .setFaviconUrl('https://www.gstatic.com/images/branding/product/1x/sheets_2020q4_48dp.png')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse(false, 'Empty request body.');
    }

    var body = JSON.parse(e.postData.contents);
    var action = body.action;
    var payload = body.payload || {};

    if (!action) {
      return jsonResponse(false, 'Missing API action.');
    }

    if (action === 'verifySession') {
      return jsonResponse(true, 'Session verified', handleVerifySession(body));
    }
    if (action === 'loginWithPasscode') {
      return jsonResponse(true, 'Login successful', handlePasswordLogin(body));
    }

    // Authenticate via 8h sessionToken (or idToken fallback) & resolve RBAC capabilities
    var user = requireAuth(body);

    var result;
    switch (action) {
      case 'createRecord':
        result = handleCreateRecord(user, payload);
        break;
      case 'updateRecord':
        result = handleUpdateRecord(user, payload);
        break;
      case 'reassignTicket':
        result = handleReassignTicket(user, payload);
        break;
      case 'searchTicket':
        result = handleSearchTicket(user, payload);
        break;
      case 'getTicketDetails':
        result = handleGetTicketDetails(user, payload);
        break;
      case 'getMyRecords':
        result = handleGetMyRecords(user, payload);
        break;
      case 'getEngineerDashboard':
        result = handleGetEngineerDashboard(user);
        break;
      case 'getDashboardBundle':
        result = handleGetDashboardBundle(user, payload);
        break;
      case 'getDashboardSummary':
        result = handleGetDashboardSummary(user, payload);
        break;
      case 'getEmployeeAnalytics':
        result = handleGetEmployeeAnalytics(user, payload);
        break;
      case 'getSLAReport':
        result = handleGetSLAReport(user, payload);
        break;
      case 'getChartData':
        result = handleGetChartData(user, payload);
        break;
      case 'exportReport':
        result = handleExportReport(user, payload);
        break;
      case 'getDropdownOptions':
        result = handleGetDropdownOptions(user);
        break;
      case 'getEmployees':
        result = handleGetEmployees(user);
        break;
      case 'saveEmployee':
        result = handleSaveEmployee(user, payload);
        break;
      case 'getRolePermissions':
        result = handleGetRolePermissions(user);
        break;
      case 'saveRolePermissions':
        result = handleSaveRolePermissions(user, payload);
        break;
      case 'getNotifications':
        result = handleGetNotifications(user);
        break;
      case 'markNotificationRead':
        result = handleMarkNotificationRead(user, payload);
        break;
      case 'saveDropdownOption':
        result = handleSaveDropdownOption(user, payload);
        break;
      case 'initializeDatabase':
        requireAdmin(user);
        result = initializeDatabase();
        break;
      default:
        return jsonResponse(false, 'Unknown action: ' + action);
    }

    return jsonResponse(true, 'Operation successful', result);
  } catch (err) {
    return jsonResponse(false, err && err.message ? err.message : String(err));
  }
}

/**
 * Utility for initial setup from the Apps Script Editor:
 * Run this once after setting SCRUTINY_SPREADSHEET_ID in Script Properties
 * to initialize sheets and register the first ADMIN user.
 */
function setupSystemWithFirstAdmin() {
  var initResult = initializeDatabase();
  Logger.log('Database initialized: ' + JSON.stringify(initResult));
  var ss = getSpreadsheet();
  var empSheet = ss.getSheetByName(CONFIG.SHEETS.EMPLOYEES);
  if (empSheet.getLastRow() <= 1) {
    var propEmail = PropertiesService.getScriptProperties().getProperty(CONFIG.BOOTSTRAP_ADMIN_PROP);
    var ownerEmail = (propEmail && propEmail.trim()) || Session.getEffectiveUser().getEmail();
    var now = formatTimestamp(new Date());
    empSheet.appendRow([
      'EMP-0001',
      ownerEmail.split('@')[0],
      ownerEmail.toLowerCase(),
      'ADMIN',
      'Administration',
      'Active',
      now,
      now,
      'ALL',
      '[]',
      'SYSTEM_BOOTSTRAP'
    ]);
    invalidateEmployeesCache_();
    Logger.log('Registered first ADMIN: ' + ownerEmail);
  }
}
