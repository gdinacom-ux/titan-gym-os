import React, { useEffect, useRef, useState } from 'react';
import { Download, Share2, Sparkles, X } from 'lucide-react';
import type { Tenant } from '../types/titan';

interface WorkoutShareCardModalProps {
  open: boolean;
  onClose: () => void;
  tenant: Tenant | null;
  athleteName: string;
  sessionName: string;
  date: string;
  completedExercises: number;
  totalExercises: number;
  rpe: number;
  totalSessionsCompleted: number;
  topPrLabel?: string | null;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export const WorkoutShareCardModal: React.FC<WorkoutShareCardModalProps> = ({
  open,
  onClose,
  tenant,
  athleteName,
  sessionName,
  date,
  completedExercises,
  totalExercises,
  rpe,
  totalSessionsCompleted,
  topPrLabel,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [sharing, setSharing] = useState(false);

  const brandName = tenant?.brandName || 'TITAN GYM';
  const primaryColor = tenant?.palette?.primary || '#F59E0B';
  const accentColor = tenant?.palette?.accent || '#38BDF8';

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const renderCard = async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const W = 1080;
      const H = 1350;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Fondo degradado oscuro
      const bgGrad = ctx.createLinearGradient(0, 0, W, H);
      bgGrad.addColorStop(0, '#090A0F');
      bgGrad.addColorStop(0.55, '#11141D');
      bgGrad.addColorStop(1, '#08090D');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      // Resplandor con color primario del gimnasio
      const glow = ctx.createRadialGradient(W * 0.82, H * 0.16, 40, W * 0.82, H * 0.16, 620);
      glow.addColorStop(0, `${primaryColor}40`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      // Marco interior sutil
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 3;
      drawRoundedRect(ctx, 48, 48, W - 96, H - 96, 44);
      ctx.stroke();

      // Barra superior de marca
      ctx.fillStyle = primaryColor;
      drawRoundedRect(ctx, 96, 102, 14, 68, 7);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText(brandName.toUpperCase(), 132, 142);

      ctx.fillStyle = '#A1A1AA';
      ctx.font = '500 26px monospace';
      ctx.fillText(`ENTRENAMIENTO COMPLETADO · ${date}`, 132, 180);

      // Intentar dibujar logo del gimnasio si existe y permite CORS
      if (tenant?.logoUrl) {
        try {
          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const image = new Image();
            image.crossOrigin = 'anonymous';
            image.onload = () => resolve(image);
            image.onerror = reject;
            image.src = tenant.logoUrl;
          });
          ctx.save();
          drawRoundedRect(ctx, W - 216, 92, 120, 120, 28);
          ctx.clip();
          ctx.drawImage(img, W - 216, 92, 120, 120);
          ctx.restore();
        } catch {
          // fallback silencioso si el logo externo no tiene headers CORS
        }
      }

      // Nombre del atleta
      ctx.fillStyle = primaryColor;
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText(athleteName.toUpperCase(), 96, 330);

      // Título de sesión
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 74px sans-serif';
      const safeTitle = sessionName.length > 24 ? `${sessionName.slice(0, 24)}…` : sessionName;
      ctx.fillText(safeTitle, 96, 420);

      // Tarjeta de métricas principales (3 columnas)
      const cardY = 500;
      const cardW = (W - 192 - 48) / 3;
      const cardH = 230;
      const metrics = [
        {
          label: 'EJERCICIOS',
          value: `${completedExercises}/${Math.max(1, totalExercises)}`,
          sub: '100% enfoque',
        },
        {
          label: 'ESFUERZO RPE',
          value: `${rpe}/10`,
          sub: rpe >= 8.5 ? 'Alta intensidad' : 'Ritmo sólido',
        },
        {
          label: 'SESIONES',
          value: `#${Math.max(1, totalSessionsCompleted)}`,
          sub: 'Acumuladas',
        },
      ];

      metrics.forEach((m, i) => {
        const mx = 96 + i * (cardW + 24);
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        drawRoundedRect(ctx, mx, cardY, cardW, cardH, 28);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#A1A1AA';
        ctx.font = 'bold 22px monospace';
        ctx.fillText(m.label, mx + 28, cardY + 54);

        ctx.fillStyle = i === 0 ? primaryColor : '#FFFFFF';
        ctx.font = 'bold 64px monospace';
        ctx.fillText(m.value, mx + 28, cardY + 135);

        ctx.fillStyle = '#D4D4D8';
        ctx.font = '24px sans-serif';
        ctx.fillText(m.sub, mx + 28, cardY + 188);
      });

      // Destacado de PR o motivación
      const bannerY = 785;
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      drawRoundedRect(ctx, 96, bannerY, W - 192, 175, 32);
      ctx.fill();
      ctx.strokeStyle = `${accentColor}55`;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = accentColor;
      ctx.font = 'bold 24px monospace';
      ctx.fillText(topPrLabel ? 'MEJOR MARCA REGISTRADA' : 'CONSTANCIA IMPARABLE', 134, bannerY + 58);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 38px sans-serif';
      const highlightText = topPrLabel || 'Un entrenamiento más cerca de mi mejor versión.';
      ctx.fillText(
        highlightText.length > 38 ? `${highlightText.slice(0, 38)}…` : highlightText,
        134,
        bannerY + 122,
      );

      // Pie de tarjeta
      ctx.fillStyle = '#71717A';
      ctx.font = '500 24px monospace';
      ctx.fillText(`ENTRENA EN ${brandName.toUpperCase()}`, 96, H - 108);

      if (!cancelled) {
        setPreviewUrl(canvas.toDataURL('image/png'));
      }
    };

    void renderCard();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    brandName,
    primaryColor,
    accentColor,
    tenant?.logoUrl,
    athleteName,
    sessionName,
    date,
    completedExercises,
    totalExercises,
    rpe,
    totalSessionsCompleted,
    topPrLabel,
  ]);

  if (!open) return null;

  const handleDownloadOrShare = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setSharing(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) return;
      const fileName = `${brandName.replace(/\s+/g, '_')}_Entreno_${date}.png`;
      const file = new File([blob], fileName, { type: 'image/png' });

      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `Entrenamiento completado en ${brandName}`,
          text: `¡Sesión completada: ${sessionName}!`,
          files: [file],
        });
        return;
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // usuario canceló share nativo
    } finally {
      setSharing(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Compartir resumen de entrenamiento"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        className="w-full max-w-md rounded-2xl border border-white/15 p-5 space-y-4 shadow-2xl"
        style={{ backgroundColor: 'var(--titan-surface)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4" style={{ color: 'var(--titan-primary)' }} />
            <h3 className="text-sm font-bold text-white">Tarjeta para Stories / WhatsApp</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar vista previa"
            className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <canvas ref={canvasRef} className="hidden" />

        {previewUrl && (
          <div className="rounded-xl overflow-hidden border border-white/10 bg-black/40 max-h-[60vh] flex items-center justify-center">
            <img
              src={previewUrl}
              alt="Vista previa de tarjeta de entrenamiento"
              className="w-full h-auto max-h-[60vh] object-contain"
            />
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleDownloadOrShare()}
            disabled={sharing}
            className="flex-1 min-h-[48px] rounded-xl font-semibold text-sm text-zinc-950 flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
            style={{ backgroundColor: 'var(--titan-primary)' }}
          >
            {typeof navigator !== 'undefined' && 'share' in navigator ? (
              <Share2 className="w-4 h-4" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>{sharing ? 'Preparando...' : 'Compartir / Descargar PNG'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};