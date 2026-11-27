import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Dumbbell,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  GRUPO_MUSCULAR_VALUES,
  MUSCLE_GROUP_META,
  normalizeGrupoMuscular,
  type GrupoMuscular,
} from '../lib/muscleGroups';
import { uploadImageFile } from '../lib/uploadImage';
import { useTitanStore } from '../store/useTitanStore';
import type { Exercise } from '../types/titan';
import { BulkGifUploadWizard } from './BulkGifUploadWizard';

interface ExerciseLibraryManagerProps {
  exercises: Exercise[];
  onExercisesChange: React.Dispatch<React.SetStateAction<Exercise[]>>;
  onNotice?: (message: string) => void;
  onRefresh?: () => Promise<void> | void;
}

const DEFAULT_IMG = '/src/assets/images/exercise_barbell_squat_1795133652464.jpg';

export const ExerciseLibraryManager: React.FC<ExerciseLibraryManagerProps> = ({
  exercises,
  onExercisesChange,
  onNotice,
  onRefresh,
}) => {
  const apiFetch = useTitanStore((s) => s.apiFetch);

  const [query, setQuery] = useState('');
  const [muscleFilter, setMuscleFilter] = useState<'all' | GrupoMuscular>('all');
  const [ownershipFilter, setOwnershipFilter] = useState<'all' | 'mine' | 'global'>('all');

  const [showBulkWizard, setShowBulkWizard] = useState(false);
  const [showManualModal, setShowManualModal] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [uploadingForId, setUploadingForId] = useState<string | null>(null);
  const [formUploading, setFormUploading] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Manual form state (create or edit)
  const [name, setName] = useState('');
  const [muscleGroupCode, setMuscleGroupCode] = useState<GrupoMuscular>('PECHO');
  const [equipment, setEquipment] = useState('');
  const [mediaUrl, setMediaUrl] = useState(DEFAULT_IMG);
  const [mediaType, setMediaType] = useState<'image' | 'gif' | 'video'>('image');
  const [instructions, setInstructions] = useState('');

  // Hidden file input for clicking directly on any exercise card image
  const cardFileInputRef = useRef<HTMLInputElement | null>(null);
  const targetExerciseRef = useRef<Exercise | null>(null);
  const formFileInputRef = useRef<HTMLInputElement | null>(null);

  const safeExercises = useMemo(
    () => (Array.isArray(exercises) ? exercises.filter((ex): ex is Exercise => Boolean(ex && typeof ex.name === 'string')) : []),
    [exercises],
  );

  const getExerciseCode = (ex: Exercise): GrupoMuscular => {
    return ex.muscleGroupCode || normalizeGrupoMuscular(ex.muscleGroup) || 'CUERPO_COMPLETO';
  };

  const countByGroup = useMemo(() => {
    const map = new Map<GrupoMuscular, number>();
    GRUPO_MUSCULAR_VALUES.forEach((g) => map.set(g, 0));
    safeExercises.forEach((ex) => {
      const code = getExerciseCode(ex);
      map.set(code, (map.get(code) || 0) + 1);
    });
    return map;
  }, [safeExercises]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return safeExercises.filter((ex) => {
      const code = getExerciseCode(ex);
      const meta = MUSCLE_GROUP_META[code] || MUSCLE_GROUP_META.CUERPO_COMPLETO;
      const matchesGroup = muscleFilter === 'all' || code === muscleFilter;
      const isMine = !ex.isGlobal || Boolean(ex.replacesGlobalId);
      const matchesOwnership =
        ownershipFilter === 'all' ||
        (ownershipFilter === 'mine' && isMine) ||
        (ownershipFilter === 'global' && ex.isGlobal && !ex.replacesGlobalId);
      const matchesQ =
        !q ||
        (ex.name || '').toLowerCase().includes(q) ||
        (ex.muscleGroup || '').toLowerCase().includes(q) ||
        meta.label.toLowerCase().includes(q) ||
        (ex.equipment || '').toLowerCase().includes(q);
      return matchesGroup && matchesOwnership && matchesQ;
    });
  }, [safeExercises, query, muscleFilter, ownershipFilter]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setMuscleGroupCode('PECHO');
    setEquipment('');
    setMediaUrl(DEFAULT_IMG);
    setMediaType('image');
    setInstructions('');
    setError('');
  };

  const openCreateModal = () => {
    resetForm();
    setShowManualModal(true);
  };

  const startEdit = (ex: Exercise) => {
    setEditingId(ex.id);
    setName(ex.name);
    setMuscleGroupCode(getExerciseCode(ex));
    setEquipment(ex.equipment);
    setMediaUrl(ex.mediaUrl || DEFAULT_IMG);
    setMediaType(ex.mediaType || 'image');
    setInstructions(ex.instructions);
    setError('');
    setShowManualModal(true);
  };

  const handleCardImageClick = (ex: Exercise) => {
    targetExerciseRef.current = ex;
    if (cardFileInputRef.current) {
      cardFileInputRef.current.value = '';
      cardFileInputRef.current.click();
    }
  };

  const handleCardFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = targetExerciseRef.current;
    if (!file || !target) return;

    setError('');
    setUploadingForId(target.id);
    try {
      const uploadedUrl = await uploadImageFile(file, apiFetch);
      const nextMediaType = file.type === 'image/gif' ? 'gif' : 'image';
      const res = await apiFetch<{ exercise?: Exercise }>(`/api/exercises/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ mediaUrl: uploadedUrl, mediaType: nextMediaType }),
      });
      if (!res?.exercise) {
        throw new Error('No se recibió el ejercicio actualizado desde el servidor.');
      }
      onExercisesChange((prev) => prev.map((item) => (item.id === target.id ? res.exercise! : item)));
      if (editingId === target.id) {
        setMediaUrl(uploadedUrl);
        setMediaType(nextMediaType);
      }
      onNotice?.(`Imagen/GIF de "${target.name}" actualizada y guardada en la biblioteca.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo subir la imagen.');
    } finally {
      setUploadingForId(null);
      targetExerciseRef.current = null;
    }
  };

  const handleFormFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setFormUploading(true);
    try {
      const uploadedUrl = await uploadImageFile(file, apiFetch);
      setMediaUrl(uploadedUrl);
      setMediaType(file.type === 'image/gif' ? 'gif' : 'image');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo subir la imagen.');
    } finally {
      setFormUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const label = MUSCLE_GROUP_META[muscleGroupCode].label;
      if (editingId) {
        const res = await apiFetch<{ exercise?: Exercise }>(`/api/exercises/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: name.trim(),
            muscleGroup: label,
            muscleGroupCode,
            equipment: equipment.trim(),
            mediaUrl: mediaUrl.trim() || DEFAULT_IMG,
            mediaType,
            instructions: instructions.trim(),
          }),
        });
        if (!res?.exercise) throw new Error('No se pudo actualizar el ejercicio.');
        onExercisesChange((prev) => prev.map((item) => (item.id === editingId ? res.exercise! : item)));
        onNotice?.(`Ejercicio "${res.exercise.name}" actualizado.`);
      } else {
        const res = await apiFetch<{ exercise?: Exercise }>('/api/exercises', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            muscleGroup: label,
            muscleGroupCode,
            equipment: equipment.trim(),
            mediaUrl: mediaUrl.trim() || DEFAULT_IMG,
            mediaType,
            instructions: instructions.trim(),
          }),
        });
        if (!res?.exercise) throw new Error('No se pudo crear el ejercicio.');
        onExercisesChange((prev) => [...prev, res.exercise!]);
        onNotice?.(`Ejercicio "${res.exercise.name}" añadido a la biblioteca.`);
      }
      resetForm();
      setShowManualModal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el ejercicio.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteOrRestore = async (ex: Exercise) => {
    setError('');
    try {
      const res = await apiFetch<{ ok: boolean; mode: 'deleted' | 'restored'; exercise?: Exercise | null }>(
        `/api/exercises/${ex.id}`,
        { method: 'DELETE' },
      );
      if (res.mode === 'restored' && res.exercise) {
        onExercisesChange((prev) => prev.map((item) => (item.id === ex.id ? res.exercise! : item)));
        onNotice?.(`Imagen y datos originales de "${ex.name}" restaurados.`);
      } else {
        onExercisesChange((prev) => prev.filter((item) => item.id !== ex.id));
        onNotice?.(`Ejercicio "${ex.name}" eliminado de la biblioteca.`);
      }
      if (editingId === ex.id) {
        resetForm();
        setShowManualModal(false);
      }
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el ejercicio.');
    }
  };

  const refreshLibraryFromServer = async (uploadedCount: number) => {
    setShowBulkWizard(false);
    try {
      if (onRefresh) {
        await onRefresh();
      } else {
        const res = await apiFetch<{ exercises?: Exercise[] }>('/api/exercises');
        if (Array.isArray(res?.exercises)) {
          onExercisesChange(res.exercises.filter((ex): ex is Exercise => Boolean(ex && typeof ex.name === 'string')));
        }
      }
      onNotice?.(`${uploadedCount} GIF(s) añadidos y biblioteca actualizada automáticamente.`);
    } catch {
      onNotice?.(`${uploadedCount} GIF(s) subidos correctamente.`);
    }
  };

  return (
    <div className="space-y-5">
      <input
        ref={cardFileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={(e) => void handleCardFileSelected(e)}
        className="hidden"
      />
      <input
        ref={formFileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={(e) => void handleFormFileSelected(e)}
        className="hidden"
      />

      {/* Library Header + Prominent Bulk Action */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white">Biblioteca de Ejercicios</h2>
          <p className="text-xs text-zinc-400 font-mono-tabular">
            {exercises.length} ejercicios disponibles · GIFs con reproducción continua e instrucciones técnicas
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowBulkWizard(true)}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl font-semibold text-xs text-zinc-950 transition-transform active:scale-[0.98] whitespace-nowrap shrink-0"
            style={{ backgroundColor: 'var(--titan-primary)' }}
          >
            <Layers className="w-4 h-4" />
            <span>Cargar GIFs masivamente</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl border border-white/15 bg-white/5 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Agregar ejercicio manual</span>
          </button>
        </div>
      </div>

      {/* Search + Ownership Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar ejercicio por nombre, grupo muscular o equipo..."
            className="w-full min-h-[42px] rounded-xl border border-white/10 bg-[#12141A] pl-10 pr-3.5 text-sm text-white placeholder:text-zinc-500"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl border border-white/10 bg-[#12141A]">
          {(
            [
              { id: 'all', label: 'Todos' },
              { id: 'mine', label: 'Solo míos' },
              { id: 'global', label: 'Solo globales' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setOwnershipFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                ownershipFilter === f.id ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Muscle Group Filter Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setMuscleFilter('all')}
          className={`px-3 min-h-[34px] rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            muscleFilter === 'all'
              ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
              : 'border-white/10 bg-[#12141A] text-zinc-400 hover:text-white'
          }`}
        >
          Todos ({exercises.length})
        </button>

        {GRUPO_MUSCULAR_VALUES.map((code) => {
          const meta = MUSCLE_GROUP_META[code];
          const count = countByGroup.get(code) || 0;
          const active = muscleFilter === code;
          return (
            <button
              key={code}
              type="button"
              onClick={() => setMuscleFilter(code)}
              className={`px-3 min-h-[34px] rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? meta.badgeStyle
                  : 'border-white/10 bg-[#12141A] text-zinc-400 hover:text-white'
              }`}
            >
              {meta.label} <span className="font-mono-tabular opacity-80">({count})</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="underline">
            Cerrar
          </button>
        </div>
      )}

      {/* Exercise Cards Grid */}
      {filtered.length === 0 ? (
        <div
          className="rounded-2xl border border-white/10 p-10 text-center space-y-3"
          style={{ backgroundColor: 'var(--titan-surface)' }}
        >
          <Dumbbell className="w-8 h-8 text-zinc-500 mx-auto" />
          <p className="text-sm font-semibold text-white">No hay ejercicios con ese filtro</p>
          <p className="text-xs text-zinc-400">
            Prueba otra búsqueda o usa &ldquo;Cargar GIFs masivamente&rdquo; para poblar este grupo muscular.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((ex) => {
            const code = getExerciseCode(ex);
            const meta = MUSCLE_GROUP_META[code] || MUSCLE_GROUP_META.CUERPO_COMPLETO;
            const isUploading = uploadingForId === ex.id;
            const canDeleteOrRestore = !ex.isGlobal || Boolean(ex.replacesGlobalId);

            return (
              <div
                key={ex.id}
                className="rounded-2xl border border-white/10 overflow-hidden flex flex-col justify-between"
                style={{ backgroundColor: 'var(--titan-surface)' }}
              >
                <div>
                  <button
                    type="button"
                    onClick={() => handleCardImageClick(ex)}
                    title="Haz clic para cambiar GIF o imagen desde tu PC"
                    className="group relative w-full h-48 bg-black/50 block overflow-hidden text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                  >
                    {ex.mediaType === 'video' ? (
                      <video
                        src={ex.mediaUrl}
                        autoPlay
                        loop
                        muted
                        playsInline
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <img
                        src={ex.mediaUrl || DEFAULT_IMG}
                        alt={ex.name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-80 group-hover:opacity-95 transition-opacity" />
                    <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-xs text-white">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <Camera className="w-3.5 h-3.5 text-amber-400" />
                        <span>{isUploading ? 'Subiendo...' : 'Clic para cambiar GIF/imagen'}</span>
                      </span>
                      {ex.mediaType === 'gif' && (
                        <span className="font-mono-tabular text-[10px] font-semibold text-amber-300">
                          GIF
                        </span>
                      )}
                    </div>
                  </button>

                  <div className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold text-white leading-snug">{ex.name}</h3>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 ${meta.badgeStyle}`}
                      >
                        {meta.label}
                      </span>
                    </div>

                    <p className="text-xs text-zinc-400">
                      {ex.equipment} ·{' '}
                      {ex.isGlobal && !ex.replacesGlobalId
                        ? 'Global'
                        : ex.replacesGlobalId
                          ? 'Personalizado'
                          : 'Propio'}
                    </p>

                    <p className="text-xs text-zinc-300 line-clamp-2">{ex.instructions}</p>
                  </div>
                </div>

                <div className="px-4 pb-3.5 pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => startEdit(ex)}
                      className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg border border-white/10 bg-white/5 text-xs text-zinc-200 hover:bg-white/10"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCardImageClick(ex)}
                      className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg border border-white/10 bg-white/5 text-xs text-zinc-200 hover:bg-white/10"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>PC</span>
                    </button>
                  </div>

                  {canDeleteOrRestore &&
                    (confirmDeleteId === ex.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleDeleteOrRestore(ex)}
                          className="min-h-[34px] px-2.5 rounded-lg bg-rose-500 text-xs font-semibold text-white"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[34px] px-2 rounded-lg border border-white/10 text-xs text-zinc-300"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(ex.id)}
                        aria-label={ex.replacesGlobalId ? 'Restaurar ejercicio global' : 'Eliminar ejercicio'}
                        className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg text-xs text-zinc-400 hover:text-rose-300 hover:bg-white/5"
                      >
                        {ex.replacesGlobalId ? <RotateCcw className="w-3.5 h-3.5" /> : <Trash2 className="w-3.5 h-3.5" />}
                        <span>{ex.replacesGlobalId ? 'Restaurar' : 'Borrar'}</span>
                      </button>
                    ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Manual Create / Edit Modal */}
      {showManualModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingId ? 'Editar ejercicio' : 'Agregar ejercicio manual'}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-lg rounded-2xl border border-white/15 p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            style={{ backgroundColor: 'var(--titan-surface)' }}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">
                {editingId ? 'Editar ejercicio' : 'Agregar ejercicio manual'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setShowManualModal(false);
                }}
                className="min-h-[36px] min-w-[36px] rounded-lg border border-white/10 text-zinc-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs text-zinc-400">Nombre del ejercicio</label>
              <input
                required
                placeholder="Ej. Peso Muerto Rumano"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs text-zinc-400">Grupo muscular</label>
                <select
                  value={muscleGroupCode}
                  onChange={(e) => setMuscleGroupCode(e.target.value as GrupoMuscular)}
                  className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                >
                  {GRUPO_MUSCULAR_VALUES.map((code) => (
                    <option key={code} value={code}>
                      {MUSCLE_GROUP_META[code].label} ({code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs text-zinc-400">Equipamiento</label>
                <input
                  required
                  placeholder="Ej. Barra olímpica"
                  value={equipment}
                  onChange={(e) => setEquipment(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs text-zinc-400">Imagen o GIF demostrativo</label>
                <button
                  type="button"
                  onClick={() => {
                    if (formFileInputRef.current) {
                      formFileInputRef.current.value = '';
                      formFileInputRef.current.click();
                    }
                  }}
                  disabled={formUploading}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 hover:text-amber-300"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{formUploading ? 'Subiendo...' : 'Subir desde PC'}</span>
                </button>
              </div>

              <div
                onClick={() => {
                  if (formFileInputRef.current) {
                    formFileInputRef.current.value = '';
                    formFileInputRef.current.click();
                  }
                }}
                className="cursor-pointer rounded-xl overflow-hidden border border-white/10 bg-black/40 h-36 relative group"
              >
                <img
                  src={mediaUrl || DEFAULT_IMG}
                  alt="Vista previa ejercicio"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-xs text-white font-medium gap-1.5">
                  <Camera className="w-4 h-4 text-amber-400" />
                  <span>Escoger imagen o GIF desde mi PC</span>
                </div>
              </div>

              <input
                placeholder="O pega una URL de GIF/imagen/video"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-zinc-300"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs text-zinc-400">Instrucciones técnicas</label>
              <textarea
                required
                rows={3}
                placeholder="Describe la postura, tempo y puntos clave de ejecución..."
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/40 p-3 text-sm text-white"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setShowManualModal(false);
                }}
                className="min-h-[42px] px-4 rounded-xl border border-white/10 text-xs text-zinc-300 hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || formUploading}
                className="min-h-[42px] px-5 rounded-xl font-semibold text-xs text-zinc-950 flex items-center gap-2 disabled:opacity-60"
                style={{ backgroundColor: 'var(--titan-primary)' }}
              >
                <Plus className="w-4 h-4" />
                <span>{saving ? 'Guardando...' : editingId ? 'Guardar cambios' : 'Añadir a biblioteca'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk GIF Upload Wizard Modal */}
      {showBulkWizard && (
        <BulkGifUploadWizard
          existingExercises={safeExercises}
          onClose={() => setShowBulkWizard(false)}
          onCompleted={(count) => void refreshLibraryFromServer(count)}
        />
      )}
    </div>
  );
};
