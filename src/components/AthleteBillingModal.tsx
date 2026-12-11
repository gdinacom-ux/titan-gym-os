import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CreditCard, Printer, Receipt, Trash2, X } from 'lucide-react';
import { useTitanStore } from '../store/useTitanStore';
import type { MembershipPlan, User } from '../types/titan';

interface AthletePaymentRow {
  id: string;
  amount: number;
  currency: string;
  method: string;
  status: string;
  reference: string | null;
  paidAt: string;
  validUntil: string | null;
  notes: string | null;
  subscription?: {
    membershipPlan?: {
      id: string;
      name: string;
      durationDays: number;
    } | null;
  } | null;
}

interface AthleteBillingModalProps {
  athlete: User | null;
  plan?: MembershipPlan;
  gymName?: string;
  onClose: () => void;
  onPaymentSaved?: (message: string) => void;
}

const methodLabels: Record<string, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  tarjeta: 'Tarjeta',
  otro: 'Otro',
};

export const AthleteBillingModal: React.FC<AthleteBillingModalProps> = ({
  athlete,
  plan,
  gymName,
  onClose,
  onPaymentSaved,
}) => {
  const apiFetch = useTitanStore((s) => s.apiFetch);
  const tenant = useTitanStore((s) => s.tenant);
  const resolvedGymName = tenant?.brandName || gymName || 'Titan Gym';

  const [payments, setPayments] = useState<AthletePaymentRow[]>([]);
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [amount, setAmount] = useState<string>('');
  const [currency, setCurrency] = useState<string>('USD');
  const [method, setMethod] = useState<'efectivo' | 'transferencia' | 'tarjeta' | 'otro'>('efectivo');
  const [monthsCovered, setMonthsCovered] = useState<number>(1);
  const [reference, setReference] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  const todayStr = new Date().toISOString().slice(0, 10);
  const sameDayPayments = payments.filter((p) => p.paidAt && p.paidAt.slice(0, 10) === todayStr);
  const latestValidUntil =
    payments
      .map((p) => (p.validUntil ? new Date(p.validUntil) : null))
      .filter((d): d is Date => Boolean(d && !Number.isNaN(d.getTime())))
      .sort((a, b) => b.getTime() - a.getTime())[0] || null;
  const hasActiveFutureCoverage = Boolean(latestValidUntil && latestValidUntil.getTime() > Date.now());

  const loadHistory = useCallback(async () => {
    if (!athlete) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ payments: AthletePaymentRow[] }>(
        `/api/gym/payments/athlete/${encodeURIComponent(athlete.id)}`,
      );
      setPayments(res.payments || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el historial de pagos.');
    } finally {
      setLoading(false);
    }
  }, [athlete, apiFetch]);

  useEffect(() => {
    if (athlete) {
      setAmount(plan ? String(plan.price) : '');
      setCurrency(plan?.currency || tenant?.currency || 'USD');
      setMethod('efectivo');
      setMonthsCovered(1);
      setReference('');
      setNotes('');
      setConfirmDuplicate(false);
      setConfirmDeleteId(null);
      void loadHistory();
    }
  }, [athlete, plan, tenant?.currency, loadHistory]);

  if (!athlete) return null;

  const handleRegisterPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Ingresa un monto válido mayor a 0.');
      return;
    }

    if ((sameDayPayments.length > 0 || hasActiveFutureCoverage) && !confirmDuplicate) {
      setConfirmDuplicate(true);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/gym/payments', {
        method: 'POST',
        body: JSON.stringify({
          userId: athlete.id,
          amount: numericAmount,
          currency,
          method,
          monthsCovered,
          reference: reference.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      });
      await loadHistory();
      onPaymentSaved?.(res.message || 'Pago registrado y membresía renovada.');
      setReference('');
      setNotes('');
      setConfirmDuplicate(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al registrar el pago.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePayment = async (paymentId: string) => {
    setDeletingId(paymentId);
    setError(null);
    try {
      const res = await apiFetch<{ message: string }>(`/api/gym/payments/${encodeURIComponent(paymentId)}`, {
        method: 'DELETE',
      });
      setConfirmDeleteId(null);
      await loadHistory();
      onPaymentSaved?.(res.message || 'Pago eliminado.');
    } catch (err) {
      setConfirmDeleteId(null);
      await loadHistory();
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el pago.');
    } finally {
      setDeletingId(null);
    }
  };

  const handlePrintReceipt = (p: AthletePaymentRow) => {
    const win = window.open('', '_blank', 'width=520,height=700');
    if (!win) return;
    const planName = p.subscription?.membershipPlan?.name || plan?.name || 'Membresía';
    const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Recibo ${p.id}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #111; padding: 28px; max-width: 440px; margin: 0 auto; }
    .header { border-bottom: 2px solid #111; padding-bottom: 12px; margin-bottom: 18px; }
    .title { font-size: 18px; font-weight: 700; margin: 0; }
    .sub { font-size: 12px; color: #555; margin-top: 4px; }
    .row { display: flex; justify-content: space-between; padding: 7px 0; border-bottom: 1px dashed #ddd; font-size: 13px; }
    .total { font-size: 18px; font-weight: 700; margin-top: 16px; padding: 12px; background: #f4f4f5; border-radius: 8px; display: flex; justify-content: space-between; }
    .footer { margin-top: 24px; font-size: 11px; color: #666; text-align: center; }
    @media print { button { display: none; } }
  </style>
</head>
<body>
  <div class="header">
    <p class="title">${resolvedGymName}</p>
    <p class="sub">Comprobante de Pago · #${p.id.slice(-10).toUpperCase()}</p>
  </div>
  <div class="row"><span>Atleta:</span><strong>${athlete.name}</strong></div>
  <div class="row"><span>Correo:</span><span>${athlete.email}</span></div>
  <div class="row"><span>Plan:</span><strong>${planName}</strong></div>
  <div class="row"><span>Fecha de pago:</span><span>${new Date(p.paidAt).toLocaleString('es-ES')}</span></div>
  <div class="row"><span>Método de pago:</span><span>${methodLabels[p.method] || p.method}</span></div>
  ${p.reference ? `<div class="row"><span>Referencia:</span><span>${p.reference}</span></div>` : ''}
  ${p.validUntil ? `<div class="row"><span>Vigencia hasta:</span><strong>${new Date(p.validUntil).toLocaleDateString('es-ES')}</strong></div>` : ''}
  ${p.notes ? `<div class="row"><span>Notas:</span><span>${p.notes}</span></div>` : ''}
  <div class="total"><span>TOTAL PAGADO</span><span>${p.currency} ${p.amount.toFixed(2)}</span></div>
  <p class="footer">Gracias por entrenar con nosotros · ${resolvedGymName}</p>
  <div style="text-align:center;margin-top:16px;">
    <button onclick="window.print()" style="padding:10px 18px;font-weight:bold;cursor:pointer;">Imprimir / Guardar PDF</button>
  </div>
</body>
</html>`;
    win.document.write(html);
    win.document.close();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div
        className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/15 p-6 space-y-6 shadow-2xl"
        style={{ backgroundColor: 'var(--titan-surface)' }}
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-300">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Cobros e Historial de Pagos · {resolvedGymName}</h3>
              <p className="text-xs text-zinc-400">
                {athlete.name} · {athlete.email}
                {plan ? ` · Plan: ${plan.name} (${plan.durationDays || 30} días)` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 px-4 py-2.5 text-xs text-rose-200">
            {error}
          </div>
        )}

        {/* Formulario de Nuevo Cobro */}
        <form onSubmit={handleRegisterPayment} className="rounded-xl border border-white/10 bg-black/25 p-4 space-y-4">
          <p className="text-xs font-bold uppercase tracking-wider text-zinc-300">
            Registrar nuevo cobro / renovar membresía
          </p>

          {(sameDayPayments.length > 0 || hasActiveFutureCoverage) && (
            <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 text-xs text-amber-200 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Control de cobros y vigencia</span>
              </div>
              {sameDayPayments.length > 0 && (
                <p>
                  • Este atleta ya tiene <strong>{sameDayPayments.length}</strong>{' '}
                  {sameDayPayments.length === 1 ? 'pago registrado hoy' : 'pagos registrados hoy'}.
                </p>
              )}
              {hasActiveFutureCoverage && latestValidUntil && (
                <p>
                  • Membresía vigente hasta <strong>{latestValidUntil.toLocaleDateString('es-ES')}</strong>. Si registras este abono, los nuevos días se sumarán a partir de esa fecha.
                </p>
              )}
              {confirmDuplicate && (
                <p className="font-bold text-amber-300 pt-1">
                  Confirmación requerida: haz clic en &quot;Confirmar pago adicional&quot; para registrar este abono.
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-zinc-400">Monto ({currency})</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setConfirmDuplicate(false);
                }}
                className="w-full min-h-[38px] rounded-lg border border-white/10 bg-zinc-950 px-3 text-white font-mono-tabular"
              />
            </label>

            <label className="space-y-1">
              <span className="text-zinc-400">Método de pago</span>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as 'efectivo' | 'transferencia' | 'tarjeta' | 'otro')}
                className="w-full min-h-[38px] rounded-lg border border-white/10 bg-zinc-950 px-3 text-white"
              >
                <option value="efectivo">Efectivo</option>
                <option value="transferencia">Transferencia</option>
                <option value="tarjeta">Tarjeta</option>
                <option value="otro">Otro</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-zinc-400">Ciclos cubiertos</span>
              <select
                value={monthsCovered}
                onChange={(e) => {
                  const cycles = Number(e.target.value);
                  setMonthsCovered(cycles);
                  setConfirmDuplicate(false);
                  if (plan) setAmount(String(Number((plan.price * cycles).toFixed(2))));
                }}
                className="w-full min-h-[38px] rounded-lg border border-white/10 bg-zinc-950 px-3 text-white"
              >
                {[1, 2, 3, 6, 12].map((c) => (
                  <option key={c} value={c}>
                    {c} {c === 1 ? 'ciclo' : 'ciclos'} ({c * (plan?.durationDays || 30)} días)
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-zinc-400">Referencia / Comprobante</span>
              <input
                type="text"
                placeholder="Opcional (ej. #4821)"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                className="w-full min-h-[38px] rounded-lg border border-white/10 bg-zinc-950 px-3 text-white"
              />
            </label>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <input
              type="text"
              placeholder="Notas internas de caja (opcional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="flex-1 min-h-[38px] rounded-lg border border-white/10 bg-zinc-950 px-3 text-xs text-white"
            />
            <button
              type="submit"
              disabled={saving}
              className="min-h-[38px] px-5 rounded-xl font-semibold text-xs text-zinc-950 disabled:opacity-50"
              style={{ backgroundColor: confirmDuplicate ? '#f59e0b' : 'var(--titan-primary)' }}
            >
              {saving
                ? 'Registrando...'
                : confirmDuplicate
                  ? 'Confirmar pago adicional'
                  : 'Registrar pago y activar'}
            </button>
          </div>
        </form>

        {/* Historial de Pagos */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
              <Receipt className="w-4 h-4 text-emerald-400" />
              Historial de pagos ({payments.length})
            </h4>
          </div>

          <div className="rounded-xl border border-white/10 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 bg-white/[0.03] text-[11px] uppercase text-zinc-400">
                  <th className="py-2.5 px-3">Fecha</th>
                  <th className="py-2.5 px-3">Plan</th>
                  <th className="py-2.5 px-3">Monto</th>
                  <th className="py-2.5 px-3">Método</th>
                  <th className="py-2.5 px-3">Vigencia hasta</th>
                  <th className="py-2.5 px-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-zinc-400">
                      Cargando historial...
                    </td>
                  </tr>
                ) : payments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-zinc-400">
                      Aún no hay pagos registrados para este atleta.
                    </td>
                  </tr>
                ) : (
                  payments.map((p) => (
                    <tr key={p.id} className="hover:bg-white/[0.03]">
                      <td className="py-2.5 px-3 font-mono-tabular text-zinc-300">
                        {new Date(p.paidAt).toLocaleDateString('es-ES')}
                      </td>
                      <td className="py-2.5 px-3 text-zinc-200">
                        {p.subscription?.membershipPlan?.name || plan?.name || 'Membresía'}
                        {p.reference && (
                          <span className="block text-[10px] text-zinc-400">Ref: {p.reference}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tabular font-semibold text-emerald-300">
                        {p.currency} {p.amount.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-zinc-300">
                        {methodLabels[p.method] || p.method}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tabular text-zinc-300">
                        {p.validUntil ? new Date(p.validUntil).toLocaleDateString('es-ES') : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handlePrintReceipt(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Recibo</span>
                          </button>

                          {confirmDeleteId === p.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={deletingId === p.id}
                                onClick={() => void handleDeletePayment(p.id)}
                                className="px-2 py-1 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-500 disabled:opacity-50"
                              >
                                {deletingId === p.id ? '...' : 'Confirmar'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 rounded-lg bg-white/10 text-zinc-300 hover:bg-white/20"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(p.id)}
                              title="Eliminar pago erróneo"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
