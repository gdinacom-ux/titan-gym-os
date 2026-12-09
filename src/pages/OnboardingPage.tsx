import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, Eye, EyeOff } from 'lucide-react';
import { PasswordRequirements } from '../components/PasswordRequirements';
import { validateStrongPassword } from '../lib/passwordPolicy';
import { useTitanStore } from '../store/useTitanStore';
import type { SubscriptionPlan } from '../types/titan';

const PRESET_COLORS = [
  { name: 'Ámbar Élite', primary: '#F59E0B', accent: '#FDE047' },
  { name: 'Cobalto Técnico', primary: '#38BDF8', accent: '#7DD3FC' },
  { name: 'Esmeralda Club', primary: '#10B981', accent: '#6EE7B7' },
  { name: 'Carmesí Fuerza', primary: '#EF4444', accent: '#FCA5A5' },
];

export const OnboardingPage: React.FC = () => {
  const navigate = useNavigate();
  const setSession = useTitanStore((s) => s.setSession);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [availablePlans, setAvailablePlans] = useState<SubscriptionPlan[]>([]);
  const [brandName, setBrandName] = useState('');
  const [shortName, setShortName] = useState('');
  const [shortNameEdited, setShortNameEdited] = useState(false);
  const [slug, setSlug] = useState('');
  const [logoUrl, setLogoUrl] = useState('/src/assets/images/gym_logo_bulletfit_1795133654150.jpg');
  const [primaryColor, setPrimaryColor] = useState('#F59E0B');
  const [accentColor, setAccentColor] = useState('#FDE047');
  const [typography, setTypography] = useState<'Barlow Condensed' | 'Oswald' | 'Outfit' | 'Plus Jakarta Sans'>('Barlow Condensed');
  const [plan, setPlan] = useState<string>('pro');
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch('/api/public/plans')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { plans?: SubscriptionPlan[] } | null) => {
        if (data?.plans && data.plans.length > 0) {
          setAvailablePlans(data.plans);
        }
      })
      .catch(() => {});
  }, []);

  const handleBrandChange = (val: string) => {
    setBrandName(val);
    setSlug(
      val
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, ''),
    );
    if (!shortNameEdited) {
      setShortName(val.trim().slice(0, 14).toUpperCase());
    }
  };

  const validateStep1 = (): boolean => {
    if (brandName.trim().length < 2) {
      setError('Ingresa el nombre comercial del gimnasio (mínimo 2 caracteres).');
      setStep(1);
      return false;
    }
    if (slug.trim().length < 2) {
      setError('El identificador URL (slug) debe tener al menos 2 caracteres.');
      setStep(1);
      return false;
    }
    setError('');
    return true;
  };

  const goToStep = (target: 1 | 2 | 3) => {
    if (target > 1 && !validateStep1()) return;
    setError('');
    setStep(target);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateStep1()) return;
    if (adminName.trim().length < 2) {
      setError('Ingresa el nombre del dueño o administrador (mínimo 2 caracteres).');
      return;
    }
    const pwError = validateStrongPassword(adminPassword);
    if (pwError) {
      setError(pwError);
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const resolvedShortName =
        shortName.trim().length >= 2
          ? shortName.trim().toUpperCase()
          : brandName.trim().slice(0, 14).toUpperCase();

      const res = await fetch('/api/auth/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          brandName: brandName.trim(),
          shortName: resolvedShortName,
          slug: slug.trim().toLowerCase(),
          logoUrl,
          primaryColor,
          accentColor,
          typography,
          plan,
          adminName: adminName.trim(),
          adminEmail: adminEmail.trim(),
          adminPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error creando el gimnasio.');
      setSession(data);
      navigate('/admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar el alta');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0A0B0E] text-zinc-100 p-4 sm:p-8">
      <div className="max-w-3xl mx-auto space-y-8">
        <div className="flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2 text-xs text-zinc-400 hover:text-white min-h-[44px]">
            <ArrowLeft className="w-4 h-4" />
            <span>Volver al inicio</span>
          </Link>
          <span className="font-mono-tabular text-xs text-zinc-400">Paso {step} de 3 · Prueba 14 días</span>
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-3xl font-bold text-white">Alta de Gimnasio White-Label</h1>
          <p className="text-sm text-zinc-400">
            Configura tu entorno aislado con logotipo, paleta de colores y primer administrador en menos de dos minutos.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {[1, 2, 3].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => goToStep(n as 1 | 2 | 3)}
              className={`min-h-[40px] rounded-xl text-xs font-medium border transition-colors ${
                step === n
                  ? 'border-amber-500/60 bg-amber-500/10 text-white'
                  : 'border-white/10 bg-[#12141A] text-zinc-400'
              }`}
            >
              {n === 1 ? '1. Gimnasio' : n === 2 ? '2. Marca y Paleta' : '3. Primer Admin'}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="rounded-2xl border border-white/10 bg-[#12141A] p-6 sm:p-8 space-y-6">
          {step === 1 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block text-xs font-medium text-zinc-300">Nombre comercial del gimnasio</label>
                  <input
                    type="text"
                    required
                    value={brandName}
                    onChange={(e) => handleBrandChange(e.target.value)}
                    placeholder="Ej. Spartan Performance Lab"
                    className="w-full min-h-[48px] rounded-xl border border-white/10 bg-black/40 px-3.5 text-sm text-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-zinc-300">Nombre corto</label>
                  <input
                    type="text"
                    value={shortName}
                    maxLength={20}
                    onChange={(e) => {
                      setShortNameEdited(true);
                      setShortName(e.target.value.toUpperCase());
                    }}
                    placeholder="SPARTAN"
                    className="w-full min-h-[48px] rounded-xl border border-white/10 bg-black/40 px-3.5 text-sm text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-zinc-300">Identificador URL (slug)</label>
                  <input
                    type="text"
                    required
                    value={slug}
                    onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                    placeholder="spartan-lab"
                    className="w-full min-h-[48px] rounded-xl border border-white/10 bg-black/40 px-3.5 font-mono-tabular text-sm text-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-zinc-300">Plan de prueba</label>
                  <select
                    value={plan}
                    onChange={(e) => setPlan(e.target.value)}
                    className="w-full min-h-[48px] rounded-xl border border-white/10 bg-black/40 px-3.5 text-sm text-white"
                  >
                    {availablePlans.length > 0 ? (
                      availablePlans.map((p) => (
                        <option key={p.id} value={p.code}>
                          {p.name} (${p.priceUsd}/{p.billingCycle === 'annual' ? 'año' : 'mes'} · hasta {p.maxAthletes} atletas)
                        </option>
                      ))
                    ) : (
                      <>
                        <option value="free">Free (hasta 50 atletas)</option>
                        <option value="pro">Pro (hasta 200 atletas)</option>
                        <option value="elite">Elite (hasta 500 atletas + dominio propio)</option>
                      </>
                    )}
                  </select>
                </div>
              </div>
              {error && <p className="text-xs text-rose-400">{error}</p>}
              <button
                type="button"
                onClick={() => goToStep(2)}
                className="w-full min-h-[48px] rounded-xl bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400"
              >
                Continuar a Identidad Visual
              </button>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div className="space-y-2">
                <label className="block text-xs font-medium text-zinc-300">Paleta de colores del gym</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {PRESET_COLORS.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => {
                        setPrimaryColor(c.primary);
                        setAccentColor(c.accent);
                      }}
                      className={`p-3 rounded-xl border text-left space-y-2 ${
                        primaryColor === c.primary ? 'border-white bg-white/10' : 'border-white/10 bg-black/30'
                      }`}
                    >
                      <div className="w-6 h-6 rounded-full" style={{ backgroundColor: c.primary }} />
                      <span className="block text-xs font-medium text-white">{c.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-zinc-300">Tipografía display</label>
                  <select
                    value={typography}
                    onChange={(e) => setTypography(e.target.value as typeof typography)}
                    className="w-full min-h-[48px] rounded-xl border border-white/10 bg-black/40 px-3.5 text-sm text-white"
                  >
                    <option value="Barlow Condensed">Barlow Condensed</option>
                    <option value="Oswald">Oswald</option>
                    <option value="Outfit">Outfit</option>
                    <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-zinc-300">URL del Logotipo</label>
                  <input
                    type="text"
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    className="w-full min-h-[48px] rounded-xl border border-white/10 bg-black/40 px-3.5 text-sm text-white"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-black/40 p-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <img src={logoUrl} alt="Vista previa" referrerPolicy="no-referrer" className="w-10 h-10 rounded-lg object-cover" />
                  <div>
                    <p className="text-base font-bold text-white" style={{ fontFamily: typography }}>
                      {brandName || 'Tu Gimnasio'}
                    </p>
                    <p className="text-xs text-zinc-400">Vista previa en vivo del tema</p>
                  </div>
                </div>
                <span className="px-3 py-1.5 rounded-lg text-xs font-semibold text-zinc-950" style={{ backgroundColor: primaryColor }}>
                  Botón Primario
                </span>
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="flex-1 min-h-[48px] rounded-xl border border-white/10 text-sm text-zinc-300"
                >
                  Atrás
                </button>
                <button
                  type="button"
                  onClick={() => goToStep(3)}
                  className="flex-1 min-h-[48px] rounded-xl bg-amber-500 text-zinc-950 font-semibold text-sm"
                >
                  Continuar al Administrador
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-zinc-300">Nombre del dueño / Gym Admin</label>
                <input
                  type="text"
                  required
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  placeholder="Ej. Carlos Ramírez"
                  className="w-full min-h-[48px] rounded-xl border border-white/10 bg-black/40 px-3.5 text-sm text-white"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-zinc-300">Correo administrativo</label>
                <input
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="carlos@spartanlab.com"
                  className="w-full min-h-[48px] rounded-xl border border-white/10 bg-black/40 px-3.5 text-sm text-white"
                />
              </div>
              <div className="space-y-2">
                <label className="block text-xs font-medium text-zinc-300">
                  Contraseña segura (mín. 10 caracteres, mayúscula, minúscula, número y símbolo)
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={10}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Ej. TitanGym2027!"
                    className="w-full min-h-[48px] rounded-xl border border-white/10 bg-black/40 pl-3.5 pr-11 text-sm text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <PasswordRequirements password={adminPassword} />
              </div>

              {error && <p className="text-xs text-rose-400">{error}</p>}

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="flex-1 min-h-[48px] rounded-xl border border-white/10 text-sm text-zinc-300"
                >
                  Atrás
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 min-h-[48px] rounded-xl font-semibold text-sm text-zinc-950 flex items-center justify-center gap-2"
                  style={{ backgroundColor: primaryColor }}
                >
                  <Check className="w-4 h-4" />
                  <span>{submitting ? 'Creando entorno...' : 'Activar prueba 14 días'}</span>
                </button>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
