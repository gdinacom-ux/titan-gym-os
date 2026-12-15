import React, { useMemo } from 'react';
import { CalendarCheck2, Flame } from 'lucide-react';
import type { WorkoutLog } from '../types/titan';

interface AthleteConsistencyCardProps {
  logs: WorkoutLog[];
  checkedInToday?: boolean;
  startDateIso?: string;
  compact?: boolean;
}

const MONTH_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

function toIsoDateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getMondayOfWeek(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dayOfWeek = copy.getDay() === 0 ? 7 : copy.getDay(); // 1 (Lun) .. 7 (Dom)
  copy.setDate(copy.getDate() - (dayOfWeek - 1));
  return copy;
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
  checkedInToday = false,
  startDateIso,
  compact = false,
}) => {
  const { weeksGrid, monthLabels, activeDaysCount, weeklyStreak, totalCompletedSessions } = useMemo(() => {
    const byDate = new Map<string, { count: number; exercises: number; names: string[]; checkInOnly?: boolean }>();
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

    const today = new Date();
    const todayIso = toIsoDateLocal(today);

    if (checkedInToday && !byDate.has(todayIso)) {
      byDate.set(todayIso, {
        count: 1,
        exercises: 1,
        names: ['Asistencia al gimnasio'],
        checkInOnly: true,
      });
      activeWeeks.add(getIsoWeekKey(todayIso));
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

    // Determinar fecha de inicio de la cuadrícula:
    // Arranca en el lunes de la semana de registro del atleta (o inicio de mes actual),
    // y si ya lleva más de 13 semanas activo, se desliza como ventana móvil de 90 días.
    const todayMonday = getMondayOfWeek(today);
    const rollingStartMonday = new Date(todayMonday);
    rollingStartMonday.setDate(todayMonday.getDate() - 12 * 7);

    let anchorDate = new Date(today.getFullYear(), today.getMonth(), 1);
    if (startDateIso) {
      const parsed = new Date(startDateIso);
      if (!Number.isNaN(parsed.getTime())) {
        anchorDate = parsed;
      }
    }
    const anchorMonday = getMondayOfWeek(anchorDate);
    const startDate = anchorMonday > rollingStartMonday ? anchorMonday : rollingStartMonday;

    const grid: Array<
      Array<{
        date: string;
        level: 0 | 1 | 2 | 3;
        label: string;
        isFuture: boolean;
        isToday: boolean;
      }>
    > = [];

    const months: string[] = [];
    let lastMonth = -1;
    let active90 = 0;
    const iter = new Date(startDate);

    for (let w = 0; w < 13; w++) {
      const weekMonth = iter.getMonth();
      if (weekMonth !== lastMonth) {
        months.push(MONTH_SHORT[weekMonth] || '');
        lastMonth = weekMonth;
      } else {
        months.push('');
      }

      const col: (typeof grid)[number] = [];
      for (let d = 0; d < 7; d++) {
        const iso = toIsoDateLocal(iter);
        const info = byDate.get(iso);
        const isFuture = iso > todayIso;
        const isToday = iso === todayIso;
        let level: 0 | 1 | 2 | 3 = 0;
        if (info && !isFuture) {
          active90 += 1;
          level = info.checkInOnly
            ? 1
            : info.exercises >= 5 || info.count > 1
              ? 3
              : info.exercises >= 2
                ? 2
                : 1;
        }
        const label = info
          ? `${isToday ? 'HOY · ' : ''}${iso}: ${info.names.join(', ') || 'Entrenamiento'}${info.checkInOnly ? '' : ` (${info.exercises} ejercicios)`}`
          : isFuture
            ? `${iso}: Próximo día del ciclo`
            : `${isToday ? 'HOY · ' : ''}${iso}: Sin sesión registrada`;
        col.push({ date: iso, level, label, isFuture, isToday });
        iter.setDate(iter.getDate() + 1);
      }
      grid.push(col);
    }

    return {
      weeksGrid: grid,
      monthLabels: months,
      activeDaysCount: active90,
      weeklyStreak: streak,
      totalCompletedSessions: completedCount,
    };
  }, [logs, checkedInToday, startDateIso]);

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
              Ciclo de 90 días · {activeDaysCount} día(s) activos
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
        <div className="inline-flex flex-col gap-1.5 min-w-full">
          {/* Fila de meses */}
          <div className="flex items-center gap-1.5 pl-5 justify-between text-[10px] font-mono-tabular text-zinc-400 select-none">
            {monthLabels.map((mLabel, idx) => (
              <span key={idx} className="w-4 text-left">
                {mLabel}
              </span>
            ))}
          </div>

          <div className="flex items-center gap-1.5 justify-between">
            <div className="flex flex-col gap-1 text-[10px] font-mono-tabular text-zinc-500 pr-1 select-none">
              <span className="h-4 leading-4">L</span>
              <span className="h-4 leading-4 opacity-0">M</span>
              <span className="h-4 leading-4">X</span>
              <span className="h-4 leading-4 opacity-0">J</span>
              <span className="h-4 leading-4">V</span>
              <span className="h-4 leading-4 opacity-0">S</span>
              <span className="h-4 leading-4">D</span>
            </div>
            <div className="flex items-center gap-1.5 flex-1 justify-between">
              {weeksGrid.map((week, wIdx) => (
                <div key={wIdx} className="flex flex-col gap-1">
                  {week.map((cell) => {
                    const opacity =
                      cell.level === 3 ? 1 : cell.level === 2 ? 0.9 : cell.level === 1 ? 0.8 : 0;
                    return (
                      <div
                        key={cell.date}
                        title={cell.label}
                        className={`w-4 h-4 rounded-[4px] border transition-transform hover:scale-125 ${
                          cell.isToday ? 'ring-2 ring-white ring-offset-1 ring-offset-zinc-950' : ''
                        } ${
                          cell.isFuture
                            ? 'border-white/5 bg-white/[0.015] opacity-40'
                            : cell.level === 0
                              ? 'border-white/10 bg-white/[0.04]'
                              : 'border-amber-200/60 shadow-[0_0_8px_rgba(245,158,11,0.45)]'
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
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400 pt-1 border-t border-white/5">
        <span className="inline-flex items-center gap-1.5">
          <CalendarCheck2 className="w-3.5 h-3.5" style={{ color: 'var(--titan-primary)' }} />
          <span>Recuadro blanco = Hoy · Cada cuadro iluminado = día activo</span>
        </span>
        <div className="flex items-center gap-1.5">
          <span>Menos</span>
          <span className="w-3 h-3 rounded-[2px] bg-white/[0.06] border border-white/10" />
          <span
            className="w-3 h-3 rounded-[2px]"
            style={{ backgroundColor: 'var(--titan-primary)', opacity: 0.8 }}
          />
          <span
            className="w-3 h-3 rounded-[2px]"
            style={{ backgroundColor: 'var(--titan-primary)', opacity: 0.9 }}
          />
          <span
            className="w-3 h-3 rounded-[2px]"
            style={{ backgroundColor: 'var(--titan-primary)', opacity: 1 }}
          />
          <span>Más</span>
        </div>
      </div>
    </div>
  );
};