import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  DollarSign,
  Download,
  FileSpreadsheet,
  Printer,
  UserCheck,
  Users,
} from 'lucide-react';
import { useTitanStore } from '../store/useTitanStore';

type ReportSubTab = 'cartera' | 'coaches' | 'ingresos' | 'asistencia';

interface AthletePaymentRow {
  athleteId: string;
  name: string;
  email: string;
  active: boolean;
  planName: string;
  planDescription?: string;
  billingCycle?: string;
  sessionsPerWeek?: number | null;
  joinedAt?: string;
  coachName?: string;
  planPrice: number;
  currency: string;
  billingStatus: 'vigente' | 'por_vencer' | 'impago';
  daysOverdue: number;
  pendingBalance: number;
  lastPaymentDate: string | null;
  lastPaymentAmount: number;
  lastPaymentMethod: string | null;
  validUntil: string | null;
}

interface CoachReportRow {
  coachId: string;
  name: string;
  email: string;
  active: boolean;
  assignedAthletesCount: number;
  activeProgramsCount: number;
  completedSessions30d: number;
  adherencePct: number;
  inactiveAssignedCount: number;
  avgRpe: number | null;
}

interface RevenueTransaction {
  id: string;
  paidAt: string;
  athleteName: string;
  athleteEmail: string;
  planName: string;
  planDescription?: string;
  billingCycle?: string;
  sessionsPerWeek?: number | null;
  joinedAt?: string;
  coachName?: string;
  method: string;
  reference: string;
  amount: number;
  currency: string;
}

interface AttendanceRow {
  athleteId: string;
  name: string;
  email: string;
  active: boolean;
  sessions30d: number;
  checkIns30d: number;
  lastActivityAt: string | null;
  daysAbsent: number;
  riskLevel: 'optimo' | 'medio' | 'alto';
  latestWeightKg: number | null;
  weightDeltaKg: number | null;
}

function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<string | number | null>>) {
  const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\r\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const ReportsAnalyticsTab: React.FC<{ isStaff?: boolean; onNotice?: (msg: string) => void }> = ({
  isStaff = false,
  onNotice,
}) => {
  const apiFetch = useTitanStore((s) => s.apiFetch);
  const tenant = useTitanStore((s) => s.tenant);

  const [subTab, setSubTab] = useState<ReportSubTab>('cartera');
  const [loading, setLoading] = useState(false);

  // Cartera state
  const [carteraFilter, setCarteraFilter] = useState<'all' | 'vigente' | 'por_vencer' | 'impago'>('all');
  const [carteraSummary, setCarteraSummary] = useState({
    totalAthletes: 0,
    vigentes: 0,
    porVencer: 0,
    impagos: 0,
    totalPendingAmount: 0,
  });
  const [carteraItems, setCarteraItems] = useState<AthletePaymentRow[]>([]);

  // Modal registrar pago
  const [payingAthlete, setPayingAthlete] = useState<AthletePaymentRow | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<'efectivo' | 'transferencia' | 'tarjeta' | 'otro'>('efectivo');
  const [payReference, setPayReference] = useState('');
  const [payMonths, setPayMonths] = useState(1);
  const [savingPay, setSavingPay] = useState(false);

  // Coaches state
  const [coachesReport, setCoachesReport] = useState<CoachReportRow[]>([]);

  // Ingresos state
  const [dateFrom, setDateFrom] = useState(() => new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [revenueTotal, setRevenueTotal] = useState(0);
  const [revenueMethods, setRevenueMethods] = useState<Array<{ method: string; count: number; total: number }>>([]);
  const [transactions, setTransactions] = useState<RevenueTransaction[]>([]);

  // Asistencia state
  const [attendanceRows, setAttendanceRows] = useState<AttendanceRow[]>([]);

  const fetchCartera = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<any>('/api/gym/reports/athletes-payments');
      if (data.success) {
        setCarteraSummary(data.summary);
        setCarteraItems(data.items || []);
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  const fetchCoaches = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<any>('/api/gym/reports/coaches');
      if (data.success) setCoachesReport(data.coaches || []);
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  const fetchRevenue = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<any>(`/api/gym/reports/revenue?from=${dateFrom}&to=${dateTo}`);
      if (data.success) {
        setRevenueTotal(data.totalCollected || 0);
        setRevenueMethods(data.byMethod || []);
        setTransactions(data.transactions || []);
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch, dateFrom, dateTo]);

  const fetchAttendance = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<any>('/api/gym/reports/attendance');
      if (data.success) setAttendanceRows(data.rows || []);
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    if (subTab === 'cartera') void fetchCartera();
    if (subTab === 'coaches' && !isStaff) void fetchCoaches();
    if (subTab === 'ingresos' && !isStaff) void fetchRevenue();
    if (subTab === 'asistencia') void fetchAttendance();
  }, [subTab, isStaff, fetchCartera, fetchCoaches, fetchRevenue, fetchAttendance]);

  const handleRegisterPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingAthlete) return;
    setSavingPay(true);
    try {
      const data = await apiFetch<any>('/api/gym/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: payingAthlete.athleteId,
          amount: Number(payAmount),
          currency: payingAthlete.currency || tenant?.currency || 'USD',
          method: payMethod,
          reference: payReference,
          monthsCovered: payMonths,
        }),
      });
      if (data?.success) {
        onNotice?.(`Pago registrado para ${payingAthlete.name}.`);
        setPayingAthlete(null);
        setPayReference('');
        await fetchCartera();
      }
    } finally {
      setSavingPay(false);
    }
  };

  const handleExportCurrentCsv = () => {
    const slug = tenant?.slug || 'titan-gym';
    const stamp = new Date().toISOString().slice(0, 10);
    if (subTab === 'cartera') {
      downloadCsvFile(
        `reporte-cartera-${slug}-${stamp}.csv`,
        ['Atleta', 'Email', 'Ingreso', 'Coach', 'Cuenta', 'Plan', 'Descripcion_Plan', 'Estado_Pago', 'Dias_Mora', 'Saldo_Pendiente', 'Ultimo_Pago', 'Vence'],
        carteraItems.map((i) => [
          i.name,
          i.email,
          i.planName,
          i.billingStatus.toUpperCase(),
          i.daysOverdue,
          i.pendingBalance,
          i.lastPaymentDate ? i.lastPaymentDate.slice(0, 10) : 'Sin pagos',
          i.validUntil ? i.validUntil.slice(0, 10) : '-',
        ]),
      );
    } else if (subTab === 'coaches') {
      downloadCsvFile(
        `reporte-coaches-${slug}-${stamp}.csv`,
        ['Coach', 'Email', 'Atletas_Asignados', 'Programas_Activos', 'Sesiones_30d', 'Adherencia_Pct', 'Inactivos_7d', 'RPE_Promedio'],
        coachesReport.map((c) => [
          c.name,
          c.email,
          c.assignedAthletesCount,
          c.activeProgramsCount,
          c.completedSessions30d,
          c.adherencePct,
          c.inactiveAssignedCount,
          c.avgRpe ?? '-',
        ]),
      );
    } else if (subTab === 'ingresos') {
      downloadCsvFile(
        `reporte-ingresos-${slug}-${dateFrom}-a-${dateTo}.csv`,
        ['Fecha', 'Atleta', 'Plan', 'Metodo', 'Referencia', 'Monto', 'Moneda'],
        transactions.map((t) => [
          t.paidAt.slice(0, 10),
          t.athleteName,
          t.planName,
          t.method,
          t.reference,
          t.amount,
          t.currency,
        ]),
      );
    } else {
      downloadCsvFile(
        `reporte-asistencia-${slug}-${stamp}.csv`,
        ['Atleta', 'Email', 'Sesiones_30d', 'CheckIns_30d', 'Dias_Ausente', 'Riesgo', 'Peso_Actual_Kg', 'Variacion_Kg'],
        attendanceRows.map((r) => [
          r.name,
          r.email,
          r.sessions30d,
          r.checkIns30d,
          r.daysAbsent,
          r.riskLevel.toUpperCase(),
          r.latestWeightKg ?? '-',
          r.weightDeltaKg ?? '-',
        ]),
      );
    }
  };

  const filteredCartera =
    carteraFilter === 'all' ? carteraItems : carteraItems.filter((i) => i.billingStatus === carteraFilter);

  return (
    <div className="space-y-6">
      {/* Encabezado y Acciones */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5" style={{ color: 'var(--titan-primary)' }} />
            Centro de Reportes Operativos y Financieros
          </h2>
          <p className="text-sm text-zinc-400">
            Control de cartera, cobranzas, productividad de coaches, caja y asistencia de {tenant?.brandName}.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCurrentCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-3.5 min-h-[40px] text-xs font-semibold text-white"
          >
            <Download className="w-4 h-4" />
            Exportar Excel / CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl px-3.5 min-h-[40px] text-xs font-semibold text-zinc-950"
            style={{ backgroundColor: 'var(--titan-primary)' }}
          >
            <Printer className="w-4 h-4" />
            Imprimir / PDF
          </button>
        </div>
      </div>

      {/* Sub-pestañas */}
      <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3">
        {[
          { id: 'cartera' as ReportSubTab, label: 'Cartera: Vigentes vs. Impagos', icon: Users, hideStaff: false },
          { id: 'coaches' as ReportSubTab, label: 'Rendimiento de Coaches', icon: UserCheck, hideStaff: true },
          { id: 'ingresos' as ReportSubTab, label: 'Ingresos y Caja', icon: DollarSign, hideStaff: true },
          { id: 'asistencia' as ReportSubTab, label: 'Asistencia y Retención', icon: Activity, hideStaff: false },
        ]
          .filter((t) => !(isStaff && t.hideStaff))
          .map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-2 px-4 min-h-[40px] rounded-xl text-xs font-semibold transition-colors ${
                  active ? 'text-zinc-950' : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                }`}
                style={active ? { backgroundColor: 'var(--titan-primary)' } : undefined}
              >
                <Icon className="w-4 h-4" />
                {t.label}
              </button>
            );
          })}
      </div>

      {/* ==================================================================== */}
      {/* 1. CARTERA DE ATLETAS: VIGENTES VS IMPAGOS                           */}
      {/* ==================================================================== */}
      {subTab === 'cartera' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-white/10 p-4" style={{ backgroundColor: 'var(--titan-surface)' }}>
              <div className="text-xs text-zinc-400">Atletas Vigentes</div>
              <div className="mt-1 text-2xl font-bold text-emerald-400">{carteraSummary.vigentes}</div>
            </div>
            <div className="rounded-2xl border border-white/10 p-4" style={{ backgroundColor: 'var(--titan-surface)' }}>
              <div className="text-xs text-zinc-400">Por Vencer (≤ 5 días)</div>
              <div className="mt-1 text-2xl font-bold text-amber-400">{carteraSummary.porVencer}</div>
            </div>
            <div className="rounded-2xl border border-white/10 p-4" style={{ backgroundColor: 'var(--titan-surface)' }}>
              <div className="text-xs text-zinc-400">Impagos / En Mora</div>
              <div className="mt-1 text-2xl font-bold text-rose-400">{carteraSummary.impagos}</div>
            </div>
            <div className="rounded-2xl border border-white/10 p-4" style={{ backgroundColor: 'var(--titan-surface)' }}>
              <div className="text-xs text-zinc-400">Saldo Pendiente Estimado</div>
              <div className="mt-1 text-2xl font-bold text-white">
                ${carteraSummary.totalPendingAmount.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Filtros rápidos */}
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'all', label: `Todos (${carteraItems.length})` },
              { id: 'vigente', label: `Vigentes (${carteraSummary.vigentes})` },
              { id: 'por_vencer', label: `Por vencer (${carteraSummary.porVencer})` },
              { id: 'impago', label: `Impagos (${carteraSummary.impagos})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setCarteraFilter(f.id as typeof carteraFilter)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                  carteraFilter === f.id ? 'bg-white text-zinc-950 font-semibold' : 'bg-white/5 text-zinc-400 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-white/10 overflow-hidden" style={{ backgroundColor: 'var(--titan-surface)' }}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-white/5 text-xs uppercase text-zinc-400">
                  <tr>
                    <th className="px-4 py-3">Atleta</th>
                    <th className="px-4 py-3">Plan</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3">Mora / Vencimiento</th>
                    <th className="px-4 py-3">Saldo Pendiente</th>
                    <th className="px-4 py-3 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-zinc-300">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-zinc-500">Cargando cartera...</td>
                    </tr>
                  ) : filteredCartera.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-zinc-500">No hay atletas en esta categoría.</td>
                    </tr>
                  ) : (
                    filteredCartera.map((row) => (
                      <tr key={row.athleteId} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-white">{row.name}</div>
                          <div className="text-xs text-zinc-500">{row.email}</div>
                          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-zinc-400">
                            <span>Ingreso: {row.joinedAt ? new Date(row.joinedAt).toLocaleDateString() : '-'}</span>
                            <span>Coach: <strong className="text-zinc-300">{row.coachName || 'Sin asignar'}</strong></span>
                          </div>
                        </td>
                        <td className="px-4 py-3 max-w-xs">
                          <div className="text-xs font-semibold text-white">
                            {row.planName}{row.planPrice > 0 ? ` (${row.planPrice}/${row.billingCycle || 'mes'})` : ''}
                          </div>
                          {row.planDescription && (
                            <div className="mt-0.5 text-[11px] text-zinc-400 leading-snug">{row.planDescription}</div>
                          )}
                          {row.sessionsPerWeek ? (
                            <div className="mt-0.5 text-[11px] text-zinc-500">{row.sessionsPerWeek} sesiones/semana</div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 space-y-1.5">
                          <div>
                            <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${row.active ? 'bg-sky-500/15 text-sky-300' : 'bg-zinc-500/20 text-zinc-400'}`}>
                              {row.active ? 'Activo' : 'Inactivo'}
                            </span>
                          </div>
                          <div>
                            {row.billingStatus === 'vigente' && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Al día
                              </span>
                            )}
                            {row.billingStatus === 'por_vencer' && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-300">
                                <Clock className="w-3.5 h-3.5" /> Por vencer
                              </span>
                            )}
                            {row.billingStatus === 'impago' && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-xs font-medium text-rose-300">
                                <AlertCircle className="w-3.5 h-3.5" /> Impago
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {row.billingStatus === 'impago'
                            ? `${row.daysOverdue} día(s) de mora`
                            : row.validUntil
                              ? `Vence: ${new Date(row.validUntil).toLocaleDateString()}`
                              : 'Al día'}
                        </td>
                        <td className="px-4 py-3 font-semibold text-white">
                          {row.pendingBalance > 0 ? `$${row.pendingBalance.toLocaleString()}` : '$0'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setPayingAthlete(row);
                              setPayAmount(row.planPrice || 50);
                              setPayMonths(1);
                            }}
                            className="rounded-lg bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            Registrar Pago
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal rápido Registrar Pago */}
      {payingAthlete && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleRegisterPayment(e)}
            className="w-full max-w-md rounded-2xl border border-white/15 p-6 space-y-4"
            style={{ backgroundColor: 'var(--titan-surface)' }}
          >
            <h3 className="text-lg font-bold text-white">Registrar Pago · {payingAthlete.name}</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Monto ({payingAthlete.currency})</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Meses cubiertos</label>
                <input
                  type="number"
                  min={1}
                  max={24}
                  required
                  value={payMonths}
                  onChange={(e) => setPayMonths(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Método de pago</label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}
                className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-white"
              >
                <option value="efectivo">Efectivo</option>
                <option value="transferencia">Transferencia</option>
                <option value="tarjeta">Tarjeta</option>
                <option value="otro">Otro</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Referencia / Comprobante (opcional)</label>
              <input
                type="text"
                value={payReference}
                onChange={(e) => setPayReference(e.target.value)}
                placeholder="Ej. Transferencia #4821"
                className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayingAthlete(null)}
                className="px-4 py-2 rounded-xl bg-white/10 text-xs font-semibold text-zinc-200"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingPay}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-950"
                style={{ backgroundColor: 'var(--titan-primary)' }}
              >
                {savingPay ? 'Guardando...' : 'Confirmar Pago'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================================================================== */}
      {/* 2. RENDIMIENTO DE COACHES                                            */}
      {/* ==================================================================== */}
      {subTab === 'coaches' && !isStaff && (
        <div className="rounded-2xl border border-white/10 overflow-hidden" style={{ backgroundColor: 'var(--titan-surface)' }}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-white/5 text-xs uppercase text-zinc-400">
                <tr>
                  <th className="px-4 py-3">Coach</th>
                  <th className="px-4 py-3">Atletas Asignados</th>
                  <th className="px-4 py-3">Programas Activos</th>
                  <th className="px-4 py-3">Sesiones (30d)</th>
                  <th className="px-4 py-3">Adherencia</th>
                  <th className="px-4 py-3">Inactivos (&gt;7d)</th>
                  <th className="px-4 py-3">RPE Prom.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-zinc-300">
                {coachesReport.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-zinc-500">No hay coaches registrados.</td>
                  </tr>
                ) : (
                  coachesReport.map((c) => (
                    <tr key={c.coachId} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-white">{c.name}</div>
                        <div className="text-xs text-zinc-500">{c.email}</div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-white">{c.assignedAthletesCount}</td>
                      <td className="px-4 py-3">{c.activeProgramsCount}</td>
                      <td className="px-4 py-3">{c.completedSessions30d}</td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-emerald-400">{c.adherencePct}%</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={c.inactiveAssignedCount > 0 ? 'text-amber-400 font-semibold' : 'text-zinc-400'}>
                          {c.inactiveAssignedCount}
                        </span>
                      </td>
                      <td className="px-4 py-3">{c.avgRpe ?? '-'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* 3. INGRESOS Y CAJA                                                   */}
      {/* ==================================================================== */}
      {subTab === 'ingresos' && !isStaff && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-white/10 p-4" style={{ backgroundColor: 'var(--titan-surface)' }}>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Desde</label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Hasta</label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => void fetchRevenue()}
              className="px-4 min-h-[36px] rounded-xl text-xs font-semibold text-zinc-950"
              style={{ backgroundColor: 'var(--titan-primary)' }}
            >
              Filtrar Período
            </button>
            <div className="ml-auto text-right">
              <div className="text-xs text-zinc-400">Total Recaudado en Período</div>
              <div className="text-2xl font-bold text-emerald-400">${revenueTotal.toLocaleString()}</div>
            </div>
          </div>

          {revenueMethods.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {revenueMethods.map((m) => (
                <div key={m.method} className="rounded-xl border border-white/10 p-3.5" style={{ backgroundColor: 'var(--titan-surface)' }}>
                  <div className="text-xs uppercase text-zinc-400">{m.method} ({m.count})</div>
                  <div className="mt-1 text-lg font-bold text-white">${m.total.toLocaleString()}</div>
                </div>
              ))}
            </div>
          )}

          <div className="rounded-2xl border border-white/10 overflow-hidden" style={{ backgroundColor: 'var(--titan-surface)' }}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-white/5 text-xs uppercase text-zinc-400">
                  <tr>
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3">Atleta</th>
                    <th className="px-4 py-3">Plan</th>
                    <th className="px-4 py-3">Método</th>
                    <th className="px-4 py-3">Referencia</th>
                    <th className="px-4 py-3 text-right">Monto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-zinc-300">
                  {transactions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-zinc-500">
                        Sin pagos registrados en el rango seleccionado.
                      </td>
                    </tr>
                  ) : (
                    transactions.map((t) => (
                      <tr key={t.id} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3 text-xs">{new Date(t.paidAt).toLocaleDateString()}</td>
                        <td className="px-4 py-3 font-medium text-white">{t.athleteName}</td>
                        <td className="px-4 py-3 text-xs">{t.planName}</td>
                        <td className="px-4 py-3 text-xs uppercase">{t.method}</td>
                        <td className="px-4 py-3 text-xs text-zinc-400">{t.reference || '-'}</td>
                        <td className="px-4 py-3 text-right font-semibold text-emerald-400">
                          ${t.amount.toLocaleString()} {t.currency}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* 4. ASISTENCIA Y RETENCIÓN                                            */}
      {/* ==================================================================== */}
      {subTab === 'asistencia' && (
        <div className="rounded-2xl border border-white/10 overflow-hidden" style={{ backgroundColor: 'var(--titan-surface)' }}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-white/5 text-xs uppercase text-zinc-400">
                <tr>
                  <th className="px-4 py-3">Atleta</th>
                  <th className="px-4 py-3">Sesiones (30d)</th>
                  <th className="px-4 py-3">Check-ins (30d)</th>
                  <th className="px-4 py-3">Días Ausente</th>
                  <th className="px-4 py-3">Riesgo Abandono</th>
                  <th className="px-4 py-3">Progreso Peso</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-zinc-300">
                {attendanceRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-zinc-500">Sin datos de asistencia.</td>
                  </tr>
                ) : (
                  attendanceRows.map((r) => (
                    <tr key={r.athleteId} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-white">{r.name}</div>
                        <div className="text-xs text-zinc-500">{r.email}</div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-white">{r.sessions30d}</td>
                      <td className="px-4 py-3">{r.checkIns30d}</td>
                      <td className="px-4 py-3">{r.daysAbsent} d</td>
                      <td className="px-4 py-3">
                        {r.riskLevel === 'optimo' && (
                          <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs text-emerald-300">Óptimo</span>
                        )}
                        {r.riskLevel === 'medio' && (
                          <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs text-amber-300">Riesgo Medio</span>
                        )}
                        {r.riskLevel === 'alto' && (
                          <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-xs text-rose-300">Riesgo Alto</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {r.latestWeightKg !== null
                          ? `${r.latestWeightKg} kg ${r.weightDeltaKg !== null ? `(${r.weightDeltaKg > 0 ? '+' : ''}${r.weightDeltaKg} kg)` : ''}`
                          : '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};





