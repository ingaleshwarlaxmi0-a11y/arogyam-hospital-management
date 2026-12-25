import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AuthPage } from './pages/AuthPage';
import { AdminDashboard } from './pages/dashboards/AdminDashboard';
import { DoctorDashboard } from './pages/dashboards/DoctorDashboard';
import { PatientDashboard } from './pages/dashboards/PatientDashboard';
import { PharmacistDashboard } from './pages/dashboards/PharmacistDashboard';
import { ReceptionistDashboard } from './pages/dashboards/ReceptionistDashboard';
import { RoleSelectionPage } from './pages/RoleSelectionPage';
import { SplashPage } from './pages/SplashPage';
import type { UserRole } from './types';

function ProtectedRoute({ allowedRole, children }: { allowedRole: UserRole; children: React.ReactElement }) {
  const { user, token } = useAuth();
  if (!user || !token) {
    return <Navigate to={`/auth/${allowedRole}`} replace />;
  }
  if (user.role !== allowedRole) {
    return <Navigate to={`/dashboard/${user.role}`} replace />;
  }
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<SplashPage />} />
          <Route path="/roles" element={<RoleSelectionPage />} />
          <Route path="/auth/:role" element={<AuthPage />} />
          <Route
            path="/dashboard/patient"
            element={
              <ProtectedRoute allowedRole="patient">
                <PatientDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/doctor"
            element={
              <ProtectedRoute allowedRole="doctor">
                <DoctorDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/pharmacist"
            element={
              <ProtectedRoute allowedRole="pharmacist">
                <PharmacistDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/receptionist"
            element={
              <ProtectedRoute allowedRole="receptionist">
                <ReceptionistDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/admin"
            element={
              <ProtectedRoute allowedRole="admin">
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/roles" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
