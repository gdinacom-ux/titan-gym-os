import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  ExternalLink,
  Link2,
  Music,
  Pencil,
  Plus,
  Power,
  Radio,
  RotateCcw,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useTitanStore } from '../store/useTitanStore';
import type { GymAudioTrack } from '../types/titan';

interface GymMusicManagerProps {
  onNotice: (msg: string) => void;
  onTracksUpdated?: () => void;
}

interface AudioTracksResponse {
  tracks?: GymAudioTrack[];
  quota?: {
    maxTracks: number;
    usedMp3Tracks: number;
    usedBytes: number;
    maxBytes: number;
  };
}

const DEFAULT_CATEGORIES = ['Fuerza / PR', 'HIIT / Cardio', 'Calentamiento', 'Enfoque / Estiramiento'];

export const GymMusicManager: React.FC<GymMusicManagerProps> = ({ onNotice, onTracksUpdated }) => {
  const apiFetch = useTitanStore((s) => s.apiFetch);
  const tenant = useTitanStore((s) => s.tenant);
  const storageKey = `titan_music_categories_${tenant?.id || 'default'}`;

  const [categories, setCategories] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore localStorage errors
    }
    return DEFAULT_CATEGORIES;
  });

  const persistCategories = (next: string[]) => {
    const clean = next.length > 0 ? next : DEFAULT_CATEGORIES;
    setCategories(clean);
    try {
      localStorage.setItem(storageKey, JSON.stringify(clean));
    } catch {
      // ignore localStorage errors
    }
  };

  const [managingCategories, setManagingCategories] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCatIndex, setEditingCatIndex] = useState<number | null>(null);
  const [editingCatValue, setEditingCatValue] = useState('');

  const [tracks, setTracks] = useState<GymAudioTrack[]>([]);
  const [quota, setQuota] = useState({ maxTracks: 15, usedMp3Tracks: 0, usedBytes: 0, maxBytes: 150 * 1024 * 1024 });
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<'mp3' | 'stream'>('mp3');

  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [category, setCategory] = useState<string>(() => categories[0] || 'Fuerza / PR');
  const [bpm, setBpm] = useState('');
  const [streamUrl, setStreamUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!categories.includes(category)) {
      setCategory(categories[0] || 'Fuerza / PR');
    }
  }, [categories, category]);

  const loadTracks = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<AudioTracksResponse>('/api/audio-tracks');
      const loadedTracks = data.tracks || [];
      setTracks(loadedTracks);
      if (data.quota) setQuota(data.quota);

      // Asegurar que cualquier categoría usada por pistas existentes aparezca disponible
      const existingCats = loadedTracks.map((t) => t.category).filter(Boolean);
      if (existingCats.length > 0) {
        setCategories((prev) => {
          const merged = Array.from(new Set([...prev, ...existingCats]));
          if (merged.length !== prev.length) {
            try {
              localStorage.setItem(storageKey, JSON.stringify(merged));
            } catch {
              // ignore
            }
          }
          return merged;
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la biblioteca musical.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, storageKey]);

  useEffect(() => {
    void loadTracks();
  }, [loadTracks]);

  const handleAddCategory = () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    if (categories.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      setError('Ese bloque/energía ya existe.');
      return;
    }
    const next = [...categories, trimmed];
    persistCategories(next);
    setCategory(trimmed);
    setNewCategoryName('');
    setError('');
    onNotice(`Bloque "${trimmed}" agregado.`);
  };

  const handleRenameCategory = async (index: number) => {
    const oldName = categories[index];
    const trimmed = editingCatValue.trim();
    if (!trimmed || trimmed === oldName) {
      setEditingCatIndex(null);
      return;
    }
    if (categories.some((c, i) => i !== index && c.toLowerCase() === trimmed.toLowerCase())) {
      setError('Ya existe otro bloque con ese nombre.');
      return;
    }

    const next = categories.map((c, i) => (i === index ? trimmed : c));
    persistCategories(next);
    if (category === oldName) setCategory(trimmed);
    setEditingCatIndex(null);

    // Actualizar pistas existentes que tenían el nombre anterior
    const affectedTracks = tracks.filter((t) => t.category === oldName);
    if (affectedTracks.length > 0) {
      try {
        await Promise.all(
          affectedTracks.map((tr) =>
            apiFetch(`/api/audio-tracks/${tr.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ category: trimmed }),
            }),
          ),
        );
        await loadTracks();
        onTracksUpdated?.();
      } catch {
        // ignore partial sync errors
      }
    }
    onNotice(`Bloque renombrado a "${trimmed}".`);
  };

  const handleDeleteCategory = (index: number) => {
    const target = categories[index];
    if (categories.length <= 1) {
      setError('Debe existir al menos un bloque o energía.');
      return;
    }
    if (!window.confirm(`¿Eliminar el bloque "${target}" de la lista de opciones?`)) return;
    const next = categories.filter((_, i) => i !== index);
    persistCategories(next);
    onNotice(`Bloque "${target}" eliminado.`);
  };

  const handleResetCategories = () => {
    persistCategories(DEFAULT_CATEGORIES);
    setEditingCatIndex(null);
    onNotice('Bloques predeterminados restaurados.');
  };

  const handleChangeTrackCategory = async (track: GymAudioTrack, nextCat: string) => {
    if (track.category === nextCat) return;
    try {
      await apiFetch(`/api/audio-tracks/${track.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: nextCat }),
      });
      await loadTracks();
      onTracksUpdated?.();
      onNotice(`Pista "${track.title}" movida a ${nextCat}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar el bloque de la pista.');
    }
  };

  const handleUploadMp3 = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!selectedFile) {
      setError('Selecciona un archivo MP3, M4A u OGG.');
      return;
    }
    if (selectedFile.size > 15 * 1024 * 1024) {
      setError('El archivo supera el máximo permitido de 15 MB por pista.');
      return;
    }

    setSubmitting(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('No se pudo leer el archivo de audio.'));
        reader.readAsDataURL(selectedFile);
      });

      await apiFetch('/api/audio-tracks/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim() || selectedFile.name.replace(/\.[^.]+$/, ''),
          artist: artist.trim() || undefined,
          category,
          bpm: bpm ? Number(bpm) : null,
          dataUrl,
        }),
      });

      setTitle('');
      setArtist('');
      setBpm('');
      setSelectedFile(null);
      onNotice('Pista MP3 subida y disponible para coaches, atletas y recepción.');
      await loadTracks();
      onTracksUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al subir el audio.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddStream = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!title.trim() || !streamUrl.trim()) {
      setError('Completa el título y la URL HTTPS del stream o playlist.');
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/api/audio-tracks/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          artist: artist.trim() || undefined,
          category,
          bpm: bpm ? Number(bpm) : null,
          audioUrl: streamUrl.trim(),
        }),
      });

      setTitle('');
      setArtist('');
      setBpm('');
      setStreamUrl('');
      onNotice('Enlace de música agregado sin consumir cuota MP3.');
      await loadTracks();
      onTracksUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error guardando el enlace.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (track: GymAudioTrack) => {
    try {
      await apiFetch(`/api/audio-tracks/${track.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !track.isActive }),
      });
      await loadTracks();
      onTracksUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el estado de la pista.');
    }
  };

  const handleDelete = async (track: GymAudioTrack) => {
    if (!window.confirm(`¿Eliminar "${track.title}"? Si es un archivo MP3, se liberará su espacio de almacenamiento de inmediato.`)) {
      return;
    }
    try {
      await apiFetch(`/api/audio-tracks/${track.id}`, { method: 'DELETE' });
      onNotice('Pista eliminada y cupo liberado para subir nueva música.');
      await loadTracks();
      onTracksUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al eliminar la pista.');
    }
  };

  const usedMb = (quota.usedBytes / (1024 * 1024)).toFixed(1);
  const maxMb = Math.round(quota.maxBytes / (1024 * 1024));
  const quotaPct = Math.min(100, Math.round((quota.usedMp3Tracks / quota.maxTracks) * 100));

  return (
    <div className="space-y-6">
      <div
        className="rounded-2xl border border-white/10 p-5 space-y-4"
        style={{ backgroundColor: 'var(--titan-surface)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center border border-white/10"
              style={{ backgroundColor: 'rgba(255,255,255,0.05)' }}
            >
              <Music className="w-5 h-5" style={{ color: 'var(--titan-primary)' }} />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Música y Motivación del Gimnasio</h2>
              <p className="text-xs text-zinc-400">
                Administra hasta {quota.maxTracks} pistas MP3 rotativas (se pueden reemplazar cuando quieras) y enlaces de stream ilimitados.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-black/30 px-4 py-2.5 min-w-[210px] space-y-1.5">
            <div className="flex items-center justify-between text-xs gap-3">
              <span className="text-zinc-400">Cupo MP3 activo</span>
              <span className="font-mono-tabular font-bold text-white">
                {quota.usedMp3Tracks} / {quota.maxTracks} pistas
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${quotaPct}%`, backgroundColor: 'var(--titan-primary)' }}
              />
            </div>
            <p className="text-[10px] text-zinc-400 text-right">
              {usedMb} MB de {maxMb} MB usados
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setMode('mp3');
                setError('');
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                mode === 'mp3' ? 'text-zinc-950' : 'bg-white/5 text-zinc-300 hover:bg-white/10'
              }`}
              style={mode === 'mp3' ? { backgroundColor: 'var(--titan-primary)' } : undefined}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Subir archivo MP3 (máx. 15 MB)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('stream');
                setError('');
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                mode === 'stream' ? 'text-zinc-950' : 'bg-white/5 text-zinc-300 hover:bg-white/10'
              }`}
              style={mode === 'stream' ? { backgroundColor: 'var(--titan-primary)' } : undefined}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Agregar enlace Stream / Playlist (0 MB)</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setManagingCategories((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/10 bg-white/5 text-xs font-semibold text-zinc-200 hover:bg-white/10"
          >
            <Tag className="w-3.5 h-3.5" style={{ color: 'var(--titan-primary)' }} />
            <span>{managingCategories ? 'Cerrar bloques' : 'Editar Bloques / Energías'}</span>
          </button>
        </div>

        {/* Gestor editable de Bloques / Energías */}
        {managingCategories && (
          <div className="rounded-xl border border-white/10 bg-black/30 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-white">Bloques / Energías personalizados del gimnasio</h3>
                <p className="text-[11px] text-zinc-400">
                  Crea, renombra o elimina categorías de entrenamiento. Aparecerán automáticamente en el reproductor de atletas y coaches.
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetCategories}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/10 text-[11px] text-zinc-300 hover:text-white hover:bg-white/5"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Restaurar base</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {categories.map((cat, idx) => (
                <div
                  key={`${cat}-${idx}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-zinc-900 px-3 py-1.5 text-xs text-white"
                >
                  {editingCatIndex === idx ? (
                    <>
                      <input
                        type="text"
                        value={editingCatValue}
                        onChange={(e) => setEditingCatValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleRenameCategory(idx);
                          }
                        }}
                        className="w-36 rounded bg-black/50 border border-white/20 px-2 py-0.5 text-xs text-white"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => void handleRenameCategory(idx)}
                        className="p-1 text-emerald-400 hover:text-emerald-300"
                        title="Guardar nombre"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingCatIndex(null)}
                        className="p-1 text-zinc-400 hover:text-white"
                        title="Cancelar"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <>
                      <span>{cat}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCatIndex(idx);
                          setEditingCatValue(cat);
                        }}
                        className="p-1 text-zinc-400 hover:text-amber-300"
                        title="Renombrar bloque"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      {categories.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(idx)}
                          className="p-1 text-zinc-400 hover:text-rose-400"
                          title="Eliminar bloque"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 max-w-md pt-1">
              <input
                type="text"
                placeholder="Nuevo bloque (ej. WOD / CrossFit, Boxeo...)"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCategory();
                  }
                }}
                className="flex-1 min-h-[38px] rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-white"
              />
              <button
                type="button"
                onClick={handleAddCategory}
                className="min-h-[38px] px-3.5 rounded-xl text-xs font-bold text-zinc-950 inline-flex items-center gap-1"
                style={{ backgroundColor: 'var(--titan-primary)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar</span>
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={mode === 'mp3' ? handleUploadMp3 : handleAddStream} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1">Título de la pista o mix</label>
            <input
              type="text"
              required
              placeholder="Ej. PR Mode — Heavy Bass Mix"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1">Artista / DJ (opcional)</label>
            <input
              type="text"
              placeholder="Ej. Titan Gym Sessions"
              value={artist}
              onChange={(e) => setArtist(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium text-zinc-300">Bloque / Energía</label>
              <button
                type="button"
                onClick={() => setManagingCategories((v) => !v)}
                className="text-[11px] font-semibold hover:underline"
                style={{ color: 'var(--titan-primary)' }}
              >
                + Gestionar opciones
              </button>
            </div>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-white/10 bg-zinc-900 px-3 text-sm text-white"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1">BPM aproximado (opcional)</label>
            <input
              type="number"
              min={40}
              max={240}
              placeholder="Ej. 135"
              value={bpm}
              onChange={(e) => setBpm(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white"
            />
          </div>

          {mode === 'mp3' ? (
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Archivo de audio (.mp3, .m4a, .ogg — máx. 15 MB)
              </label>
              <input
                type="file"
                accept=".mp3,.m4a,.ogg,audio/mpeg,audio/mp4,audio/ogg"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  setSelectedFile(file);
                  if (file && !title) {
                    setTitle(file.name.replace(/\.[^.]+$/, ''));
                  }
                }}
                className="w-full rounded-xl border border-dashed border-white/20 bg-black/25 p-3 text-xs text-zinc-300"
              />
            </div>
          ) : (
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                URL HTTPS directa (Stream MP3/AAC, radio fitness o playlist externa)
              </label>
              <input
                type="url"
                required
                placeholder="https://..."
                value={streamUrl}
                onChange={(e) => setStreamUrl(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white"
              />
            </div>
          )}

          <div className="md:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={submitting || (mode === 'mp3' && quota.usedMp3Tracks >= quota.maxTracks)}
              className="min-h-[42px] px-5 rounded-xl text-xs font-bold text-zinc-950 disabled:opacity-50"
              style={{ backgroundColor: 'var(--titan-primary)' }}
            >
              {submitting
                ? 'Guardando...'
                : mode === 'mp3'
                  ? 'Subir pista MP3'
                  : 'Guardar enlace de música'}
            </button>
          </div>
        </form>
      </div>

      <div
        className="rounded-2xl border border-white/10 overflow-hidden"
        style={{ backgroundColor: 'var(--titan-surface)' }}
      >
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">Pistas y Enlaces Activos ({tracks.length})</h3>
          <span className="text-[11px] text-zinc-400">
            Compatible con parlantes Bluetooth desde móvil o PC
          </span>
        </div>

        {loading ? (
          <div className="p-6 text-center text-xs text-zinc-400">Cargando biblioteca musical...</div>
        ) : tracks.length === 0 ? (
          <div className="p-6 text-center text-xs text-zinc-400">
            Aún no hay pistas cargadas. Sube tu primera canción motivacional arriba.
          </div>
        ) : (
          <div className="divide-y divide-white/10">
            {tracks.map((tr) => {
              const rowCategories = categories.includes(tr.category) ? categories : [tr.category, ...categories];
              return (
                <div key={tr.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {tr.sourceType === 'stream' ? (
                        <Radio className="w-4 h-4 text-sky-400 shrink-0" />
                      ) : (
                        <Music className="w-4 h-4 text-amber-400 shrink-0" />
                      )}
                      <p className="text-sm font-bold text-white truncate">{tr.title}</p>
                      <select
                        value={tr.category}
                        onChange={(e) => void handleChangeTrackCategory(tr, e.target.value)}
                        aria-label={`Bloque de ${tr.title}`}
                        className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-zinc-900 border border-white/15 text-zinc-200"
                      >
                        {rowCategories.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      {!tr.isActive && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/20 text-rose-300">
                          Oculta
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-400">
                      {tr.artist || 'Gimnasio'}
                      {tr.bpm ? ` · ${tr.bpm} BPM` : ''}
                      {tr.sourceType === 'mp3'
                        ? ` · MP3 (${(tr.fileSizeBytes / (1024 * 1024)).toFixed(1)} MB)`
                        : ' · Stream / Enlace externo'}
                    </p>
                    <audio controls preload="none" src={tr.audioUrl} className="h-8 max-w-xs mt-1" />
                  </div>

                  <div className="flex items-center gap-2">
                    {tr.sourceType === 'stream' && (
                      <a
                        href={tr.audioUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-2 rounded-xl border border-white/10 text-zinc-300 hover:text-white"
                        title="Abrir enlace"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleToggleActive(tr)}
                      className={`p-2 rounded-xl border ${
                        tr.isActive
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                          : 'border-white/10 text-zinc-400'
                      }`}
                      title={tr.isActive ? 'Ocultar a atletas y coaches' : 'Activar pista'}
                    >
                      <Power className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(tr)}
                      className="p-2 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                      title="Eliminar y liberar espacio"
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
    </div>
  );
};