import React, { useCallback, useEffect, useState, useRef } from 'react';
import { BarChart3, Building2, CreditCard, KeyRound, Pencil, Plus, Search, ShieldCheck, Trash2, Users, X } from 'lucide-react';
import { AnalyticsOverviewPanel } from '../components/AnalyticsOverviewPanel';
import { BrandHeader } from '../components/BrandHeader';
import { ResetPasswordModal, type ResetPasswordTarget } from '../components/ResetPasswordModal';
import { useTitanStore } from '../store/useTitanStore';
import type { PlanTier, SubscriptionPlan, SuperAdminMetrics, SuperAdminUserItem, TenantStatus } from '../types/titan';

type SuperAdminTab = 'tenants' | 'users' | 'analytics' | 'plans';

export const SuperAdminDashboard: React.FC = () => {
  const apiFetch = useTitanStore((s) => s.apiFetch);
  const [tab, setTab] = useState<SuperAdminTab>('tenants');
  const [metrics, setMetrics] = useState<SuperAdminMetrics | null>(null);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [platformUsers, setPlatformUsers] = useState<SuperAdminUserItem[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userTenantFilter, setUserTenantFilter] = useState('');
  const [resetTarget, setResetTarget] = useState<ResetPasswordTarget | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Tenant edit / delete state
  const [editingTenant, setEditingTenant] = useState<SuperAdminMetrics['tenants'][number] | null>(null);
  const [savingTenantId, setSavingTenantId] = useState<string | null>(null);
  const [trialHistory, setTrialHistory] = useState<Record<string, string | null>>({});
  const [tenantBrand, setTenantBrand] = useState('');
  const [tenantDomain, setTenantDomain] = useState('');
  const [tenantMaxAth, setTenantMaxAth] = useState(200);
  const [confirmDeleteTenantId, setConfirmDeleteTenantId] = useState<string | null>(null);
  const [showCreateTenant, setShowCreateTenant] = useState(false);
  const editTenantFormRef = useRef<HTMLFormElement | null>(null);
  const [creatingTenant, setCreatingTenant] = useState(false);
  const [newGymName, setNewGymName] = useState('');
  const [newGymSlug, setNewGymSlug] = useState('');
  const [newGymPlan, setNewGymPlan] = useState('starter');
  const [newGymStatus, setNewGymStatus] = useState<TenantStatus>('trial');
  const [newGymTrialDays, setNewGymTrialDays] = useState(14);
  const [createStep, setCreateStep] = useState<1 | 2 | 3>(1);
  const [newGymMaxAth, setNewGymMaxAth] = useState(200);
  const [newGymAdminName, setNewGymAdminName] = useState('');
  const [newGymAdminEmail, setNewGymAdminEmail] = useState('');
  const [newGymAdminPassword, setNewGymAdminPassword] = useState('');

  // Plan create / edit state
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [planCode, setPlanCode] = useState('');
  const [planName, setPlanName] = useState('');
  const [planAudience, setPlanAudience] = useState('');
  const [planPriceUsd, setPlanPriceUsd] = useState(99);
  const [planCycle, setPlanCycle] = useState<'monthly' | 'annual'>('monthly');
  const [planMaxAthletes, setPlanMaxAthletes] = useState(150);
  const [planFeaturesText, setPlanFeaturesText] = useState('');
  const [planHighlight, setPlanHighlight] = useState(false);
  const [planActive, setPlanActive] = useState(true);
  const [confirmDeletePlanId, setConfirmDeletePlanId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [mRes, pRes, uRes] = await Promise.all([
      apiFetch<SuperAdminMetrics>('/api/super-admin/metrics'),
      apiFetch<{ plans: SubscriptionPlan[] }>('/api/super-admin/plans'),
      apiFetch<{ users: SuperAdminUserItem[] }>('/api/super-admin/users'),
    ]);
    setMetrics(mRes);
    setPlans(pRes.plans);
    setPlatformUsers(uRes.users);
  }, [apiFetch]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleUpdateTenant = async (
    id: string,
    patch: { status?: TenantStatus; plan?: PlanTier; brandName?: string; customDomain?: string; maxAthletes?: number; trialEndsAt?: string | null; extendTrialDays?: number },
  ) => {
    setError('');
    try {
      await apiFetch(`/api/super-admin/tenants/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setNotice('Suscripción / datos del gimnasio actualizados.');
      setEditingTenant(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el gimnasio.');
    }
  };

  const handleDeleteTenant = async (id: string) => {
    setError('');
    try {
      await apiFetch(`/api/super-admin/tenants/${id}`, { method: 'DELETE' });
      setConfirmDeleteTenantId(null);
      setNotice('Gimnasio eliminado de la plataforma.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el gimnasio.');
    }
  };

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setCreatingTenant(true);
    try {
      const res = await apiFetch<{
        success: boolean;
        tenant: { slug: string; brandName?: string; name?: string };
        admin: { email: string };
        urls: { athleteRegister: string };
      }>('/api/super-admin/tenants', {
        method: 'POST',
        body: JSON.stringify({
          name: newGymName,
          slug: newGymSlug || undefined,
          plan: newGymPlan,
          status: newGymStatus,
          trialDays: Number(newGymTrialDays) || 14,
          maxAthletes: Number(newGymMaxAth) || 200,
          adminName: newGymAdminName,
          adminEmail: newGymAdminEmail,
          adminPassword: newGymAdminPassword,
        }),
      });
      const gymLabel = res.tenant.brandName || res.tenant.name || res.tenant.slug;
      setNotice(`Gimnasio "${gymLabel}" creado (${res.tenant.slug}). Admin: ${res.admin.email} · QR: ${res.urls.athleteRegister}`);
      setShowCreateTenant(false);
      setNewGymName('');
      setNewGymSlug('');
      setNewGymAdminName('');
      setNewGymAdminEmail('');
      setNewGymAdminPassword('');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'No se pudo crear el gimnasio.');
    } finally {
      setCreatingTenant(false);
    }
  };

  const resetPlanForm = () => {
    setEditingPlanId(null);
    setPlanCode('');
    setPlanName('');
    setPlanAudience('');
    setPlanPriceUsd(99);
    setPlanCycle('monthly');
    setPlanMaxAthletes(150);
    setPlanFeaturesText('');
    setPlanHighlight(false);
    setPlanActive(true);
  };

  const startEditPlan = (p: SubscriptionPlan) => {
    setEditingPlanId(p.id);
    setPlanCode(p.code);
    setPlanName(p.name);
    setPlanAudience(p.audience);
    setPlanPriceUsd(p.priceUsd);
    setPlanCycle(p.billingCycle);
    setPlanMaxAthletes(p.maxAthletes);
    setPlanFeaturesText(p.features.join('\n'));
    setPlanHighlight(p.highlight);
    setPlanActive(p.active);
    setError('');
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const features = planFeaturesText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (features.length === 0) {
      setError('Agrega al menos una característica para el plan.');
      return;
    }

    try {
      if (editingPlanId) {
        await apiFetch(`/api/super-admin/plans/${editingPlanId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: planName.trim(),
            audience: planAudience.trim(),
            priceUsd: Number(planPriceUsd),
            billingCycle: planCycle,
            maxAthletes: Number(planMaxAthletes),
            features,
            highlight: planHighlight,
            active: planActive,
          }),
        });
        setNotice(`Plan "${planName}" actualizado en toda la plataforma y Landing.`);
      } else {
        await apiFetch('/api/super-admin/plans', {
          method: 'POST',
          body: JSON.stringify({
            code: planCode.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-'),
            name: planName.trim(),
            audience: planAudience.trim(),
            priceUsd: Number(planPriceUsd),
            billingCycle: planCycle,
            maxAthletes: Number(planMaxAthletes),
            features,
            highlight: planHighlight,
            active: planActive,
          }),
        });
        setNotice(`Nuevo plan "${planName}" publicado.`);
      }
      resetPlanForm();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el plan.');
    }
  };

  const handleDeletePlan = async (id: string) => {
    setError('');
    try {
      await apiFetch(`/api/super-admin/plans/${id}`, { method: 'DELETE' });
      setConfirmDeletePlanId(null);
      if (editingPlanId === id) resetPlanForm();
      setNotice('Plan eliminado.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el plan.');
    }
  };

  return (
    <div className="min-h-screen bg-[#0A0B0E] text-zinc-100">
      <BrandHeader subtitle="Super Admin Plataforma · Métricas agregadas y Planes SaaS" />

      <main className="max-w-7xl mx-auto px-4 md:px-6 py-8 space-y-6">
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 px-4 py-3 flex items-center gap-2.5 text-xs text-emerald-200">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            Cumplimiento de privacidad: el Super Admin solo visualiza métricas agregadas, tenants y planes comerciales. Los entrenamientos y mensajes privados son inaccesibles.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3">
          <button
            type="button"
            onClick={() => setTab('tenants')}
            className={`inline-flex items-center gap-2 px-4 min-h-[42px] rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'tenants' ? 'bg-amber-500 text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>Tenants y Métricas</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`inline-flex items-center gap-2 px-4 min-h-[42px] rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'users' ? 'bg-amber-500 text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Usuarios y Accesos ({platformUsers.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('analytics')}
            className={`inline-flex items-center gap-2 px-4 min-h-[42px] rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'analytics' ? 'bg-amber-500 text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Métricas &amp; Rendimiento</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('plans')}
            className={`inline-flex items-center gap-2 px-4 min-h-[42px] rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'plans' ? 'bg-amber-500 text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <CreditCard className="w-4 h-4" />
            <span>Planes y Precios SaaS ({plans.length})</span>
          </button>
        </div>

        {notice && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200 flex items-center justify-between">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice('')} className="underline">Cerrar</button>
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200 flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => setError('')} className="underline">Cerrar</button>
          </div>
        )}

        {tab === 'analytics' && <AnalyticsOverviewPanel expectedScope="super_admin" />}

        {tab === 'users' && (
          <div className="rounded-2xl border border-white/10 bg-[#12141A] overflow-hidden">
            <div className="p-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-white">Gestión Administrativa de Accesos</h2>
                <p className="text-xs text-zinc-400">
                  Restablece contraseñas con auditoría automática (ADMIN_PASSWORD_RESET) y cambio obligatorio al iniciar sesión.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filtrar por gimnasio"
                  value={userTenantFilter}
                  onChange={(e) => setUserTenantFilter(e.target.value)}
                  className="min-h-[38px] rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-white"
                >
                  <option value="">Todos los gimnasios</option>
                  {metrics?.tenants.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.brandName}
                    </option>
                  ))}
                </select>
                <div className="relative min-w-[220px]">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Buscar nombre o correo..."
                    className="w-full min-h-[38px] rounded-xl border border-white/10 bg-black/40 pl-9 pr-3 text-xs text-white"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-white/10 text-xs text-zinc-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Usuario</th>
                    <th className="px-4 py-3 font-medium">Gimnasio</th>
                    <th className="px-4 py-3 font-medium">Rol</th>
                    <th className="px-4 py-3 font-medium">Estado</th>
                    <th className="px-4 py-3 font-medium text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {platformUsers
                    .filter((u) => {
                      const matchesTenant = !userTenantFilter || u.tenantId === userTenantFilter;
                      const q = userSearch.trim().toLowerCase();
                      const matchesSearch =
                        !q ||
                        u.name.toLowerCase().includes(q) ||
                        u.email.toLowerCase().includes(q) ||
                        u.tenantName.toLowerCase().includes(q);
                      return matchesTenant && matchesSearch;
                    })
                    .map((u) => (
                      <tr key={u.id} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-white">{u.name}</p>
                          <p className="font-mono-tabular text-xs text-zinc-400">{u.email}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-zinc-300">{u.tenantName}</td>
                        <td className="px-4 py-3 font-mono-tabular text-xs text-zinc-300">{u.role}</td>
                        <td className="px-4 py-3 text-xs">
                          <span className={u.active ? 'text-emerald-400' : 'text-rose-400'}>
                            {u.active ? 'Activo' : 'Inactivo'}
                          </span>
                          {u.mustChangePassword && (
                            <span className="ml-2 text-[11px] text-amber-400">· Cambio clave pendiente</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setResetTarget({ id: u.id, name: u.name, email: u.email, role: u.role })
                            }
                            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-amber-500/35 bg-amber-500/10 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>Restablecer Contraseña</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'tenants' && metrics && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-zinc-400">
                Alta controlada por plataforma: crea el gimnasio, su cuenta <span className="text-zinc-200 font-medium">gym_admin</span> y su periodo de prueba.
              </p>
              <button
                type="button"
                onClick={() => setShowCreateTenant((prev) => !prev)}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 min-h-[40px] text-xs font-semibold text-zinc-950 hover:bg-amber-400 transition-colors"
              >
                {showCreateTenant ? 'Cerrar formulario' : '+ Nuevo Gimnasio'}
              </button>
            </div>

            {showCreateTenant && (
              <form
                onSubmit={(e) => void handleCreateTenant(e)}
                className="mb-6 rounded-xl border border-amber-500/30 bg-zinc-950/90 p-5 space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <h3 className="text-sm font-semibold text-white">Registrar nuevo gimnasio</h3>
                    <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
                      Paso {createStep} de 3
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateTenant(false);
                      setCreateStep(1);
                    }}
                    className="shrink-0 text-xs text-zinc-400 hover:text-white"
                  >
                    Cancelar
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  {[
                    { n: 1 as const, label: '1. Gimnasio y prueba' },
                    { n: 2 as const, label: '2. Cuenta admin' },
                    { n: 3 as const, label: '3. Revisi?n y alta' },
                  ].map((item) => (
                    <button
                      key={item.n}
                      type="button"
                      onClick={() => setCreateStep(item.n)}
                      className={`rounded-lg border px-3 py-2 text-left transition ${
                        createStep === item.n
                          ? 'border-amber-400 bg-amber-500/15 text-amber-200 font-medium'
                          : 'border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {createStep === 1 && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Nombre del gimnasio</label>
                      <input
                        required
                        value={newGymName}
                        onChange={(e) => setNewGymName(e.target.value)}
                        placeholder="Ej. Iron House Quito"
                        className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Slug (opcional)</label>
                      <input
                        value={newGymSlug}
                        onChange={(e) => setNewGymSlug(e.target.value)}
                        placeholder="iron-house-quito"
                        className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Estado inicial</label>
                      <select
                        value={newGymStatus}
                        onChange={(e) => setNewGymStatus(e.target.value as 'trial' | 'active' | 'suspended')}
                        className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white"
                      >
                        <option value="trial">Trial (prueba)</option>
                        <option value="active">Activo</option>
                        <option value="suspended">Suspendido</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Plan</label>
                      <select
                        value={newGymPlan}
                        onChange={(e) => setNewGymPlan(e.target.value)}
                        className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white"
                      >
                        {plans.map((p) => (
                          <option key={p.id} value={p.code}>
                            {p.name} (${p.priceUsd})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">D?as de prueba</label>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={newGymTrialDays}
                        onChange={(e) => setNewGymTrialDays(Number(e.target.value))}
                        className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">M?ximo de atletas</label>
                      <input
                        type="number"
                        min={1}
                        value={newGymMaxAth}
                        onChange={(e) => setNewGymMaxAth(Number(e.target.value))}
                        className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white"
                      />
                    </div>
                  </div>
                )}

                {createStep === 2 && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Nombre del admin</label>
                      <input
                        required
                        value={newGymAdminName}
                        onChange={(e) => setNewGymAdminName(e.target.value)}
                        placeholder="Ej. Carlos P?rez"
                        className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Correo del admin</label>
                      <input
                        required
                        type="email"
                        value={newGymAdminEmail}
                        onChange={(e) => setNewGymAdminEmail(e.target.value)}
                        placeholder="admin@gimnasio.com"
                        className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Contrase?a inicial (m?n. 8)</label>
                      <input
                        required
                        type="password"
                        minLength={8}
                        value={newGymAdminPassword}
                        onChange={(e) => setNewGymAdminPassword(e.target.value)}
                        placeholder="********"
                        className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white"
                      />
                    </div>
                  </div>
                )}

                {createStep === 3 && (
                  <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-4 text-xs text-zinc-300 space-y-2">
                    <div className="font-semibold text-white">Resumen antes de crear</div>
                    <div>Gimnasio: <span className="text-amber-300">{newGymName || '?'}</span> ({newGymSlug || 'auto'})</div>
                    <div>Estado / Plan: <span className="text-white">{newGymStatus}</span> ? <span className="text-white">{newGymPlan}</span> ? <span className="text-white">{newGymTrialDays} d?as</span> ? M?x. <span className="text-white">{newGymMaxAth}</span> atletas</div>
                    <div>Administrador: <span className="text-white">{newGymAdminName || '?'}</span> ({newGymAdminEmail || '?'})</div>
                    <div className="pt-1 text-[11px] text-zinc-400">Marca (logo, colores y tipograf?a): se configura en el panel del administrador del gimnasio tras el alta.</div>
                  </div>
                )}

                <div className="flex items-center justify-between gap-3 pt-1">
                  {createStep > 1 ? (
                    <button
                      type="button"
                      onClick={() => setCreateStep((prev) => (prev - 1) as 1 | 2 | 3)}
                      className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                    >
                      Atr?s
                    </button>
                  ) : (
                    <span />
                  )}

                  {createStep < 3 ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (createStep === 1 && newGymName.trim().length < 2) return;
                        setCreateStep((prev) => (prev + 1) as 1 | 2 | 3);
                      }}
                      className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
                    >
                      Siguiente
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={Boolean(savingTenantId)}
                      className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
                    >
                      {savingTenantId ? 'Creando...' : 'Crear gimnasio y admin'}
                    </button>
                  )}
                </div>
              </form>
            )}

            <div className="rounded-2xl border border-white/10 bg-[#12141A] overflow-hidden">
              <div className="p-4 border-b border-white/10 flex items-center justify-between">
                <h2 className="text-sm font-bold text-white">
            {editingTenant && (
              <form
                ref={editTenantFormRef}
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleUpdateTenant(editingTenant.id, {
                    brandName: tenantBrand.trim() || editingTenant.brandName,
                    customDomain: tenantDomain.trim() || undefined,
                    maxAthletes: Number(tenantMaxAth) || 200,
                  });
                }}
                className="mb-4 rounded-2xl border border-amber-500/30 bg-zinc-950/90 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-bold text-white">
                    Editar gimnasio: <span className="text-amber-400">{editingTenant.brandName}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingTenant(null)}
                    className="text-xs text-zinc-400 hover:text-white"
                  >
                    Cerrar
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Nombre comercial</label>
                    <input
                      value={tenantBrand}
                      onChange={(e) => setTenantBrand(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Dominio personalizado (opcional)</label>
                    <input
                      value={tenantDomain}
                      onChange={(e) => setTenantDomain(e.target.value)}
                      placeholder="gym.midominio.com"
                      className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">M?ximo de atletas</label>
                    <input
                      type="number"
                      min={1}
                      value={tenantMaxAth}
                      onChange={(e) => setTenantMaxAth(Number(e.target.value) || 200)}
                      className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingTenant(null)}
                    className="min-h-[36px] px-3 rounded-xl border border-white/10 text-xs text-zinc-300 hover:bg-white/5"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingTenantId === editingTenant.id}
                    className="min-h-[36px] px-4 rounded-xl bg-amber-500 text-xs font-semibold text-black hover:bg-amber-400 disabled:opacity-50"
                  >
                    {savingTenantId === editingTenant.id ? 'Guardando...' : 'Guardar cambios'}
                  </button>
                </div>
              </form>
            )}

            Tenants registrados en TITAN GYM OS</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-white/10 text-xs text-zinc-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Gimnasio</th>
                      <th className="px-4 py-3 font-medium">Slug</th>
                      <th className="px-4 py-3 font-medium text-right">Atletas</th>
                      <th className="px-4 py-3 font-medium text-right">Coaches</th>
                      <th className="px-4 py-3 font-medium">Plan</th>
                      <th className="px-4 py-3 font-medium">Estado</th>
                      <th className="px-4 py-3 font-medium text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {metrics.tenants.map((t) => (
                      <tr key={t.id} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3 font-semibold text-white">{t.brandName}</td>
                        <td className="px-4 py-3 font-mono-tabular text-xs text-zinc-400">{t.slug}</td>
                        <td className="px-4 py-3 font-mono-tabular text-right text-zinc-200">{t.athletesCount}</td>
                        <td className="px-4 py-3 font-mono-tabular text-right text-zinc-200">{t.trainersCount}</td>
                        <td className="px-4 py-3">
                          <select
                            aria-label={`Plan de ${t.brandName}`}
                            value={t.plan}
                            onChange={(e) => void handleUpdateTenant(t.id, { plan: e.target.value })}
                            className="min-h-[36px] rounded-lg border border-white/10 bg-black/40 px-2.5 text-xs text-white"
                          >
                            {plans.map((pl) => (
                              <option key={pl.id} value={pl.code}>
                                {pl.name} (${pl.priceUsd})
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            aria-label={`Estado de ${t.brandName}`}
                            value={t.status}
                            onChange={(e) => void handleUpdateTenant(t.id, { status: e.target.value as TenantStatus })}
                            className="min-h-[36px] rounded-lg border border-white/10 bg-black/40 px-2.5 text-xs text-white"
                          >
                            <option value="trial">Trial</option>
                            <option value="active">Activo</option>
                            <option value="suspended">Suspendido</option>
                          </select>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1">
                            {[7, 14, 30].map((days) => (
                              <button
                                key={days}
                                type="button"
                                disabled={savingTenantId === t.id}
                                onClick={async () => {
                                  setSavingTenantId(t.id);
                                  setTrialHistory((prev) => ({
                                    ...prev,
                                    [t.id]: t.trialEndsAt ?? null,
                                  }));
                                  try {
                                    await handleUpdateTenant(t.id, { extendTrialDays: days });
                                  } finally {
                                    setSavingTenantId(null);
                                  }
                                }}
                                className="rounded-md border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-40"
                                title={`Extender prueba +${days} d?as`}
                              >
                                +{days}d
                              </button>
                            ))}
                            {Object.prototype.hasOwnProperty.call(trialHistory, t.id) && (
                              <button
                                type="button"
                                disabled={savingTenantId === t.id}
                                onClick={async () => {
                                  const previousDate = trialHistory[t.id] ?? null;
                                  setSavingTenantId(t.id);
                                  try {
                                    await handleUpdateTenant(t.id, { trialEndsAt: previousDate });
                                    setTrialHistory((prev) => {
                                      const next = { ...prev };
                                      delete next[t.id];
                                      return next;
                                    });
                                  } finally {
                                    setSavingTenantId(null);
                                  }
                                }}
                                className="rounded-md border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] font-medium text-zinc-200 hover:bg-white/15 disabled:opacity-40"
                                title="Volver a la fecha de vencimiento anterior"
                              >
                                Deshacer
                              </button>
                            )}
                          </div>
                          {t.trialEndsAt && t.status === 'trial' && (
                            <div className="mt-1 text-[10px] text-white/50">
                              Vence: {new Date(t.trialEndsAt).toLocaleDateString('es-ES')}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTenant(t);
                                setTenantBrand(t.brandName);
                                setTenantDomain((t as { customDomain?: string }).customDomain || '');
                                setTenantMaxAth((t as { maxAthletes?: number }).maxAthletes || 200);
                                setShowCreateTenant(false);
                                setTimeout(() => editTenantFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
                              }}
                              className="min-h-[34px] px-2.5 rounded-lg border border-white/10 text-xs text-zinc-300 hover:text-white hover:bg-white/5 inline-flex items-center gap-1"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>Editar</span>
                            </button>
                            {confirmDeleteTenantId === t.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteTenant(t.id)}
                                  className="min-h-[34px] px-2.5 rounded-lg bg-rose-500 text-xs font-semibold text-white"
                                >
                                  Confirmar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteTenantId(null)}
                                  className="min-h-[34px] px-2 rounded-lg border border-white/10 text-xs text-zinc-300"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteTenantId(t.id)}
                                className="min-h-[34px] px-2.5 rounded-lg text-xs text-zinc-400 hover:text-rose-300 hover:bg-white/5 inline-flex items-center gap-1"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {tab === 'plans' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-4">
              {plans.map((p) => (
                <div
                  key={p.id}
                  className={`rounded-2xl border p-5 flex flex-col justify-between space-y-4 ${
                    p.highlight ? 'border-amber-500/50 bg-[#15171E]' : 'border-white/10 bg-[#12141A]'
                  } ${!p.active ? 'opacity-65' : ''}`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold text-white">{p.name}</h3>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          {p.audience} · Código: <span className="font-mono-tabular">{p.code}</span>
                        </p>
                      </div>
                      <span className="font-mono-tabular text-xs text-zinc-300">
                        {p.active ? 'Activo' : 'Oculto'}
                      </span>
                    </div>

                    <div className="flex items-baseline gap-2">
                      <span className="font-mono-tabular text-3xl font-bold text-white">${p.priceUsd}</span>
                      <span className="text-xs text-zinc-400">
                        USD / {p.billingCycle === 'annual' ? 'año' : 'mes'} · Máx. {p.maxAthletes} atletas
                      </span>
                    </div>

                    <ul className="space-y-1.5 text-xs text-zinc-300">
                      {p.features.map((f) => (
                        <li key={f}>· {f}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => startEditPlan(p)}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-white/10 bg-white/5 text-xs text-zinc-200 hover:bg-white/10"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Editar</span>
                    </button>

                    {confirmDeletePlanId === p.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleDeletePlan(p.id)}
                          className="min-h-[34px] px-2.5 rounded-lg bg-rose-500 text-xs font-semibold text-white"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePlanId(null)}
                          className="min-h-[34px] px-2 rounded-lg border border-white/10 text-xs text-zinc-300"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePlanId(p.id)}
                        className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg text-xs text-zinc-400 hover:text-rose-300 hover:bg-white/5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Borrar</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleSavePlan}
              className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#12141A] p-5 space-y-3.5 sticky top-20"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">
                  {editingPlanId ? `Editar plan "${planName}"` : 'Nuevo plan comercial SaaS'}
                </h3>
                {editingPlanId && (
                  <button type="button" onClick={resetPlanForm} className="text-xs text-zinc-400 hover:text-white inline-flex items-center gap-1">
                    <X className="w-3.5 h-3.5" />
                    <span>Cancelar</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Nombre del plan</label>
                  <input
                    required
                    value={planName}
                    onChange={(e) => setPlanName(e.target.value)}
                    placeholder="Ej. Enterprise"
                    className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Código único</label>
                  <input
                    required
                    disabled={Boolean(editingPlanId)}
                    value={planCode}
                    onChange={(e) => setPlanCode(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                    placeholder="enterprise"
                    className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 font-mono-tabular text-sm text-white disabled:opacity-50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Público objetivo / subtítulo</label>
                <input
                  required
                  value={planAudience}
                  onChange={(e) => setPlanAudience(e.target.value)}
                  placeholder="Para cadenas con múltiples sedes"
                  className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Precio (USD)</label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="1"
                    value={planPriceUsd}
                    onChange={(e) => setPlanPriceUsd(Number(e.target.value))}
                    className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 font-mono-tabular text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Ciclo</label>
                  <select
                    value={planCycle}
                    onChange={(e) => setPlanCycle(e.target.value as 'monthly' | 'annual')}
                    className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                  >
                    <option value="monthly">Mensual</option>
                    <option value="annual">Anual</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Máx. atletas</label>
                  <input
                    type="number"
                    required
                    min={10}
                    max={10000}
                    value={planMaxAthletes}
                    onChange={(e) => setPlanMaxAthletes(Number(e.target.value))}
                    className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 font-mono-tabular text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Características (una por línea)</label>
                <textarea
                  required
                  rows={4}
                  value={planFeaturesText}
                  onChange={(e) => setPlanFeaturesText(e.target.value)}
                  placeholder={'Hasta 1000 atletas\nDominio propio incluido\nSoporte prioritario 24/7'}
                  className="w-full rounded-xl border border-white/10 bg-black/40 p-3 text-sm text-white"
                />
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-300">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={planHighlight} onChange={(e) => setPlanHighlight(e.target.checked)} className="accent-amber-500" />
                  <span>Plan recomendado</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={planActive} onChange={(e) => setPlanActive(e.target.checked)} className="accent-amber-500" />
                  <span>Visible para nuevos clientes</span>
                </label>
              </div>

              <button
                type="submit"
                className="w-full min-h-[46px] rounded-xl bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>{editingPlanId ? 'Guardar cambios del plan' : 'Crear plan'}</span>
              </button>
            </form>
          </div>
        )}
      </main>

      <ResetPasswordModal
        targetUser={resetTarget}
        onClose={() => setResetTarget(null)}
        onSuccess={(msg) => {
          setNotice(msg);
          void loadAll();
        }}
      />
    </div>
  );
};
