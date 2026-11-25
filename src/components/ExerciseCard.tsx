import React, { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Dumbbell, Timer } from 'lucide-react';
import type { Exercise, Prescription } from '../types/titan';

interface ExerciseCardProps {
  prescription: Prescription;
  exercise?: Exercise;
  completed: boolean;
  onToggleComplete: () => void;
  onStartRest: (seconds: number, name: string) => void;
}

export const ExerciseCard: React.FC<ExerciseCardProps> = ({
  prescription,
  exercise,
  completed,
  onToggleComplete,
  onStartRest,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [imgError, setImgError] = useState(false);

  const name = exercise?.name || prescription.exerciseId;

  return (
    <div
      className={`rounded-2xl border transition-colors ${
        completed ? 'border-emerald-500/35 bg-emerald-950/15' : 'border-white/10'
      }`}
      style={!completed ? { backgroundColor: 'var(--titan-surface)' } : undefined}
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

        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <h3 className={`text-base font-semibold leading-snug ${completed ? 'text-zinc-300 line-through' : 'text-white'}`}>
              {name}
            </h3>
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              aria-label="Ver demostración e instrucciones"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 shrink-0"
            >
              {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
            <span>{exercise?.muscleGroup || 'Fuerza'}</span>
            <span aria-hidden="true">·</span>
            <span>{exercise?.equipment || 'Gimnasio'}</span>
          </div>

          <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="font-mono-tabular text-sm font-semibold text-white">
              {prescription.sets} × {prescription.reps}
              {prescription.weightKg > 0 ? ` · ${prescription.weightKg} kg` : ' · Peso corporal'}
            </div>
            <div className="text-xs font-mono-tabular text-zinc-400">
              Descanso {prescription.restSec}s · Tempo {prescription.tempo}
            </div>
          </div>

          {prescription.notes && (
            <p className="text-xs text-zinc-300 pt-1">{prescription.notes}</p>
          )}

          <div className="pt-2 flex items-center gap-2">
            <button
              type="button"
              onClick={() => onStartRest(prescription.restSec, name)}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-white/10 bg-white/5 text-xs font-medium text-zinc-200 hover:bg-white/10 transition-colors"
            >
              <Timer className="w-3.5 h-3.5" style={{ color: 'var(--titan-primary)' }} />
              <span>Descanso {prescription.restSec}s</span>
            </button>
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl text-xs font-medium text-zinc-400 hover:text-white transition-colors"
            >
              <span>{expanded ? 'Ocultar técnica' : 'Ver técnica / demo'}</span>
            </button>
          </div>
        </div>
      </div>

      {expanded && (
        <div className="px-4 pb-4 pt-2 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="aspect-[4/3] rounded-xl overflow-hidden bg-black/40 border border-white/10 flex items-center justify-center">
            {exercise?.mediaUrl && !imgError ? (
              exercise.mediaType === 'video' ? (
                <video
                  src={exercise.mediaUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="w-full h-full object-cover"
                />
              ) : (
                <img
                  src={exercise.mediaUrl}
                  alt={name}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="w-full h-full object-cover"
                />
              )
            ) : (
              <div className="flex flex-col items-center gap-2 text-zinc-500 p-4 text-center">
                <Dumbbell className="w-8 h-8" />
                <span className="text-xs">{name}</span>
              </div>
            )}
          </div>
          <div className="space-y-2 text-xs text-zinc-300 leading-relaxed">
            <p className="font-semibold text-white">Indicaciones de ejecución</p>
            <p>{exercise?.instructions || 'Ejecuta con control excéntrico y técnica limpia.'}</p>
          </div>
        </div>
      )}
    </div>
  );
};
