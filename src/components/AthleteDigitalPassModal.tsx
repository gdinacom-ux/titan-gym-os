import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { CheckCircle2, Clock, Download, QrCode, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import type { MembershipPlan, Tenant, User } from '../types/titan';

interface AthleteDigitalPassModalProps {
  open: boolean;
  onClose: () => void;
  user: User;
  tenant: Tenant | null;
  gymPlans?: MembershipPlan[];
  checkedInToday?: boolean;
  onQuickCheckIn?: () => void;
}

export const AthleteDigitalPassModal: React.FC<AthleteDigitalPassModalProps> = ({
  open,
  onClose,
  user,
  tenant,
  gymPlans = [],
  checkedInToday = false,
  onQuickCheckIn,
}) => {
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [liveTime, setLiveTime] = useState(() => new Date());

  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => setLiveTime(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, [open]);

  const membershipInfo = useMemo(() => {
    const expiresAt = user.subscription?.expiresAt || user.endDate || null;
    const rawStatus = user.athleteProfile?.membershipStatus || 'active';
    const planId = user.subscription?.planId || user.athleteProfile?.membershipPlanId;
    const planObj = gymPlans.find((p) => p.id === planId);
    const planName = planObj?.name || 'Membresía Gym';

    const daysLeft = expiresAt
      ? Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86400000)
      : null;

    const isOverdue = rawStatus === 'overdue' || (daysLeft !== null && daysLeft < 0);
    const isPaused = rawStatus === 'paused';
    const isExpiringSoon = !isOverdue && !isPaused && daysLeft !== null && daysLeft <= 5;

    if (isOverdue) {
      return {
        state: 'overdue' as const,
        badge: 'MEMBRESÍA VENCIDA',
        detail: expiresAt
          ? `Venció el ${new Date(expiresAt).toLocaleDateString('es-ES')}`
          : 'Requiere renovación en recepción',
        planName,
        accentBg: 'bg-rose-500/15 border-rose-500/40 text-rose-200',
        dotColor: 'bg-rose-400',
      };
    }

    if (isPaused) {
      return {
        state: 'paused' as const,
        badge: 'MEMBRESÍA PAUSADA',
        detail: 'Consulta en recepción para reactivar',
        planName,
        accentBg: 'bg-zinc-500/20 border-zinc-500/40 text-zinc-200',
        dotColor: 'bg-zinc-400',
      };
    }

    if (isExpiringSoon) {
      return {
        state: 'expiring' as const,
        badge: daysLeft === 0 ? 'VENCE HOY' : `VENCE EN ${daysLeft} DÍA(S)`,
        detail: expiresAt
          ? `Válido hasta ${new Date(expiresAt).toLocaleDateString('es-ES')}`
          : 'Próxima renovación',
        planName,
        accentBg: 'bg-amber-500/15 border-amber-400/40 text-amber-200',
        dotColor: 'bg-amber-400',
      };
    }

    return {
      state: 'active' as const,
      badge: 'ACCESO ACTIVO',
      detail:
        daysLeft !== null && expiresAt
          ? `Válido hasta ${new Date(expiresAt).toLocaleDateString('es-ES')} (${daysLeft} días)`
          : 'Membresía vigente al día',
      planName,
      accentBg: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200',
      dotColor: 'bg-emerald-400',
    };
  }, [user, gymPlans]);

  const qrPayload = useMemo(() => {
    return JSON.stringify({
      app: 'TITAN_GYM_PASS',
      tenantSlug: tenant?.slug || 'default',
      userId: user.id,
      email: user.email,
      status: membershipInfo.state,
    });
  }, [tenant?.slug, user.id, user.email, membershipInfo.state]);

  useEffect(() => {
    if (!open || !qrCanvasRef.current) return;
    void QRCode.toCanvas(qrCanvasRef.current, qrPayload, {
      width: 220,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#090A0F',
        light: '#FFFFFF',
      },
    });
  }, [open, qrPayload]);

  if (!open) return null;

  const brandName = tenant?.brandName || 'TITAN GYM';
  const primaryColor = tenant?.palette?.primary || '#F59E0B';
  const memberCode = `#${user.id.slice(-6).toUpperCase()}`;

  const handleDownloadQr = () => {
    const canvas = qrCanvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `Carnet_${brandName.replace(/\s+/g, '_')}_${user.name.replace(/\s+/g, '_')}.png`;
    a.click();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Carnet digital de acceso al gimnasio"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        className="w-full max-w-sm rounded-3xl border border-white/15 overflow-hidden shadow-2xl"
        style={{ backgroundColor: 'var(--titan-surface)' }}
      >
        {/* Cabecera estilo credencial con color del gimnasio */}
        <div
          className="px-5 py-4 flex items-center justify-between gap-3 border-b border-white/10"
          style={{
            background: `linear-gradient(135deg, ${primaryColor}2E 0%, rgba(9,10,15,0.95) 100%)`,
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {tenant?.logoUrl ? (
              <img
                src={tenant.logoUrl}
                alt={brandName}
                className="w-9 h-9 rounded-xl object-cover border border-white/15 shrink-0"
              />
            ) : (
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-zinc-950 shrink-0"
                style={{ backgroundColor: primaryColor }}
              >
                <QrCode className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-bold tracking-wider uppercase text-white truncate">
                {brandName}
              </p>
              <p className="text-[11px] font-mono-tabular text-zinc-300">
                CARNET DIGITAL · {memberCode}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar carnet digital"
            className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Datos del socio + semáforo de membresía */}
          <div className="text-center space-y-1.5">
            <h3 className="text-lg font-bold text-white leading-tight">{user.name}</h3>
            <p className="text-xs text-zinc-400">{membershipInfo.planName}</p>

            <div className="pt-1 flex justify-center">
              <span
                className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-bold ${membershipInfo.accentBg}`}
              >
                <span className={`w-2 h-2 rounded-full animate-pulse ${membershipInfo.dotColor}`} />
                {membershipInfo.state === 'overdue' ? (
                  <ShieldAlert className="w-3.5 h-3.5" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5" />
                )}
                <span>{membershipInfo.badge}</span>
              </span>
            </div>
            <p className="text-[11px] text-zinc-400">{membershipInfo.detail}</p>
          </div>

          {/* Código QR central */}
          <div className="flex flex-col items-center justify-center">
            <div className="p-3.5 rounded-2xl bg-white shadow-inner">
              <canvas ref={qrCanvasRef} />
            </div>
            {/* Reloj en vivo anti-captura */}
            <div className="mt-2.5 inline-flex items-center gap-1.5 text-[11px] font-mono-tabular text-zinc-400">
              <Clock className="w-3.5 h-3.5" style={{ color: primaryColor }} />
              <span>
                Pase en vivo · {liveTime.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            </div>
          </div>

          {/* Acciones rápidas en entrada */}
          <div className="space-y-2 pt-1">
            {onQuickCheckIn && (
              <button
                type="button"
                onClick={onQuickCheckIn}
                disabled={checkedInToday}
                className="w-full min-h-[46px] rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all disabled:opacity-75"
                style={{
                  backgroundColor: checkedInToday ? 'rgba(16, 185, 129, 0.2)' : primaryColor,
                  color: checkedInToday ? '#6ee7b7' : '#09090b',
                }}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {checkedInToday ? 'Asistencia registrada hoy' : 'Registrar entrada ahora'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handleDownloadQr}
              className="w-full min-h-[40px] rounded-xl border border-white/10 bg-white/5 text-xs font-medium text-zinc-200 hover:bg-white/10 flex items-center justify-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Guardar QR en mi teléfono</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};