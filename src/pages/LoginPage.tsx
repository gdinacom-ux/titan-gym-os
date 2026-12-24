import { InstallAppButton } from '../components/InstallAppButton';
import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Lock, Mail } from 'lucide-react';
import { applyTenantTheme, useTitanStore } from '../store/useTitanStore';
import type { Tenant, User } from '../types/titan';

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

  useEffect(() => {
    void fetchPublicTenants();
  }, [fetchPublicTenants]);

  const activeBrand = selectedSlug
    ? publicTenants.find((t) => t.slug === selectedSlug) || publicTenants[0]
    : undefined;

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
      const trimmedSlug = slugOverride?.trim() || '';
      const payload: { email: string; password: string; tenantSlug?: string } = {
        email: loginEmail.trim(),
        password: loginPass,
      };
      if (trimmedSlug) {
        payload.tenantSlug = trimmedSlug;
      }

      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || 'No se pudo iniciar sesión.');
      }
      setSession(data);
      navigate(data.redirectTo || homeRouteForRole(data.user.role));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error de autenticación');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const isGlobalAccount =
      selectedSlug === '' || email.trim().toLowerCase().endsWith('@titangym.io');
    void submitLogin(email, password, isGlobalAccount ? undefined : selectedSlug || undefined);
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
        {import.meta.env.VITE_ALLOW_PUBLIC_ONBOARDING === 'true' && (
          <Link to="/onboarding" className="text-xs font-medium text-amber-400 hover:text-amber-300">
          Registrar nuevo gimnasio
        </Link>
        )}
      </div>

      <div className="max-w-lg w-full mx-auto my-8">
        <div
          className="rounded-2xl border border-white/10 p-6 sm:p-8 space-y-6"
          style={{ backgroundColor: 'var(--titan-surface)' }}
        >
          <div className="flex items-center gap-4">
            <img
              src={activeBrand?.logoUrl || '/icons/icon-192x192.png'}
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
              <option value="" className="bg-zinc-900">
                Plataforma Global (Super Admin)
              </option>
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
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="usuario@tugimnasio.com"
                  className="w-full min-h-[48px] rounded-xl border border-white/10 bg-black/40 pl-10 pr-3.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-pass" className="block text-xs font-medium text-zinc-300">
                Contraseña
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-pass"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="�?��?��?��?��?��?��?��?��?��?�"
                  className="w-full min-h-[48px] rounded-xl border border-white/10 bg-black/40 pl-10 pr-3.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                />
              </div>
              <p className="text-[11px] text-zinc-500">
                ¿Problemas para ingresar? Solicita un restablecimiento de contraseña al administrador de tu gimnasio.
              </p>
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

            <div className="pt-1 text-center text-xs text-zinc-400">
              ¿Eres atleta nuevo?{' '}
              <Link
                to={selectedSlug ? `/register/${selectedSlug}` : '/register'}
                className="font-medium text-amber-400 hover:text-amber-300"
              >
                Crea tu cuenta aquí
              </Link>
            </div>
          </form>
          <div className="mt-3"><InstallAppButton /></div>
        </div>
      </div>

      <div className="text-center text-xs text-zinc-600">
        Protección contra fuerza bruta activa · Bloqueo tras 5 intentos fallidos
      </div>
    </div>
  );
};

