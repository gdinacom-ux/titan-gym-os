import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ForcePasswordChangeModal } from './components/ForcePasswordChangeModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { AthleteRegisterPage } from './pages/AthleteRegisterPage';
import { LegalPage } from './pages/LegalPage';
import { useTitanStore } from './store/useTitanStore';

const OnboardingPage = lazy(() =>
  import('./pages/OnboardingPage').then((m) => ({ default: m.OnboardingPage })),
);
const AthleteApp = lazy(() =>
  import('./pages/AthleteApp').then((m) => ({ default: m.AthleteApp })),
);
const TrainerDashboard = lazy(() =>
  import('./pages/TrainerDashboard').then((m) => ({ default: m.TrainerDashboard })),
);
const GymAdminDashboard = lazy(() =>
  import('./pages/GymAdminDashboard').then((m) => ({ default: m.GymAdminDashboard })),
);
const SuperAdminDashboard = lazy(() =>
  import('./pages/SuperAdminDashboard').then((m) => ({ default: m.SuperAdminDashboard })),
);

const RouteFallback: React.FC = () => (
  <div className="min-h-screen bg-[#0A0B0E] text-zinc-300 flex items-center justify-center text-sm font-mono">
    Cargando módulo...
  </div>
);

function normalizeRole(role?: string | null): string {
  if (!role) return '';
  const r = String(role).toLowerCase().trim().replace(/[\s-]/g, '_');
  if (r === 'admin') return 'gym_admin';
  return r;
}

export function defaultHomeForRole(role?: string | null): string {
  const r = normalizeRole(role);
  switch (r) {
    case 'super_admin':
      return '/super-admin';
    case 'gym_admin':
    case 'staff':
    case 'recepcion':
      return '/admin';
    case 'trainer':
    case 'coach':
      return '/trainer';
    case 'athlete':
    case 'atleta':
      return '/athlete';
    default:
      return '/login';
  }
}

const RoleRoute: React.FC<{ allowed: string[]; children: React.ReactNode }> = ({ allowed, children }) => {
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

  const currentRole = normalizeRole(user.role);
  const normalizedAllowed = allowed.map((r) => normalizeRole(r));

  // Super admin tiene acceso universal
  if (currentRole === 'super_admin') {
    return <>{children}</>;
  }

  if (!normalizedAllowed.includes(currentRole)) {
    console.warn(`[RoleRoute] Rol '${currentRole}' no autorizado para esta ruta. Permitidos:`, normalizedAllowed);
    const destination = defaultHomeForRole(currentRole);
    if (window.location.pathname.startsWith(destination)) {
      return <Navigate to="/login" replace />;
    }
    return <Navigate to={destination} replace />;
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
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/onboarding" element={<OnboardingPage />} />
            <Route path="/register" element={<AthleteRegisterPage />} />
            <Route path="/register/:slug" element={<AthleteRegisterPage />} />
            <Route path="/terminos" element={<LegalPage mode="terms" />} />
            <Route path="/privacidad" element={<LegalPage mode="privacy" />} />
            <Route path="/exoneracion" element={<LegalPage mode="waiver" />} />

            <Route
              path="/athlete/*"
              element={
                <RoleRoute allowed={['athlete', 'atleta']}>
                  <AthleteApp />
                </RoleRoute>
              }
            />
            <Route
              path="/trainer/*"
              element={
                <RoleRoute allowed={['trainer', 'coach', 'gym_admin', 'admin']}>
                  <TrainerDashboard />
                </RoleRoute>
              }
            />
            <Route
              path="/admin/*"
              element={
                <RoleRoute allowed={['gym_admin', 'admin', 'staff', 'recepcion']}>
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
        </Suspense>
        <OfflineIndicator />
        {user ? <ForcePasswordChangeModal /> : null}
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;