import React, { useMemo, useState } from 'react';
import { Calendar, Download, Pencil, Plus, Search, Trash2, Users, X } from 'lucide-react';
import { useTitanStore } from '../store/useTitanStore';
import type { Program, User } from '../types/titan';

interface ProgramMaintenancePanelProps {
  programs: Program[];
  athletes: User[];
  onProgramsChange: React.Dispatch<React.SetStateAction<Program[]>>;
  onOpenSchedule?: (programId: string) => void;
  onNotice?: (message: string) => void;
}

export const ProgramMaintenancePanel: React.FC<ProgramMaintenancePanelProps> = ({
  programs,
  athletes,
  onProgramsChange,
  onOpenSchedule,
  onNotice,
}) => {
  const apiFetch = useTitanStore((s) => s.apiFetch);

  const [search, setSearch] = useState('');
  const [editingProgram, setEditingProgram] = useState<Program | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Form fields
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [durationWeeks, setDurationWeeks] = useState(4);
  const [description, setDescription] = useState('');
  const [assignedAthleteIds, setAssignedAthleteIds] = useState<string[]>([]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return programs;
    return programs.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.goal.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q),
    );
  }, [programs, search]);

  const openCreate = () => {
    setEditingProgram(null);
    setName('');
    setGoal('');
    setDurationWeeks(4);
    setDescription('');
    setAssignedAthleteIds([]);
    setError('');
    setShowForm(true);
  };

  const openEdit = (p: Program) => {
    setEditingProgram(p);
    setName(p.name);
    setGoal(p.goal);
    setDurationWeeks(p.durationWeeks);
    setDescription(p.description);
    setAssignedAthleteIds(p.assignedAthleteIds || []);
    setError('');
    setShowForm(true);
  };

  const toggleAthlete = (id: string) => {
    setAssignedAthleteIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      if (editingProgram) {
        const res = await apiFetch<{ program: Program }>(`/api/programs/${editingProgram.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: name.trim(),
            goal: goal.trim(),
            durationWeeks,
            description: description.trim(),
            assignedAthleteIds,
          }),
        });
        onProgramsChange((prev) => prev.map((p) => (p.id === res.program.id ? res.program : p)));
        onNotice?.(`Programa "${res.program.name}" actualizado.`);
      } else {
        const res = await apiFetch<{ program: Program }>('/api/programs', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            goal: goal.trim(),
            durationWeeks,
            description: description.trim(),
            assignedAthleteIds,
          }),
        });
        onProgramsChange((prev) => [...prev, res.program]);
        onNotice?.(`Programa "${res.program.name}" creado.`);
      }
      setShowForm(false);
      setEditingProgram(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el programa.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (program: Program) => {
    setError('');
    try {
      await apiFetch<{ ok: boolean }>(`/api/programs/${program.id}`, { method: 'DELETE' });
      onProgramsChange((prev) => prev.filter((p) => p.id !== program.id));
      setConfirmDeleteId(null);
      onNotice?.(`Programa "${program.name}" eliminado.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el programa.');
    }
  };

  const handleDownloadPdf = async (p: Program) => {
    const token = useTitanStore.getState().accessToken;
    const res = await fetch(`/api/programs/${p.id}/pdf`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${p.name.replace(/\s+/g, '_')}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar programas por nombre u objetivo..."
            className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#12141A] pl-10 pr-3.5 text-sm text-white placeholder:text-zinc-500"
          />
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl font-semibold text-sm text-zinc-950 whitespace-nowrap shrink-0"
          style={{ backgroundColor: 'var(--titan-primary)' }}
        >
          <Plus className="w-4 h-4" />
          <span>Nuevo programa</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="underline">Cerrar</button>
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-white/15 p-5 space-y-4"
          style={{ backgroundColor: 'var(--titan-surface)' }}
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <h3 className="text-base font-bold text-white">
              {editingProgram ? `Editar: ${editingProgram.name}` : 'Crear nuevo programa de entrenamiento'}
            </h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/5"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 space-y-1.5">
              <label className="block text-xs text-zinc-400">Nombre del programa</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Bloque Hipertrofia & Fuerza 6 Semanas"
                className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3.5 text-sm text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs text-zinc-400">Duración (semanas)</label>
              <input
                type="number"
                required
                min={1}
                max={24}
                value={durationWeeks}
                onChange={(e) => setDurationWeeks(Number(e.target.value))}
                className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3.5 font-mono-tabular text-sm text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs text-zinc-400">Objetivo principal</label>
              <input
                required
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Ej. Fuerza máxima + Potencia"
                className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3.5 text-sm text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs text-zinc-400">Descripción breve</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Enfoque técnico, distribución semanal, progresión..."
                className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3.5 text-sm text-white"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs text-zinc-400">
              Atletas asignados ({assignedAthleteIds.length} seleccionados)
            </label>
            {athletes.length === 0 ? (
              <p className="text-xs text-zinc-500">No hay atletas registrados en este gimnasio.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-44 overflow-y-auto pr-1">
                {athletes.map((ath) => {
                  const checked = assignedAthleteIds.includes(ath.id);
                  return (
                    <label
                      key={ath.id}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                        checked ? 'border-amber-500/50 bg-amber-500/10 text-white' : 'border-white/10 bg-black/30 text-zinc-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAthlete(ath.id)}
                        className="accent-amber-500"
                      />
                      <span className="truncate">{ath.name}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="min-h-[44px] px-4 rounded-xl border border-white/10 text-xs text-zinc-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 rounded-xl font-semibold text-xs text-zinc-950"
              style={{ backgroundColor: 'var(--titan-primary)' }}
            >
              {saving ? 'Guardando...' : editingProgram ? 'Guardar cambios' : 'Crear programa'}
            </button>
          </div>
        </form>
      )}

      {filtered.length === 0 ? (
        <div
          className="rounded-2xl border border-white/10 p-8 text-center space-y-3"
          style={{ backgroundColor: 'var(--titan-surface)' }}
        >
          <Calendar className="w-8 h-8 text-zinc-500 mx-auto" />
          <p className="text-sm font-semibold text-white">No hay programas configurados</p>
          <p className="text-xs text-zinc-400">Crea tu primer programa semanal y asígnalo a los atletas del gimnasio.</p>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl font-semibold text-xs text-zinc-950"
            style={{ backgroundColor: 'var(--titan-primary)' }}
          >
            <Plus className="w-4 h-4" />
            <span>Crear programa</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((p) => (
            <div
              key={p.id}
              className="rounded-2xl border border-white/10 p-5 flex flex-col justify-between space-y-4"
              style={{ backgroundColor: 'var(--titan-surface)' }}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-white">{p.name}</h3>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {p.goal} · <span className="font-mono-tabular">{p.durationWeeks}</span> semanas ·{' '}
                      <span className="font-mono-tabular">{p.weeks.length}</span> semana(s) cargada(s)
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 font-mono-tabular text-xs text-zinc-300 shrink-0">
                    <Users className="w-3.5 h-3.5 text-zinc-400" />
                    {p.assignedAthleteIds.length}
                  </span>
                </div>
                {p.description && <p className="text-xs text-zinc-300 leading-relaxed">{p.description}</p>}
              </div>

              <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {onOpenSchedule && (
                    <button
                      type="button"
                      onClick={() => onOpenSchedule(p.id)}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg text-xs font-semibold text-zinc-950"
                      style={{ backgroundColor: 'var(--titan-primary)' }}
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Programar días</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(p)}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-white/10 bg-white/5 text-xs text-zinc-200 hover:bg-white/10"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Editar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadPdf(p)}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-white/10 bg-white/5 text-xs text-zinc-200 hover:bg-white/10"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>
                </div>

                {confirmDeleteId === p.id ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleDelete(p)}
                      className="min-h-[34px] px-2.5 rounded-lg bg-rose-500 text-xs font-semibold text-white"
                    >
                      Confirmar borrado
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-[34px] px-2 rounded-lg border border-white/10 text-xs text-zinc-300"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(p.id)}
                    className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg text-xs text-zinc-400 hover:text-rose-300 hover:bg-white/5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Borrar</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
