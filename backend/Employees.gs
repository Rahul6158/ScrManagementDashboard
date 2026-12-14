/**
 * Employees.gs
 * Employee directory and Dropdown_Master management with caching.
 */

function getAllEmployeesRaw_() {
  var cache = CacheService.getScriptCache();
  var cached = cache.get('EMPLOYEES_LIST');
  if (cached) {
    try {
      return JSON.parse(cached);
    } catch (e) {}
  }

  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName(CONFIG.SHEETS.EMPLOYEES);
  if (!sheet || sheet.getLastRow() <= 1) return [];

  var data = sheet.getDataRange().getValues();
  var h = buildHeaderMap(data[0]);
  var list = [];

  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    var email = String(row[h['email']] || '').trim().toLowerCase();
    var name = String(row[h['name']] || '').trim();
    if (!email && !name) continue;
    var allowedPermitsRaw = h['allowed permits'] !== undefined ? String(row[h['allowed permits']] || 'ALL') : 'ALL';
    var allowedPermits = allowedPermitsRaw
      .split(',')
      .map(function (p) { return p.trim().toUpperCase(); })
      .filter(Boolean);
    if (allowedPermits.length === 0) allowedPermits = ['ALL'];

    var customActions = h['custom actions'] !== undefined ? safeJsonArray_(row[h['custom actions']]) : [];
    var createdBy = h['created by'] !== undefined ? String(row[h['created by']] || '').trim() : '';
    var passcodeHash = h['passcode hash'] !== undefined ? String(row[h['passcode hash']] || '').trim() : '';

    list.push({
      rowIndex: i + 1,
      employeeId: String(row[h['employee id']] || '').trim(),
      name: name,
      email: email,
      role: String(row[h['role']] || 'SUPPORT_ENGINEER').trim().toUpperCase(),
      department: String(row[h['department']] || '').trim(),
      status: String(row[h['status']] || 'Active').trim(),
      createdAt: row[h['created at']] || '',
      updatedAt: row[h['updated at']] || '',
      allowedPermits: allowedPermits,
      customActions: customActions,
      createdBy: createdBy,
      passcodeHash: passcodeHash
    });
  }

  try {
    cache.put('EMPLOYEES_LIST', JSON.stringify(list), CONFIG.CACHE_TTL_SECONDS);
  } catch (e) {}
  return list;
}

function invalidateEmployeesCache_() {
  CacheService.getScriptCache().remove('EMPLOYEES_LIST');
}

function findEmployeeByEmail_(email) {
  var target = String(email || '').trim().toLowerCase();
  if (!target) return null;
  var list = getAllEmployeesRaw_();
  for (var i = 0; i < list.length; i++) {
    if (list[i].email === target) {
      return list[i];
    }
  }
  return null;
}

function handleGetEmployees(user) {
  var list = getAllEmployeesRaw_();
  if (
    hasAction(user, 'MANAGE_ALL_USERS_RBAC') ||
    hasAction(user, 'MANAGE_ENGINEERS') ||
    hasAction(user, 'CONFIGURE_GUEST_ACCESS')
  ) {
    return list.map(function (e) {
      return {
        rowIndex: e.rowIndex,
        employeeId: e.employeeId,
        name: e.name,
        email: e.email,
        role: e.role,
        department: e.department,
        status: e.status,
        createdAt: e.createdAt,
        updatedAt: e.updatedAt,
        allowedPermits: e.allowedPermits,
        customActions: e.customActions,
        createdBy: e.createdBy,
        hasPasscode: Boolean(e.passcodeHash)
      };
    });
  }
  // Support engineers / viewers only see active names/departments for dropdowns
  return list
    .filter(function (e) { return e.status.toLowerCase() === 'active'; })
    .map(function (e) {
      return {
        employeeId: e.employeeId,
        name: e.name,
        department: e.department,
        status: e.status
      };
    });
}

function handleSaveEmployee(user, payload) {
  var isFullAdmin = hasAction(user, 'MANAGE_ALL_USERS_RBAC');
  var canManageEngineers = hasAction(user, 'MANAGE_ENGINEERS');
  var canConfigGuest = hasAction(user, 'CONFIGURE_GUEST_ACCESS');

  if (!isFullAdmin && !canManageEngineers && !canConfigGuest) {
    throw new Error('403 Forbidden: You do not have permission to manage users.');
  }
  if (!payload || !payload.name || !payload.email) {
    throw new Error('Employee Name and Email are required.');
  }

  var name = sanitizeFormula_(payload.name);
  var email = String(payload.email).trim().toLowerCase();
  var rawRole = String(payload.role || 'SUPPORT_ENGINEER').trim().toUpperCase();
  var role = rawRole === 'TEAM' ? 'SUPPORT_ENGINEER' : rawRole;
  if (CONFIG.ROLES.indexOf(role) === -1) {
    throw new Error('Invalid role. Must be one of: ' + CONFIG.ROLES.join(', '));
  }

  var permits = (Array.isArray(payload.allowedPermits) ? payload.allowedPermits : ['ALL'])
    .map(function (p) { return String(p).trim().toUpperCase(); })
    .filter(function (p) { return CONFIG.VALID_PERMITS.indexOf(p) !== -1; });
  if (permits.length === 0) {
    throw new Error('At least one valid permit scope (ALL, BP, LP, OC) is required.');
  }

  var customActions = safeJsonArray_(payload.customActions).filter(function (a) {
    return CONFIG.ALL_CAPABILITIES.indexOf(a) !== -1;
  });

  // Privilege Escalation Guard for non-ADMIN callers (e.g. OWNER)
  if (!isFullAdmin) {
    if (role === 'ADMIN' || role === 'OWNER') {
      throw new Error('403 Forbidden: Only ADMIN can create or modify ADMIN/OWNER accounts.');
    }
    if (role === 'SUPPORT_ENGINEER' && !canManageEngineers) {
      throw new Error('403 Forbidden: Missing MANAGE_ENGINEERS permission.');
    }
    if (role === 'GUEST' && !canConfigGuest) {
      throw new Error('403 Forbidden: Missing CONFIGURE_GUEST_ACCESS permission.');
    }
    var restrictedGrants = [
      'MANAGE_ALL_USERS_RBAC',
      'MANAGE_ENGINEERS',
      'UPDATE_ANY_TICKET',
      'CONFIGURE_GUEST_ACCESS'
    ];
    for (var g = 0; g < customActions.length; g++) {
      if (restrictedGrants.indexOf(customActions[g]) !== -1) {
        throw new Error('403 Forbidden: Cannot grant elevated administrative capabilities (' + customActions[g] + ').');
      }
    }
  }

  var department = sanitizeFormula_(payload.department || 'Scrutiny Support');
  var status = sanitizeFormula_(payload.status || 'Active');

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = getSpreadsheet();
    ensureEmployeesSheet_(ss);
    var sheet = ss.getSheetByName(CONFIG.SHEETS.EMPLOYEES);

    var data = sheet.getDataRange().getValues();
    var h = buildHeaderMap(data[0]);
    var colCount = data[0].length;
    var now = formatTimestamp(new Date());
    var existingRow = -1;
    var existingId = '';

    for (var i = 1; i < data.length; i++) {
      var rowEmail = String(data[i][h['email']] || '').trim().toLowerCase();
      var rowId = String(data[i][h['employee id']] || '').trim();
      if ((payload.employeeId && rowId === payload.employeeId) || rowEmail === email) {
        existingRow = i + 1;
        existingId = rowId;
        break;
      }
    }

    if (existingRow > 0) {
      if (!isFullAdmin) {
        var currentRole = String(data[existingRow - 1][h['role']] || '').trim().toUpperCase();
        if (currentRole === 'ADMIN' || currentRole === 'OWNER') {
          throw new Error('403 Forbidden: Only ADMIN can modify an existing ADMIN or OWNER account.');
        }
      }
      var updArr = data[existingRow - 1].slice();
      updArr[h['name']] = name;
      updArr[h['email']] = email;
      updArr[h['role']] = role;
      updArr[h['department']] = department;
      updArr[h['status']] = status;
      updArr[h['updated at']] = now;
      if (h['allowed permits'] !== undefined) updArr[h['allowed permits']] = permits.join(',');
      if (h['custom actions'] !== undefined) updArr[h['custom actions']] = JSON.stringify(customActions);
      if (h['passcode hash'] !== undefined && payload.passcode && String(payload.passcode).trim() !== '') {
        updArr[h['passcode hash']] = hashPasscode_(payload.passcode);
      }

      sheet.getRange(existingRow, 1, 1, colCount).setValues([updArr]);
      invalidateEmployeesCache_();
      writeAuditLog({
        recordId: existingId || email,
        action: 'EMPLOYEE_UPDATE',
        user: user.email,
        updatedValues: { name: name, email: email, role: role, department: department, status: status, allowedPermits: permits, customActions: customActions },
        reason: 'User RBAC update'
      });
      return { employeeId: existingId, name: name, email: email, role: role, department: department, status: status, allowedPermits: permits, customActions: customActions };
    } else {
      var newId = payload.employeeId || ('EMP-' + Math.floor(1000 + Math.random() * 9000));
      var newArr = new Array(colCount);
      for (var c = 0; c < colCount; c++) newArr[c] = '';
      newArr[h['employee id']] = newId;
      newArr[h['name']] = name;
      newArr[h['email']] = email;
      newArr[h['role']] = role;
      newArr[h['department']] = department;
      newArr[h['status']] = status;
      newArr[h['created at']] = now;
      newArr[h['updated at']] = now;
      if (h['allowed permits'] !== undefined) newArr[h['allowed permits']] = permits.join(',');
      if (h['custom actions'] !== undefined) newArr[h['custom actions']] = JSON.stringify(customActions);
      if (h['created by'] !== undefined) newArr[h['created by']] = user.email;
      if (h['passcode hash'] !== undefined && payload.passcode && String(payload.passcode).trim() !== '') {
        newArr[h['passcode hash']] = hashPasscode_(payload.passcode);
      }

      sheet.appendRow(newArr);
      invalidateEmployeesCache_();
      writeAuditLog({
        recordId: newId,
        action: 'EMPLOYEE_CREATE',
        user: user.email,
        updatedValues: { name: name, email: email, role: role, department: department, status: status, allowedPermits: permits, customActions: customActions },
        reason: 'User created'
      });
      return { employeeId: newId, name: name, email: email, role: role, department: department, status: status, allowedPermits: permits, customActions: customActions };
    }
  } finally {
    lock.releaseLock();
  }
}

function handleGetRolePermissions(user) {
  if (!hasAction(user, 'MANAGE_ALL_USERS_RBAC') && !hasAction(user, 'CONFIGURE_GUEST_ACCESS')) {
    throw new Error('403 Forbidden: Cannot inspect role permissions matrix.');
  }
  return {
    rolePermissions: getRolePermissionsMap_(),
    allCapabilities: CONFIG.ALL_CAPABILITIES
  };
}

function handleSaveRolePermissions(user, payload) {
  requireAction(user, 'MANAGE_ALL_USERS_RBAC');

  var role = String((payload && payload.role) || '').trim().toUpperCase();
  if (['OWNER', 'SUPPORT_ENGINEER', 'VIEWER', 'GUEST'].indexOf(role) === -1) {
    throw new Error('Invalid or immutable role: ' + role);
  }

  var validActions = safeJsonArray_(payload && payload.actions).filter(function (a) {
    return CONFIG.ALL_CAPABILITIES.indexOf(a) !== -1;
  });

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = getSpreadsheet();
    ensureRolePermissionsSheet_(ss);
    var sheet = ss.getSheetByName(CONFIG.SHEETS.ROLE_PERMISSIONS);
    var data = sheet.getDataRange().getValues();
    var h = buildHeaderMap(data[0]);
    var now = formatTimestamp(new Date());
    var foundRow = -1;

    for (var i = 1; i < data.length; i++) {
      if (String(data[i][h['role']] || '').trim().toUpperCase() === role) {
        foundRow = i + 1;
        break;
      }
    }

    var rowVals = [role, JSON.stringify(validActions), user.email, now];
    if (foundRow > 0) {
      sheet.getRange(foundRow, 1, 1, 4).setValues([rowVals]);
    } else {
      sheet.appendRow(rowVals);
    }

    CacheService.getScriptCache().remove('ROLE_PERMISSIONS_V2');
    invalidateEmployeesCache_();
    return { role: role, actions: validActions };
  } finally {
    lock.releaseLock();
  }
}

function handleGetDropdownOptions(user) {
  var cache = CacheService.getScriptCache();
  var cached = cache.get('DROPDOWN_OPTIONS');
  var grouped = null;

  if (cached) {
    try {
      grouped = JSON.parse(cached);
    } catch (e) {}
  }

  if (!grouped) {
    var ss = getSpreadsheet();
    var sheet = ss.getSheetByName(CONFIG.SHEETS.DROPDOWN_MASTER);
    grouped = {};
    if (sheet && sheet.getLastRow() > 1) {
      var data = sheet.getDataRange().getValues();
      var h = buildHeaderMap(data[0]);
      var rawItems = [];
      for (var i = 1; i < data.length; i++) {
        var row = data[i];
        var cat = String(row[h['category']] || '').trim();
        var val = String(row[h['value']] || '').trim();
        var active = row[h['active']];
        var isActive = active === true || String(active).toLowerCase() === 'true' || active === '';
        if (!cat || !val) continue;
        rawItems.push({
          rowIndex: i + 1,
          category: cat,
          value: val,
          sortOrder: Number(row[h['sort order']]) || i,
          active: isActive
        });
      }
      rawItems.sort(function (a, b) { return a.sortOrder - b.sortOrder; });
      for (var j = 0; j < rawItems.length; j++) {
        var item = rawItems[j];
        if (!grouped[item.category]) grouped[item.category] = [];
        grouped[item.category].push(item);
      }
    } else {
      var cats = Object.keys(CONFIG.DEFAULT_DROPDOWNS);
      for (var k = 0; k < cats.length; k++) {
        var c = cats[k];
        grouped[c] = CONFIG.DEFAULT_DROPDOWNS[c].map(function (v, idx) {
          return { category: c, value: v, sortOrder: idx + 1, active: true };
        });
      }
    }
    try {
      cache.put('DROPDOWN_OPTIONS', JSON.stringify(grouped), CONFIG.CACHE_TTL_SECONDS);
    } catch (e) {}
  }

  // Attach active employees for Supported By & Assigned To
  var employees = getAllEmployeesRaw_().filter(function (e) {
    return e.status.toLowerCase() === 'active';
  });

  var activeOnly = {};
  var keys = Object.keys(grouped);
  for (var m = 0; m < keys.length; m++) {
    var key = keys[m];
    var vals = grouped[key]
      .filter(function (item) { return item.active; })
      .map(function (item) { return item.value; });
    if (key.toLowerCase() === 'permit type') {
      var seenPt = {};
      var normVals = [];
      for (var p = 0; p < vals.length; p++) {
        var np = normalizePermitType(vals[p]);
        if (np && !seenPt[np]) {
          seenPt[np] = true;
          normVals.push(np);
        }
      }
      vals = normVals;
    }
    activeOnly[key] = vals;
  }

  return {
    options: activeOnly,
    allItems: user.role === 'ADMIN' ? grouped : undefined,
    employees: employees.map(function (e) { return { name: e.name, department: e.department, role: e.role }; }),
    slaBands: getSLAConfig()
  };
}

function handleSaveDropdownOption(user, payload) {
  requireAdmin(user);
  if (!payload || !payload.category || !payload.value) {
    throw new Error('Category and Value are required.');
  }

  var category = String(payload.category).trim();
  var value = String(payload.value).trim();
  var sortOrder = Number(payload.sortOrder) || 99;
  var active = payload.active !== undefined ? Boolean(payload.active) : true;

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ss = getSpreadsheet();
    var sheet = ss.getSheetByName(CONFIG.SHEETS.DROPDOWN_MASTER);
    if (!sheet) {
      ensureDropdownMaster_(ss);
      sheet = ss.getSheetByName(CONFIG.SHEETS.DROPDOWN_MASTER);
    }
    var data = sheet.getDataRange().getValues();
    var h = buildHeaderMap(data[0]);
    var now = formatTimestamp(new Date());
    var foundRow = -1;

    for (var i = 1; i < data.length; i++) {
      var rCat = String(data[i][h['category']] || '').trim().toLowerCase();
      var rVal = String(data[i][h['value']] || '').trim().toLowerCase();
      if (rCat === category.toLowerCase() && rVal === value.toLowerCase()) {
        foundRow = i + 1;
        break;
      }
    }

    if (foundRow > 0) {
      sheet.getRange(foundRow, h['sort order'] + 1).setValue(sortOrder);
      sheet.getRange(foundRow, h['active'] + 1).setValue(active);
      sheet.getRange(foundRow, h['updated at'] + 1).setValue(now);
    } else {
      sheet.appendRow([category, value, sortOrder, active, now]);
    }

    CacheService.getScriptCache().remove('DROPDOWN_OPTIONS');
    return { category: category, value: value, sortOrder: sortOrder, active: active };
  } finally {
    lock.releaseLock();
  }
}
