import React, { useMemo, useRef, useState } from 'react';
import { Search, X, UserCheck } from 'lucide-react';
import type { User } from '../types/titan';
import { normalizeSearchText } from '../lib/inputValidation';

interface AthleteQuickSelectProps {
  athletes: User[];
  selectedId?: string;
  onSelect: (athlete: User) => void;
  placeholder?: string;
  actionLabel?: string;
  maxResults?: number;
}

export const AthleteQuickSelect: React.FC<AthleteQuickSelectProps> = ({
  athletes,
  selectedId,
  onSelect,
  placeholder = 'Búsqueda rápida por nombre o correo (300+ atletas)...',
  actionLabel = 'Seleccionar',
  maxResults = 8,
}) => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const matches = useMemo(() => {
    const q = normalizeSearchText(query);
    if (!q) return athletes.slice(0, maxResults);
    return athletes
      .filter(
        (a) =>
          normalizeSearchText(a.name).includes(q) ||
          normalizeSearchText(a.email).includes(q),
      )
      .slice(0, maxResults);
  }, [athletes, query, maxResults]);

  const handleChoose = (athlete: User) => {
    onSelect(athlete);
    setQuery(athlete.name);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative flex items-center">
        <Search className="w-4 h-4 text-zinc-400 absolute left-3 pointer-events-none" />
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 160)}
          onChange={(e) => {
            setQuery(e.target.value);
            setHighlightIdx(0);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
              setOpen(true);
              return;
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setHighlightIdx((prev) => Math.min(prev + 1, Math.max(0, matches.length - 1)));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setHighlightIdx((prev) => Math.max(prev - 1, 0));
            } else if (e.key === 'Enter' && matches[highlightIdx]) {
              e.preventDefault();
              handleChoose(matches[highlightIdx]);
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
          placeholder={placeholder}
          className="w-full min-h-[40px] rounded-xl border border-white/15 bg-black/50 pl-9 pr-9 text-xs text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              setQuery('');
              setHighlightIdx(0);
              setOpen(true);
            }}
            aria-label="Limpiar búsqueda"
            className="absolute right-2.5 p-1 text-zinc-400 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute z-40 mt-1.5 w-full rounded-2xl border border-white/15 bg-[#12141A] shadow-2xl overflow-hidden">
          {matches.length === 0 ? (
            <div className="px-3.5 py-3 text-xs text-zinc-400">
              Sin coincidencias para &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <ul className="max-h-64 overflow-y-auto divide-y divide-white/5">
              {matches.map((ath, idx) => {
                const status = ath.athleteProfile?.membershipStatus || 'active';
                const statusBadge =
                  status === 'overdue'
                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                    : status === 'paused'
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
                const isSelected = selectedId === ath.id;
                const isHighlighted = idx === highlightIdx;

                return (
                  <li key={ath.id}>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleChoose(ath);
                      }}
                      className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition-colors ${
                        isHighlighted ? 'bg-white/10' : 'hover:bg-white/5'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
                          {ath.name}
                          {isSelected && <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate">{ath.email}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-medium ${statusBadge}`}>
                          {status === 'overdue' ? 'Vencido' : status === 'paused' ? 'Pausado' : 'Activo'}
                        </span>
                        <span className="text-[11px] font-semibold text-zinc-300">{actionLabel}</span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};