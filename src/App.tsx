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

function defaultHomeForRole(role?: Role | string): string {
  const r = String(role || '').toLowerCase().trim();
  if (r === 'super_admin') return '/super-admin';
  if (r === 'gym_admin') return '/admin';
  if (r === 'trainer') return '/trainer';
  if (r === 'athlete') return '/athlete';
  return '/login'; // Si el rol es desconocido, nunca devolver /athlete por descarte
}

const RoleRoute: React.FC<{ allowed: Role[]; children: React.ReactNode }> = ({ allowed, children }) => {
  const user = useTitanStore((s) => s.user);
  const loadingSession = useTitanStore((s) => s.loadingSession);

  if (loadingSession) {
    return (
      <div className="min-h-screen bg-[#0A0B0E] text-zinc-300 flex items-center justify-center text-sm font-mono">
        Cargando entorno del gimnasio...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Normalizar a minúsculas
  const currentRole = String(user.role || '').toLowerCase().trim();
  const allowedRoles = allowed.map((r) => String(r).toLowerCase().trim());

  if (!allowedRoles.includes(currentRole)) {
    console.warn(`[RoleRoute] Rol '${currentRole}' no autorizado para esta ruta. Permitidos:`, allowedRoles);
    
    // Si la ruta por defecto coincide con la ubicación actual, mandarlo al login para no ciclar
    const destination = defaultHomeForRole(currentRole as Role);
    if (destination === window.location.pathname) {
      return <Navigate to="/login" replace />;
    }
    return <Navigate to={destination} replace />;
  }

  return <>{children}</>;
};

export function App() {
  const restoreSession = useTitanStore((s) => s.restoreSession);
  const user = useTitanStore((s) => s.user);
  const loadingSession = useTitanStore((s) => s.loadingSession);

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
            element={
              user && !loadingSession ? (
                <Navigate to={defaultHomeForRole(user.role)} replace />
              ) : (
                <LoginPage />
              )
            }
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
        {user ? <ForcePasswordChangeModal /> : null}
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;
