import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { PWAInstallButton } from '../components/PWAInstallButton';
import type { SubscriptionPlan } from '../types/titan';

const showDemoCredentials = import.meta.env.DEV && import.meta.env.VITE_SHOW_DEMO_CREDENTIALS === 'true';
const HERO_IMG = '/src/assets/images/hero_titan_gym_1795133655814.jpg';
const SQUAT_IMG = '/src/assets/images/exercise_barbell_squat_1795133652464.jpg';
const SLED_IMG = '/src/assets/images/exercise_sled_sprint_1795133667399.jpg';

const FALLBACK_PLANS: SubscriptionPlan[] = [
  {
    id: 'splan-free',
    code: 'free',
    name: 'Free',
    audience: 'Para estudios boutique iniciales',
    priceUsd: 0,
    billingCycle: 'monthly',
    maxAthletes: 50,
    features: ['Hasta 50 atletas activos', 'App PWA offline-first', 'Biblioteca global de ejercicios', 'Chat 1-a-1 coach ↔ atleta'],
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
            <Link to="/onboarding" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Crear Gimnasio
            </Link>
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
                <Link
                  to="/onboarding"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-6 py-3.5 min-h-[48px] text-sm font-semibold text-zinc-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Iniciar prueba de 14 días</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>

                {showDemoCredentials && (
                  <Link
                    to="/login"
                    className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/5 px-6 py-3.5 min-h-[48px] text-sm font-medium text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
                  >
                    Probar cuentas demo
                  </Link>
                )}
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
        </section>

        {/* Capacidades */}
        <section id="capacidades" className="max-w-7xl mx-auto px-6 py-16 border-t border-white/10">
          <div className="text-center max-w-3xl mx-auto mb-12">
            <h2 className="text-xs font-mono-tabular uppercase tracking-wider text-amber-400 mb-2">
              Arquitectura de Alto Desempeño
            </h2>
            <p className="font-display text-3xl font-bold tracking-tight text-white">
              Todo lo que necesitas para operar sin fricción técnica
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6">
              <h3 className="text-lg font-bold text-white mb-2">PWA Offline-First</h3>
              <p className="text-sm text-zinc-400">
                Tus atletas y entrenadores registran series, RPE y descansos en el suelo de la sala, incluso con caídas totales de conectividad.
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6">
              <h3 className="text-lg font-bold text-white mb-2">Multi-Tenant Seguro</h3>
              <p className="text-sm text-zinc-400">
                Aislamiento estricto de base de datos por gimnasio con control de acceso basado en roles (RBAC) para proteger la información de tus atletas.
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6">
              <h3 className="text-lg font-bold text-white mb-2">White-Label Total</h3>
              <p className="text-sm text-zinc-400">
                Personaliza logotipo, colores y banners de cada sede sin perder la centralización técnica ni el control global.
              </p>
            </div>
          </div>
        </section>

        {/* Planes de Suscripción */}
        <section id="planes" className="max-w-7xl mx-auto px-6 py-16 border-t border-white/10">
          <div className="text-center max-w-3xl mx-auto mb-12">
            <h2 className="text-xs font-mono-tabular uppercase tracking-wider text-amber-400 mb-2">
              Suscripciones Flexibles
            </h2>
            <p className="font-display text-3xl font-bold tracking-tight text-white">
              Escala según el número de atletas activos
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {plans.map((plan) => (
              <div
                key={plan.id}
                className={`rounded-2xl border p-8 flex flex-col justify-between ${
                  plan.highlight
                    ? 'border-amber-500/50 bg-amber-500/[0.03] shadow-lg shadow-amber-500/5'
                    : 'border-white/10 bg-white/[0.02]'
                }`}
              >
                <div>
                  <div className="flex justify-between items-center mb-4">
                    <h3 className="font-display text-xl font-bold text-white">{plan.name}</h3>
                    {plan.highlight && (
                      <span className="text-[10px] uppercase font-mono-tabular tracking-wider bg-amber-500/20 text-amber-400 px-2 py-0.5 rounded-full border border-amber-500/30">
                        Popular
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400 mb-6">{plan.audience}</p>
                  <div className="flex items-baseline gap-1 mb-6">
                    <span className="font-display text-4xl font-bold text-white">${plan.priceUsd}</span>
                    <span className="text-xs text-zinc-400">/mes</span>
                  </div>
                  <ul className="space-y-3 mb-8">
                    {plan.features.map((feat, idx) => (
                      <li key={idx} className="flex items-center gap-2 text-xs text-zinc-300">
                        <Check className="w-4 h-4 text-amber-400 shrink-0" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  to="/onboarding"
                  className={`w-full py-3 rounded-xl text-center text-xs font-semibold transition-colors ${
                    plan.highlight
                      ? 'bg-amber-500 text-zinc-950 hover:bg-amber-400'
                      : 'border border-white/15 bg-white/5 text-white hover:bg-white/10'
                  }`}
                >
                  Comenzar ahora
                </Link>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-white/10 py-8 text-center text-xs text-zinc-500">
        <p>© {new Date().getFullYear()} Titan Gym OS. Todos los derechos reservados.</p>
      </footer>
    </div>
  );
};