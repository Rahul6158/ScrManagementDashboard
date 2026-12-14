/**
 * Auth.gs
 * Server-side Google ID Token verification, 8-hour Session Token exchange,
 * and configurable capability-based Role-Based Access Control (RBAC).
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

function handleVerifySession(requestPayload) {
  var idToken = (requestPayload && (requestPayload.idToken || (requestPayload.payload && requestPayload.payload.idToken))) || '';
  var tokenInfo = verifyGoogleIdToken_(idToken);
  var user = resolveUserContext_(tokenInfo.email, tokenInfo.googleName, tokenInfo.picture);

  var sessionToken = Utilities.getUuid();
  try {
    CacheService.getScriptCache().put(
      'SESS_' + sessionToken,
      JSON.stringify({ email: tokenInfo.email, name: tokenInfo.googleName, picture: tokenInfo.picture }),
      CONFIG.SESSION_TTL_SECONDS
    );
  } catch (e) {}

  return {
    sessionToken: sessionToken,
    user: user
  };
}

function handlePasswordLogin(requestPayload) {
  var p = (requestPayload && requestPayload.payload) || requestPayload || {};
  var email = String(p.email || '').trim().toLowerCase();
  var passcode = String(p.passcode || '').trim();
  if (!email || !passcode) {
    throw new Error('Email and Passcode are required.');
  }

  var bootstrapEmail = String(PropertiesService.getScriptProperties().getProperty(CONFIG.BOOTSTRAP_ADMIN_PROP) || '').trim().toLowerCase();
  var bootstrapPass = String(PropertiesService.getScriptProperties().getProperty(CONFIG.BOOTSTRAP_PASSCODE_PROP) || '').trim();

  var user = null;
  if (bootstrapEmail && email === bootstrapEmail && bootstrapPass && passcode === bootstrapPass) {
    user = resolveUserContext_(email, 'System Admin', '');
  } else {
    var emp = findEmployeeByEmail_(email);
    if (!emp) {
      throw new Error('Access denied: ' + email + ' is not registered in the Employees directory.');
    }
    if (String(emp.status).toLowerCase() !== 'active') {
      throw new Error('Access denied: Your account is currently inactive.');
    }
    var storedHash = String(emp.passcodeHash || '').trim();
    if (!storedHash) {
      throw new Error('Passcode not set for this user. Ask your Admin or Owner to set a passcode.');
    }
    var inputHash = hashPasscode_(passcode);
    if (inputHash !== storedHash && passcode !== storedHash) {
      throw new Error('Invalid email or passcode.');
    }
    user = resolveUserContext_(email, emp.name, '');
  }

  var sessionToken = Utilities.getUuid();
  try {
    CacheService.getScriptCache().put(
      'SESS_' + sessionToken,
      JSON.stringify({ email: user.email, name: user.name, picture: '' }),
      CONFIG.SESSION_TTL_SECONDS
    );
  } catch (e) {}

  return {
    sessionToken: sessionToken,
    user: user
  };
}

/**
 * Authenticates the caller via 8-hour sessionToken (preferred) or Google idToken fallback.
 */
function requireAuth(requestPayload) {
  var sessionToken = requestPayload && requestPayload.sessionToken ? String(requestPayload.sessionToken).trim() : '';
  if (sessionToken) {
    var cache = CacheService.getScriptCache();
    var sessRaw = cache.get('SESS_' + sessionToken);
    if (sessRaw) {
      try {
        var sess = JSON.parse(sessRaw);
        // Slide session window forward
        cache.put('SESS_' + sessionToken, sessRaw, CONFIG.SESSION_TTL_SECONDS);
        return resolveUserContext_(sess.email, sess.name, sess.picture);
      } catch (e) {}
    }
    if (!requestPayload.idToken) {
      throw new Error('Session expired: Please sign in again.');
    }
  }

  var idToken = requestPayload && requestPayload.idToken;
  var tokenInfo = verifyGoogleIdToken_(idToken);
  return resolveUserContext_(tokenInfo.email, tokenInfo.googleName, tokenInfo.picture);
}

function resolveUserContext_(email, fallbackName, picture) {
  var targetEmail = String(email || '').trim().toLowerCase();
  var employee = findEmployeeByEmail_(targetEmail);
  var rolePerms = getRolePermissionsMap_();
  var bootstrapEmail = String(PropertiesService.getScriptProperties().getProperty(CONFIG.BOOTSTRAP_ADMIN_PROP) || '').trim().toLowerCase();
  var isActive = employee && String(employee.status).toLowerCase() === 'active';

  // Safeguard: BOOTSTRAP_ADMIN_EMAIL retains ADMIN even if Employees is empty or deactivated
  if (bootstrapEmail && targetEmail === bootstrapEmail && !isActive) {
    return {
      employeeId: employee ? employee.employeeId : 'EMP-BOOTSTRAP',
      name: (employee && employee.name) || fallbackName || 'System Admin',
      email: targetEmail,
      role: 'ADMIN',
      department: (employee && employee.department) || 'Administration',
      picture: picture || '',
      allowedPermits: ['ALL'],
      actions: CONFIG.ALL_CAPABILITIES.slice()
    };
  }

  if (!employee) {
    throw new Error('Access denied: ' + targetEmail + ' is not registered in the Employees directory.');
  }
  if (!isActive) {
    throw new Error('Access denied: Your employee account is currently inactive.');
  }

  var rawRole = String(employee.role || 'SUPPORT_ENGINEER').trim().toUpperCase();
  // Backward compatibility: legacy TEAM maps to SUPPORT_ENGINEER
  var role = rawRole === 'TEAM' ? 'SUPPORT_ENGINEER' : rawRole;
  if (CONFIG.ROLES.indexOf(role) === -1) {
    role = 'VIEWER';
  }

  return {
    employeeId: employee.employeeId,
    name: employee.name,
    email: employee.email,
    role: role,
    department: employee.department,
    picture: picture || '',
    allowedPermits: employee.allowedPermits || ['ALL'],
    actions: resolveUserActions_(role, employee.customActions || [], rolePerms)
  };
}

function getRolePermissionsMap_() {
  var cache = CacheService.getScriptCache();
  var cached = cache.get('ROLE_PERMISSIONS_V2');
  if (cached) {
    try {
      return JSON.parse(cached);
    } catch (e) {}
  }

  var map = {};
  var defRoles = Object.keys(CONFIG.DEFAULT_ROLE_PERMISSIONS);
  for (var i = 0; i < defRoles.length; i++) {
    map[defRoles[i]] = CONFIG.DEFAULT_ROLE_PERMISSIONS[defRoles[i]].slice();
  }

  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName(CONFIG.SHEETS.ROLE_PERMISSIONS);
  if (sheet && sheet.getLastRow() > 1) {
    var data = sheet.getDataRange().getValues();
    var h = buildHeaderMap(data[0]);
    for (var r = 1; r < data.length; r++) {
      var role = String(data[r][h['role']] || '').trim().toUpperCase();
      if (role && map[role] !== undefined) {
        map[role] = safeJsonArray_(data[r][h['allowed actions']]);
      }
    }
  }

  try {
    cache.put('ROLE_PERMISSIONS_V2', JSON.stringify(map), CONFIG.CACHE_TTL_SECONDS);
  } catch (e) {}
  return map;
}

function resolveUserActions_(role, customActions, rolePermsMap) {
  if (role === 'ADMIN') return CONFIG.ALL_CAPABILITIES.slice();
  var base = rolePermsMap[role] || [];
  var merged = {};
  var combined = base.concat(customActions || []);
  for (var i = 0; i < combined.length; i++) {
    var act = String(combined[i] || '').trim();
    if (CONFIG.ALL_CAPABILITIES.indexOf(act) !== -1) {
      merged[act] = true;
    }
  }
  return Object.keys(merged);
}

function hasAction(user, actionKey) {
  return Boolean(user && Array.isArray(user.actions) && user.actions.indexOf(actionKey) !== -1);
}

function requireAction(user, actionKey) {
  if (!hasAction(user, actionKey)) {
    throw new Error('403 Forbidden: Missing required permission (' + actionKey + ').');
  }
}

function requireAdmin(user) {
  if (!user || user.role !== 'ADMIN') {
    throw new Error('Forbidden: Administrator privileges are required for this operation.');
  }
}

function isOwnRecord(user, record) {
  if (!user || !record) return false;
  var userName = String(user.name || '').trim().toLowerCase();
  var userEmail = String(user.email || '').trim().toLowerCase();
  var supportedBy = String(record.supportedBy || '').trim().toLowerCase();
  var assignedTo = String(record.assignedTo || '').trim().toLowerCase();
  var createdBy = String(record.createdBy || '').trim().toLowerCase();
  return (
    (userName !== '' && (supportedBy === userName || assignedTo === userName)) ||
    (userEmail !== '' && createdBy === userEmail)
  );
}

function canAccessRecord(user, record) {
  if (!user) return false;
  if (
    hasAction(user, 'VIEW_OVERALL_DASHBOARD') ||
    hasAction(user, 'VIEW_SOURCE_DATA') ||
    hasAction(user, 'VIEW_ALL_TICKETS_READONLY') ||
    hasAction(user, 'VIEW_TEAM_PERFORMANCE')
  ) {
    return true;
  }
  if (hasAction(user, 'VIEW_OWN_TICKETS')) {
    return isOwnRecord(user, record);
  }
  return false;
}

function canModifyRecord(user, record) {
  if (!user) return false;
  if (hasAction(user, 'UPDATE_ANY_TICKET')) return true;
  if (hasAction(user, 'UPDATE_OWN_TICKET')) {
    return isOwnRecord(user, record);
  }
  return false;
}
