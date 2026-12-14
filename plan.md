# Complete Implementation & Deployment Plan: Google Sheets + Apps Script RBAC + React Frontend

**Stack:** React SPA (`frontend/`) + Google Apps Script Web App (`backend/*.gs`) + Google Sheets (Database) + Google Identity Services (OAuth ID Token).

---

## Phase 1: Google Sheets Schema & RBAC Tables (`Config.gs` & `DatabaseInit.gs`)

Extend the existing workbook safely (preserving all historical `Scrutiny_Records` rows) with two new tabs and additional columns on `Employees`:

1. **`Employees` Tab (Existing — Safely Append Missing Columns):**
   - Existing: `Employee ID`, `Name`, `Email`, `Role`, `Department`, `Status`, `Created At`, `Updated At`
   - Append if missing:
     - `Allowed Permits` (`ALL` or `BP,LP,OC`)
     - `Custom Actions` (JSON array of per-user capability overrides, e.g. `["VIEW_SOURCE_DATA"]`)
     - `Created By` (email of `ADMIN` or `OWNER` who added the user)
   - Supported `Role` values: `ADMIN`, `OWNER`, `SUPPORT_ENGINEER`, `VIEWER`, `GUEST` *(backward-compatible: legacy `TEAM` maps to `SUPPORT_ENGINEER`)*.

2. **`Role_Permissions` Tab (New):**
   - Headers: `Role`, `Allowed Actions`, `Updated By`, `Updated At`
   - Seeded by `initializeDatabase()` with default capability arrays for `OWNER`, `SUPPORT_ENGINEER`, `VIEWER`, and `GUEST`.
   - Editable **only by `ADMIN`** so any role's capabilities can be customized dynamically.

3. **`Notifications` Tab (New):**
   - Headers: `Notification ID`, `Type`, `Record ID`, `File No.`, `From User`, `To User`, `Reason`, `Target Role`, `Read By`, `Created At`
   - Used when a `SUPPORT_ENGINEER` reassigns a file to a colleague (targets `OWNER`).

---

## Phase 2: Backend RBAC, Reassignment & Endpoint Guards (`backend/*.gs`)

### 2.1 Capability Keys & Resolution (`Auth.gs`)
Resolve effective permissions on every `doPost` inside `requireAuth(body)`:
- `Effective Actions = Role_Permissions[user.role] ∪ user.customActions` (`ADMIN` always has all capabilities).
- Add **`BOOTSTRAP_ADMIN_EMAIL`** Script Property fallback so that if `Employees` is empty or the sole `ADMIN` is deactivated, that email retains `ADMIN` access.
- Helper functions in `Auth.gs`:
  - `hasAction(user, actionKey)`
  - `requireAction(user, actionKey)` (throws `403 Forbidden` message if missing)
  - `isOwnRecord(user, record)` → `record.supportedBy === user.name || record.assignedTo === user.name`

### 2.2 Capability Matrix
| Capability Key | `ADMIN` | `OWNER` *(Default)* | `SUPPORT_ENGINEER` *(Default)* | `VIEWER` *(Default)* | `GUEST` *(Default)* |
| --- | :---: | :---: | :---: | :---: | :---: |
| `VIEW_OVERALL_DASHBOARD` | ✅ | ✅ | ❌ | ✅ | ⚙️ |
| `VIEW_ENGINEER_DASHBOARD` | ✅ | ✅ | ✅ | ❌ | ⚙️ |
| `VIEW_TEAM_PERFORMANCE` | ✅ | ✅ | ❌ | ❌ | ⚙️ |
| `VIEW_SOURCE_DATA` | ✅ | ✅ | ❌ | ❌ | ⚙️ |
| `EXPORT_DATA` | ✅ | ✅ | ❌ | ❌ | ⚙️ |
| `VIEW_OWN_TICKETS` | ✅ | ✅ | ✅ | ❌ | ⚙️ |
| `VIEW_ALL_TICKETS_READONLY` | ✅ | ✅ | ✅ | ❌ | ⚙️ |
| `CREATE_TICKET` | ✅ | ✅ | ✅ | ❌ | ⚙️ |
| `UPDATE_OWN_TICKET` | ✅ | ✅ | ✅ | ❌ | ⚙️ |
| `UPDATE_ANY_TICKET` | ✅ | ✅ | ❌ | ❌ | ❌ |
| `REASSIGN_OWN_TICKET` | ✅ | ✅ | ✅ | ❌ | ⚙️ |
| `MANAGE_ENGINEERS` | ✅ | ✅ | ❌ | ❌ | ❌ |
| `CONFIGURE_GUEST_ACCESS` | ✅ | ✅ | ❌ | ❌ | ❌ |
| `MANAGE_ALL_USERS_RBAC` | ✅ | ❌ | ❌ | ❌ | ❌ |

*(All non-Admin roles are configurable by `ADMIN` via `Role_Permissions` and `Custom Actions`.)*

### 2.3 Backend File Changes
1. **`Auth.gs`:** Implement `getRolePermissionsMap_()`, `resolveUserActions_()`, `hasAction()`, `requireAction()`, `isOwnRecord()`, and `BOOTSTRAP_ADMIN_EMAIL` check. Return `actions` and `allowedPermits` inside `verifySession`.
2. **`Employees.gs`:**
   - Update `handleSaveEmployee(user, payload)` with **Privilege Escalation Guard**:
     - If `user.role === 'OWNER'`, allow creating/updating/deactivating **only** `SUPPORT_ENGINEER`, `VIEWER`, or `GUEST`, and block granting admin-only actions (`MANAGE_ALL_USERS_RBAC`, `MANAGE_ENGINEERS`).
     - Only `ADMIN` (`MANAGE_ALL_USERS_RBAC`) can create/modify `ADMIN` or `OWNER` accounts.
   - Add `handleGetRolePermissions(user)` and `handleSaveRolePermissions(user, payload)` (`ADMIN` only, cached in `CacheService`).
3. **`Records.gs`:**
   - `handleCreateRecord`: enforce `requireAction(user, 'CREATE_TICKET')`.
   - `handleUpdateRecord`: enforce `UPDATE_ANY_TICKET` or (`UPDATE_OWN_TICKET` + `isOwnRecord(user, existing)`).
   - Add **`handleReassignTicket(user, payload)`**:
     - Enforce `REASSIGN_OWN_TICKET` + `isOwnRecord(user, existing)` (unless `UPDATE_ANY_TICKET`).
     - Validate `toUser` and `reason` (`reason.trim().length >= 5`).
     - Update `Assigned To = toUser`, append `REASSIGN` to `Audit_Log`, append alert to `Notifications` (`Target Role: OWNER`), and invalidate records cache.
4. **`Analytics.gs`:**
   - `handleGetDashboardSummary` & `handleGetChartData`: require `VIEW_OVERALL_DASHBOARD`.
   - `handleGetEmployeeAnalytics`: require `VIEW_TEAM_PERFORMANCE`.
   - `handleExportReport`: require `EXPORT_DATA`.
   - Add **`handleGetEngineerDashboard(user, payload)`** (`VIEW_ENGINEER_DASHBOARD`):
     - Returns full details **only** for the engineer's own tickets (`supportedBy` / `assignedTo`).
     - Returns team-wide ticket counts (`total`, `today`, `pending`, `resolved`) and **sanitized colleague workload summary** (`{ employeeName, totalHandled, resolved, pending, inProgress }`) without exposing raw `Remarks` or bulk Source Data.
5. **`Notifications.gs` (New `.gs` file) & `Code.gs`:**
   - Add `getNotifications` and `markNotificationRead` actions (for `OWNER` / `ADMIN`).
   - Register new actions in `Code.gs` `doPost` switch (`reassignTicket`, `getEngineerDashboard`, `getRolePermissions`, `saveRolePermissions`, `getNotifications`, `markNotificationRead`).

### 2.4 Technical Edge-Case Safeguards
- **8-Hour Session Token Exchange (`Auth.gs` & `api.js`):** On `verifySession`, verify the Google ID token (`aud === GOOGLE_CLIENT_ID`, `email_verified === 'true'`) once and issue a signed/random Apps Script `sessionToken` stored in `CacheService` (6–8h TTL) to avoid 60-minute ID token expiry mid-shift and skip `tokeninfo` latency on subsequent requests.
- **`LockService` on All Mutations:** Wrap `handleCreateRecord`, `handleUpdateRecord`, `handleReassignTicket`, `handleSaveEmployee`, and `handleSaveRolePermissions` in `LockService.getScriptLock().waitLock(10000)` with `try/finally`.
- **Strict `OWNER` Escalation & Permit Validation:** Block `OWNER` from granting `MANAGE_ALL_USERS_RBAC`, `MANAGE_ENGINEERS`, `UPDATE_ANY_TICKET`, or `CONFIGURE_GUEST_ACCESS`, and validate `Allowed Permits` strictly against `['ALL', 'BP', 'LP', 'OC']`.
- **Dynamic Header Mapping & Cache Invalidation:** Always resolve `Employees` / `Role_Permissions` columns via `buildHeaderMap()` (never hardcoded indices) and immediately clear `ROLE_PERMISSIONS` + `EMPLOYEES_LIST` cache keys on save.
- **CORS-Safe Transport (`api.js`):** Keep `Content-Type: text/plain;charset=utf-8` on all `doPost` calls to avoid Apps Script CORS preflight failures.

---

## Phase 3: React Frontend Integration (`frontend/src/`)

1. **`services/api.js` & `services/mockBackend.js`:**
   - Add API methods: `reassignTicket`, `getEngineerDashboard`, `getRolePermissions`, `saveRolePermissions`, `getNotifications`, `markNotificationRead`.
   - Mirror the new RBAC capabilities and endpoints in `mockBackend.js` so local preview mode stays in sync.
2. **`context/AuthContext.jsx`:**
   - Expose `hasAction(key)` helper from `user.actions` returned by `verifySession`.
3. **`components/common/AppLayout.jsx` & `App.jsx`:**
   - Dynamically render navbar tabs based on `hasAction()`:
     - **Overview** (`/dashboard`) → `VIEW_OVERALL_DASHBOARD`
     - **My Workbench** (`/workbench`) → `VIEW_ENGINEER_DASHBOARD`
     - **Data Management** (`/entry`) → `CREATE_TICKET` or `UPDATE_OWN_TICKET` or `UPDATE_ANY_TICKET`
     - **Source Data** (`/data`) → `VIEW_SOURCE_DATA`
     - **Access & Users** (`/management`) → `MANAGE_ENGINEERS` or `CONFIGURE_GUEST_ACCESS` or `MANAGE_ALL_USERS_RBAC`
   - Add a **Notification Bell** in the navbar for `OWNER` / `ADMIN` showing unread reassignment alerts (`From → To`, `File No.`, `Reason`).
   - Add `ProtectedRoute` `requiredAction` prop so unauthorized direct URL visits redirect safely.
4. **Pages:**
   - **`EngineerWorkbench.jsx` (or updated `TeamDashboard.jsx`):** Dedicated `SUPPORT_ENGINEER` dashboard with:
     - Personal KPI cards & active/resolved tickets with **Update** and **Reassign (with mandatory reason)** modal.
     - Team-wide ticket counts + read-only colleague workload summary table.
   - **`UpdateTicket.jsx`:** Show **Update** & **Reassign** on own tickets; show **Read-Only** badge on colleagues' tickets when user lacks `UPDATE_ANY_TICKET`.
   - **`EmployeeManagement.jsx`:** Upgrade into a 2-tab **Users & RBAC Console**:
     - **Users Tab:** Add/edit/deactivate users (`OWNER` restricted to `SUPPORT_ENGINEER` / `VIEWER` / `GUEST` + `GUEST` `Custom Actions`; `ADMIN` unrestricted).
     - **Role Permissions Matrix Tab (`ADMIN` only):** Toggle capabilities for `OWNER`, `SUPPORT_ENGINEER`, `VIEWER`, and `GUEST`.
   - **`DataSheetView.jsx`:** Hide Download button unless `hasAction('EXPORT_DATA')`.

---

## Phase 4: Google Apps Script & OAuth Deployment Checklist

1. **Google Cloud Console (OAuth 2.0 Client ID):**
   - Go to **APIs & Services → Credentials → OAuth 2.0 Client IDs** (Web application).
   - Under **Authorized JavaScript origins**, add:
     - `http://localhost:5173` (local dev)
     - Your production frontend URL (e.g., `https://your-app.vercel.app`) and/or ngrok URL if testing externally.
   - Copy the **Client ID** (`...apps.googleusercontent.com`).
2. **Google Apps Script Setup (`script.google.com`):**
   - Open your Apps Script project and copy/update all `.gs` files from `backend/` (including `Notifications.gs`).
   - Go to **Project Settings → Script Properties** and set:
     - `SCRUTINY_SPREADSHEET_ID` = `<your Google Sheet ID>`
     - `GOOGLE_CLIENT_ID` = `<your OAuth Web Client ID>`
     - `BOOTSTRAP_ADMIN_EMAIL` = `<your primary Admin Google email>`
   - In the Apps Script editor, select **`setupSystemWithFirstAdmin`** and click **Run** (authorizes the script, adds missing RBAC columns to `Employees`, creates `Role_Permissions` and `Notifications` tabs, and registers you as `ADMIN`).
3. **Deploy Apps Script Web App:**
   - Click **Deploy → New deployment** (or **Manage deployments → Edit → New version**).
   - Type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone** *(authentication & RBAC are enforced server-side on every `doPost` via verified Google ID tokens)*.
   - Copy the deployed **Web app URL** (`https://script.google.com/macros/s/.../exec`).
4. **Connect React Frontend (`frontend/.env`):**
   - Create/update `frontend/.env`:
     ```env
     VITE_APPS_SCRIPT_URL=https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec
     VITE_GOOGLE_CLIENT_ID=YOUR_CLIENT_ID.apps.googleusercontent.com
     ```
   - Build (`npm run build`) or run (`npm run dev`), sign in with Google on `/login`, and verify role-based views, reassignment notifications, and `Role_Permissions` configuration.
