import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { LoadingState } from './components/ui/Feedback';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AdminAppointmentsPage } from './pages/AdminAppointmentsPage';
import { AdminAuditLogsPage } from './pages/AdminAuditLogsPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AdminDoctorsPage } from './pages/AdminDoctorsPage';
import { AdminExportsPage } from './pages/AdminExportsPage';
import { AdminNotificationsPage } from './pages/AdminNotificationsPage';
import { AdminPatientAnalyticsPage } from './pages/AdminPatientAnalyticsPage';
import { AdminPatientsPage } from './pages/AdminPatientsPage';
import { AdminPaymentsPage } from './pages/AdminPaymentsPage';
import { AdminRevenuePage } from './pages/AdminRevenuePage';
import { AdminRolesPage } from './pages/AdminRolesPage';
import { AdminSchedulesPage } from './pages/AdminSchedulesPage';
import { AdminSettingsPage } from './pages/AdminSettingsPage';
import { AdminStaffPage } from './pages/AdminStaffPage';
import { AdminTreatmentsPage } from './pages/AdminTreatmentsPage';
import { BookAppointmentPage } from './pages/BookAppointmentPage';
import { DoctorConsolePage } from './pages/DoctorConsolePage';
import { DoctorsPage } from './pages/DoctorsPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { MyAppointmentsPage } from './pages/MyAppointmentsPage';
import { ProfilePage } from './pages/ProfilePage';
import { ReceptionDashboardPage } from './pages/ReceptionDashboardPage';
import { RegisterPage } from './pages/RegisterPage';
import type { RoleName } from './types';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 10000,
    },
  },
});

function ProtectedRoute({
  allowedRoles,
  requiredModule,
  children,
}: {
  allowedRoles?: RoleName[];
  requiredModule?: string;
  children: React.ReactNode;
}) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <LoadingState label="Verifying session..." />;
  if (!user) return <Navigate to="/login" replace />;
  const isAdmin = user.role === 'SUPER_ADMIN' || user.role === 'CLINIC_ADMIN';
  if (requiredModule && !isAdmin) {
    if (!user.permissions?.[requiredModule]?.view) {
      return <Navigate to="/" replace />;
    }
    return <>{children}</>;
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <AppShell>
            <Routes>
              {/* Public & Patient Routes */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/doctors" element={<DoctorsPage />} />
              <Route path="/book" element={<BookAppointmentPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />

              <Route
                path="/my-appointments"
                element={
                  <ProtectedRoute allowedRoles={['PATIENT']}>
                    <MyAppointmentsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/profile"
                element={
                  <ProtectedRoute allowedRoles={['PATIENT']}>
                    <ProfilePage />
                  </ProtectedRoute>
                }
              />

              {/* Receptionist */}
              <Route
                path="/reception"
                element={
                  <ProtectedRoute
                    allowedRoles={['RECEPTIONIST', 'CLINIC_ADMIN', 'SUPER_ADMIN']}
                  >
                    <ReceptionDashboardPage />
                  </ProtectedRoute>
                }
              />

              {/* Doctor */}
              <Route
                path="/doctor"
                element={
                  <ProtectedRoute allowedRoles={['DOCTOR', 'CLINIC_ADMIN', 'SUPER_ADMIN']}>
                    <DoctorConsolePage />
                  </ProtectedRoute>
                }
              />

              {/* Clinic Admin & Permissioned Staff ERP Modules */}
              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowedRoles={['CLINIC_ADMIN', 'SUPER_ADMIN']} requiredModule="dashboard">
                    <AdminDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/doctors"
                element={
                  <ProtectedRoute allowedRoles={['CLINIC_ADMIN', 'SUPER_ADMIN']} requiredModule="doctors">
                    <AdminDoctorsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/staff"
                element={
                  <ProtectedRoute allowedRoles={['CLINIC_ADMIN', 'SUPER_ADMIN']} requiredModule="staff">
                    <AdminStaffPage mode="ALL" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/receptionists"
                element={
                  <ProtectedRoute allowedRoles={['CLINIC_ADMIN', 'SUPER_ADMIN']} requiredModule="receptionists">
                    <AdminStaffPage mode="RECEPTIONIST" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/patients"
                element={
                  <ProtectedRoute allowedRoles={['CLINIC_ADMIN', 'SUPER_ADMIN']} requiredModule="patients">
                    <AdminPatientsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/treatments"
                element={
                  <ProtectedRoute allowedRoles={['CLINIC_ADMIN', 'SUPER_ADMIN']} requiredModule="treatments">
                    <AdminTreatmentsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/schedules"
                element={
                  <ProtectedRoute allowedRoles={['CLINIC_ADMIN', 'SUPER_ADMIN']} requiredModule="schedules">
                    <AdminSchedulesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/appointments"
                element={
                  <ProtectedRoute allowedRoles={['CLINIC_ADMIN', 'SUPER_ADMIN']} requiredModule="appointments">
                    <AdminAppointmentsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/payments"
                element={
                  <ProtectedRoute allowedRoles={['CLINIC_ADMIN', 'SUPER_ADMIN']} requiredModule="payments">
                    <AdminPaymentsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/revenue"
                element={
                  <ProtectedRoute allowedRoles={['CLINIC_ADMIN', 'SUPER_ADMIN']} requiredModule="revenue">
                    <AdminRevenuePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/analytics"
                element={
                  <ProtectedRoute allowedRoles={['CLINIC_ADMIN', 'SUPER_ADMIN']} requiredModule="analytics">
                    <AdminPatientAnalyticsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/exports"
                element={
                  <ProtectedRoute allowedRoles={['CLINIC_ADMIN', 'SUPER_ADMIN']} requiredModule="exports">
                    <AdminExportsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/notifications"
                element={
                  <ProtectedRoute allowedRoles={['CLINIC_ADMIN', 'SUPER_ADMIN']} requiredModule="notifications">
                    <AdminNotificationsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/settings"
                element={
                  <ProtectedRoute allowedRoles={['CLINIC_ADMIN', 'SUPER_ADMIN']} requiredModule="settings">
                    <AdminSettingsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/roles"
                element={
                  <ProtectedRoute allowedRoles={['CLINIC_ADMIN', 'SUPER_ADMIN']} requiredModule="roles">
                    <AdminRolesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/audit-logs"
                element={
                  <ProtectedRoute allowedRoles={['CLINIC_ADMIN', 'SUPER_ADMIN']} requiredModule="audit_logs">
                    <AdminAuditLogsPage />
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </AppShell>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
