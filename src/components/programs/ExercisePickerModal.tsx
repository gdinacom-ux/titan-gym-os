import React, { useMemo, useState } from 'react';
import { Check, Plus, Search, X } from 'lucide-react';
import {
  GRUPO_MUSCULAR_VALUES,
  MUSCLE_GROUP_META,
  normalizeGrupoMuscular,
  type GrupoMuscular,
} from '../../lib/muscleGroups';
import type { Exercise } from '../../types/titan';
import { ExerciseMediaPreview } from './ExerciseMediaPreview';

interface ExercisePickerModalProps {
  open: boolean;
  dayLabel: string;
  exercises: Exercise[];
  alreadyAddedIds?: string[];
  onClose: () => void;
  onSelectExercise: (exercise: Exercise) => void;
}

export const ExercisePickerModal: React.FC<ExercisePickerModalProps> = ({
  open,
  dayLabel,
  exercises,
  alreadyAddedIds = [],
  onClose,
  onSelectExercise,
}) => {
  const [search, setSearch] = useState('');
  const [muscleFilter, setMuscleFilter] = useState<'all' | GrupoMuscular>('all');
  const [equipmentFilter, setEquipmentFilter] = useState<string>('all');

  const safeExercises = useMemo(
    () =>
      Array.isArray(exercises)
        ? exercises.filter((ex): ex is Exercise => Boolean(ex && ex.id && typeof ex.name === 'string'))
        : [],
    [exercises],
  );

  const equipmentOptions = useMemo(() => {
    const set = new Set<string>();
    safeExercises.forEach((ex) => {
      const eq = ex.equipment?.trim();
      if (eq) set.add(eq);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [safeExercises]);

  const groupCounts = useMemo(() => {
    const counts = new Map<GrupoMuscular, number>();
    GRUPO_MUSCULAR_VALUES.forEach((g) => counts.set(g, 0));
    safeExercises.forEach((ex) => {
      const code = ex.muscleGroupCode || normalizeGrupoMuscular(ex.muscleGroup) || 'CUERPO_COMPLETO';
      counts.set(code, (counts.get(code) || 0) + 1);
    });
    return counts;
  }, [safeExercises]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return safeExercises.filter((ex) => {
      const code = ex.muscleGroupCode || normalizeGrupoMuscular(ex.muscleGroup) || 'CUERPO_COMPLETO';
      const meta = MUSCLE_GROUP_META[code] || MUSCLE_GROUP_META.CUERPO_COMPLETO;
      const matchesGroup = muscleFilter === 'all' || code === muscleFilter;
      const matchesEquip = equipmentFilter === 'all' || ex.equipment?.trim() === equipmentFilter;
      const matchesQuery =
        !q ||
        ex.name.toLowerCase().includes(q) ||
        (ex.muscleGroup || '').toLowerCase().includes(q) ||
        meta.label.toLowerCase().includes(q) ||
        (ex.equipment || '').toLowerCase().includes(q);
      return matchesGroup && matchesEquip && matchesQuery;
    });
  }, [safeExercises, search, muscleFilter, equipmentFilter]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exercise-picker-title"
    >
      <div
        className="w-full max-w-5xl max-h-[90vh] rounded-2xl border border-white/15 flex flex-col overflow-hidden"
        style={{ backgroundColor: 'var(--titan-surface)' }}
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 id="exercise-picker-title" className="text-base font-bold text-white truncate">
              Biblioteca de Ejercicios · Agregar a {dayLabel}
            </h3>
            <p className="text-xs text-zinc-400">
              Selecciona ejercicios con vista previa en vivo de Supabase Storage ({filtered.length} disponibles)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar buscador de ejercicios"
            className="min-h-[40px] min-w-[40px] rounded-xl border border-white/10 flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/5 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3.5 border-b border-white/10 space-y-3 bg-black/20">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nombre, músculo o equipamiento..."
                className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 pl-10 pr-3.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
              />
            </div>

            <select
              aria-label="Filtrar por equipamiento"
              value={equipmentFilter}
              onChange={(e) => setEquipmentFilter(e.target.value)}
              className="min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-white focus:outline-none focus:border-white/30"
            >
              <option value="all">Todo equipamiento</option>
              {equipmentOptions.map((eq) => (
                <option key={eq} value={eq}>
                  {eq}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setMuscleFilter('all')}
              className={`px-3 min-h-[34px] rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                muscleFilter === 'all'
                  ? 'text-zinc-950 font-semibold'
                  : 'bg-black/30 text-zinc-400 hover:text-white border border-white/10'
              }`}
              style={muscleFilter === 'all' ? { backgroundColor: 'var(--titan-primary)' } : undefined}
            >
              Todos ({safeExercises.length})
            </button>
            {GRUPO_MUSCULAR_VALUES.map((code) => {
              const count = groupCounts.get(code) || 0;
              if (count === 0) return null;
              const active = muscleFilter === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setMuscleFilter(code)}
                  className={`px-3 min-h-[34px] rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'text-zinc-950 font-semibold'
                      : 'bg-black/30 text-zinc-400 hover:text-white border border-white/10'
                  }`}
                  style={active ? { backgroundColor: 'var(--titan-primary)' } : undefined}
                >
                  {MUSCLE_GROUP_META[code].label} ({count})
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {filtered.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm font-semibold text-white">No se encontraron ejercicios</p>
              <p className="text-xs text-zinc-400">Prueba cambiando el texto de búsqueda o los filtros activos.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filtered.map((ex) => {
                const code = ex.muscleGroupCode || normalizeGrupoMuscular(ex.muscleGroup) || 'CUERPO_COMPLETO';
                const groupLabel = MUSCLE_GROUP_META[code]?.label || ex.muscleGroup;
                const isAdded = alreadyAddedIds.includes(ex.id);
                return (
                  <div
                    key={ex.id}
                    className="rounded-xl border border-white/10 bg-black/30 p-3 flex items-center gap-3.5 hover:border-white/25 transition-colors"
                  >
                    <ExerciseMediaPreview
                      exercise={ex}
                      className="w-20 h-20 rounded-xl"
                      compact
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <h4 className="text-sm font-semibold text-white truncate">{ex.name}</h4>
                      <p className="text-xs text-zinc-400 truncate">
                        {groupLabel}
                        {ex.equipment ? ` · ${ex.equipment}` : ''}
                        {ex.isGlobal ? ' · Catálogo Base' : ' · Propio'}
                      </p>
                      <p className="text-[11px] text-zinc-500 line-clamp-2">
                        {ex.instructions || 'Ejecución controlada con rango completo.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectExercise(ex)}
                      className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                        isAdded
                          ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                          : 'text-zinc-950'
                      }`}
                      style={!isAdded ? { backgroundColor: 'var(--titan-primary)' } : undefined}
                    >
                      {isAdded ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                      <span>{isAdded ? 'Añadir otro' : 'Agregar'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-white/10 flex items-center justify-between text-xs text-zinc-400">
          <span>Los cambios en los ejercicios quedan listos para guardar en el programa.</span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-4 rounded-xl border border-white/15 text-white hover:bg-white/5 font-medium"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );
};
