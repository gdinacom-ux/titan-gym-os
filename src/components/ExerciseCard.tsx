import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Disc, Eye, Flame, Timer, Trophy } from 'lucide-react';
import type { Exercise, Prescription } from '../types/titan';
import { ExerciseMediaPreview } from './programs/ExerciseMediaPreview';
import { ExerciseTechniqueModal } from './programs/ExerciseTechniqueModal';

export interface ExercisePreviousBest {
  weightKg: number;
  reps: string;
  sets: number;
  date: string;
}

interface ExerciseCardProps {
  prescription: Prescription;
  exercise?: Exercise;
  completed: boolean;
  previousBest?: ExercisePreviousBest | null;
  onToggleComplete: () => void;
  onStartRest: (seconds: number, name: string) => void;
}

function calculatePlatesPerSide(totalKg: number, barKg = 20): string | null {
  if (totalKg <= barKg) return null;
  let perSide = (totalKg - barKg) / 2;
  const plates = [25, 20, 15, 10, 5, 2.5, 1.25];
  const result: string[] = [];
  for (const p of plates) {
    const count = Math.floor((perSide + 0.001) / p);
    if (count > 0) {
      result.push(count > 1 ? `${count}×${p}kg` : `${p}kg`);
      perSide = Math.round((perSide - count * p) * 100) / 100;
    }
  }
  return result.length > 0 ? result.join(' + ') : null;
}

export const ExerciseCard: React.FC<ExerciseCardProps> = ({
  prescription,
  exercise,
  completed,
  previousBest,
  onToggleComplete,
  onStartRest,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [showPlates, setShowPlates] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  const resolvedExercise = exercise || prescription.exercise;
  const name = resolvedExercise?.name || prescription.exerciseId;
  const currentWeight = Number(prescription.weightKg) || 0;
  const loadLabel =
    prescription.targetWeight ||
    prescription.rpe ||
    (currentWeight > 0 ? `${currentWeight} kg` : 'Peso corporal');

  const isNewPr = useMemo(() => {
    if (currentWeight <= 0) return false;
    if (!previousBest || previousBest.weightKg <= 0) return completed;
    return currentWeight > previousBest.weightKg;
  }, [currentWeight, previousBest, completed]);

  const platesBreakdown = useMemo(
    () => (currentWeight >= 22.5 ? calculatePlatesPerSide(currentWeight, 20) : null),
    [currentWeight],
  );

  return (
    <div
      className={`rounded-2xl border transition-all ${
        isNewPr
          ? 'border-amber-400/50 bg-gradient-to-br from-amber-950/25 via-emerald-950/15 to-transparent shadow-lg shadow-amber-500/5'
          : completed
            ? 'border-emerald-500/35 bg-emerald-950/15'
            : 'border-white/10'
      }`}
      style={!completed && !isNewPr ? { backgroundColor: 'var(--titan-surface)' } : undefined}
    >
      <div className="p-4 flex items-start gap-3.5">
        <button
          type="button"
          onClick={onToggleComplete}
          aria-label={completed ? `Desmarcar ${name}` : `Completar ${name}`}
          className={`mt-0.5 min-h-[48px] min-w-[48px] rounded-xl flex items-center justify-center border transition-all active:scale-95 shrink-0 ${
            completed
              ? 'bg-emerald-500 border-emerald-400 text-zinc-950'
              : 'bg-black/30 border-white/15 text-zinc-400 hover:border-white/30'
          }`}
        >
          <Check className={`w-5 h-5 ${completed ? 'stroke-[2.5]' : 'opacity-40'}`} />
        </button>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          aria-label={`Ver técnica animada de ${name}`}
          className="shrink-0 rounded-xl overflow-hidden group relative focus:outline-none focus:ring-2 focus:ring-amber-400/60"
        >
          <ExerciseMediaPreview
            exercise={resolvedExercise}
            alt={name}
            compact
            className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl"
          />
          <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
            <Eye className="w-4 h-4 text-white" />
          </span>
        </button>

        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className={`text-left text-base font-semibold leading-snug hover:underline ${
                  completed ? 'text-zinc-300 line-through' : 'text-white'
                }`}
              >
                {name}
              </button>
              {isNewPr && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-400/20 text-amber-300 border border-amber-400/40 animate-pulse">
                  <Trophy className="w-3 h-3" />
                  ¡NUEVO PR!
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              aria-label="Desplegar instrucciones rápidas"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 shrink-0"
            >
              {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
            <span>{resolvedExercise?.muscleGroup || 'Fuerza'}</span>
            <span aria-hidden="true">·</span>
            <span>{resolvedExercise?.equipment || 'Gimnasio'}</span>
          </div>

          <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <div className="font-mono-tabular text-sm font-semibold text-white">
              {prescription.sets} × {prescription.reps} · {loadLabel}
            </div>
            <div className="text-xs font-mono-tabular text-zinc-400">
              Descanso {prescription.restSec}s · Tempo {prescription.tempo}
            </div>
          </div>

          {/* Ghost Mode: Mejor marca previa del atleta */}
          {previousBest && previousBest.weightKg > 0 && (
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono-tabular text-zinc-300 bg-white/5 border border-white/10 rounded-lg px-2.5 py-1">
              <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>
                Marca a superar: <strong className="text-white">{previousBest.weightKg} kg</strong> ({previousBest.sets}×{previousBest.reps})
              </span>
            </div>
          )}

          {prescription.notes && (
            <p className="text-xs text-amber-200/90 pt-0.5">{prescription.notes}</p>
          )}

          {showPlates && platesBreakdown && (
            <div className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-zinc-200 flex items-center justify-between gap-2">
              <span>
                Barra olímpica (20 kg) + <strong className="text-white font-mono-tabular">{platesBreakdown}</strong> por lado
              </span>
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onStartRest(prescription.restSec, name)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-white/10 bg-white/5 text-xs font-medium text-zinc-200 hover:bg-white/10 transition-colors"
            >
              <Timer className="w-3.5 h-3.5" style={{ color: 'var(--titan-primary)' }} />
              <span>Descanso {prescription.restSec}s</span>
            </button>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-white/10 bg-black/30 text-xs font-medium text-zinc-200 hover:text-white hover:border-white/25 transition-colors"
            >
              <Eye className="w-3.5 h-3.5" style={{ color: 'var(--titan-primary)' }} />
              <span>Técnica / GIF</span>
            </button>
            {platesBreakdown && (
              <button
                type="button"
                onClick={() => setShowPlates((s) => !s)}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border text-xs font-medium transition-colors ${
                  showPlates
                    ? 'border-amber-400/40 bg-amber-400/15 text-amber-200'
                    : 'border-white/10 bg-black/30 text-zinc-300 hover:text-white'
                }`}
              >
                <Disc className="w-3.5 h-3.5" />
                <span>Discos</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {expanded && (
        <div className="px-4 pb-4 pt-3 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <ExerciseMediaPreview
            exercise={resolvedExercise}
            alt={name}
            className="w-full aspect-[4/3] rounded-xl"
          />
          <div className="space-y-2 text-xs text-zinc-300 leading-relaxed">
            <p className="font-semibold text-white">Indicaciones de ejecución</p>
            <p>
              {resolvedExercise?.instructions ||
                'Ejecuta con control excéntrico y técnica limpia.'}
            </p>
          </div>
        </div>
      )}

      <ExerciseTechniqueModal
        open={modalOpen}
        exercise={resolvedExercise}
        prescription={prescription}
        onClose={() => setModalOpen(false)}
        onStartRest={onStartRest}
      />
    </div>
  );
};