import React from 'react';
import { Clock, Dumbbell, Repeat, X } from 'lucide-react';
import { MUSCLE_GROUP_META, normalizeGrupoMuscular } from '../../lib/muscleGroups';
import type { Exercise, Prescription } from '../../types/titan';
import { ExerciseMediaPreview } from './ExerciseMediaPreview';

interface ExerciseTechniqueModalProps {
  open: boolean;
  exercise?: Exercise | null;
  prescription?: Prescription | null;
  onClose: () => void;
  onStartRest?: (seconds: number, name: string) => void;
}

export const ExerciseTechniqueModal: React.FC<ExerciseTechniqueModalProps> = ({
  open,
  exercise,
  prescription,
  onClose,
  onStartRest,
}) => {
  if (!open) return null;

  const title = exercise?.name || prescription?.exerciseId || 'Detalle del Ejercicio';
  const groupCode = exercise
    ? exercise.muscleGroupCode || normalizeGrupoMuscular(exercise.muscleGroup) || 'CUERPO_COMPLETO'
    : 'CUERPO_COMPLETO';
  const groupLabel = MUSCLE_GROUP_META[groupCode]?.label || exercise?.muscleGroup || 'Fuerza';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="technique-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] rounded-2xl border border-white/15 overflow-hidden flex flex-col"
        style={{ backgroundColor: 'var(--titan-surface)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 id="technique-modal-title" className="text-lg font-bold text-white truncate">
              {title}
            </h3>
            <p className="text-xs text-zinc-400 truncate">
              {groupLabel}
              {exercise?.equipment ? ` · ${exercise.equipment}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar técnica del ejercicio"
            className="min-h-[40px] min-w-[40px] rounded-xl border border-white/10 flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/5 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-5">
          <ExerciseMediaPreview
            exercise={exercise}
            alt={title}
            className="w-full aspect-[4/3] max-h-[380px] rounded-2xl"
          />

          {prescription && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-1">
                <span className="text-[11px] text-zinc-400 flex items-center gap-1">
                  <Repeat className="w-3 h-3" />
                  Series × Reps
                </span>
                <p className="font-mono-tabular text-base font-bold text-white">
                  {prescription.sets} × {prescription.reps}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-1">
                <span className="text-[11px] text-zinc-400 flex items-center gap-1">
                  <Dumbbell className="w-3 h-3" />
                  Carga / RPE
                </span>
                <p className="font-mono-tabular text-base font-bold text-white">
                  {prescription.targetWeight ||
                    prescription.rpe ||
                    (prescription.weightKg > 0 ? `${prescription.weightKg} kg` : 'Corporal')}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-1">
                <span className="text-[11px] text-zinc-400 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  Descanso
                </span>
                <p className="font-mono-tabular text-base font-bold text-white">
                  {prescription.restSec}s
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-1">
                <span className="text-[11px] text-zinc-400">Tempo</span>
                <p className="font-mono-tabular text-base font-bold text-white">
                  {prescription.tempo || '2-0-1-0'}
                </p>
              </div>
            </div>
          )}

          {prescription?.notes && (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5 space-y-1">
              <p className="text-xs font-semibold text-amber-300">Notas del Coach</p>
              <p className="text-xs text-zinc-100 leading-relaxed">{prescription.notes}</p>
            </div>
          )}

          <div className="space-y-1.5">
            <h4 className="text-xs font-semibold text-zinc-300">Indicaciones técnicas de ejecución</h4>
            <p className="text-sm text-zinc-200 leading-relaxed">
              {exercise?.instructions ||
                'Mantén la postura neutra, controla la fase excéntrica y respeta el tiempo de descanso prescrito.'}
            </p>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-white/10 flex flex-wrap items-center justify-end gap-2.5">
          {prescription && onStartRest && (
            <button
              type="button"
              onClick={() => {
                onStartRest(prescription.restSec, title);
                onClose();
              }}
              className="min-h-[42px] px-4 rounded-xl border border-white/15 bg-white/5 text-xs font-semibold text-white hover:bg-white/10"
            >
              Iniciar descanso ({prescription.restSec}s)
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-5 rounded-xl text-xs font-semibold text-zinc-950"
            style={{ backgroundColor: 'var(--titan-primary)' }}
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
