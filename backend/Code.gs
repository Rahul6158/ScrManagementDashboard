/**
 * Code.gs
 * Google Apps Script Web App entry point and action router.
 * Expects POST requests with text/plain JSON body: { action, idToken, payload }.
 */

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) || 'health';
  if (action === 'health') {
    return jsonResponse(true, 'Scrutiny Support Management System API is running.', {
      version: '1.0.0',
      timestamp: formatTimestamp(new Date())
    });
  }
  return jsonResponse(false, 'Use POST requests for authenticated API operations.');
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

    // Authenticate & resolve authoritative role from Google Sheets Employees directory
    var user = requireAuth(body);

    var result;
    switch (action) {
      case 'verifySession':
        result = { user: user };
        break;
      case 'createRecord':
        result = handleCreateRecord(user, payload);
        break;
      case 'updateRecord':
        result = handleUpdateRecord(user, payload);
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
    var ownerEmail = Session.getEffectiveUser().getEmail();
    var now = formatTimestamp(new Date());
    empSheet.appendRow(['EMP-0001', ownerEmail.split('@')[0], ownerEmail.toLowerCase(), 'ADMIN', 'Administration', 'Active', now, now]);
    invalidateEmployeesCache_();
    Logger.log('Registered first ADMIN: ' + ownerEmail);
  }
}
