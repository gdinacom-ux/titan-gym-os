import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { PWAInstallButton } from '../components/PWAInstallButton';
import type { SubscriptionPlan } from '../types/titan';

import HERO_IMG from '../assets/images/hero_titan_gym_1795133655814.jpg';
import SQUAT_IMG from '../assets/images/exercise_barbell_squat_1795133652464.jpg';
import SLED_IMG from '../assets/images/exercise_sled_sprint_1795133667399.jpg';

const FALLBACK_PLANS: SubscriptionPlan[] = [
  {
    id: 'splan-free',
    code: 'free',
    name: 'Free',
    audience: 'Para estudios boutique iniciales',
    priceUsd: 0,
    billingCycle: 'monthly',
    maxAthletes: 50,
    features: ['Hasta 50 atletas activos', 'App PWA offline-first', 'Biblioteca global de ejercicios', 'Chat 1-a-1 coach �?" atleta'],
    highlight: false,
    active: true,
    sortOrder: 1,
    updatedAt: '',
  },
  {
    id: 'splan-pro',
    code: 'pro',
    name: 'Pro',
    audience: 'Para gimnasios en crecimiento',
    priceUsd: 149,
    billingCycle: 'monthly',
    maxAthletes: 200,
    features: ['Hasta 200 atletas activos', 'Branding completo (logo + paleta)', 'Autorregulación automática RPE', 'Exportación PDF y reportes CSV'],
    highlight: true,
    active: true,
    sortOrder: 2,
    updatedAt: '',
  },
  {
    id: 'splan-elite',
    code: 'elite',
    name: 'Elite',
    audience: 'Para centros multi-coach y cadenas',
    priceUsd: 349,
    billingCycle: 'monthly',
    maxAthletes: 500,
    features: ['Hasta 500 atletas activos', 'Dominio propio white-label', 'AuditLog completo y GDPR export', 'Soporte multi-sede y API pública'],
    highlight: false,
    active: true,
    sortOrder: 3,
    updatedAt: '',
  },
];

export const LandingPage: React.FC = () => {
  const allowPublicOnboarding = import.meta.env.VITE_ALLOW_PUBLIC_ONBOARDING === 'true';
  const [plans, setPlans] = useState<SubscriptionPlan[]>(FALLBACK_PLANS);

  useEffect(() => {
    fetch('/api/public/plans')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { plans?: SubscriptionPlan[] } | null) => {
        if (data?.plans && data.plans.length > 0) setPlans(data.plans);
      })
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-[#0A0B0E] text-zinc-100">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0A0B0E]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="font-display text-2xl font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            TITAN GYM OS
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-400">
            <a href="#capacidades" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Capacidades
            </a>
            <a href="#arquitectura" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Multi-Marca
            </a>
            <a href="#planes" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Planes
            </a>
            {allowPublicOnboarding && (
              <Link to="/onboarding" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
                Crear Gimnasio
              </Link>
            )}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton compact />
            <Link
              to="/login"
              className="inline-flex items-center justify-center rounded-lg bg-amber-500 px-4 py-2 min-h-[40px] text-xs font-semibold text-zinc-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
            >
              Iniciar sesión
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero Split */}
        <section className="max-w-7xl mx-auto px-6 pt-12 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between space-y-8">
              <div className="space-y-5">
                <p className="text-xs font-mono-tabular text-amber-400 tracking-wide">
                  SaaS Multi-Tenant · PWA Offline-First · White-Label
                </p>
                <h1
                  className="font-display font-bold tracking-tight text-white leading-[1.03]"
                  style={{ fontSize: 'clamp(2.5rem, 4.4vw, 4rem)', textWrap: 'balance' }}
                >
                  Sistema operativo digital para gimnasios de alto rendimiento
                </h1>
                <p className="text-base text-zinc-300 leading-relaxed max-w-xl">
                  Centraliza el registro de atletas, la programación semanal de entrenamientos, el seguimiento diario sin conexión en sala y la comunicación directa entrenador-atleta bajo la marca propia de tu gimnasio.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                {allowPublicOnboarding && (
                  <Link
                  to={allowPublicOnboarding ? '/onboarding' : '/login'}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-6 py-3.5 min-h-[48px] text-sm font-semibold text-zinc-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Iniciar prueba de 14 días</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                )}
                <Link
                  to="/login"
                  className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/5 px-6 py-3.5 min-h-[48px] text-sm font-medium text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
                >
                  Iniciar sesión
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-white/10 min-h-[320px]">
              <img
                src={HERO_IMG}
                alt="Instalaciones de entrenamiento de alto rendimiento"
                referrerPolicy="no-referrer"
                className="w-full h-full lg:h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0A0B0E]/85 via-[#0A0B0E]/20 to-transparent" />
              <div className="absolute bottom-5 left-5 right-5 flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-200">
                <span>The Bullet Fit · Iron Vault · Apex Barbell</span>
                <span className="font-mono-tabular text-amber-300">3 entornos multi-marca activos</span>
              </div>
            </div>
          </div>

          {/* 4-column metric proof strip below hero split */}
          <div className="mt-12 pt-8 border-t border-white/10 grid grid-cols-2 lg:grid-cols-4 gap-8">
            <div>
              <p className="font-mono-tabular text-2xl font-bold text-white">100% Aislado</p>
              <p className="text-xs text-zinc-400 mt-1">Row-level tenant_id en cada consulta y sesión JWT</p>
            </div>
            <div>
              <p className="font-mono-tabular text-2xl font-bold text-white">&lt; 2 seg</p>
              <p className="text-xs text-zinc-400 mt-1">Sincronización en tiempo real coach �?' atleta</p>
            </div>
            <div>
              <p className="font-mono-tabular text-2xl font-bold text-white">Offline-First</p>
              <p className="text-xs text-zinc-400 mt-1">Ejecución y temporizador de descanso sin señal Wi-Fi</p>
            </div>
            <div>
              <p className="font-mono-tabular text-2xl font-bold text-white">5 Roles RBAC</p>
              <p className="text-xs text-zinc-400 mt-1">Super Admin, Gym Admin, Coach, Atleta y Recepción</p>
            </div>
          </div>
        </section>

        {/* Capabilities Bento */}
        <section id="capacidades" className="max-w-7xl mx-auto px-6 py-16 border-t border-white/10 space-y-10">
          <div className="max-w-2xl space-y-2">
            <h2 className="font-display text-3xl font-bold tracking-tight text-white">
              Operación completa por rol en un único despliegue
            </h2>
            <p className="text-sm text-zinc-400">
              Diseñado primero para la mano del atleta en sala y con control analítico completo para entrenadores y dueños de gimnasio.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 rounded-2xl border border-white/10 bg-[#12141A] overflow-hidden grid grid-cols-1 md:grid-cols-2">
              <div className="p-6 flex flex-col justify-between space-y-4">
                <div className="space-y-2">
                  <p className="text-xs font-mono-tabular text-amber-400">01. App PWA del Atleta</p>
                  <h3 className="text-xl font-bold text-white">Claridad total entre series</h3>
                  <p className="text-sm text-zinc-300 leading-relaxed">
                    Botones táctiles de 48 px, demostración técnica integrada, temporizador de descanso con vibración háptica y registro de RPE con detección automática de fatiga para sugerir descarga.
                  </p>
                </div>
                <p className="text-xs text-zinc-400 font-mono-tabular">
                  Caché local · Cola de sincronización · Gráfico de peso y volumen
                </p>
              </div>
              <div className="min-h-[240px]">
                <img
                  src={SQUAT_IMG}
                  alt="Atleta ejecutando sentadilla con barra"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#12141A] p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-mono-tabular text-amber-400">02. Panel del Coach</p>
                <h3 className="text-xl font-bold text-white">Programación semanal ágil</h3>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  Clona semanas completas en un clic, prescribe series, repeticiones, kg, descanso y tempo, revisa notas de RPE y chatea 1-a-1 con tus atletas asignados.
                </p>
              </div>
              <p className="text-xs text-zinc-400 font-mono-tabular">
                Notas privadas · Exportación PDF · Chat en vivo
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#12141A] p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-mono-tabular text-amber-400">03. Panel Gym Admin</p>
                <h3 className="text-xl font-bold text-white">KPIs, retención y marca propia</h3>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  Detecta atletas inactivos mayores a 7 días y membresías vencidas, personaliza logotipo y paleta CSS en vivo e impersona la vista de atleta de forma auditada.
                </p>
              </div>
              <p className="text-xs text-zinc-400 font-mono-tabular">
                AuditLog · Reportes CSV · Impersonación segura
              </p>
            </div>

            <div className="lg:col-span-2 rounded-2xl border border-white/10 bg-[#12141A] overflow-hidden grid grid-cols-1 md:grid-cols-2">
              <div className="min-h-[220px]">
                <img
                  src={SLED_IMG}
                  alt="Entrenamiento metabólico con trineo en pista"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-6 flex flex-col justify-between space-y-4">
                <div className="space-y-2">
                  <p className="text-xs font-mono-tabular text-amber-400">04. Seguridad & Privacidad</p>
                  <h3 className="text-xl font-bold text-white">Aislamiento estricto por gimnasio</h3>
                  <p className="text-sm text-zinc-300 leading-relaxed">
                    Bloqueo automático tras 5 intentos fallidos de acceso, tokens JWT cortos con cookies httpOnly, exportación GDPR y prohibición estricta de chat entre atletas.
                  </p>
                </div>
                <p className="text-xs text-zinc-400 font-mono-tabular">
                  Scrypt + TimingSafe · Validación Zod · Cero fugas entre tenants
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Multi-Tenant Architecture */}
        <section id="arquitectura" className="max-w-7xl mx-auto px-6 py-16 border-t border-white/10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5 space-y-3">
            <h2 className="font-display text-3xl font-bold tracking-tight text-white">
              Un despliegue, múltiples gimnasios con identidad propia
            </h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Al iniciar sesión, la interfaz aplica automáticamente la tipografía, el logotipo y las variables de color de cada gimnasio sin recargar la página.
            </p>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[
              { name: 'The Bullet Fit', color: '#F59E0B', plan: 'Plan Elite · Bogotá', slug: 'the-bullet-fit' },
              { name: 'Iron Vault', color: '#38BDF8', plan: 'Plan Pro · CDMX', slug: 'iron-vault' },
              { name: 'Apex Barbell', color: '#10B981', plan: 'Trial 14 días · Madrid', slug: 'apex-barbell' },
            ].map((gym) => (
              <div key={gym.slug} className="rounded-2xl border border-white/10 bg-[#12141A] p-5 space-y-3">
                <div className="w-8 h-1.5 rounded-full" style={{ backgroundColor: gym.color }} />
                <div>
                  <h3 className="text-base font-bold text-white">{gym.name}</h3>
                  <p className="text-xs text-zinc-400 mt-0.5">{gym.plan}</p>
                </div>
                <p className="font-mono-tabular text-xs text-zinc-500">/{gym.slug}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Pricing */}
        <section id="planes" className="max-w-7xl mx-auto px-6 py-16 border-t border-white/10 space-y-10">
          <div className="max-w-xl space-y-2">
            <h2 className="font-display text-3xl font-bold tracking-tight text-white">
              Planes escalables según el tamaño de tu club
            </h2>
            <p className="text-sm text-zinc-400">
              Incluye 14 días de prueba completa con asistente de personalización de marca.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {plans.map((p) => (
              <div
                key={p.id}
                className={`rounded-2xl border p-6 flex flex-col justify-between space-y-6 ${
                  p.highlight ? 'border-amber-500/50 bg-[#15171E]' : 'border-white/10 bg-[#12141A]'
                }`}
              >
                <div className="space-y-4">
                  <div>
                    <h3 className="text-lg font-bold text-white">{p.name}</h3>
                    <p className="text-xs text-zinc-400 mt-0.5">{p.audience}</p>
                  </div>
                  <p className="font-mono-tabular text-3xl font-bold text-white">
                    ${p.priceUsd} / {p.billingCycle === 'annual' ? 'año' : 'mes'}
                  </p>
                  <ul className="space-y-2.5 text-sm text-zinc-300">
                    {p.features.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  to={allowPublicOnboarding ? '/onboarding' : '/login'}
                  className={`w-full min-h-[48px] rounded-xl flex items-center justify-center text-sm font-semibold transition-colors ${
                    p.highlight
                      ? 'bg-amber-500 text-zinc-950 hover:bg-amber-400'
                      : 'border border-white/15 bg-white/5 text-white hover:bg-white/10'
                  }`}
                >
                  Comenzar prueba
                </Link>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-white/10 py-8 px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <span>TITAN GYM OS · Plataforma Multi-Tenant White-Label</span>
          <div className="flex items-center gap-6">
            <Link to="/login" className="hover:text-zinc-300">Acceso</Link>
            {allowPublicOnboarding && (
              <Link to="/onboarding" className="hover:text-zinc-300">Alta de Gimnasio</Link>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
};

