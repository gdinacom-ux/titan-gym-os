import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Building2,
  Dumbbell,
  Film,
  RefreshCw,
  Users,
} from 'lucide-react';
import { useTitanStore } from '../store/useTitanStore';

export interface GymAnalyticsOverview {
  scope: 'gym_admin';
  source: 'prisma' | 'local';
  generatedAt: string;
  kpis: {
    activeAthletes: number;
    totalAthletes: number;
    activeAthletesPct: number;
    totalTrainers: number;
    workoutsLast30Days: number;
    workoutsPrev30Days: number;
    workoutsDeltaPct: number;
    weeklyAttendanceRatePct: number;
    weeklyAttendanceDeltaPct: number;
  };
  planDistribution: Array<{
    planId: string;
    planName: string;
    athleteCount: number;
    sharePct: number;
    estimatedMrr: number;
  }>;
  weeklyAttendanceTrend: Array<{
    label: string;
    sessions: number;
    attendancePct: number;
  }>;
  dailyActivityLast14Days: Array<{
    date: string;
    label: string;
    completed: number;
  }>;
}

export interface SuperAdminAnalyticsOverview {
  scope: 'super_admin';
  source: 'prisma' | 'local';
  generatedAt: string;
  kpis: {
    activeTenants: number;
    trialTenants: number;
    suspendedTenants: number;
    totalTenants: number;
    activeTenantsPct: number;
    totalUsers: number;
    totalAthletes: number;
    totalTrainers: number;
    platformWorkoutsLast30Days: number;
    platformWorkoutsDeltaPct: number;
  };
  usersByRole: Array<{
    role: string;
    label: string;
    count: number;
    sharePct: number;
  }>;
  mediaVolume: {
    totalExercises: number;
    customMediaCount: number;
    gifCount: number;
    imageCount: number;
    videoCount: number;
    estimatedStorageMb: number;
  };
  tenantsByPlan: Array<{
    plan: string;
    label: string;
    count: number;
    sharePct: number;
  }>;
  weeklyPlatformSessions: Array<{
    label: string;
    sessions: number;
  }>;
}

export type AnalyticsOverviewResponse = GymAnalyticsOverview | SuperAdminAnalyticsOverview;

interface AnalyticsOverviewPanelProps {
  expectedScope: 'gym_admin' | 'super_admin';
}

const DeltaBadge: React.FC<{ deltaPct: number; suffix?: string }> = ({ deltaPct, suffix = 'vs 30d ant.' }) => {
  const positive = deltaPct >= 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[11px] font-mono-tabular font-semibold ${
        positive ? 'text-emerald-400' : 'text-rose-400'
      }`}
    >
      {positive ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
      <span>
        {positive ? '+' : ''}
        {deltaPct}%
      </span>
      <span className="text-zinc-500 font-sans font-normal ml-1">{suffix}</span>
    </span>
  );
};

export const AnalyticsOverviewPanel: React.FC<AnalyticsOverviewPanelProps> = ({ expectedScope }) => {
  const apiFetch = useTitanStore((s) => s.apiFetch);
  const [data, setData] = useState<AnalyticsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<AnalyticsOverviewResponse>('/api/analytics/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar las métricas analíticas.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  if (loading && !data) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#12141A] p-8 text-center text-sm text-zinc-400">
        Calculando métricas y agregaciones de rendimiento...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-500/30 bg-rose-950/20 p-5 flex items-center justify-between gap-4 text-xs text-rose-200">
        <span>{error}</span>
        <button
          type="button"
          onClick={() => void loadAnalytics()}
          className="px-3 py-1.5 rounded-lg bg-white/10 text-white hover:bg-white/15"
        >
          Reintentar
        </button>
      </div>
    );
  }

  if (!data || data.scope !== expectedScope) {
    return null;
  }

  if (data.scope === 'gym_admin') {
    const maxDaily = Math.max(1, ...data.dailyActivityLast14Days.map((d) => d.completed));
    const maxWeekly = Math.max(1, ...data.weeklyAttendanceTrend.map((w) => w.attendancePct));

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-amber-400" />
              <span>Métricas &amp; Rendimiento del Gimnasio</span>
            </h2>
            <p className="text-xs text-zinc-400">
              Indicadores operativos de los últimos 30 días, tasa de asistencia semanal y distribución por plan.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl border border-white/10 bg-white/5 text-xs font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div
            className="rounded-2xl border border-white/10 p-5 space-y-2"
            style={{ backgroundColor: 'var(--titan-surface)' }}
          >
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Atletas activos</span>
              <Users className="w-4 h-4 text-amber-400" />
            </div>
            <p className="font-mono-tabular text-3xl font-bold text-white">{data.kpis.activeAthletes}</p>
            <p className="text-[11px] text-zinc-400 font-mono-tabular">
              {data.kpis.activeAthletesPct}% activos ({data.kpis.totalAthletes} registrados)
            </p>
          </div>

          <div
            className="rounded-2xl border border-white/10 p-5 space-y-2"
            style={{ backgroundColor: 'var(--titan-surface)' }}
          >
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Entrenadores</span>
              <Dumbbell className="w-4 h-4 text-sky-400" />
            </div>
            <p className="font-mono-tabular text-3xl font-bold text-white">{data.kpis.totalTrainers}</p>
            <p className="text-[11px] text-zinc-400 font-mono-tabular">
              Ratio:{' '}
              {data.kpis.totalTrainers > 0
                ? `${Math.round((data.kpis.activeAthletes / data.kpis.totalTrainers) * 10) / 10} atletas/coach`
                : 'Sin asignar'}
            </p>
          </div>

          <div
            className="rounded-2xl border border-white/10 p-5 space-y-2"
            style={{ backgroundColor: 'var(--titan-surface)' }}
          >
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Entrenamientos (30 días)</span>
              <Activity className="w-4 h-4 text-emerald-400" />
            </div>
            <p className="font-mono-tabular text-3xl font-bold text-white">{data.kpis.workoutsLast30Days}</p>
            <DeltaBadge deltaPct={data.kpis.workoutsDeltaPct} />
          </div>

          <div
            className="rounded-2xl border border-white/10 p-5 space-y-2"
            style={{ backgroundColor: 'var(--titan-surface)' }}
          >
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Asistencia semanal</span>
              <BarChart3 className="w-4 h-4 text-violet-400" />
            </div>
            <p className="font-mono-tabular text-3xl font-bold text-white">{data.kpis.weeklyAttendanceRatePct}%</p>
            <DeltaBadge deltaPct={data.kpis.weeklyAttendanceDeltaPct} suffix="vs sem. ant." />
          </div>
        </div>

        {/* Charts Row */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* 14-day workout completion bar chart */}
          <div
            className="lg:col-span-7 rounded-2xl border border-white/10 p-5 space-y-4"
            style={{ backgroundColor: 'var(--titan-surface)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">Volumen de entrenamientos completados (14 días)</h3>
                <p className="text-xs text-zinc-400">Sesiones registradas y cerradas por día</p>
              </div>
              <span className="font-mono-tabular text-xs text-amber-300">
                Total 30d: {data.kpis.workoutsLast30Days}
              </span>
            </div>

            <div className="h-44 flex items-end gap-1.5 pt-4 border-b border-white/10 pb-2">
              {data.dailyActivityLast14Days.map((day) => {
                const heightPct = Math.max(8, Math.round((day.completed / maxDaily) * 100));
                return (
                  <div key={day.date} className="flex-1 flex flex-col items-center gap-1.5 group">
                    <span className="text-[10px] font-mono-tabular text-zinc-400 opacity-75 group-hover:opacity-100 group-hover:text-white">
                      {day.completed}
                    </span>
                    <div className="w-full h-28 flex items-end">
                      <div
                        className="w-full rounded-t-md transition-all duration-300"
                        style={{
                          height: `${heightPct}%`,
                          backgroundColor: day.completed > 0 ? 'var(--titan-primary)' : 'rgba(255,255,255,0.08)',
                        }}
                        title={`${day.date}: ${day.completed} entrenamientos`}
                      />
                    </div>
                    <span className="text-[10px] font-mono-tabular text-zinc-500">{day.label}</span>
                  </div>
                );
              })}
            </div>

            {/* 4-week attendance trend */}
            <div className="pt-2 space-y-2.5">
              <p className="text-xs font-semibold text-zinc-300">Tendencia de asistencia últimas 4 semanas</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {data.weeklyAttendanceTrend.map((wk) => {
                  const barPct = Math.max(6, Math.round((wk.attendancePct / Math.max(100, maxWeekly)) * 100));
                  return (
                    <div key={wk.label} className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-zinc-400">{wk.label}</span>
                        <span className="font-mono-tabular font-semibold text-white">{wk.attendancePct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-400"
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                      <p className="text-[10px] font-mono-tabular text-zinc-500">{wk.sessions} sesiones</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Distribution of athletes by plan */}
          <div
            className="lg:col-span-5 rounded-2xl border border-white/10 p-5 space-y-4"
            style={{ backgroundColor: 'var(--titan-surface)' }}
          >
            <div>
              <h3 className="text-sm font-bold text-white">Distribución de atletas por plan</h3>
              <p className="text-xs text-zinc-400">Participación porcentual e ingreso mensual estimado</p>
            </div>

            {data.planDistribution.length === 0 ? (
              <p className="text-xs text-zinc-500 py-6 text-center">
                Aún no hay atletas registrados para calcular la distribución de planes.
              </p>
            ) : (
              <div className="space-y-3.5">
                {data.planDistribution.map((item) => (
                  <div key={item.planId} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-white truncate">{item.planName}</span>
                      <span className="font-mono-tabular text-zinc-300 shrink-0">
                        {item.athleteCount} ({item.sharePct}%)
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(4, item.sharePct)}%`,
                          backgroundColor: 'var(--titan-primary)',
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-zinc-500 font-mono-tabular">
                      <span>MRR estimado</span>
                      <span>${item.estimatedMrr.toLocaleString()}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // SUPER ADMIN GLOBAL ANALYTICS
  const maxSessions = Math.max(1, ...data.weeklyPlatformSessions.map((w) => w.sessions));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-amber-400" />
            <span>Métricas &amp; Rendimiento Global de Plataforma</span>
          </h2>
          <p className="text-xs text-zinc-400">
            Agregaciones anónimas de gimnasios activos, usuarios del ecosistema y volumen multimedia en Storage.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAnalytics()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl border border-white/10 bg-white/5 text-xs font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Actualizar</span>
        </button>
      </div>

      {/* Super Admin KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-white/10 bg-[#12141A] p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Gimnasios activos</span>
            <Building2 className="w-4 h-4 text-amber-400" />
          </div>
          <p className="font-mono-tabular text-3xl font-bold text-white">{data.kpis.activeTenants}</p>
          <p className="text-[11px] font-mono-tabular text-zinc-400">
            {data.kpis.activeTenantsPct}% de {data.kpis.totalTenants} · {data.kpis.trialTenants} en prueba
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#12141A] p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Usuarios totales</span>
            <Users className="w-4 h-4 text-sky-400" />
          </div>
          <p className="font-mono-tabular text-3xl font-bold text-white">{data.kpis.totalUsers}</p>
          <p className="text-[11px] font-mono-tabular text-zinc-400">
            {data.kpis.totalAthletes} atletas · {data.kpis.totalTrainers} coaches
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#12141A] p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Volumen multimedia</span>
            <Film className="w-4 h-4 text-violet-400" />
          </div>
          <p className="font-mono-tabular text-3xl font-bold text-white">{data.mediaVolume.totalExercises}</p>
          <p className="text-[11px] font-mono-tabular text-zinc-400">
            {data.mediaVolume.gifCount} GIFs · ~{data.mediaVolume.estimatedStorageMb} MB est.
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#12141A] p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Sesiones plataforma (30d)</span>
            <Activity className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="font-mono-tabular text-3xl font-bold text-white">{data.kpis.platformWorkoutsLast30Days}</p>
          <DeltaBadge deltaPct={data.kpis.platformWorkoutsDeltaPct} />
        </div>
      </div>

      {/* Distribution & Weekly Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#12141A] p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-white">Distribución de usuarios por rol</h3>
            <p className="text-xs text-zinc-400">Composición del ecosistema en todos los tenants</p>
          </div>
          <div className="space-y-3">
            {data.usersByRole.map((item) => (
              <div key={item.role} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-200 font-medium">{item.label}</span>
                  <span className="font-mono-tabular text-zinc-400">
                    {item.count} ({item.sharePct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-amber-400"
                    style={{ width: `${Math.max(4, item.sharePct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-white/10 space-y-2">
            <h4 className="text-xs font-semibold text-zinc-300">Desglose de activos multimedia</h4>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-white/10 bg-black/30 p-2.5">
                <p className="font-mono-tabular text-base font-bold text-amber-300">{data.mediaVolume.gifCount}</p>
                <p className="text-[10px] text-zinc-400">GIFs</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/30 p-2.5">
                <p className="font-mono-tabular text-base font-bold text-sky-300">{data.mediaVolume.imageCount}</p>
                <p className="text-[10px] text-zinc-400">Imágenes</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/30 p-2.5">
                <p className="font-mono-tabular text-base font-bold text-emerald-300">{data.mediaVolume.videoCount}</p>
                <p className="text-[10px] text-zinc-400">Videos</p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#12141A] p-5 space-y-5">
          <div>
            <h3 className="text-sm font-bold text-white">Gimnasios por plan SaaS</h3>
            <p className="text-xs text-zinc-400">Adopción por nivel de suscripción</p>
          </div>
          <div className="space-y-3">
            {data.tenantsByPlan.map((tp) => (
              <div key={tp.plan} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-white font-medium uppercase">{tp.label}</span>
                  <span className="font-mono-tabular text-zinc-300">
                    {tp.count} gym(s) · {tp.sharePct}%
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-400"
                    style={{ width: `${Math.max(6, tp.sharePct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-white/10 space-y-3">
            <p className="text-xs font-semibold text-zinc-300">Actividad semanal agregada (últimas 4 semanas)</p>
            <div className="h-32 flex items-end gap-4 pt-2">
              {data.weeklyPlatformSessions.map((wk) => {
                const hPct = Math.max(12, Math.round((wk.sessions / maxSessions) * 100));
                return (
                  <div key={wk.label} className="flex-1 flex flex-col items-center gap-1.5">
                    <span className="text-xs font-mono-tabular text-zinc-300">{wk.sessions}</span>
                    <div className="w-full h-20 flex items-end">
                      <div
                        className="w-full rounded-t-lg bg-amber-500/85"
                        style={{ height: `${hPct}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-mono-tabular text-zinc-500">{wk.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
