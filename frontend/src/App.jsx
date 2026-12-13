import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { ProtectedRoute } from './components/common/ProtectedRoute';
import { AppLayout } from './components/common/AppLayout';
import { LoginPage } from './pages/LoginPage';
import { UnifiedDashboard } from './pages/shared/UnifiedDashboard';
import { EntryBoard } from './pages/shared/EntryBoard';
import { DataSheetView } from './pages/shared/DataSheetView';
import { NewSupportEntry } from './pages/team/NewSupportEntry';
import { UpdateTicket } from './pages/team/UpdateTicket';
import { MyTickets } from './pages/team/MyTickets';
import { TicketAnalytics } from './pages/admin/TicketAnalytics';
import { EmployeePerformance } from './pages/admin/EmployeePerformance';
import { SLAMonitoring } from './pages/admin/SLAMonitoring';
import { PendingTickets } from './pages/admin/PendingTickets';
import { TicketExplorer } from './pages/admin/TicketExplorer';
import { ReportsExport } from './pages/admin/ReportsExport';
import { EmployeeManagement } from './pages/admin/EmployeeManagement';
import { TicketDetails } from './pages/shared/TicketDetails';

function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to="/dashboard" replace />;
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<RootRedirect />} />

            <Route
              element={
                <ProtectedRoute allowedRoles={['TEAM', 'ADMIN']}>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              {/* Unified Workspace Routes */}
              <Route path="/dashboard" element={<UnifiedDashboard />} />
              <Route path="/entry" element={<EntryBoard />} />
              <Route path="/data" element={<DataSheetView />} />
              <Route path="/new" element={<NewSupportEntry />} />
              <Route path="/update" element={<UpdateTicket />} />
              <Route path="/my-tickets" element={<MyTickets />} />
              <Route path="/explorer" element={<TicketExplorer />} />
              <Route path="/analytics" element={<TicketAnalytics />} />
              <Route path="/employees" element={<EmployeePerformance />} />
              <Route path="/sla" element={<SLAMonitoring />} />
              <Route path="/pending" element={<PendingTickets />} />
              <Route path="/reports" element={<ReportsExport />} />
              <Route path="/tickets/:recordId" element={<TicketDetails />} />

              {/* Admin-only Configuration */}
              <Route
                path="/management"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN']}>
                    <EmployeeManagement />
                  </ProtectedRoute>
                }
              />

              {/* Backwards-compatible redirects */}
              <Route path="/team/*" element={<Navigate to="/dashboard" replace />} />
              <Route path="/admin/*" element={<Navigate to="/dashboard" replace />} />
            </Route>

            <Route path="*" element={<RootRedirect />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
