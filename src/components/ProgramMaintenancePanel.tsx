import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Copy,
  Download,
  Layers,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { useTitanStore } from '../store/useTitanStore';
import type { Exercise, Program, User } from '../types/titan';
import { ProgramBuilderModal } from './programs/ProgramBuilderModal';

interface ProgramMaintenancePanelProps {
  programs: Program[];
  exercises?: Exercise[];
  athletes: User[];
  onProgramsChange: React.Dispatch<React.SetStateAction<Program[]>>;
  onOpenSchedule?: (programId: string) => void;
  onNotice?: (message: string) => void;
}

const LEVEL_LABELS: Record<'beginner' | 'intermediate' | 'elite', string> = {
  beginner: 'Principiante',
  intermediate: 'Intermedio',
  elite: 'Avanzado / Élite',
};

function getProgramSummary(program: Program) {
  const firstWeek = program.weeks?.[0];
  const days = firstWeek?.days || [];
  const activeDays = days.filter((d) => d.type !== 'descanso' || d.prescriptions.length > 0).length;
  const totalExercises = days.reduce((acc, d) => acc + d.prescriptions.length, 0);
  const totalSets = days.reduce(
    (acc, d) => acc + d.prescriptions.reduce((sum, pr) => sum + (pr.sets || 0), 0),
    0,
  );
  return { activeDays, totalExercises, totalSets };
}

export const ProgramMaintenancePanel: React.FC<ProgramMaintenancePanelProps> = ({
  programs,
  exercises = [],
  athletes,
  onProgramsChange,
  onOpenSchedule,
  onNotice,
}) => {
  const apiFetch = useTitanStore((s) => s.apiFetch);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderProgram, setBuilderProgram] = useState<Program | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [cloningId, setCloningId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const categories = useMemo(() => {
    const set = new Set<string>();
    programs.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [programs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return programs.filter((p) => {
      if (categoryFilter !== 'ALL' && (p.category || 'General') !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.goal.toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });
  }, [programs, search, categoryFilter]);

  const openCreate = () => {
    setBuilderProgram(null);
    setError('');
    setBuilderOpen(true);
  };

  const openEdit = (program: Program) => {
    setBuilderProgram(program);
    setError('');
    setBuilderOpen(true);
  };

  const handleSaved = (saved: Program, isNew: boolean) => {
    onProgramsChange((prev) =>
      isNew ? [...prev, saved] : prev.map((item) => (item.id === saved.id ? saved : item)),
    );
    setBuilderOpen(false);
    setBuilderProgram(null);
    onNotice?.(
      isNew
        ? `Programa "${saved.name}" creado con estructura semanal y ejercicios.`
        : `Programa "${saved.name}" actualizado y sincronizado.`,
    );
  };

  const handleCloneProgram = async (program: Program) => {
    setError('');
    setCloningId(program.id);
    try {
      const res = await apiFetch<{ program: Program }>(`/api/programs/${program.id}/clone`, {
        method: 'POST',
      });
      onProgramsChange((prev) => [...prev, res.program]);
      onNotice?.(`Programa clonado como "${res.program.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo clonar el programa.');
    } finally {
      setCloningId(null);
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
        <div className="flex flex-1 flex-wrap items-center gap-2.5 min-w-[240px]">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar programas por nombre, categoría u objetivo..."
              className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#12141A] pl-10 pr-3.5 text-sm text-white placeholder:text-zinc-500"
            />
          </div>

          {categories.length > 0 && (
            <select
              aria-label="Filtrar por categoría"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="min-h-[44px] rounded-xl border border-white/10 bg-[#12141A] px-3 text-xs text-zinc-200"
            >
              <option value="ALL">Todas las categorías</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          )}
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
          <button type="button" onClick={() => setError('')} className="underline">
            Cerrar
          </button>
        </div>
      )}

      {builderOpen && (
        <ProgramBuilderModal
          key={builderProgram?.id || 'new'}
          open={builderOpen}
          program={builderProgram}
          exercises={exercises}
          athletes={athletes}
          onClose={() => {
            setBuilderOpen(false);
            setBuilderProgram(null);
          }}
          onSaved={handleSaved}
        />
      )}

      {filtered.length === 0 ? (
        <div
          className="rounded-2xl border border-white/10 p-8 text-center space-y-3"
          style={{ backgroundColor: 'var(--titan-surface)' }}
        >
          <Layers className="w-8 h-8 text-zinc-500 mx-auto" />
          <p className="text-sm font-semibold text-white">No hay programas configurados</p>
          <p className="text-xs text-zinc-400">
            Crea tu primer programa estructurado por días y ejercicios con GIFs y asígnalo a los atletas.
          </p>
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
          {filtered.map((p) => {
            const summary = getProgramSummary(p);
            const levelText = p.level ? LEVEL_LABELS[p.level] || p.level : 'Intermedio';
            return (
              <div
                key={p.id}
                className="rounded-2xl border border-white/10 p-5 flex flex-col justify-between space-y-4 hover:border-white/20 transition-colors"
                style={{ backgroundColor: 'var(--titan-surface)' }}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-amber-300/90 truncate">
                        {p.category || 'Fuerza & Hipertrofia'} · {levelText}
                      </p>
                      <h3 className="text-base font-bold text-white mt-0.5 truncate">{p.name}</h3>
                    </div>
                    <span
                      title="Atletas asignados"
                      className="inline-flex items-center gap-1 font-mono-tabular text-xs text-zinc-300 shrink-0 pt-0.5"
                    >
                      <Users className="w-3.5 h-3.5 text-zinc-400" />
                      {p.assignedAthleteIds.includes('__ALL_ATHLETES__') ? (p.assignedAthleteIds.filter((id) => id !== '__ALL_ATHLETES__').length > 0 ? `Comunidad + ${p.assignedAthleteIds.filter((id) => id !== '__ALL_ATHLETES__').length}` : 'Comunidad') : p.assignedAthleteIds.length}
                    </span>
                  </div>

                  <p className="text-xs text-zinc-400">
                    {p.goal} · <span className="font-mono-tabular">{p.durationWeeks}</span> sem ·{' '}
                    <span className="font-mono-tabular">{p.weeks.length}</span> semana(s) cargada(s)
                  </p>

                  <p className="font-mono-tabular text-xs text-zinc-300">
                    {summary.activeDays} Días activos · {summary.totalExercises} Ejercicios totales ·{' '}
                    {summary.totalSets} Series
                  </p>

                  {p.description && (
                    <p className="text-xs text-zinc-400 leading-relaxed line-clamp-2">{p.description}</p>
                  )}
                </div>

                <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-lg text-xs font-semibold text-zinc-950"
                      style={{ backgroundColor: 'var(--titan-primary)' }}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Abrir Builder</span>
                    </button>

                    {onOpenSchedule && (
                      <button
                        type="button"
                        onClick={() => onOpenSchedule(p.id)}
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-white/10 bg-white/5 text-xs text-zinc-200 hover:bg-white/10"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        <span>Vista semanal</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={cloningId === p.id}
                      onClick={() => void handleCloneProgram(p)}
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-white/10 bg-white/5 text-xs text-zinc-200 hover:bg-white/10 disabled:opacity-50"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{cloningId === p.id ? 'Clonando...' : 'Clonar'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleDownloadPdf(p)}
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-white/10 bg-white/5 text-xs text-zinc-200 hover:bg-white/10"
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
                        className="min-h-[36px] px-2.5 rounded-lg bg-rose-500 text-xs font-semibold text-white"
                      >
                        Confirmar borrado
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[36px] px-2.5 rounded-lg border border-white/10 text-xs text-zinc-300"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(p.id)}
                      className="inline-flex items-center gap-1 min-h-[38px] px-2.5 rounded-lg text-xs text-zinc-400 hover:text-rose-300 hover:bg-white/5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Borrar</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
