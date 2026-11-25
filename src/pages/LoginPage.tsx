import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { signInWithPopup } from 'firebase/auth';
import { AlertCircle, ArrowLeft, KeyRound, Lock, Mail } from 'lucide-react';
import { PasswordRequirements } from '../components/PasswordRequirements';
import { auth, googleAuthProvider } from '../lib/firebase';
import { validateStrongPassword } from '../lib/passwordPolicy';
import { applyTenantTheme, useTitanStore } from '../store/useTitanStore';
import type { Tenant, User } from '../types/titan';

const DEMO_ACCOUNTS = [
  { label: 'Gym Admin', gym: 'The Bullet Fit', email: 'admin@thebulletfit.com', pass: 'Admin123!' },
  { label: 'Trainer / Coach', gym: 'The Bullet Fit', email: 'coach@thebulletfit.com', pass: 'Coach123!' },
  { label: 'Atleta (PWA)', gym: 'The Bullet Fit', email: 'atleta@thebulletfit.com', pass: 'Atleta123!' },
  { label: 'Recepción / Staff', gym: 'The Bullet Fit', email: 'recepcion@thebulletfit.com', pass: 'Staff123!' },
  { label: 'Super Admin', gym: 'Plataforma Global', email: 'superadmin@titangym.io', pass: 'TitanSuper123!' },
];

function homeRouteForRole(role: User['role']): string {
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

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const publicTenants = useTitanStore((s) => s.publicTenants);
  const fetchPublicTenants = useTitanStore((s) => s.fetchPublicTenants);
  const setSession = useTitanStore((s) => s.setSession);

  const [selectedSlug, setSelectedSlug] = useState('the-bullet-fit');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Forgot password modal state
  const [showRecovery, setShowRecovery] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [recoveryMessage, setRecoveryMessage] = useState('');

  useEffect(() => {
    void fetchPublicTenants();
  }, [fetchPublicTenants]);

  const activeBrand = publicTenants.find((t) => t.slug === selectedSlug) || publicTenants[0];

  useEffect(() => {
    if (activeBrand) {
      applyTenantTheme({
        ...(activeBrand as unknown as Tenant),
        palette: activeBrand.palette,
        typography: activeBrand.typography,
      });
    }
  }, [activeBrand]);

  const submitLogin = async (loginEmail: string, loginPass: string, slugOverride?: string) => {
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: loginEmail,
          password: loginPass,
          tenantSlug: slugOverride,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo iniciar sesión.');
      }
      setSession(data);
      navigate(homeRouteForRole(data.user.role));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error de autenticación');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitLogin(email, password, email.includes('titangym.io') ? undefined : selectedSlug);
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setSubmitting(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const res = await fetch('/api/auth/google-bridge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: cred.user.email,
          name: cred.user.displayName || 'Atleta Google',
          tenantSlug: selectedSlug,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error vinculando cuenta Google');
      setSession(data);
      navigate(homeRouteForRole(data.user.role));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar el inicio con Google');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryMessage('');
    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: recoveryEmail }),
    });
    const data = await res.json();
    if (data.demoResetToken) {
      setResetToken(data.demoResetToken);
    }
    setRecoveryMessage(data.message || 'Token enviado.');
  };

  const handleApplyNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryMessage('');
    const pwError = validateStrongPassword(newPassword);
    if (pwError) {
      setRecoveryMessage(pwError);
      return;
    }
    const res = await fetch('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: resetToken, newPassword }),
    });
    const data = await res.json();
    if (!res.ok) {
      setRecoveryMessage(data.error || 'No se pudo restablecer la contraseña.');
      return;
    }
    setRecoveryMessage('Contraseña actualizada. Ya puedes iniciar sesión.');
    setTimeout(() => setShowRecovery(false), 1200);
  };

  return (
    <div
      className="min-h-screen flex flex-col justify-between p-4 sm:p-8"
      style={{ backgroundColor: 'var(--titan-bg)' }}
    >
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver a TITAN GYM OS</span>
        </Link>
        <Link to="/onboarding" className="text-xs font-medium text-amber-400 hover:text-amber-300">
          Registrar nuevo gimnasio
        </Link>
      </div>

      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 my-8 items-start">
        {/* Login Card */}
        <div
          className="lg:col-span-7 rounded-2xl border border-white/10 p-6 sm:p-8 space-y-6"
          style={{ backgroundColor: 'var(--titan-surface)' }}
        >
          <div className="flex items-center gap-4">
            <img
              src={activeBrand?.logoUrl || '/icon.svg'}
              alt={activeBrand?.brandName || 'TITAN GYM OS'}
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-xl object-cover border border-white/10 bg-black/40"
            />
            <div>
              <h1 className="font-display text-2xl font-bold text-white">
                {activeBrand?.brandName || 'TITAN GYM OS'}
              </h1>
              <p className="text-xs text-zinc-400">
                Acceso multi-marca · Aislamiento estricto por gimnasio
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="tenant-select" className="block text-xs font-medium text-zinc-300">
              Gimnasio (Tenant)
            </label>
            <select
              id="tenant-select"
              value={selectedSlug}
              onChange={(e) => setSelectedSlug(e.target.value)}
              className="w-full min-h-[48px] rounded-xl border border-white/10 bg-black/40 px-3.5 text-sm text-white focus:outline-none focus:border-white/30"
            >
              {publicTenants.map((t) => (
                <option key={t.id} value={t.slug} className="bg-zinc-900">
                  {t.brandName} ({t.slug})
                </option>
              ))}
            </select>
          </div>

          <form onSubmit={handleFormSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="login-email" className="block text-xs font-medium text-zinc-300">
                Correo electrónico
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="atleta@thebulletfit.com"
                  className="w-full min-h-[48px] rounded-xl border border-white/10 bg-black/40 pl-10 pr-3.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="login-pass" className="block text-xs font-medium text-zinc-300">
                  Contraseña
                </label>
                <button
                  type="button"
                  onClick={() => setShowRecovery(true)}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Olvidé mi contraseña
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-pass"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••"
                  className="w-full min-h-[48px] rounded-xl border border-white/10 bg-black/40 pl-10 pr-3.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-3 flex items-start gap-2.5 text-xs text-rose-200">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl font-semibold text-sm text-zinc-950 transition-opacity disabled:opacity-50"
              style={{ backgroundColor: 'var(--titan-primary)' }}
            >
              {submitting ? 'Verificando credenciales...' : 'Ingresar al gimnasio'}
            </button>
          </form>

          <div className="pt-2 border-t border-white/10">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleGoogleSignIn()}
              className="w-full min-h-[48px] rounded-xl border border-white/15 bg-white/5 text-sm font-medium text-white hover:bg-white/10 transition-colors"
            >
              Continuar con Google (Firebase Auth)
            </button>
          </div>
        </div>

        {/* Demo Quick Access Panel */}
        <div
          className="lg:col-span-5 rounded-2xl border border-white/10 p-6 space-y-4"
          style={{ backgroundColor: 'var(--titan-surface)' }}
        >
          <div className="space-y-1">
            <h2 className="text-base font-bold text-white">Cuentas semilla (Entorno Demo)</h2>
            <p className="text-xs text-zinc-400">
              Selecciona un rol para probar el aislamiento multi-tenant, el rate limiting y las vistas por perfil.
            </p>
          </div>

          <div className="space-y-2.5">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                disabled={submitting}
                onClick={() => {
                  setEmail(acc.email);
                  setPassword(acc.pass);
                  if (acc.email.includes('thebulletfit')) setSelectedSlug('the-bullet-fit');
                  void submitLogin(acc.email, acc.pass, acc.email.includes('titangym.io') ? undefined : 'the-bullet-fit');
                }}
                className="w-full text-left rounded-xl border border-white/10 bg-black/30 hover:bg-white/5 p-3.5 transition-colors space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-white">{acc.label}</span>
                  <span className="text-[11px] text-zinc-400">{acc.gym}</span>
                </div>
                <p className="font-mono-tabular text-xs text-zinc-400">
                  {acc.email} · {acc.pass}
                </p>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Password Recovery Modal */}
      {showRecovery && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#12141A] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-amber-400" />
                <h3 className="text-base font-bold text-white">Recuperar contraseña</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRecovery(false)}
                className="text-xs text-zinc-400 hover:text-white"
              >
                Cerrar
              </button>
            </div>

            <form onSubmit={handleRequestToken} className="space-y-3">
              <input
                type="email"
                required
                value={recoveryEmail}
                onChange={(e) => setRecoveryEmail(e.target.value)}
                placeholder="Tu correo registrado"
                className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
              />
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-white/10 text-xs font-semibold text-white hover:bg-white/15"
              >
                Solicitar token de un solo uso
              </button>
            </form>

            {resetToken && (
              <form onSubmit={handleApplyNewPassword} className="space-y-3 pt-3 border-t border-white/10">
                <p className="text-[11px] font-mono-tabular text-amber-300 break-all">
                  Token de verificación: {resetToken}
                </p>
                <input
                  type="password"
                  required
                  minLength={10}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Nueva contraseña segura (10+ chars, Aa1!)"
                  className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                />
                <PasswordRequirements password={newPassword} />
                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-xl bg-amber-500 text-xs font-semibold text-zinc-950"
                >
                  Confirmar nueva contraseña
                </button>
              </form>
            )}

            {recoveryMessage && <p className="text-xs text-zinc-300">{recoveryMessage}</p>}
          </div>
        </div>
      )}

      <div className="text-center text-xs text-zinc-600">
        Protección contra fuerza bruta activa · Bloqueo tras 5 intentos fallidos
      </div>
    </div>
  );
};
