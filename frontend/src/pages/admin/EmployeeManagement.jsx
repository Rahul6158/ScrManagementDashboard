import { useCallback, useEffect, useState } from 'react';
import { UserPlus, Database, Plus, Users, Shield, CheckSquare, Pencil, RefreshCw } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

const GUEST_CONFIGURABLE_ACTIONS = [
  'VIEW_OVERALL_DASHBOARD',
  'VIEW_ENGINEER_DASHBOARD',
  'VIEW_TEAM_PERFORMANCE',
  'VIEW_SOURCE_DATA',
  'EXPORT_DATA',
  'VIEW_OWN_TICKETS',
  'VIEW_ALL_TICKETS_READONLY',
  'CREATE_TICKET',
  'UPDATE_OWN_TICKET',
];

export function EmployeeManagement() {
  const { refreshDropdowns, hasAction } = useAuth();
  const toast = useToast();
  const isFullAdmin = hasAction('MANAGE_ALL_USERS_RBAC');
  const canConfigGuest = hasAction('CONFIGURE_GUEST_ACCESS');

  const [tab, setTab] = useState('USERS');
  const [employees, setEmployees] = useState([]);
  const [dropdownAll, setDropdownAll] = useState({});
  const [rolePermissions, setRolePermissions] = useState({});
  const [allCapabilities, setAllCapabilities] = useState([]);
  const [selectedRole, setSelectedRole] = useState('SUPPORT_ENGINEER');
  const [loading, setLoading] = useState(true);

  const [empForm, setEmpForm] = useState({
    employeeId: '',
    name: '',
    email: '',
    role: 'SUPPORT_ENGINEER',
    department: 'Scrutiny Support',
    status: 'Active',
    allowedPermits: 'ALL',
    customActions: [],
    passcode: '',
  });
  const [savingEmp, setSavingEmp] = useState(false);

  const [ddForm, setDdForm] = useState({
    category: 'Permit Type',
    value: '',
    sortOrder: 10,
    active: true,
  });
  const [savingDd, setSavingDd] = useState(false);
  const [initRunning, setInitRunning] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [empRes, ddRes] = await Promise.all([
        api.getEmployees(),
        api.getDropdownOptions(),
      ]);
      setEmployees(Array.isArray(empRes) ? empRes : (empRes?.employees || []));
      setDropdownAll(ddRes?.allItems || {});

      if (isFullAdmin || canConfigGuest) {
        const permRes = await api.getRolePermissions().catch(() => null);
        if (permRes) {
          setRolePermissions(permRes.rolePermissions || {});
          setAllCapabilities(permRes.allCapabilities || []);
        }
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load management data.');
    } finally {
      setLoading(false);
    }
  }, [toast, isFullAdmin, canConfigGuest]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveEmployee = async (e) => {
    e.preventDefault();
    if (!empForm.name.trim() || !empForm.email.trim()) {
      toast.error('Name and Email are required.');
      return;
    }
    setSavingEmp(true);
    try {
      const permits = String(empForm.allowedPermits || 'ALL')
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);

      await api.saveEmployee({
        ...empForm,
        allowedPermits: permits.length > 0 ? permits : ['ALL'],
      });
      toast.success(`Saved user ${empForm.name}.`);
      setEmpForm({
        employeeId: '',
        name: '',
        email: '',
        role: 'SUPPORT_ENGINEER',
        department: 'Scrutiny Support',
        status: 'Active',
        allowedPermits: 'ALL',
        customActions: [],
        passcode: '',
      });
      await loadData();
      await refreshDropdowns();
    } catch (err) {
      toast.error(err.message || 'Failed to save user.');
    } finally {
      setSavingEmp(false);
    }
  };

  const toggleUserStatus = async (emp) => {
    try {
      await api.saveEmployee({
        ...emp,
        status: emp.status === 'Active' ? 'Inactive' : 'Active',
      });
      toast.success(`Updated ${emp.name} status.`);
      await loadData();
      await refreshDropdowns();
    } catch (err) {
      toast.error(err.message || 'Failed to update status.');
    }
  };

  const toggleGuestAction = async (emp, actionKey) => {
    const current = emp.customActions || [];
    const next = current.includes(actionKey)
      ? current.filter((a) => a !== actionKey)
      : [...current, actionKey];
    try {
      await api.saveEmployee({ ...emp, customActions: next });
      toast.success(`Updated ${emp.name} permissions.`);
      await loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to update guest permissions.');
    }
  };

  const toggleRoleCapability = async (cap) => {
    if (!isFullAdmin) return;
    const current = rolePermissions[selectedRole] || [];
    const next = current.includes(cap) ? current.filter((c) => c !== cap) : [...current, cap];
    try {
      await api.saveRolePermissions(selectedRole, next);
      toast.success(`Updated ${selectedRole} permissions.`);
      await loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to save role permissions.');
    }
  };

  const handleSaveDropdown = async (e) => {
    e.preventDefault();
    if (!ddForm.value.trim()) {
      toast.error('Option value is required.');
      return;
    }
    setSavingDd(true);
    try {
      await api.saveDropdownOption(ddForm);
      toast.success(`Saved "${ddForm.value}" under ${ddForm.category}.`);
      setDdForm((d) => ({ ...d, value: '' }));
      await loadData();
      await refreshDropdowns();
    } catch (err) {
      toast.error(err.message || 'Failed to save dropdown option.');
    } finally {
      setSavingDd(false);
    }
  };

  const handleInitDb = async () => {
    setInitRunning(true);
    try {
      const res = await api.initializeDatabase();
      toast.success(`Database initialized: ${res.spreadsheetName || 'Success'}`);
      await loadData();
    } catch (err) {
      toast.error(err.message || 'Database initialization failed.');
    } finally {
      setInitRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#141414]">
            {isFullAdmin ? 'Admin Panel' : 'Team & Access Management'}
          </h2>
          <p className="text-sm text-[#57534E]">
            Manage user logins, set passcodes, configure role capabilities, and maintain dropdowns.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 bg-[#EFE9DD] p-1 rounded-full border border-[#DFD6C5]">
          <button
            type="button"
            onClick={() => setTab('USERS')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold ${
              tab === 'USERS' ? 'bg-[#141414] text-[#FAF7F2]' : 'text-[#44403C] hover:text-[#141414]'
            }`}
          >
            <Users className="w-3.5 h-3.5" /> Users &amp; Guests
          </button>
          {isFullAdmin && (
            <button
              type="button"
              onClick={() => setTab('MATRIX')}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold ${
                tab === 'MATRIX' ? 'bg-[#141414] text-[#FAF7F2]' : 'text-[#44403C] hover:text-[#141414]'
              }`}
            >
              <Shield className="w-3.5 h-3.5" /> Role Permissions
            </button>
          )}
          {isFullAdmin && (
            <button
              type="button"
              onClick={() => setTab('SYSTEM')}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold ${
                tab === 'SYSTEM' ? 'bg-[#141414] text-[#FAF7F2]' : 'text-[#44403C] hover:text-[#141414]'
              }`}
            >
              <Database className="w-3.5 h-3.5" /> Dropdowns &amp; Setup
            </button>
          )}
        </div>
      </div>

      {tab === 'USERS' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveEmployee}
            className="bg-white rounded-2xl border border-[#DFD6C5] p-5 shadow-xs space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-[#141414]" />
                <h3 className="text-sm font-bold text-[#141414]">
                  {empForm.employeeId ? `Edit User (${empForm.employeeId})` : 'Add / Update User Access'}
                </h3>
              </div>
              {empForm.employeeId && (
                <button
                  type="button"
                  onClick={() =>
                    setEmpForm({
                      employeeId: '',
                      name: '',
                      email: '',
                      role: 'SUPPORT_ENGINEER',
                      department: 'Scrutiny Support',
                      status: 'Active',
                      allowedPermits: 'ALL',
                      customActions: [],
                      passcode: '',
                    })
                  }
                  className="text-xs font-semibold text-slate-600 hover:text-[#141414] underline"
                >
                  Cancel Edit
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <input
                type="text"
                required
                placeholder="Full Name (matches Supported By)"
                value={empForm.name}
                onChange={(e) => setEmpForm({ ...empForm, name: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="email"
                required
                placeholder="Email"
                value={empForm.email}
                onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                value={empForm.role}
                onChange={(e) => setEmpForm({ ...empForm, role: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {isFullAdmin && <option value="ADMIN">ADMIN</option>}
                {isFullAdmin && <option value="OWNER">OWNER</option>}
                <option value="SUPPORT_ENGINEER">SUPPORT_ENGINEER</option>
                <option value="VIEWER">VIEWER</option>
                <option value="GUEST">GUEST</option>
              </select>
              <input
                type="text"
                placeholder="Permits: ALL or BP,LP,OC"
                value={empForm.allowedPermits}
                onChange={(e) => setEmpForm({ ...empForm, allowedPermits: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="password"
                placeholder="Passcode (for /exec login)"
                value={empForm.passcode}
                onChange={(e) => setEmpForm({ ...empForm, passcode: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={savingEmp}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#141414] text-[#FAF7F2] text-sm font-semibold px-4 py-2 hover:bg-[#27272A] disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                {savingEmp ? 'Saving...' : 'Save User'}
              </button>
            </div>
          </form>

          <div className="bg-white rounded-2xl border border-[#DFD6C5] shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#141414]">
                Registered Users ({employees.length})
              </h3>
              {isFullAdmin && (
                <button
                  type="button"
                  onClick={handleInitDb}
                  disabled={initRunning}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${initRunning ? 'animate-spin' : ''}`} />
                  {initRunning ? 'Syncing...' : 'Sync People from Sheet1'}
                </button>
              )}
            </div>
            {loading ? (
              <div className="p-6 text-sm text-slate-500">Loading users...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Name</th>
                      <th className="px-4 py-3 font-semibold">Email</th>
                      <th className="px-4 py-3 font-semibold">Role</th>
                      <th className="px-4 py-3 font-semibold">Permits</th>
                      <th className="px-4 py-3 font-semibold">Custom Actions</th>
                      <th className="px-4 py-3 font-semibold text-right">Status &amp; Edit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {employees.map((emp) => (
                      <tr key={emp.email} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-semibold text-[#141414] whitespace-nowrap">{emp.name}</td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{emp.email}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-xs font-bold text-slate-800">
                            {emp.role}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                          {(emp.allowedPermits || ['ALL']).join(', ')}
                        </td>
                        <td className="px-4 py-3">
                          {emp.role === 'GUEST' && canConfigGuest ? (
                            <div className="flex flex-wrap gap-1">
                              {GUEST_CONFIGURABLE_ACTIONS.map((cap) => {
                                const active = (emp.customActions || []).includes(cap);
                                return (
                                  <button
                                    key={cap}
                                    type="button"
                                    onClick={() => toggleGuestAction(emp, cap)}
                                    className={`px-2 py-0.5 rounded text-[11px] font-mono border ${
                                      active
                                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-semibold'
                                        : 'bg-slate-50 border-slate-200 text-slate-500'
                                    }`}
                                  >
                                    {cap}
                                  </button>
                                );
                              })}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-500">
                              {(emp.customActions || []).length > 0
                                ? emp.customActions.join(', ')
                                : 'Role Default'}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() =>
                              setEmpForm({
                                employeeId: emp.employeeId || '',
                                name: emp.name || '',
                                email: emp.email || '',
                                role: emp.role || 'SUPPORT_ENGINEER',
                                department: emp.department || 'Scrutiny Support',
                                status: emp.status || 'Active',
                                allowedPermits: (emp.allowedPermits || ['ALL']).join(','),
                                customActions: emp.customActions || [],
                                passcode: '',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Pencil className="h-3 w-3" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleUserStatus(emp)}
                            className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                              emp.status === 'Active'
                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                : 'bg-red-100 text-red-800 hover:bg-red-200'
                            }`}
                          >
                            {emp.status}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'MATRIX' && isFullAdmin && (
        <div className="bg-white rounded-2xl border border-[#DFD6C5] p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#141414]">
                Global Role Permissions Matrix (Role_Permissions)
              </h3>
              <p className="text-xs text-[#57534E]">
                Changes save immediately to Google Sheets and clear the backend permissions cache.
              </p>
            </div>
            <div className="flex flex-wrap gap-1 bg-[#EFE9DD] p-1 rounded-lg border border-[#DFD6C5]">
              {['OWNER', 'SUPPORT_ENGINEER', 'VIEWER', 'GUEST'].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setSelectedRole(r)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold ${
                    selectedRole === r ? 'bg-[#141414] text-[#FAF7F2]' : 'text-[#44403C]'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {allCapabilities.map((cap) => {
              const enabled = (rolePermissions[selectedRole] || []).includes(cap);
              return (
                <button
                  key={cap}
                  type="button"
                  onClick={() => toggleRoleCapability(cap)}
                  className={`flex items-center gap-2 p-3 rounded-xl border text-left text-xs font-mono transition ${
                    enabled
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900 font-semibold'
                      : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                  }`}
                >
                  <CheckSquare
                    className={`w-4 h-4 shrink-0 ${enabled ? 'text-emerald-600' : 'text-slate-300'}`}
                  />
                  <span className="truncate">{cap}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'SYSTEM' && isFullAdmin && (
        <div className="bg-white rounded-2xl border border-[#DFD6C5] p-5 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h3 className="text-base font-bold text-[#141414]">Dropdown Master &amp; Workbook Setup</h3>
              <p className="text-xs text-[#57534E]">
                Initialize missing tabs/columns in Google Sheets or add new dropdown options.
              </p>
            </div>
            <button
              type="button"
              onClick={handleInitDb}
              disabled={initRunning}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#141414] text-[#FAF7F2] text-xs font-semibold hover:bg-[#27272A] disabled:opacity-50"
            >
              <Database className="h-4 w-4" />
              {initRunning ? 'Initializing...' : 'Initialize / Verify Database'}
            </button>
          </div>

          <form onSubmit={handleSaveDropdown} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <select
              value={ddForm.category}
              onChange={(e) => setDdForm({ ...ddForm, category: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="Permit Type">Permit Type</option>
              <option value="Application">Application</option>
              <option value="Proposal Category">Proposal Category</option>
              <option value="Scrutiny Support Reason">Scrutiny Support Reason</option>
              <option value="File Status">File Status</option>
            </select>
            <input
              type="text"
              placeholder="New option value"
              value={ddForm.value}
              onChange={(e) => setDdForm({ ...ddForm, value: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="number"
              placeholder="Sort Order"
              value={ddForm.sortOrder}
              onChange={(e) => setDdForm({ ...ddForm, sortOrder: Number(e.target.value) || 10 })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={savingDd}
              className="rounded-lg bg-emerald-600 text-white text-sm font-semibold px-4 py-2 hover:bg-emerald-700 disabled:opacity-50"
            >
              {savingDd ? 'Saving...' : 'Add Option'}
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Object.entries(dropdownAll).map(([cat, items]) => (
              <div key={cat} className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/50">
                <h4 className="text-xs font-bold uppercase text-slate-600 mb-2">{cat}</h4>
                <div className="flex flex-wrap gap-1.5">
                  {(items || []).map((it) => (
                    <span
                      key={it.value}
                      className="px-2 py-0.5 rounded bg-white border border-slate-200 text-xs text-slate-700"
                    >
                      {it.value}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
