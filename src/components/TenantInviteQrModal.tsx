import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, QrCode, Sparkles, X } from 'lucide-react';
import type { Tenant } from '../types/titan';

interface TenantInviteQrModalProps {
  tenant: Tenant;
  onClose: () => void;
}

export const TenantInviteQrModal: React.FC<TenantInviteQrModalProps> = ({ tenant, onClose }) => {
  const posterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [ready, setReady] = useState(false);

  const inviteUrl = `${window.location.origin}/register/${tenant.slug}`;
  const primaryColor = tenant.palette?.primary || '#F59E0B';
  const accentColor = tenant.palette?.accent || '#10B981';

  useEffect(() => {
    let cancelled = false;

    const renderPremiumPoster = async () => {
      const canvas = posterCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const width = 900;
      const height = 1180;
      canvas.width = width;
      canvas.height = height;

      // 1. Fondo oscuro premium con degradado sutil
      const bgGrad = ctx.createLinearGradient(0, 0, width, height);
      bgGrad.addColorStop(0, '#090A0F');
      bgGrad.addColorStop(0.55, '#11141D');
      bgGrad.addColorStop(1, '#090A0F');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Resplandor radial con color primario de la marca
      const glow = ctx.createRadialGradient(width / 2, 230, 30, width / 2, 230, 460);
      glow.addColorStop(0, `${primaryColor}33`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      // Marco exterior elegante
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 3;
      roundRect(ctx, 36, 36, width - 72, height - 72, 36);
      ctx.stroke();

      // Barra superior de acento de marca
      const barGrad = ctx.createLinearGradient(140, 0, width - 140, 0);
      barGrad.addColorStop(0, primaryColor);
      barGrad.addColorStop(1, accentColor);
      ctx.fillStyle = barGrad;
      roundRect(ctx, width / 2 - 120, 74, 240, 8, 4);
      ctx.fill();

      // 2. Logo superior del gimnasio
      const logoImg = await loadImageSafe(tenant.logoUrl || '/icons/icon-192x192.png');
      if (cancelled) return;

      const topLogoSize = 112;
      const topLogoX = width / 2 - topLogoSize / 2;
      const topLogoY = 115;

      ctx.save();
      roundRect(ctx, topLogoX, topLogoY, topLogoSize, topLogoSize, 26);
      ctx.clip();
      ctx.fillStyle = '#181B24';
      ctx.fillRect(topLogoX, topLogoY, topLogoSize, topLogoSize);
      if (logoImg) {
        ctx.drawImage(logoImg, topLogoX, topLogoY, topLogoSize, topLogoSize);
      }
      ctx.restore();

      ctx.strokeStyle = `${primaryColor}88`;
      ctx.lineWidth = 3;
      roundRect(ctx, topLogoX, topLogoY, topLogoSize, topLogoSize, 26);
      ctx.stroke();

      // 3. Título y subtítulo del gimnasio
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 46px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(tenant.brandName.toUpperCase(), width / 2, 285, width - 140);

      ctx.fillStyle = primaryColor;
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText('REGISTRO OFICIAL DE ATLETAS', width / 2, 330);

      ctx.fillStyle = '#A1A1AA';
      ctx.font = '22px sans-serif';
      ctx.fillText('Escanea el código con la cámara de tu celular para crear tu cuenta', width / 2, 372, width - 140);

      // 4. Tarjeta blanca para el código QR (garantiza lectura perfecta)
      const qrBoxSize = 520;
      const qrBoxX = width / 2 - qrBoxSize / 2;
      const qrBoxY = 420;

      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 14;
      ctx.fillStyle = '#FFFFFF';
      roundRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 36);
      ctx.fill();
      ctx.restore();

      // Borde sutil en la tarjeta QR
      ctx.strokeStyle = primaryColor;
      ctx.lineWidth = 5;
      roundRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 36);
      ctx.stroke();

      // Generar matriz QR en canvas temporal con corrección Nivel H (30%)
      const qrCanvas = document.createElement('canvas');
      const qrSize = 448;
      await QRCode.toCanvas(qrCanvas, inviteUrl, {
        width: qrSize,
        margin: 1,
        errorCorrectionLevel: 'H',
        color: {
          dark: '#0B0D13',
          light: '#FFFFFF',
        },
      });
      if (cancelled) return;

      const qrDrawX = qrBoxX + (qrBoxSize - qrSize) / 2;
      const qrDrawY = qrBoxY + (qrBoxSize - qrSize) / 2;
      ctx.drawImage(qrCanvas, qrDrawX, qrDrawY, qrSize, qrSize);

      // 5. Incrustar logo del gimnasio en el centro del QR
      const centerBadgeSize = 108;
      const badgeX = width / 2 - centerBadgeSize / 2;
      const badgeY = qrBoxY + qrBoxSize / 2 - centerBadgeSize / 2;

      ctx.fillStyle = '#FFFFFF';
      roundRect(ctx, badgeX - 8, badgeY - 8, centerBadgeSize + 16, centerBadgeSize + 16, 26);
      ctx.fill();

      ctx.strokeStyle = primaryColor;
      ctx.lineWidth = 4;
      roundRect(ctx, badgeX - 4, badgeY - 4, centerBadgeSize + 8, centerBadgeSize + 8, 22);
      ctx.stroke();

      ctx.save();
      roundRect(ctx, badgeX, badgeY, centerBadgeSize, centerBadgeSize, 18);
      ctx.clip();
      ctx.fillStyle = '#11141D';
      ctx.fillRect(badgeX, badgeY, centerBadgeSize, centerBadgeSize);
      if (logoImg) {
        ctx.drawImage(logoImg, badgeX, badgeY, centerBadgeSize, centerBadgeSize);
      }
      ctx.restore();

      // 6. Pie con instrucciones y enlace directo
      ctx.fillStyle = '#E4E4E7';
      ctx.font = 'bold 23px sans-serif';
      ctx.fillText('1. Escanea · 2. Regístrate · 3. Activa tu plan en recepción', width / 2, 1005, width - 120);

      // Píldora inferior con URL
      const pillW = 740;
      const pillH = 54;
      const pillX = width / 2 - pillW / 2;
      const pillY = 1038;
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      roundRect(ctx, pillX, pillY, pillW, pillH, 16);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1.5;
      roundRect(ctx, pillX, pillY, pillW, pillH, 16);
      ctx.stroke();

      ctx.fillStyle = '#A1A1AA';
      ctx.font = '19px monospace';
      ctx.fillText(inviteUrl, width / 2, pillY + 34, pillW - 40);

      setReady(true);
    };

    void renderPremiumPoster();
    return () => {
      cancelled = true;
    };
  }, [inviteUrl, primaryColor, accentColor, tenant.brandName, tenant.logoUrl]);

  const handleDownloadPng = () => {
    const canvas = posterCanvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `QR-Registro-${tenant.slug}.png`;
    a.click();
  };

  const handleCopyLink = () => {
    void navigator.clipboard?.writeText(inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        className="w-full max-w-lg rounded-2xl border border-white/15 p-5 sm:p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto"
        style={{ backgroundColor: 'var(--titan-surface)' }}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-950"
              style={{ backgroundColor: 'var(--titan-primary)' }}
            >
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold text-white flex items-center gap-1.5">
                <span>Código QR de Inscripción</span>
                <Sparkles className="w-4 h-4 text-amber-400" />
              </h3>
              <p className="text-xs text-zinc-400">Personalizado con el logo y colores de {tenant.brandName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
            aria-label="Cerrar modal QR"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Vista previa del póster QR en alta resolución */}
        <div className="flex justify-center bg-black/40 rounded-xl p-3 border border-white/10">
          <canvas
            ref={posterCanvasRef}
            className="w-full max-w-[300px] h-auto rounded-xl shadow-lg"
          />
        </div>

        {/* Enlace directo */}
        <div className="rounded-xl border border-white/10 bg-black/40 p-2.5 flex items-center justify-between gap-2">
          <span className="text-xs font-mono text-zinc-300 truncate">{inviteUrl}</span>
          <button
            type="button"
            onClick={handleCopyLink}
            className="shrink-0 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white flex items-center gap-1.5"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copiado' : 'Copiar'}</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            disabled={!ready}
            onClick={handleDownloadPng}
            className="flex-1 min-h-[44px] rounded-xl font-semibold text-xs text-zinc-950 flex items-center justify-center gap-2 shadow-sm hover:opacity-95 disabled:opacity-50"
            style={{ backgroundColor: 'var(--titan-primary)' }}
          >
            <Download className="w-4 h-4" />
            <span>Descargar Póster QR (PNG HD)</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl border border-white/10 text-xs font-medium text-zinc-300 hover:bg-white/5"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};

function roundRect(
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

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => {
      // Fallback sin crossOrigin por si el bucket externo no envía cabecera CORS
      const fallback = new Image();
      fallback.onload = () => resolve(fallback);
      fallback.onerror = () => resolve(null);
      fallback.src = '/icons/icon-192x192.png';
    };
    img.src = src;
  });
}