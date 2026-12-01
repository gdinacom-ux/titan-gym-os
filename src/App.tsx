import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ForcePasswordChangeModal } from './components/ForcePasswordChangeModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { AthleteApp } from './pages/AthleteApp';
import { GymAdminDashboard } from './pages/GymAdminDashboard';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { SuperAdminDashboard } from './pages/SuperAdminDashboard';
import { TrainerDashboard } from './pages/TrainerDashboard';
import { useTitanStore } from './store/useTitanStore';
import type { Role } from './types/titan';

function defaultHomeForRole(role: Role): string {
  switch (role) {
    case 'super_admin':
      return '/super-admin';
    case 'gym_admin':
    case 'staff':
      return '/admin';
    case 'trainer':
      return '/trainer';
    case 'athlete':
    default:
      return '/athlete';
  }
}

const RoleRoute: React.FC<{ allowed: Role[]; children: React.ReactNode }> = ({ allowed, children }) => {
  const user = useTitanStore((s) => s.user);
  const loadingSession = useTitanStore((s) => s.loadingSession);

  if (loadingSession) {
    return (
      <div className="min-h-screen bg-[#0A0B0E] text-zinc-300 flex items-center justify-center text-sm">
        Cargando entorno del gimnasio...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const userRole = (user.role || '').toLowerCase() as Role;
  const isAllowed = allowed.map((r) => r.toLowerCase()).includes(userRole);

  if (!isAllowed) {
    const target = defaultHomeForRole(userRole);
    // Evita bucle si target coincide con la ruta actual
    if (target === window.location.pathname) {
      return <Navigate to="/login" replace />;
    }
    return <Navigate to={target} replace />;
  }

  return <>{children}</>;
};

export function App() {
  const restoreSession = useTitanStore((s) => s.restoreSession);
  const user = useTitanStore((s) => s.user);

  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route
            path="/login"
            element={user ? <Navigate to={defaultHomeForRole(user.role)} replace /> : <LoginPage />}
          />
          <Route path="/onboarding" element={<OnboardingPage />} />

          <Route
            path="/athlete/*"
            element={
              <RoleRoute allowed={['athlete']}>
                <AthleteApp />
              </RoleRoute>
            }
          />
          <Route
            path="/trainer/*"
            element={
              <RoleRoute allowed={['trainer', 'gym_admin']}>
                <TrainerDashboard />
              </RoleRoute>
            }
          />
          <Route
            path="/admin/*"
            element={
              <RoleRoute allowed={['gym_admin', 'staff']}>
                <GymAdminDashboard />
              </RoleRoute>
            }
          />
          <Route
            path="/super-admin/*"
            element={
              <RoleRoute allowed={['super_admin']}>
                <SuperAdminDashboard />
              </RoleRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <OfflineIndicator />
        <ForcePasswordChangeModal />
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;
