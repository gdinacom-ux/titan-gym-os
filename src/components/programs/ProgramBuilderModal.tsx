import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Eye,
  Plus,
  Save,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { MUSCLE_GROUP_META, normalizeGrupoMuscular } from '../../lib/muscleGroups';
import { useTitanStore } from '../../store/useTitanStore';
import type { Exercise, Prescription, Program, ProgramDay, ProgramWeek, User } from '../../types/titan';
import { ExerciseMediaPreview } from './ExerciseMediaPreview';
import { ExercisePickerModal } from './ExercisePickerModal';
import { ExerciseTechniqueModal } from './ExerciseTechniqueModal';

interface ProgramBuilderModalProps {
  open: boolean;
  program: Program | null;
  exercises: Exercise[];
  athletes: User[];
  onClose: () => void;
  onSaved: (saved: Program, isNew: boolean) => void;
}

const DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

const CATEGORIES = [
  'Fuerza & Hipertrofia',
  'Hipertrofia',
  'Fuerza Máxima',
  'Pérdida de Grasa / Metabólico',
  'Funcional / WOD',
  'Movilidad & Salud',
];

function createDefaultWeek(weekNumber: number): ProgramWeek {
  const ts = Date.now();
  return {
    id: `wk-${ts}-${weekNumber}`,
    weekNumber,
    days: [1, 2, 3, 4, 5, 6, 7].map((d) => ({
      id: `day-${ts}-${weekNumber}-${d}`,
      dayOfWeek: d,
      sessionName: d === 4 || d === 7 ? 'Descanso / Movilidad' : `Sesión Día ${d}`,
      description: '',
      type: d === 4 || d === 7 ? 'descanso' : 'fuerza',
      prescriptions: [],
    })),
  };
}

function formatRestBadge(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0s';
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return rem === 0 ? `${mins}m` : `${mins}m ${rem}s`;
}

export const ProgramBuilderModal: React.FC<ProgramBuilderModalProps> = ({
  open,
  program,
  exercises,
  athletes,
  onClose,
  onSaved,
}) => {
  const apiFetch = useTitanStore((s) => s.apiFetch);

  const [builderTab, setBuilderTab] = useState<'days' | 'details'>('days');
  const [name, setName] = useState(program?.name || '');
  const [category, setCategory] = useState(program?.category || 'Fuerza & Hipertrofia');
  const [level, setLevel] = useState<'beginner' | 'intermediate' | 'elite'>(program?.level || 'intermediate');
  const [goal, setGoal] = useState(program?.goal || '');
  const [durationWeeks, setDurationWeeks] = useState(program?.durationWeeks || 4);
  const [description, setDescription] = useState(program?.description || '');
  const [active, setActive] = useState(program?.active ?? true);
  const [assignedAthleteIds, setAssignedAthleteIds] = useState<string[]>(program?.assignedAthleteIds || []);
  const [weeks, setWeeks] = useState<ProgramWeek[]>(() =>
    program?.weeks && program.weeks.length > 0
      ? program.weeks.map((wk) => ({
          ...wk,
          days: wk.days.map((d) => ({
            ...d,
            prescriptions: d.prescriptions.map((p) => ({ ...p })),
          })),
        }))
      : [createDefaultWeek(1)],
  );

  const [selectedWeekIdx, setSelectedWeekIdx] = useState(0);
  const [selectedDayNum, setSelectedDayNum] = useState(1);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [previewItem, setPreviewItem] = useState<{ exercise?: Exercise; prescription?: Prescription } | null>(null);
  const [athleteSearch, setAthleteSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const exerciseMap = useMemo(() => {
    const map = new Map<string, Exercise>();
    exercises.forEach((ex) => map.set(ex.id, ex));
    return map;
  }, [exercises]);

  const safeWeekIdx = selectedWeekIdx < weeks.length ? selectedWeekIdx : 0;
  const activeWeek = weeks[safeWeekIdx] || weeks[0];
  const activeDay =
    activeWeek?.days.find((d) => d.dayOfWeek === selectedDayNum) || activeWeek?.days[0] || null;

  // Total load metrics across the active week (and whole program)
  const loadSummary = useMemo(() => {
    const weekDays = activeWeek?.days || [];
    const trainingDays = weekDays.filter((d) => d.type !== 'descanso' || d.prescriptions.length > 0).length;
    const totalExercises = weekDays.reduce((sum, d) => sum + d.prescriptions.length, 0);
    const totalSets = weekDays.reduce(
      (sum, d) => sum + d.prescriptions.reduce((s2, p) => s2 + (Number(p.sets) || 0), 0),
      0,
    );
    return { trainingDays, totalExercises, totalSets };
  }, [activeWeek]);

  const filteredAthletes = useMemo(() => {
    const q = athleteSearch.trim().toLowerCase();
    const onlyAthletes = athletes.filter((a) => a.role === 'athlete');
    if (!q) return onlyAthletes;
    return onlyAthletes.filter(
      (a) => a.name.toLowerCase().includes(q) || a.email.toLowerCase().includes(q),
    );
  }, [athletes, athleteSearch]);

  if (!open) return null;

  const updateActiveDay = (updater: (day: ProgramDay) => ProgramDay) => {
    setWeeks((prev) =>
      prev.map((wk, idx) => {
        if (idx !== safeWeekIdx) return wk;
        return {
          ...wk,
          days: wk.days.map((d) => (d.dayOfWeek === (activeDay?.dayOfWeek ?? selectedDayNum) ? updater(d) : d)),
        };
      }),
    );
  };

  const handleAddExerciseToDay = (exercise: Exercise) => {
    updateActiveDay((day) => {
      const nextPrescription: Prescription = {
        id: `pr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        exerciseId: exercise.id,
        sets: 4,
        reps: '8-10',
        weightKg: 0,
        restSec: 90,
        tempo: '2-0-1-0',
        rpe: 'RPE 8',
        targetWeight: '',
        notes: '',
        order: day.prescriptions.length + 1,
        exercise,
      };
      return {
        ...day,
        type: day.type === 'descanso' ? 'fuerza' : day.type,
        prescriptions: [...day.prescriptions, nextPrescription],
      };
    });
  };

  const handleUpdatePrescription = (prescriptionId: string, patch: Partial<Prescription>) => {
    updateActiveDay((day) => ({
      ...day,
      prescriptions: day.prescriptions.map((p) => (p.id === prescriptionId ? { ...p, ...patch } : p)),
    }));
  };

  const handleMovePrescription = (index: number, direction: -1 | 1) => {
    updateActiveDay((day) => {
      const targetIdx = index + direction;
      if (targetIdx < 0 || targetIdx >= day.prescriptions.length) return day;
      const copy = [...day.prescriptions];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIdx, 0, moved);
      return {
        ...day,
        prescriptions: copy.map((item, idx) => ({ ...item, order: idx + 1 })),
      };
    });
  };

  const handleRemovePrescription = (prescriptionId: string) => {
    updateActiveDay((day) => ({
      ...day,
      prescriptions: day.prescriptions
        .filter((p) => p.id !== prescriptionId)
        .map((item, idx) => ({ ...item, order: idx + 1 })),
    }));
  };

  const handleCloneLastWeekLocal = () => {
    const last = weeks[weeks.length - 1] || createDefaultWeek(1);
    const nextNum = last.weekNumber + 1;
    const now = Date.now();
    const cloned: ProgramWeek = {
      id: `wk-${now}-${nextNum}`,
      weekNumber: nextNum,
      days: last.days.map((d) => ({
        ...d,
        id: `day-${now}-${nextNum}-${d.dayOfWeek}`,
        prescriptions: d.prescriptions.map((pr, idx) => ({
          ...pr,
          id: `pr-${now}-${nextNum}-${d.dayOfWeek}-${idx + 1}`,
        })),
      })),
    };
    setWeeks((prev) => [...prev, cloned]);
    setDurationWeeks((prev) => Math.max(prev, nextNum));
    setSelectedWeekIdx(weeks.length);
  };

  const toggleAthlete = (id: string) => {
    setAssignedAthleteIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSaveProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) {
      setBuilderTab('details');
      setError('Ingresa un nombre válido para el programa (mínimo 2 caracteres).');
      return;
    }
    if (goal.trim().length < 2) {
      setBuilderTab('details');
      setError('Define el objetivo principal del programa.');
      return;
    }

    setSaving(true);
    try {
      const cleanWeeks = weeks.map((wk, wIdx) => ({
        id: wk.id,
        weekNumber: wIdx + 1,
        days: wk.days.map((d) => ({
          id: d.id,
          dayOfWeek: d.dayOfWeek,
          sessionName: d.sessionName.trim() || `Sesión Día ${d.dayOfWeek}`,
          description: (d.description || '').trim(),
          type: d.type,
          prescriptions: d.prescriptions.map((pr, idx) => ({
            id: pr.id,
            exerciseId: pr.exerciseId,
            sets: Math.max(1, Number(pr.sets) || 1),
            reps: String(pr.reps || '10').trim(),
            weightKg: Math.max(0, Number(pr.weightKg) || 0),
            restSec: Math.max(0, Number(pr.restSec) || 0),
            tempo: (pr.tempo || '2-0-1-0').trim(),
            rpe: pr.rpe?.trim() || undefined,
            targetWeight: pr.targetWeight?.trim() || undefined,
            notes: (pr.notes || '').trim(),
            order: idx + 1,
          })),
        })),
      }));

      const payload = {
        name: name.trim(),
        description: description.trim(),
        category,
        level,
        goal: goal.trim(),
        durationWeeks: Math.max(Number(durationWeeks) || 1, cleanWeeks.length),
        active,
        assignedAthleteIds,
        weeks: cleanWeeks,
      };

      if (program) {
        const res = await apiFetch<{ program: Program }>(`/api/programs/${program.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onSaved(res.program, false);
      } else {
        const res = await apiFetch<{ program: Program }>('/api/programs', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onSaved(res.program, true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el programa.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="program-builder-title"
    >
      <form
        onSubmit={handleSaveProgram}
        className="w-full max-w-6xl h-[94vh] rounded-2xl border border-white/15 flex flex-col overflow-hidden"
        style={{ backgroundColor: 'var(--titan-surface)' }}
      >
        {/* Top Builder Header */}
        <div className="px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 bg-black/25">
          <div className="min-w-0 space-y-0.5">
            <h2 id="program-builder-title" className="text-lg font-bold text-white truncate">
              {program ? `Builder: ${name || program.name}` : 'Nuevo Programa de Entrenamiento'}
            </h2>
            <p className="font-mono-tabular text-xs text-zinc-400">
              {loadSummary.trainingDays} Días activos · {loadSummary.totalExercises} Ejercicios totales ·{' '}
              {loadSummary.totalSets} Series · {assignedAthleteIds.includes('__ALL_ATHLETES__') ? 'Toda la comunidad' : `${assignedAthleteIds.length} Atleta(s)`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center p-1 rounded-xl bg-black/40 border border-white/10">
              <button
                type="button"
                onClick={() => setBuilderTab('days')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  builderTab === 'days' ? 'text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white'
                }`}
                style={builderTab === 'days' ? { backgroundColor: 'var(--titan-primary)' } : undefined}
              >
                Días y Ejercicios
              </button>
              <button
                type="button"
                onClick={() => setBuilderTab('details')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  builderTab === 'details' ? 'text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white'
                }`}
                style={builderTab === 'details' ? { backgroundColor: 'var(--titan-primary)' } : undefined}
              >
                Detalles y Atletas ({assignedAthleteIds.includes('__ALL_ATHLETES__') ? 'Comunidad' : assignedAthleteIds.length})
              </button>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl text-xs font-semibold text-zinc-950 disabled:opacity-50 whitespace-nowrap shrink-0"
              style={{ backgroundColor: 'var(--titan-primary)' }}
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Guardando...' : 'Guardar programa'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar builder"
              className="min-h-[40px] min-w-[40px] rounded-xl border border-white/10 flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/5"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {error && (
          <div className="mx-5 mt-3 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200 flex items-center justify-between gap-2">
            <span>{error}</span>
            <button type="button" onClick={() => setError('')} className="underline shrink-0">
              Cerrar
            </button>
          </div>
        )}

        {/* Main Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {builderTab === 'details' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 space-y-4">
                <h3 className="text-sm font-bold text-white border-b border-white/10 pb-2">
                  Configuración general del programa
                </h3>

                <div className="space-y-1.5">
                  <label className="block text-xs text-zinc-400">Nombre del programa *</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej. Fuerza & Hipertrofia Upper/Lower"
                    className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3.5 text-sm text-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <label className="block text-xs text-zinc-400">Categoría</label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-white"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs text-zinc-400">Nivel</label>
                    <select
                      value={level}
                      onChange={(e) => setLevel(e.target.value as 'beginner' | 'intermediate' | 'elite')}
                      className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-white"
                    >
                      <option value="beginner">Principiante</option>
                      <option value="intermediate">Intermedio</option>
                      <option value="elite">Avanzado / Elite</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs text-zinc-400">Duración (semanas)</label>
                    <input
                      type="number"
                      min={1}
                      max={24}
                      value={durationWeeks}
                      onChange={(e) => setDurationWeeks(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3 font-mono-tabular text-sm text-white"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs text-zinc-400">Objetivo principal *</label>
                  <input
                    required
                    value={goal}
                    onChange={(e) => setGoal(e.target.value)}
                    placeholder="Ej. Ganancia de masa muscular y fuerza base"
                    className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3.5 text-sm text-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs text-zinc-400">Descripción e indicaciones generales</label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Enfoque técnico, progresión de cargas semanal y recomendaciones..."
                    className="w-full rounded-xl border border-white/10 bg-black/40 p-3 text-sm text-white"
                  />
                </div>

                <label className="flex items-center gap-2.5 text-xs text-zinc-200 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                    className="w-4 h-4 accent-amber-500"
                  />
                  <span>Programa activo (visible para atletas asignados)</span>
                </label>
              </div>

              <div className="lg:col-span-6 space-y-4">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Users className="w-4 h-4 text-zinc-400" />
                    <span>Asignación a atletas ({assignedAthleteIds.includes('__ALL_ATHLETES__') ? 'Comunidad' : ${assignedAthleteIds.length} / })</span>
                  </h3>
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setAssignedAthleteIds(athletes.filter((a) => a.role === 'athlete').map((a) => a.id))}
                      className="text-amber-400 hover:underline"
                    >
                      Todos
                    </button>
                    <span className="text-zinc-600">·</span>
                    <button
                      type="button"
                      onClick={() => setAssignedAthleteIds([])}
                      className="text-zinc-400 hover:text-white"
                    >
                      Limpiar
                    </button>
                  </div>
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={assignedAthleteIds.includes('__ALL_ATHLETES__')}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setAssignedAthleteIds((prev) =>
                          prev.includes('__ALL_ATHLETES__') ? prev : ['__ALL_ATHLETES__', ...prev],
                        );
                      } else {
                        setAssignedAthleteIds((prev) => prev.filter((id) => id !== '__ALL_ATHLETES__'));
                      }
                    }}
                    className="mt-0.5 w-4 h-4 accent-amber-400"
                  />
                  <div className="text-xs">
                    <span className="font-semibold text-amber-300 block">
                      Asignar a toda la comunidad (todos los atletas activos y nuevos)
                    </span>
                    <span className="text-zinc-300">
                      Si un atleta tiene otro programa asignado individualmente, la app priorizará su rutina personalizada.
                    </span>
                  </div>
                </label>

                <div className="relative">
                  <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={athleteSearch}
                    onChange={(e) => setAthleteSearch(e.target.value)}
                    placeholder="Filtrar atletas por nombre o correo..."
                    className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/40 pl-9 pr-3 text-xs text-white placeholder:text-zinc-500"
                  />
                </div>

                {filteredAthletes.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-6 text-center">
                    No hay atletas que coincidan con tu búsqueda.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[360px] overflow-y-auto pr-1">
                    {filteredAthletes.map((ath) => {
                      const checked = assignedAthleteIds.includes(ath.id);
                      return (
                        <button
                          key={ath.id}
                          type="button"
                          onClick={() => toggleAthlete(ath.id)}
                          className={`text-left px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                            checked
                              ? 'border-amber-500/50 bg-amber-500/10 text-white'
                              : 'border-white/10 bg-black/30 text-zinc-300 hover:border-white/25'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{ath.name}</p>
                            <p className="text-[11px] text-zinc-400 truncate">{ath.email}</p>
                          </div>
                          <span
                            className={`w-5 h-5 rounded-md flex items-center justify-center border shrink-0 ${
                              checked
                                ? 'bg-amber-500 border-amber-400 text-zinc-950'
                                : 'border-white/20 bg-black/40 text-transparent'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Quick metadata bar if creating new program */}
              {(!name.trim() || !goal.trim()) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5">
                  <div>
                    <label className="block text-[11px] text-zinc-300 mb-1">Nombre del programa *</label>
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ej. Bloque Torso / Pierna 6 Semanas"
                      className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-300 mb-1">Objetivo principal *</label>
                    <input
                      value={goal}
                      onChange={(e) => setGoal(e.target.value)}
                      placeholder="Ej. Hipertrofia + Fuerza base"
                      className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-white"
                    />
                  </div>
                </div>
              )}

              {/* Week selector + clone week */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {weeks.map((wk, idx) => (
                    <button
                      key={wk.id}
                      type="button"
                      onClick={() => setSelectedWeekIdx(idx)}
                      className={`px-3.5 min-h-[38px] rounded-xl text-xs font-mono-tabular font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        safeWeekIdx === idx
                          ? 'text-zinc-950'
                          : 'border border-white/10 bg-black/30 text-zinc-300 hover:text-white'
                      }`}
                      style={safeWeekIdx === idx ? { backgroundColor: 'var(--titan-primary)' } : undefined}
                    >
                      Semana {wk.weekNumber}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={handleCloneLastWeekLocal}
                    className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-xl border border-white/15 bg-white/5 text-xs text-zinc-200 hover:bg-white/10 whitespace-nowrap shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Clonar semana</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl text-xs font-semibold text-zinc-950 whitespace-nowrap shrink-0"
                  style={{ backgroundColor: 'var(--titan-primary)' }}
                >
                  <Plus className="w-4 h-4" />
                  <span>Agregar Ejercicio al Día {activeDay?.dayOfWeek ?? selectedDayNum}</span>
                </button>
              </div>

              {/* 7-Day Selector Tabs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                {activeWeek?.days.map((day) => {
                  const isSelected = activeDay?.dayOfWeek === day.dayOfWeek;
                  const count = day.prescriptions.length;
                  return (
                    <button
                      key={day.id}
                      type="button"
                      onClick={() => setSelectedDayNum(day.dayOfWeek)}
                      className={`p-2.5 rounded-xl border text-left transition-colors min-h-[64px] flex flex-col justify-between ${
                        isSelected
                          ? 'border-amber-400/60 bg-amber-500/10 text-white'
                          : 'border-white/10 bg-black/30 text-zinc-400 hover:text-white hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[11px] font-mono-tabular">
                        <span>Día {day.dayOfWeek} · {DAY_NAMES[day.dayOfWeek - 1]?.slice(0, 3)}</span>
                        <span className={count > 0 ? 'text-amber-300 font-semibold' : 'text-zinc-500'}>
                          {count} ej.
                        </span>
                      </div>
                      <p className="text-xs font-semibold truncate text-white/90">{day.sessionName}</p>
                    </button>
                  );
                })}
              </div>

              {/* Active Day Editor */}
              {activeDay && (
                <div className="space-y-4">
                  {/* Day metadata controls */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 rounded-xl border border-white/10 bg-black/25 p-4">
                    <div className="md:col-span-4 space-y-1">
                      <label className="block text-[11px] text-zinc-400">
                        Título de la sesión (Día {activeDay.dayOfWeek})
                      </label>
                      <input
                        value={activeDay.sessionName}
                        onChange={(e) => updateActiveDay((d) => ({ ...d, sessionName: e.target.value }))}
                        placeholder="Ej. Torso Empuje / Fuerza"
                        className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white font-medium"
                      />
                    </div>
                    <div className="md:col-span-3 space-y-1">
                      <label className="block text-[11px] text-zinc-400">Modalidad</label>
                      <select
                        value={activeDay.type}
                        onChange={(e) =>
                          updateActiveDay((d) => ({ ...d, type: e.target.value as ProgramDay['type'] }))
                        }
                        className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-white"
                      >
                        <option value="fuerza">Fuerza</option>
                        <option value="hipertrofia">Hipertrofia</option>
                        <option value="wod">WOD / Metabólico</option>
                        <option value="descanso">Descanso / Movilidad</option>
                      </select>
                    </div>
                    <div className="md:col-span-5 space-y-1">
                      <label className="block text-[11px] text-zinc-400">Enfoque o indicaciones del día</label>
                      <input
                        value={activeDay.description || ''}
                        onChange={(e) => updateActiveDay((d) => ({ ...d, description: e.target.value }))}
                        placeholder="Calentamiento específico, prioridad técnica..."
                        className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-white"
                      />
                    </div>
                  </div>

                  {/* Prescriptions List */}
                  {activeDay.prescriptions.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/15 bg-black/20 p-8 text-center space-y-3">
                      <p className="text-sm font-semibold text-white">
                        {activeDay.type === 'descanso'
                          ? 'Día marcado como descanso / movilidad'
                          : 'Este día aún no tiene ejercicios asignados'}
                      </p>
                      <p className="text-xs text-zinc-400">
                        Explora la biblioteca con GIFs de Supabase Storage y agrega ejercicios a {activeDay.sessionName}.
                      </p>
                      <button
                        type="button"
                        onClick={() => setPickerOpen(true)}
                        className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl text-xs font-semibold text-zinc-950"
                        style={{ backgroundColor: 'var(--titan-primary)' }}
                      >
                        <Plus className="w-4 h-4" />
                        <span>Explorar Biblioteca de Ejercicios</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {activeDay.prescriptions.map((pr, idx) => {
                        const ex = pr.exercise || exerciseMap.get(pr.exerciseId);
                        const groupCode = ex
                          ? ex.muscleGroupCode || normalizeGrupoMuscular(ex.muscleGroup) || 'CUERPO_COMPLETO'
                          : 'CUERPO_COMPLETO';
                        const groupLabel = MUSCLE_GROUP_META[groupCode]?.label || ex?.muscleGroup || 'Ejercicio';

                        return (
                          <div
                            key={pr.id}
                            className="rounded-xl border border-white/10 bg-black/30 p-3.5 space-y-3"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={() => setPreviewItem({ exercise: ex, prescription: pr })}
                                  title="Ampliar vista previa del ejercicio"
                                  className="group relative shrink-0 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                                >
                                  <ExerciseMediaPreview
                                    exercise={ex}
                                    className="w-16 h-16 rounded-xl"
                                    compact
                                  />
                                  <span className="absolute inset-0 rounded-xl bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                    <Eye className="w-4 h-4" />
                                  </span>
                                </button>

                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono-tabular text-xs font-bold text-zinc-500">
                                      #{idx + 1}
                                    </span>
                                    <h4 className="text-sm font-bold text-white truncate">
                                      {ex?.name || pr.exerciseId}
                                    </h4>
                                  </div>
                                  <p className="text-xs text-zinc-400 truncate mt-0.5">
                                    {groupLabel}
                                    {ex?.equipment ? ` · ${ex.equipment}` : ''}
                                    <span> · Descanso {formatRestBadge(pr.restSec)}</span>
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => handleMovePrescription(idx, -1)}
                                  aria-label="Subir ejercicio"
                                  className="min-h-[36px] min-w-[36px] rounded-lg border border-white/10 text-zinc-400 hover:text-white hover:bg-white/5 disabled:opacity-30 flex items-center justify-center"
                                >
                                  <ArrowUp className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === activeDay.prescriptions.length - 1}
                                  onClick={() => handleMovePrescription(idx, 1)}
                                  aria-label="Bajar ejercicio"
                                  className="min-h-[36px] min-w-[36px] rounded-lg border border-white/10 text-zinc-400 hover:text-white hover:bg-white/5 disabled:opacity-30 flex items-center justify-center"
                                >
                                  <ArrowDown className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemovePrescription(pr.id)}
                                  aria-label="Eliminar ejercicio del día"
                                  className="min-h-[36px] min-w-[36px] rounded-lg border border-white/10 text-zinc-400 hover:text-rose-400 hover:border-rose-500/30 flex items-center justify-center"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                              <div>
                                <label className="block text-[11px] text-zinc-400 mb-1">Series</label>
                                <input
                                  type="number"
                                  min={1}
                                  max={30}
                                  value={pr.sets}
                                  onChange={(e) =>
                                    handleUpdatePrescription(pr.id, {
                                      sets: Math.max(1, Number(e.target.value) || 1),
                                    })
                                  }
                                  className="w-full min-h-[38px] rounded-lg border border-white/10 bg-black/50 px-2.5 font-mono-tabular text-xs text-white"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] text-zinc-400 mb-1">Reps</label>
                                <input
                                  type="text"
                                  value={pr.reps}
                                  onChange={(e) => handleUpdatePrescription(pr.id, { reps: e.target.value })}
                                  placeholder="8-10"
                                  className="w-full min-h-[38px] rounded-lg border border-white/10 bg-black/50 px-2.5 font-mono-tabular text-xs text-white"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] text-zinc-400 mb-1">Descanso (seg)</label>
                                <input
                                  type="number"
                                  min={0}
                                  max={900}
                                  step={15}
                                  value={pr.restSec}
                                  onChange={(e) =>
                                    handleUpdatePrescription(pr.id, {
                                      restSec: Math.max(0, Number(e.target.value) || 0),
                                    })
                                  }
                                  className="w-full min-h-[38px] rounded-lg border border-white/10 bg-black/50 px-2.5 font-mono-tabular text-xs text-white"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] text-zinc-400 mb-1">Peso base (kg)</label>
                                <input
                                  type="number"
                                  min={0}
                                  step={2.5}
                                  value={pr.weightKg}
                                  onChange={(e) =>
                                    handleUpdatePrescription(pr.id, {
                                      weightKg: Math.max(0, Number(e.target.value) || 0),
                                    })
                                  }
                                  className="w-full min-h-[38px] rounded-lg border border-white/10 bg-black/50 px-2.5 font-mono-tabular text-xs text-white"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] text-zinc-400 mb-1">RPE / Carga</label>
                                <input
                                  type="text"
                                  value={pr.targetWeight || pr.rpe || ''}
                                  onChange={(e) =>
                                    handleUpdatePrescription(pr.id, {
                                      rpe: e.target.value,
                                      targetWeight: e.target.value,
                                    })
                                  }
                                  placeholder="RPE 8 / 75% 1RM"
                                  className="w-full min-h-[38px] rounded-lg border border-white/10 bg-black/50 px-2.5 text-xs text-white"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] text-zinc-400 mb-1">Tempo</label>
                                <input
                                  type="text"
                                  value={pr.tempo}
                                  onChange={(e) => handleUpdatePrescription(pr.id, { tempo: e.target.value })}
                                  placeholder="3-0-1-0"
                                  className="w-full min-h-[38px] rounded-lg border border-white/10 bg-black/50 px-2.5 font-mono-tabular text-xs text-white"
                                />
                              </div>
                            </div>

                            <div>
                              <label className="block text-[11px] text-zinc-400 mb-1">
                                Indicaciones / Notas del Coach
                              </label>
                              <input
                                type="text"
                                value={pr.notes}
                                onChange={(e) => handleUpdatePrescription(pr.id, { notes: e.target.value })}
                                placeholder="Ej. Controlar fase excéntrica 3 seg, pausa abajo..."
                                className="w-full min-h-[38px] rounded-lg border border-white/10 bg-black/50 px-3 text-xs text-white placeholder:text-zinc-500"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </form>

      <ExercisePickerModal
        open={pickerOpen}
        dayLabel={`Día ${activeDay?.dayOfWeek ?? selectedDayNum} (${activeDay?.sessionName || ''})`}
        exercises={exercises}
        alreadyAddedIds={activeDay?.prescriptions.map((p) => p.exerciseId) || []}
        onClose={() => setPickerOpen(false)}
        onSelectExercise={handleAddExerciseToDay}
      />

      <ExerciseTechniqueModal
        open={Boolean(previewItem)}
        exercise={previewItem?.exercise}
        prescription={previewItem?.prescription}
        onClose={() => setPreviewItem(null)}
      />
    </div>
  );
};
