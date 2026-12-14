import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { ProtectedRoute, getDefaultRoute } from './components/common/ProtectedRoute';
import { AppLayout } from './components/common/AppLayout';
import { LoginPage } from './pages/LoginPage';
import { UnifiedDashboard } from './pages/shared/UnifiedDashboard';
import { EntryBoard } from './pages/shared/EntryBoard';
import { DataSheetView } from './pages/shared/DataSheetView';
import { NewSupportEntry } from './pages/team/NewSupportEntry';
import { UpdateTicket } from './pages/team/UpdateTicket';
import { MyTickets } from './pages/team/MyTickets';
import { EngineerWorkbench } from './pages/team/EngineerWorkbench';
import { TicketAnalytics } from './pages/admin/TicketAnalytics';
import { EmployeePerformance } from './pages/admin/EmployeePerformance';
import { SLAMonitoring } from './pages/admin/SLAMonitoring';
import { PendingTickets } from './pages/admin/PendingTickets';
import { TicketExplorer } from './pages/admin/TicketExplorer';
import { ReportsExport } from './pages/admin/ReportsExport';
import { EmployeeManagement } from './pages/admin/EmployeeManagement';
import { TicketDetails } from './pages/shared/TicketDetails';

function RootRedirect() {
  const { user, loading, hasAction } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={getDefaultRoute(hasAction)} replace />;
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <HashRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<RootRedirect />} />

            <Route
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              {/* Capability-Guarded Workspace Routes */}
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute requiredAction="VIEW_OVERALL_DASHBOARD">
                    <UnifiedDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/workbench"
                element={
                  <ProtectedRoute requiredAction="VIEW_ENGINEER_DASHBOARD">
                    <EngineerWorkbench />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/entry"
                element={
                  <ProtectedRoute anyOf={['CREATE_TICKET', 'UPDATE_OWN_TICKET', 'UPDATE_ANY_TICKET']}>
                    <EntryBoard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/data"
                element={
                  <ProtectedRoute requiredAction="VIEW_SOURCE_DATA">
                    <DataSheetView />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/new"
                element={
                  <ProtectedRoute requiredAction="CREATE_TICKET">
                    <NewSupportEntry />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/update"
                element={
                  <ProtectedRoute anyOf={['UPDATE_OWN_TICKET', 'UPDATE_ANY_TICKET']}>
                    <UpdateTicket />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/my-tickets"
                element={
                  <ProtectedRoute anyOf={['VIEW_OWN_TICKETS', 'VIEW_ENGINEER_DASHBOARD']}>
                    <MyTickets />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/explorer"
                element={
                  <ProtectedRoute anyOf={['VIEW_SOURCE_DATA', 'VIEW_ALL_TICKETS_READONLY']}>
                    <TicketExplorer />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/analytics"
                element={
                  <ProtectedRoute requiredAction="VIEW_OVERALL_DASHBOARD">
                    <TicketAnalytics />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/employees"
                element={
                  <ProtectedRoute requiredAction="VIEW_TEAM_PERFORMANCE">
                    <EmployeePerformance />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/sla"
                element={
                  <ProtectedRoute requiredAction="VIEW_OVERALL_DASHBOARD">
                    <SLAMonitoring />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/pending"
                element={
                  <ProtectedRoute requiredAction="VIEW_OVERALL_DASHBOARD">
                    <PendingTickets />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/reports"
                element={
                  <ProtectedRoute requiredAction="EXPORT_DATA">
                    <ReportsExport />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/tickets/:recordId"
                element={
                  <ProtectedRoute anyOf={['VIEW_OWN_TICKETS', 'VIEW_ALL_TICKETS_READONLY', 'VIEW_SOURCE_DATA', 'VIEW_OVERALL_DASHBOARD']}>
                    <TicketDetails />
                  </ProtectedRoute>
                }
              />

              {/* Users & RBAC Management */}
              <Route
                path="/management"
                element={
                  <ProtectedRoute anyOf={['MANAGE_ENGINEERS', 'CONFIGURE_GUEST_ACCESS', 'MANAGE_ALL_USERS_RBAC']}>
                    <EmployeeManagement />
                  </ProtectedRoute>
                }
              />

              {/* Backwards-compatible redirects */}
              <Route path="/team/*" element={<RootRedirect />} />
              <Route path="/admin/*" element={<RootRedirect />} />
            </Route>

            <Route path="*" element={<RootRedirect />} />
          </Routes>
        </HashRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
