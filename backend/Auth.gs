/**
 * Auth.gs
 * Server-side Google ID Token verification and Role-Based Access Control (RBAC).
 * Never trusts role or identity supplied by frontend JavaScript.
 */

function verifyGoogleIdToken_(idToken) {
  if (!idToken || typeof idToken !== 'string') {
    throw new Error('Authentication required: missing Google ID token.');
  }

  var tokenHash = Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, idToken)
  ).slice(0, 40);
  var cacheKey = 'AUTH_TOK_' + tokenHash;
  var cache = CacheService.getScriptCache();
  var cached = cache.get(cacheKey);
  if (cached) {
    try {
      var parsed = JSON.parse(cached);
      if (parsed && parsed.exp && Number(parsed.exp) * 1000 > Date.now()) {
        return parsed;
      }
    } catch (e) {}
  }

  var url = 'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken);
  var resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (resp.getResponseCode() !== 200) {
    throw new Error('Invalid or expired Google authentication token.');
  }

  var info = JSON.parse(resp.getContentText());
  if (!info.email || String(info.email_verified) !== 'true') {
    throw new Error('Google account email is not verified.');
  }

  var expectedClientId = PropertiesService.getScriptProperties().getProperty(CONFIG.GOOGLE_CLIENT_ID_PROP);
  if (expectedClientId && expectedClientId.trim() !== '' && info.aud !== expectedClientId.trim()) {
    throw new Error('Token audience mismatch.');
  }

  var tokenUser = {
    email: String(info.email).trim().toLowerCase(),
    googleName: info.name || info.email,
    picture: info.picture || '',
    exp: info.exp
  };

  try {
    cache.put(cacheKey, JSON.stringify(tokenUser), 600);
  } catch (e) {}

  return tokenUser;
}

/**
 * Authenticates the caller and resolves their authoritative Employee profile & Role from Google Sheets.
 */
function requireAuth(requestPayload) {
  var idToken = requestPayload && requestPayload.idToken;
  var tokenInfo = verifyGoogleIdToken_(idToken);
  var employee = findEmployeeByEmail_(tokenInfo.email);

  if (!employee) {
    throw new Error('Access denied: ' + tokenInfo.email + ' is not registered in the Employees directory.');
  }
  if (String(employee.status).toLowerCase() !== 'active') {
    throw new Error('Access denied: Your employee account is currently inactive.');
  }

  var role = String(employee.role || 'TEAM').toUpperCase();
  if (role !== 'ADMIN' && role !== 'TEAM') {
    role = 'TEAM';
  }

  return {
    employeeId: employee.employeeId,
    name: employee.name,
    email: employee.email,
    role: role,
    department: employee.department,
    picture: tokenInfo.picture
  };
}

function requireAdmin(user) {
  if (!user || user.role !== 'ADMIN') {
    throw new Error('Forbidden: Administrator privileges are required for this operation.');
  }
}

function canAccessRecord(user, record) {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  var userName = String(user.name || '').trim().toLowerCase();
  var userEmail = String(user.email || '').trim().toLowerCase();

  var supportedBy = String(record.supportedBy || '').trim().toLowerCase();
  var assignedTo = String(record.assignedTo || '').trim().toLowerCase();
  var createdBy = String(record.createdBy || '').trim().toLowerCase();
  var updatedBy = String(record.updatedBy || '').trim().toLowerCase();

  return (
    supportedBy === userName ||
    assignedTo === userName ||
    createdBy === userEmail ||
    updatedBy === userEmail
  );
}

function canModifyRecord(user, record) {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  return canAccessRecord(user, record);
}
