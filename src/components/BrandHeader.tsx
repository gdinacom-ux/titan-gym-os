import React from 'react';
import { LogOut, ShieldAlert } from 'lucide-react';
import { useTitanStore } from '../store/useTitanStore';
import { PWAInstallButton } from './PWAInstallButton';

interface BrandHeaderProps {
  subtitle?: string;
  rightSlot?: React.ReactNode;
}

export const BrandHeader: React.FC<BrandHeaderProps> = ({ subtitle, rightSlot }) => {
  const tenant = useTitanStore((s) => s.tenant);
  const user = useTitanStore((s) => s.user);
  const impersonatedBy = useTitanStore((s) => s.impersonatedBy);
  const exitImpersonation = useTitanStore((s) => s.exitImpersonation);
  const logout = useTitanStore((s) => s.logout);

  const brandName = tenant?.brandName || 'TITAN GYM OS';
  const logoUrl = tenant?.logoUrl || '/icons/icon-192x192.png';

  return (
    <header
      className="sticky top-0 z-30 border-b border-white/10 backdrop-blur-md"
      style={{ backgroundColor: 'color-mix(in srgb, var(--titan-bg) 88%, transparent)' }}
    >
      {impersonatedBy && (
        <div className="flex items-center justify-between gap-3 bg-amber-500/15 border-b border-amber-500/30 px-4 py-1.5 text-xs text-amber-200">
          <div className="flex items-center gap-2 truncate">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="truncate">
              Vista auditada como atleta ({user?.name}) Â· Iniciado por {impersonatedBy}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void exitImpersonation()}
            className="px-2.5 py-1 rounded bg-amber-500 text-zinc-950 font-semibold whitespace-nowrap shrink-0 hover:bg-amber-400 transition-colors"
          >
            Salir de vista atleta
          </button>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 md:px-6 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={logoUrl}
            alt={brandName}
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-lg object-cover border border-white/10 bg-zinc-900 shrink-0"
          />
          <div className="min-w-0">
            <span className="font-display text-lg font-bold tracking-tight text-white block truncate">
              {brandName}
            </span>
            {subtitle && (
              <span className="text-[11px] text-zinc-400 block truncate">{subtitle}</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton compact />
          {rightSlot}
          <button
            type="button"
            onClick={() => void logout()}
            aria-label="Cerrar sesiÃ³n"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 min-h-[40px] text-xs font-medium text-zinc-300 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Salir</span>
          </button>
        </div>
      </div>
    </header>
  );
};

