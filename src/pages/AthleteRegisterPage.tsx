import React, { useEffect, useState } from 'react';
import { InstallAppButton } from '../components/InstallAppButton';
import { Link, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Eye, EyeOff, Lock, Mail, Phone, User } from 'lucide-react';
import { applyTenantTheme, useTitanStore } from '../store/useTitanStore';
function validatePersonName(value: string, label: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length < 2) return `${label} debe tener al menos 2 caracteres.`;
  if (!/^[a-zA-ZÀ-ÿ\u00f1\u00d1\s'-]+$/.test(trimmed)) {
    return `${label} solo puede contener letras y espacios.`;
  }
  return null;
}

function validateStrongPassword(value: string): string | null {
  if (value.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
  if (!/[A-Z]/.test(value)) return 'La contraseña debe incluir al menos una letra mayúscula.';
  if (!/[a-z]/.test(value)) return 'La contraseña debe incluir al menos una letra minúscula.';
  if (!/[0-9]/.test(value)) return 'La contraseña debe incluir al menos un número.';
  return null;
}
import type { Tenant } from '../types/titan';

export const AthleteRegisterPage: React.FC = () => {
  const { slug: routeSlug } = useParams<{ slug?: string }>();
  const publicTenants = useTitanStore((s) => s.publicTenants);
  const fetchPublicTenants = useTitanStore((s) => s.fetchPublicTenants);

  const [selectedSlug, setSelectedSlug] = useState(routeSlug || '');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [registeredGymName, setRegisteredGymName] = useState('');

  useEffect(() => {
    void fetchPublicTenants();
  }, [fetchPublicTenants]);

  useEffect(() => {
    if (routeSlug) {
      setSelectedSlug(routeSlug.toLowerCase());
    } else if (!selectedSlug && publicTenants.length > 0) {
      setSelectedSlug(publicTenants[0].slug);
    }
  }, [routeSlug, publicTenants, selectedSlug]);

  const activeBrand = publicTenants.find((t) => t.slug === selectedSlug) || publicTenants[0];

  useEffect(() => {
    if (selectedSlug) {
      try {
        localStorage.setItem('titan_last_tenant_slug', selectedSlug.toLowerCase());
      } catch {
        // Ignorar errores de storage
      }
    }
  }, [selectedSlug]);

  useEffect(() => {
    if (activeBrand) {
      applyTenantTheme({
        ...(activeBrand as unknown as Tenant),
        palette: activeBrand.palette,
        typography: activeBrand.typography,
      });
    }
  }, [activeBrand]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    if (!acceptTerms) {
      setError('Debes aceptar los Términos y Condiciones y la Política de Privacidad para continuar.');
      return;
    }

    if (!selectedSlug) {
      setError('Selecciona el gimnasio al que perteneces.');
      return;
    }

    const nameErr = validatePersonName(name, 'Tu nombre completo');
    if (nameErr) {
      setError(nameErr);
      return;
    }

    const pwErr = validateStrongPassword(password);
    if (pwErr) {
      setError(pwErr);
      return;
    }

    if (password !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/register-athlete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantSlug: selectedSlug,
          name: name.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim() || undefined,
          password,
          acceptTerms,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || 'No se pudo completar el registro.');
      }
      setRegisteredGymName(data.gymName || activeBrand?.brandName || 'tu gimnasio');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al registrar cuenta.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="min-h-screen flex flex-col justify-between p-4 sm:p-8"
      style={{ backgroundColor: 'var(--titan-bg)' }}
    >
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between">
        <Link
          to="/login"
          className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver a iniciar sesión</span>
        </Link>
      </div>

      <div className="max-w-lg w-full mx-auto my-6">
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
                Auto-registro de atletas · Crea tu usuario y contraseña
              </p>
            </div>
          </div>

          {registeredGymName ? (
            <div className="space-y-4 py-2">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-4 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs text-emerald-100">
                  <p className="font-semibold text-sm text-white">¡Registro enviado con éxito!</p>
                  <p>
                    Tu cuenta para <span className="font-semibold text-emerald-300">{registeredGymName}</span> ha sido creada.
                  </p>
                  <p className="text-emerald-200/80 pt-1">
                    Por seguridad y control de membresías, el administrador de tu gimnasio debe aprobar y activar tu acceso antes de tu primer ingreso.
                  </p>
                </div>
              </div>

              <Link
                to="/login"
                className="w-full min-h-[48px] rounded-xl font-semibold text-sm text-zinc-950 flex items-center justify-center transition-opacity hover:opacity-95"
                style={{ backgroundColor: 'var(--titan-primary)' }}
              >
                Ir a iniciar sesión
              </Link>
            </div>
          ) : (
            <><form onSubmit={handleSubmit} className="space-y-4">
              {!routeSlug && (
                <div className="space-y-1.5">
                  <label htmlFor="reg-tenant" className="block text-xs font-medium text-zinc-300">
                    Gimnasio
                  </label>
                  <select
                    id="reg-tenant"
                    value={selectedSlug}
                    onChange={(e) => setSelectedSlug(e.target.value)}
                    className="w-full min-h-[48px] rounded-xl border border-white/10 bg-black/40 px-3.5 text-sm text-white focus:outline-none focus:border-white/30"
                  >
                    {publicTenants.map((t) => (
                      <option key={t.id} value={t.slug} className="bg-zinc-900">
                        {t.brandName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="reg-name" className="block text-xs font-medium text-zinc-300">
                  Nombre completo
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="reg-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej. Carlos Mendoza"
                    className="w-full min-h-[48px] rounded-xl border border-white/10 bg-black/40 pl-10 pr-3.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reg-email" className="block text-xs font-medium text-zinc-300">
                  Correo electrónico (será tu usuario)
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="reg-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="atleta@correo.com"
                    className="w-full min-h-[48px] rounded-xl border border-white/10 bg-black/40 pl-10 pr-3.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reg-phone" className="block text-xs font-medium text-zinc-300">
                  Teléfono / WhatsApp <span className="text-zinc-500">(opcional)</span>
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="reg-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+593 99 000 0000"
                    className="w-full min-h-[48px] rounded-xl border border-white/10 bg-black/40 pl-10 pr-3.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reg-pass" className="block text-xs font-medium text-zinc-300">
                  Crea tu contraseña
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="reg-pass"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 8 caracteres, mayúscula y número"
                    className="w-full min-h-[48px] rounded-xl border border-white/10 bg-black/40 pl-10 pr-10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                    aria-label="Mostrar u ocultar contraseña"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reg-confirm" className="block text-xs font-medium text-zinc-300">
                  Confirmar contraseña
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="reg-confirm"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repite tu contraseña"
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

              <label className="flex items-start gap-2.5 text-xs text-zinc-300 cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={acceptTerms}
                  onChange={(e) => setAcceptTerms(e.target.checked)}
                  className="mt-0.5 rounded border-zinc-600 bg-zinc-900 accent-amber-400"
                />
                <span>
                  He leído y acepto los{' '}
                  <a href="/terminos" target="_blank" rel="noopener noreferrer" className="text-amber-400 hover:underline">
                    Términos y Condiciones
                  </a>
                  , la{' '}
                  <a href="/privacidad" target="_blank" rel="noopener noreferrer" className="text-amber-400 hover:underline">
                    Política de Privacidad
                  </a>{' '}
                  y el{' '}
                  <a href="/exoneracion" target="_blank" rel="noopener noreferrer" className="text-amber-400 hover:underline">
                    Acta de Exoneración de Riesgos
                  </a>
                  .
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] rounded-xl font-semibold text-sm text-zinc-950 transition-opacity disabled:opacity-50"
                style={{ backgroundColor: 'var(--titan-primary)' }}
              >
                {submitting ? 'Creando cuenta...' : 'Registrarme como atleta'}
              </button>

              <p className="text-center text-xs text-zinc-400 pt-1">
                ¿Ya tienes cuenta activa?{' '}
                <Link to="/login" className="text-amber-400 hover:text-amber-300 font-medium">
                  Inicia sesión
                </Link>
              </p>
            </form>
          <div className="mt-4 pt-4 border-t border-white/10 flex flex-col items-center gap-2">
            <InstallAppButton compact={false} />
            <p className="text-[11px] text-zinc-400 text-center">En iPhone/Safari: Compartir &rarr; Agregar a pantalla de inicio.</p>
          </div>
          </>
          )}
        </div>
      </div>

      <div className="text-center text-xs text-zinc-600">
        TITAN GYM OS · Registro seguro multi-gimnasio
      </div>
    </div>
  );
};