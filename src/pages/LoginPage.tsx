import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, Mail, ArrowLeft, AlertCircle } from 'lucide-react';
import { applyTenantTheme, useTitanStore } from '../store/useTitanStore';
import { Tenant, User } from '../types/titan';

const showDemoCredentials = import.meta.env.VITE_SHOW_DEMO_CREDENTIALS === 'true';
const DEMO_ACCOUNTS = [
  { label: 'Gym Admin', gym: 'The Bullet Fit', email: 'admin@thebulletfit.com', pass: 'Titan2026*' },
  { label: 'Trainer / Coach', gym: 'The Bullet Fit', email: 'coach@thebulletfit.com', pass: 'Titan2026*' },
  { label: 'Atleta (PWA)', gym: 'The Bullet Fit', email: 'atleta@thebulletfit.com', pass: 'Titan2026*' },
  { label: 'Recepción / Staff', gym: 'The Bullet Fit', email: 'recepcion@thebulletfit.com', pass: 'Titan2026*' },
  { label: 'Super Admin', gym: 'Plataforma Global', email: 'superadmin@titangym.io', pass: 'Titan2026*' },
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
  const setSession = useTitanStore((s) => s.setSession);
  const publicTenants = useTitanStore((s) => s.publicTenants);
  const fetchPublicTenants = useTitanStore((s) => s.fetchPublicTenants);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [selectedSlug, setSelectedSlug] = useState('the-bullet-fit');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void fetchPublicTenants();
  }, [fetchPublicTenants]);

  const activeBrand =
    publicTenants && publicTenants.length > 0
      ? publicTenants.find((t) => t.slug === selectedSlug) || publicTenants[0]
      : null;

  useEffect(() => {
    if (activeBrand && typeof applyTenantTheme === 'function') {
      try {
        applyTenantTheme(activeBrand as unknown as Tenant);
      } catch (e) {
        console.warn('No se pudo aplicar tema dinámico', e);
      }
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
          email: loginEmail.trim().toLowerCase(),
          password: loginPass,
          tenantSlug: slugOverride || selectedSlug,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error || 'Credenciales inválidas. Revisa el correo y contraseña.');
        setSubmitting(false);
        return;
      }

      setSession({
        accessToken: data.accessToken,
        user: data.user,
        tenant: data.tenant || null,
      });

      const destination = homeRouteForRole(data.user.role);
      navigate(destination, { replace: true });
    } catch (err: any) {
      setError(err?.message || 'Error de conexión con el servidor.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitLogin(email, password);
  };

  return (
    <div className="min-h-screen w-full bg-[#0A0B0E] text-zinc-100 flex flex-col justify-center items-center p-4 relative z-50">
      {/* Botón Volver al Landing */}
      <div className="w-full max-w-md mb-4 flex justify-between items-center">
        <Link to="/" className="text-xs text-zinc-400 hover:text-white flex items-center gap-1.5 transition-colors">
          <ArrowLeft className="w-4 h-4" /> Volver al inicio
        </Link>
        <span className="text-[11px] font-mono uppercase tracking-wider text-amber-500 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
          Titan Gym OS
        </span>
      </div>

      {/* Tarjeta Principal de Login */}
      <div className="w-full max-w-md bg-[#12141A] border border-white/10 rounded-2xl p-6 sm:p-8 shadow-2xl relative overflow-hidden">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-white mb-1">
            {activeBrand?.brandName || 'Iniciar Sesión'}
          </h1>
          <p className="text-xs text-zinc-400">Ingresa tus credenciales para acceder a la plataforma</p>
        </div>

        {error && (
          <div className="mb-5 rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 flex items-start gap-2.5 text-xs text-rose-200">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleFormSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">Gimnasio / Tenant</label>
            <select
              value={selectedSlug}
              onChange={(e) => setSelectedSlug(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white outline-none focus:border-amber-500 transition-colors"
            >
              <option value="the-bullet-fit">The Bullet Fit (Principal)</option>
              {publicTenants?.map((t) => (
                <option key={t.id} value={t.slug}>
                  {t.brandName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">Correo electrónico</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@email.com"
                className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 pl-10 pr-3.5 text-sm text-white placeholder:text-zinc-600 outline-none focus:border-amber-500 transition-colors"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">Contraseña</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="login-pass"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 pl-10 pr-3.5 text-sm text-white placeholder:text-zinc-600 outline-none focus:border-amber-500 transition-colors"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] rounded-xl font-bold text-sm text-zinc-950 bg-amber-500 hover:bg-amber-400 active:scale-[0.99] transition-all disabled:opacity-50 mt-2 cursor-pointer shadow-lg shadow-amber-500/20"
          >
            {submitting ? 'Verificando credenciales...' : 'Ingresar a la plataforma'}
          </button>
        </form>

        {/* Accesos rápidos de prueba */}
        <div className="mt-6 pt-5 border-t border-white/10">
          <p className="text-[11px] font-semibold text-zinc-400 mb-2 uppercase tracking-wider text-center">
            Cuentas Demo
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {DEMO_ACCOUNTS.map((acc) => {
              const isSuper = acc.label.toLowerCase().includes('super');
              return (
                <button
                  key={acc.label}
                  type="button"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword(acc.pass);
                    if (isSuper) {
                      setSelectedSlug('');
                      void submitLogin(acc.email, acc.pass, '');
                    } else {
                      setSelectedSlug('the-bullet-fit');
                      void submitLogin(acc.email, acc.pass, 'the-bullet-fit');
                    }
                  }}
                  className="px-2 py-1.5 rounded-lg border border-white/5 bg-white/[0.03] hover:bg-white/[0.08] text-[11px] text-zinc-300 text-left transition-colors truncate cursor-pointer"
                >
                  <div className="font-semibold text-amber-400 truncate">{acc.label}</div>
                  <div className="text-[10px] text-zinc-500 truncate">{acc.email}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};