import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Copy,
  Dumbbell,
  FolderKanban,
  MessageSquare,
  Pencil,
  Plus,
  Save,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { BrandHeader } from '../components/BrandHeader';
import { ChatPanel } from '../components/ChatPanel';
import { ExerciseLibraryManager } from '../components/ExerciseLibraryManager';
import { ProgramMaintenancePanel } from '../components/ProgramMaintenancePanel';
import { useTitanStore } from '../store/useTitanStore';
import type { Exercise, Prescription, Program, ProgramDay, User, WorkoutLog } from '../types/titan';

type TrainerTab = 'athletes' | 'programming' | 'programs' | 'exercises' | 'chat';

export const TrainerDashboard: React.FC = () => {
  const user = useTitanStore((s) => s.user);
  const apiFetch = useTitanStore((s) => s.apiFetch);

  const [tab, setTab] = useState<TrainerTab>('athletes');
  const [athletes, setAthletes] = useState<User[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [logs, setLogs] = useState<WorkoutLog[]>([]);
  const [selectedAthlete, setSelectedAthlete] = useState<User | null>(null);
  const [privateNotes, setPrivateNotes] = useState('');
  const [athleteGoal, setAthleteGoal] = useState('');
  const [athleteInjuries, setAthleteInjuries] = useState('');
  const [assigningProgram, setAssigningProgram] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Programming state
  const [activeProgramId, setActiveProgramId] = useState<string>('');
  const [selectedWeekIndex, setSelectedWeekIndex] = useState<number>(0);
  const [selectedDayNum, setSelectedDayNum] = useState<number>(1);
  const [newExId, setNewExId] = useState<string>('ex-back-squat');
  const [newSets, setNewSets] = useState(4);
  const [newReps, setNewReps] = useState('6');
  const [newKg, setNewKg] = useState(100);
  const [newRest, setNewRest] = useState(90);
  const [newTempo, setNewTempo] = useState('3-0-1-0');
  const [newNotes, setNewNotes] = useState('');
  const [editingPrescriptionId, setEditingPrescriptionId] = useState<string | null>(null);

  // Day metadata editing
  const [editingDayMeta, setEditingDayMeta] = useState(false);
  const [daySessionName, setDaySessionName] = useState('');
  const [dayType, setDayType] = useState<ProgramDay['type']>('fuerza');

  const loadData = useCallback(async () => {
    try {
      const [uRes, pRes, eRes, lRes] = await Promise.all([
        apiFetch<{ users?: User[] }>('/api/users'),
        apiFetch<{ programs?: Program[] }>('/api/programs'),
        apiFetch<{ exercises?: Exercise[] }>('/api/exercises'),
        apiFetch<{ logs?: WorkoutLog[] }>('/api/workouts/logs'),
      ]);
      const usersList = Array.isArray(uRes?.users) ? uRes.users.filter((u): u is User => Boolean(u && u.id)) : [];
      const programsList = Array.isArray(pRes?.programs) ? pRes.programs.filter((p): p is Program => Boolean(p && p.id)) : [];
      const exercisesList = Array.isArray(eRes?.exercises)
        ? eRes.exercises.filter((ex): ex is Exercise => Boolean(ex && ex.id && typeof ex.name === 'string'))
        : [];
      const logsList = Array.isArray(lRes?.logs) ? lRes.logs : [];

      const myAthletes = usersList.filter((u) => u.role === 'athlete');
      setAthletes(myAthletes);
      if (!selectedAthlete && myAthletes.length > 0) {
        setSelectedAthlete(myAthletes[0]);
        setPrivateNotes(myAthletes[0].athleteProfile?.privateCoachNotes || '');
        setAthleteGoal(myAthletes[0].athleteProfile?.goal || '');
        setAthleteInjuries(myAthletes[0].athleteProfile?.injuries || '');
      }
      setPrograms(programsList);
      if (!activeProgramId && programsList.length > 0) {
        setActiveProgramId(programsList[0].id);
      }
      setExercises(exercisesList);
      if (exercisesList.length > 0 && !exercisesList.some((ex) => ex.id === newExId)) {
        setNewExId(exercisesList[0].id);
      }
      setLogs(logsList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los datos del panel.');
    }
  }, [apiFetch, selectedAthlete, activeProgramId, newExId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeProgram = programs.find((p) => p.id === activeProgramId) || programs[0] || null;
  const safeWeekIdx = activeProgram && selectedWeekIndex < activeProgram.weeks.length ? selectedWeekIndex : 0;
  const activeWeek = activeProgram?.weeks[safeWeekIdx] || null;
  const activeDay = activeWeek?.days.find((d) => d.dayOfWeek === selectedDayNum) || null;

  const handleSaveAthleteInfo = async () => {
    if (!selectedAthlete) return;
    const res = await apiFetch<{ user: User }>(`/api/users/${selectedAthlete.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        privateCoachNotes: privateNotes,
        goal: athleteGoal,
        injuries: athleteInjuries,
      }),
    });
    setAthletes((prev) => prev.map((a) => (a.id === res.user.id ? res.user : a)));
    setSelectedAthlete(res.user);
    setNotice('Perfil y notas privadas actualizadas.');
  };

  const getAssignedProgram = (athleteId: string) =>
    programs.find((p) => p.assignedAthleteIds.includes(athleteId)) || null;

  const handleAssignAthleteProgram = async (athleteId: string, programId: string) => {
    setError('');
    setAssigningProgram(true);
    try {
      const res = await apiFetch<{ programs: Program[] }>(`/api/users/${athleteId}/program`, {
        method: 'PUT',
        body: JSON.stringify({ programId: programId || null }),
      });
      setPrograms(res.programs);
      const assigned = res.programs.find((p) => p.id === programId);
      const athName = athletes.find((a) => a.id === athleteId)?.name || 'atleta';
      setNotice(
        assigned
          ? `Programa "${assigned.name}" asignado a ${athName}.`
          : `Programa específico removido para ${athName}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo asignar el programa.');
    } finally {
      setAssigningProgram(false);
    }
  };

  const resetPrescriptionForm = () => {
    setEditingPrescriptionId(null);
    setNewSets(4);
    setNewReps('6');
    setNewKg(100);
    setNewRest(90);
    setNewTempo('3-0-1-0');
    setNewNotes('');
  };

  const startEditPrescription = (pr: Prescription) => {
    setEditingPrescriptionId(pr.id);
    setNewExId(pr.exerciseId);
    setNewSets(pr.sets);
    setNewReps(pr.reps);
    setNewKg(pr.weightKg);
    setNewRest(pr.restSec);
    setNewTempo(pr.tempo);
    setNewNotes(pr.notes);
  };

  const handleSavePrescription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProgram || !activeDay) return;

    const updatedWeeks = activeProgram.weeks.map((w, idx) => {
      if (idx !== safeWeekIdx) return w;
      return {
        ...w,
        days: w.days.map((d) => {
          if (d.dayOfWeek !== selectedDayNum) return d;
          if (editingPrescriptionId) {
            return {
              ...d,
              prescriptions: d.prescriptions.map((pr) =>
                pr.id === editingPrescriptionId
                  ? {
                      ...pr,
                      exerciseId: newExId,
                      sets: newSets,
                      reps: newReps,
                      weightKg: newKg,
                      restSec: newRest,
                      tempo: newTempo,
                      notes: newNotes,
                    }
                  : pr,
              ),
            };
          }
          const newItem: Prescription = {
            id: `pr-${Date.now()}`,
            exerciseId: newExId,
            sets: newSets,
            reps: newReps,
            weightKg: newKg,
            restSec: newRest,
            tempo: newTempo || '3-0-1-0',
            notes: newNotes,
            order: d.prescriptions.length + 1,
          };
          return { ...d, prescriptions: [...d.prescriptions, newItem] };
        }),
      };
    });

    const res = await apiFetch<{ program: Program }>(`/api/programs/${activeProgram.id}`, {
      method: 'PUT',
      body: JSON.stringify({ ...activeProgram, weeks: updatedWeeks }),
    });
    setPrograms((prev) => prev.map((p) => (p.id === res.program.id ? res.program : p)));
    setNotice(
      editingPrescriptionId
        ? 'Prescripción actualizada y sincronizada con el atleta.'
        : 'Ejercicio añadido y sincronizado en tiempo real con el atleta.',
    );
    resetPrescriptionForm();
  };

  const handleRemovePrescription = async (prescriptionId: string) => {
    if (!activeProgram || !activeDay) return;
    const updatedProgram: Program = {
      ...activeProgram,
      weeks: activeProgram.weeks.map((w, idx) =>
        idx !== safeWeekIdx
          ? w
          : {
              ...w,
              days: w.days.map((d) =>
                d.dayOfWeek !== selectedDayNum
                  ? d
                  : { ...d, prescriptions: d.prescriptions.filter((pr) => pr.id !== prescriptionId) },
              ),
            },
      ),
    };
    const res = await apiFetch<{ program: Program }>(`/api/programs/${activeProgram.id}`, {
      method: 'PUT',
      body: JSON.stringify(updatedProgram),
    });
    setPrograms((prev) => prev.map((p) => (p.id === res.program.id ? res.program : p)));
    if (editingPrescriptionId === prescriptionId) resetPrescriptionForm();
  };

  const handleSaveDayMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProgram || !activeDay) return;
    const updatedProgram: Program = {
      ...activeProgram,
      weeks: activeProgram.weeks.map((w, idx) =>
        idx !== safeWeekIdx
          ? w
          : {
              ...w,
              days: w.days.map((d) =>
                d.dayOfWeek !== selectedDayNum
                  ? d
                  : { ...d, sessionName: daySessionName.trim() || d.sessionName, type: dayType },
              ),
            },
      ),
    };
    const res = await apiFetch<{ program: Program }>(`/api/programs/${activeProgram.id}`, {
      method: 'PUT',
      body: JSON.stringify(updatedProgram),
    });
    setPrograms((prev) => prev.map((p) => (p.id === res.program.id ? res.program : p)));
    setEditingDayMeta(false);
    setNotice('Nombre y modalidad del día actualizados.');
  };

  const handleCloneWeek = async () => {
    if (!activeProgram) return;
    const res = await apiFetch<{ program: Program }>(`/api/programs/${activeProgram.id}/clone-week`, {
      method: 'POST',
    });
    setPrograms((prev) => prev.map((p) => (p.id === res.program.id ? res.program : p)));
    setSelectedWeekIndex(res.program.weeks.length - 1);
    setNotice(`Semana ${res.program.weeks.length} clonada automáticamente.`);
  };

  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--titan-bg)' }}>
      <BrandHeader subtitle={`Coach · ${user?.name || ''}`} />

      <div className="max-w-7xl mx-auto px-4 md:px-6 py-6 space-y-6">
        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3">
          {(
            [
              { id: 'athletes', label: 'Mis Atletas', icon: Users },
              { id: 'programs', label: 'Programas', icon: FolderKanban },
              { id: 'programming', label: 'Programación Semanal', icon: Calendar },
              { id: 'exercises', label: 'Biblioteca de Ejercicios', icon: Dumbbell },
              { id: 'chat', label: 'Chat 1-a-1', icon: MessageSquare },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 px-4 min-h-[42px] rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
                style={active ? { backgroundColor: 'var(--titan-primary)' } : undefined}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {notice && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200 flex items-center justify-between">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice('')} className="underline">
              Cerrar
            </button>
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200 flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => setError('')} className="underline">
              Cerrar
            </button>
          </div>
        )}

        {tab === 'athletes' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 space-y-3">
              <h2 className="text-sm font-semibold text-zinc-400">
                Atletas asignados ({athletes.length})
              </h2>
              {athletes.map((ath) => {
                const athLogs = logs.filter((l) => l.athleteId === ath.id);
                const highRpeStreak = athLogs.slice(0, 3).length === 3 && athLogs.slice(0, 3).every((l) => (l.rpe ?? 0) >= 9);
                const active = selectedAthlete?.id === ath.id;
                return (
                  <button
                    key={ath.id}
                    type="button"
                    onClick={() => {
                      setSelectedAthlete(ath);
                      setPrivateNotes(ath.athleteProfile?.privateCoachNotes || '');
                      setAthleteGoal(ath.athleteProfile?.goal || '');
                      setAthleteInjuries(ath.athleteProfile?.injuries || '');
                    }}
                    className={`w-full text-left rounded-2xl border p-4 transition-colors space-y-2 ${
                      active ? 'border-white/30 bg-white/10' : 'border-white/10 bg-[#12141A] hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white">{ath.name}</span>
                      <span className="font-mono-tabular text-xs text-zinc-400">
                        {ath.athleteProfile?.level || 'intermediate'}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 truncate">{ath.athleteProfile?.goal}</p>
                    <p className="text-[11px] text-amber-300/90 truncate">
                      Programa: {getAssignedProgram(ath.id)?.name || 'Sin programa específico'}
                    </p>
                    {highRpeStreak && (
                      <p className="text-xs text-amber-400 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>RPE alto 3 sesiones seguidas — Revisar descarga</span>
                      </p>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-7 space-y-6">
              {selectedAthlete ? (
                <div
                  className="rounded-2xl border border-white/10 p-6 space-y-5"
                  style={{ backgroundColor: 'var(--titan-surface)' }}
                >
                  <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
                    <div>
                      <h3 className="text-xl font-bold text-white">{selectedAthlete.name}</h3>
                      <p className="text-xs text-zinc-400">
                        {selectedAthlete.email} · {selectedAthlete.athleteProfile?.weightKg} kg · {selectedAthlete.athleteProfile?.heightCm} cm
                      </p>
                    </div>
                    <span className="font-mono-tabular text-xs text-zinc-300">
                      {logs.filter((l) => l.athleteId === selectedAthlete.id && l.completed).length} sesiones
                    </span>
                  </div>

                  <div className="space-y-1.5 rounded-xl border border-white/10 bg-black/25 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="trainer-athlete-program" className="text-xs font-semibold text-zinc-200">
                        Programa asignado
                      </label>
                      {getAssignedProgram(selectedAthlete.id) && (
                        <button
                          type="button"
                          onClick={() => {
                            const prog = getAssignedProgram(selectedAthlete.id);
                            if (!prog) return;
                            setActiveProgramId(prog.id);
                            setSelectedWeekIndex(0);
                            setTab('programming');
                          }}
                          className="text-xs font-medium hover:underline"
                          style={{ color: 'var(--titan-primary)' }}
                        >
                          Programar días →
                        </button>
                      )}
                    </div>
                    <select
                      id="trainer-athlete-program"
                      disabled={assigningProgram}
                      value={getAssignedProgram(selectedAthlete.id)?.id || ''}
                      onChange={(e) => void handleAssignAthleteProgram(selectedAthlete.id, e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white disabled:opacity-60"
                    >
                      <option value="">Sin programa específico</option>
                      {programs.map((prog) => (
                        <option key={prog.id} value={prog.id}>
                          {prog.name} ({prog.durationWeeks} sem · {prog.goal})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                    <div className="space-y-1">
                      <label className="text-zinc-400 text-xs">Objetivo</label>
                      <input
                        value={athleteGoal}
                        onChange={(e) => setAthleteGoal(e.target.value)}
                        className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-amber-300 text-xs">Lesiones / Restricciones</label>
                      <input
                        value={athleteInjuries}
                        onChange={(e) => setAthleteInjuries(e.target.value)}
                        className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-zinc-300">
                      Notas privadas del entrenador (invisibles para el atleta y recepción)
                    </label>
                    <textarea
                      rows={3}
                      value={privateNotes}
                      onChange={(e) => setPrivateNotes(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-black/30 p-3 text-sm text-white"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveAthleteInfo()}
                      className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl font-semibold text-xs text-zinc-950"
                      style={{ backgroundColor: 'var(--titan-primary)' }}
                    >
                      <Save className="w-4 h-4" />
                      <span>Guardar perfil y notas</span>
                    </button>
                  </div>

                  <div className="space-y-2 pt-3 border-t border-white/10">
                    <h4 className="text-xs font-semibold text-zinc-400">Logs recientes del atleta</h4>
                    {logs
                      .filter((l) => l.athleteId === selectedAthlete.id)
                      .slice(0, 5)
                      .map((l) => (
                        <div key={l.id} className="flex items-center justify-between text-xs py-1.5 border-b border-white/5">
                          <span className="text-zinc-200">{l.date} · {l.sessionName}</span>
                          <span className="font-mono-tabular text-zinc-400">RPE {l.rpe ?? '--'}</span>
                        </div>
                      ))}
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-white/10 p-8 text-center text-sm text-zinc-500">
                  No tienes atletas asignados todavía.
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'programs' && (
          <ProgramMaintenancePanel
            programs={programs}
            athletes={athletes}
            onProgramsChange={setPrograms}
            onOpenSchedule={(progId) => {
              setActiveProgramId(progId);
              setSelectedWeekIndex(0);
              setTab('programming');
            }}
            onNotice={setNotice}
          />
        )}

        {tab === 'programming' && (
          activeProgram ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    value={activeProgram.id}
                    onChange={(e) => {
                      setActiveProgramId(e.target.value);
                      setSelectedWeekIndex(0);
                      resetPrescriptionForm();
                    }}
                    className="min-h-[44px] rounded-xl border border-white/10 bg-[#12141A] px-3.5 text-sm text-white"
                  >
                    {programs.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>

                  <select
                    aria-label="Seleccionar semana"
                    value={safeWeekIdx}
                    onChange={(e) => {
                      setSelectedWeekIndex(Number(e.target.value));
                      resetPrescriptionForm();
                    }}
                    className="min-h-[44px] rounded-xl border border-white/10 bg-[#12141A] px-3 text-sm text-white font-mono-tabular"
                  >
                    {activeProgram.weeks.map((wk, idx) => (
                      <option key={wk.id} value={idx}>Semana {wk.weekNumber}</option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTab('programs')}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-white/15 bg-white/5 text-xs font-medium text-white hover:bg-white/10"
                  >
                    <FolderKanban className="w-4 h-4" />
                    <span>Gestionar programas</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCloneWeek()}
                    className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl border border-white/15 bg-white/5 text-xs font-medium text-white hover:bg-white/10"
                  >
                    <Copy className="w-4 h-4" />
                    <span>Clonar última semana</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-2">
                {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      setSelectedDayNum(d);
                      setEditingDayMeta(false);
                      resetPrescriptionForm();
                    }}
                    className={`min-h-[44px] rounded-xl border text-xs font-medium transition-colors ${
                      selectedDayNum === d
                        ? 'border-white/40 bg-white/10 text-white'
                        : 'border-white/10 bg-[#12141A] text-zinc-400'
                    }`}
                  >
                    Día {d}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div
                  className="lg:col-span-7 rounded-2xl border border-white/10 p-5 space-y-3"
                  style={{ backgroundColor: 'var(--titan-surface)' }}
                >
                  {editingDayMeta && activeDay ? (
                    <form onSubmit={handleSaveDayMeta} className="flex flex-wrap items-center gap-2 pb-3 border-b border-white/10">
                      <input
                        required
                        value={daySessionName}
                        onChange={(e) => setDaySessionName(e.target.value)}
                        className="flex-1 min-w-[180px] min-h-[38px] rounded-lg border border-white/10 bg-black/40 px-3 text-sm text-white"
                      />
                      <select
                        value={dayType}
                        onChange={(e) => setDayType(e.target.value as ProgramDay['type'])}
                        className="min-h-[38px] rounded-lg border border-white/10 bg-black/40 px-2.5 text-xs text-white"
                      >
                        <option value="fuerza">Fuerza</option>
                        <option value="hipertrofia">Hipertrofia</option>
                        <option value="wod">WOD</option>
                        <option value="descanso">Descanso</option>
                      </select>
                      <button type="submit" className="min-h-[38px] px-3 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs">
                        Guardar
                      </button>
                      <button type="button" onClick={() => setEditingDayMeta(false)} className="min-h-[38px] px-2.5 rounded-lg border border-white/10 text-xs text-zinc-300">
                        Cancelar
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h3 className="text-base font-bold text-white">
                          {activeDay?.sessionName || `Día ${selectedDayNum}`}
                        </h3>
                        <p className="text-xs text-zinc-400">Modalidad: {activeDay?.type || 'fuerza'}</p>
                      </div>
                      {activeDay && (
                        <button
                          type="button"
                          onClick={() => {
                            setDaySessionName(activeDay.sessionName);
                            setDayType(activeDay.type);
                            setEditingDayMeta(true);
                          }}
                          className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded-lg border border-white/10 text-xs text-zinc-300 hover:text-white"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Editar día</span>
                        </button>
                      )}
                    </div>
                  )}

                  {activeDay?.prescriptions.length === 0 ? (
                    <p className="text-sm text-zinc-500 py-4">Sin ejercicios prescritos en este día.</p>
                  ) : (
                    <div className="divide-y divide-white/10">
                      {activeDay?.prescriptions.map((pr) => {
                        const ex = exercises.find((e) => e.id === pr.exerciseId);
                        return (
                          <div key={pr.id} className="py-3 flex items-center justify-between gap-3">
                            <div>
                              <p className="text-sm font-semibold text-white">{ex?.name || pr.exerciseId}</p>
                              <p className="font-mono-tabular text-xs text-zinc-400">
                                {pr.sets} × {pr.reps} · {pr.weightKg} kg · Descanso {pr.restSec}s · Tempo {pr.tempo}
                              </p>
                              {pr.notes && <p className="text-xs text-zinc-500 mt-0.5">{pr.notes}</p>}
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => startEditPrescription(pr)}
                                aria-label="Editar ejercicio prescrito"
                                className="min-h-[36px] min-w-[36px] rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 flex items-center justify-center"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleRemovePrescription(pr.id)}
                                aria-label="Eliminar ejercicio"
                                className="min-h-[36px] min-w-[36px] rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-white/5 flex items-center justify-center"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <form
                  onSubmit={handleSavePrescription}
                  className="lg:col-span-5 rounded-2xl border border-white/10 p-5 space-y-4 h-fit"
                  style={{ backgroundColor: 'var(--titan-surface)' }}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white">
                      {editingPrescriptionId
                        ? `Editar ejercicio (Día ${selectedDayNum})`
                        : `Añadir ejercicio al Día ${selectedDayNum}`}
                    </h3>
                    {editingPrescriptionId && (
                      <button
                        type="button"
                        onClick={resetPrescriptionForm}
                        className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Cancelar</span>
                      </button>
                    )}
                  </div>

                  <select
                    value={newExId}
                    onChange={(e) => setNewExId(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                  >
                    {exercises.map((e) => (
                      <option key={e.id} value={e.id}>{e.name}</option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Series</label>
                      <input type="number" min={1} max={12} value={newSets} onChange={(e) => setNewSets(Number(e.target.value))} className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 font-mono-tabular text-sm text-white" />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Reps</label>
                      <input type="text" value={newReps} onChange={(e) => setNewReps(e.target.value)} className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 font-mono-tabular text-sm text-white" />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Peso (kg)</label>
                      <input type="number" min={0} step={2.5} value={newKg} onChange={(e) => setNewKg(Number(e.target.value))} className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 font-mono-tabular text-sm text-white" />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Descanso (s)</label>
                      <input type="number" min={15} step={15} value={newRest} onChange={(e) => setNewRest(Number(e.target.value))} className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 font-mono-tabular text-sm text-white" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Tempo</label>
                      <input type="text" value={newTempo} onChange={(e) => setNewTempo(e.target.value)} className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/40 px-3 font-mono-tabular text-xs text-white" />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Notas</label>
                      <input type="text" placeholder="RPE objetivo..." value={newNotes} onChange={(e) => setNewNotes(e.target.value)} className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-white" />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="w-full min-h-[48px] rounded-xl font-semibold text-sm text-zinc-950 flex items-center justify-center gap-2"
                    style={{ backgroundColor: 'var(--titan-primary)' }}
                  >
                    <Plus className="w-4 h-4" />
                    <span>{editingPrescriptionId ? 'Guardar cambios' : 'Prescribir y publicar'}</span>
                  </button>
                </form>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-white/10 bg-[#12141A] p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-white">No hay programas disponibles aún</p>
              <button
                type="button"
                onClick={() => setTab('programs')}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl font-semibold text-xs text-zinc-950"
                style={{ backgroundColor: 'var(--titan-primary)' }}
              >
                <Plus className="w-4 h-4" />
                <span>Crear primer programa</span>
              </button>
            </div>
          )
        )}

        {tab === 'exercises' && (
          <ExerciseLibraryManager
            exercises={exercises}
            onExercisesChange={setExercises}
            onNotice={setNotice}
            onRefresh={loadData}
          />
        )}

        {tab === 'chat' && <ChatPanel />}
      </div>
    </div>
  );
};
