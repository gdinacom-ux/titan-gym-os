import React, { useMemo } from 'react';
import { CalendarCheck2, Flame } from 'lucide-react';
import type { WorkoutLog } from '../types/titan';

interface AthleteConsistencyCardProps {
  logs: WorkoutLog[];
  compact?: boolean;
}

function toIsoDateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getIsoWeekKey(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export const AthleteConsistencyCard: React.FC<AthleteConsistencyCardProps> = ({
  logs,
  compact = false,
}) => {
  const { weeksGrid, activeDaysCount, weeklyStreak, totalCompletedSessions } = useMemo(() => {
    const byDate = new Map<string, { count: number; exercises: number; names: string[] }>();
    const activeWeeks = new Set<string>();
    let completedCount = 0;

    for (const log of logs) {
      if (!log.date) continue;
      const exCount = log.completedPrescriptionIds?.length || 0;
      if (!log.completed && exCount === 0) continue;
      if (log.completed) completedCount += 1;

      const prev = byDate.get(log.date) || { count: 0, exercises: 0, names: [] };
      prev.count += 1;
      prev.exercises += Math.max(1, exCount);
      if (log.sessionName && !prev.names.includes(log.sessionName)) {
        prev.names.push(log.sessionName);
      }
      byDate.set(log.date, prev);
      activeWeeks.add(getIsoWeekKey(log.date));
    }

    // Calcular racha semanal consecutiva hacia atrás desde esta semana o la pasada
    let streak = 0;
    const cursor = new Date();
    const currentWeekKey = getIsoWeekKey(toIsoDateLocal(cursor));
    if (!activeWeeks.has(currentWeekKey)) {
      cursor.setDate(cursor.getDate() - 7);
    }
    for (let i = 0; i < 52; i++) {
      const wk = getIsoWeekKey(toIsoDateLocal(cursor));
      if (activeWeeks.has(wk)) {
        streak += 1;
        cursor.setDate(cursor.getDate() - 7);
      } else {
        break;
      }
    }

    // Construir 13 semanas (91 días) terminando en el domingo de la semana actual
    const today = new Date();
    const todayDayOfWeek = today.getDay() === 0 ? 7 : today.getDay(); // 1..7
    const endOfWeek = new Date(today);
    endOfWeek.setDate(today.getDate() + (7 - todayDayOfWeek));

    const startDate = new Date(endOfWeek);
    startDate.setDate(endOfWeek.getDate() - 90);

    const grid: Array<
      Array<{
        date: string;
        level: 0 | 1 | 2 | 3;
        label: string;
        isFuture: boolean;
      }>
    > = [];

    const todayIso = toIsoDateLocal(today);
    let active90 = 0;
    const iter = new Date(startDate);

    for (let w = 0; w < 13; w++) {
      const col: (typeof grid)[number] = [];
      for (let d = 0; d < 7; d++) {
        const iso = toIsoDateLocal(iter);
        const info = byDate.get(iso);
        const isFuture = iso > todayIso;
        let level: 0 | 1 | 2 | 3 = 0;
        if (info && !isFuture) {
          active90 += 1;
          level = info.exercises >= 6 || info.count > 1 ? 3 : info.exercises >= 3 ? 2 : 1;
        }
        const label = info
          ? `${iso}: ${info.names.join(', ') || 'Entrenamiento'} (${info.exercises} ejercicios)`
          : `${iso}: Sin sesión registrada`;
        col.push({ date: iso, level, label, isFuture });
        iter.setDate(iter.getDate() + 1);
      }
      grid.push(col);
    }

    return {
      weeksGrid: grid,
      activeDaysCount: active90,
      weeklyStreak: streak,
      totalCompletedSessions: completedCount,
    };
  }, [logs]);

  return (
    <div
      className="rounded-2xl border border-white/10 p-5 space-y-4"
      style={{ backgroundColor: 'var(--titan-surface)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center border border-white/10 shrink-0"
            style={{ backgroundColor: 'rgba(255,255,255,0.04)' }}
          >
            <Flame className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Consistencia y Racha</h3>
            <p className="text-xs text-zinc-400">
              Últimos 90 días · {activeDaysCount} día(s) activos
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-right">
            <span className="block text-[10px] uppercase tracking-wider text-amber-300/90 font-semibold">
              Racha semanal
            </span>
            <span className="font-mono-tabular text-sm font-bold text-amber-200">
              {weeklyStreak} {weeklyStreak === 1 ? 'semana' : 'semanas'}
            </span>
          </div>
          {!compact && (
            <div className="rounded-xl border border-white/10 bg-black/25 px-3 py-1.5 text-right hidden sm:block">
              <span className="block text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
                Total sesiones
              </span>
              <span className="font-mono-tabular text-sm font-bold text-white">
                {totalCompletedSessions}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Mapa de calor 13 semanas x 7 días */}
      <div className="overflow-x-auto pb-1">
        <div className="inline-flex items-center gap-1.5 min-w-full justify-between">
          <div className="flex flex-col gap-1 text-[10px] font-mono-tabular text-zinc-500 pr-1 select-none">
            <span className="h-3.5 leading-3">L</span>
            <span className="h-3.5 leading-3 opacity-0">M</span>
            <span className="h-3.5 leading-3">X</span>
            <span className="h-3.5 leading-3 opacity-0">J</span>
            <span className="h-3.5 leading-3">V</span>
            <span className="h-3.5 leading-3 opacity-0">S</span>
            <span className="h-3.5 leading-3">D</span>
          </div>
          <div className="flex items-center gap-1.5 flex-1 justify-between">
            {weeksGrid.map((week, wIdx) => (
              <div key={wIdx} className="flex flex-col gap-1">
                {week.map((cell) => {
                  const opacity =
                    cell.level === 3 ? 1 : cell.level === 2 ? 0.72 : cell.level === 1 ? 0.42 : 0;
                  return (
                    <div
                      key={cell.date}
                      title={cell.label}
                      className={`w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-[4px] border transition-transform hover:scale-125 ${
                        cell.isFuture
                          ? 'border-white/5 bg-transparent opacity-30'
                          : cell.level === 0
                            ? 'border-white/10 bg-white/[0.04]'
                            : 'border-white/20'
                      }`}
                      style={
                        cell.level > 0
                          ? {
                              backgroundColor: 'var(--titan-primary)',
                              opacity,
                            }
                          : undefined
                      }
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between text-[11px] text-zinc-400 pt-1 border-t border-white/5">
        <span className="inline-flex items-center gap-1.5">
          <CalendarCheck2 className="w-3.5 h-3.5" style={{ color: 'var(--titan-primary)' }} />
          <span>Cada cuadro representa un día de entrenamiento</span>
        </span>
        <div className="flex items-center gap-1">
          <span>Menos</span>
          <span className="w-2.5 h-2.5 rounded-[2px] bg-white/[0.06] border border-white/10" />
          <span
            className="w-2.5 h-2.5 rounded-[2px]"
            style={{ backgroundColor: 'var(--titan-primary)', opacity: 0.42 }}
          />
          <span
            className="w-2.5 h-2.5 rounded-[2px]"
            style={{ backgroundColor: 'var(--titan-primary)', opacity: 0.72 }}
          />
          <span
            className="w-2.5 h-2.5 rounded-[2px]"
            style={{ backgroundColor: 'var(--titan-primary)', opacity: 1 }}
          />
          <span>Más</span>
        </div>
      </div>
    </div>
  );
};