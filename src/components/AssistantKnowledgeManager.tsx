import React, { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Plus,
  Power,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useTitanStore } from '../store/useTitanStore';

interface KnowledgeItem {
  id: string;
  category: string;
  title: string;
  keywords: string[];
  answer: string;
  imageUrl: string | null;
  active: boolean;
  validUntil: string | null;
}

interface AssistantKnowledgeManagerProps {
  onNotice?: (msg: string) => void;
}

const KB_CATEGORIES = ['Horarios', 'Promociones', 'Clases Grupales', 'Reglas / FAQ', 'Suplementos'];

export const AssistantKnowledgeManager: React.FC<AssistantKnowledgeManagerProps> = ({ onNotice }) => {
  const apiFetch = useTitanStore((s) => s.apiFetch);

  const [expanded, setExpanded] = useState(false);
  const [items, setItems] = useState<KnowledgeItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [category, setCategory] = useState('Horarios');
  const [title, setTitle] = useState('');
  const [keywords, setKeywords] = useState('');
  const [answer, setAnswer] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ items: KnowledgeItem[] }>('/api/assistant/knowledge');
      setItems(res.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la base de conocimiento.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!title.trim() || !keywords.trim() || !answer.trim()) {
      setError('Completa el título, las palabras clave y la respuesta.');
      return;
    }
    if (selectedImage && selectedImage.size > 3 * 1024 * 1024) {
      setError('El flyer o imagen no debe superar los 3 MB.');
      return;
    }

    setSubmitting(true);
    try {
      let imageDataUrl: string | undefined;
      if (selectedImage) {
        imageDataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
          reader.readAsDataURL(selectedImage);
        });
      }

      await apiFetch('/api/assistant/knowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          title: title.trim(),
          keywords: keywords.trim(),
          answer: answer.trim(),
          validUntil: validUntil || null,
          imageDataUrl,
          imageUrl: !imageDataUrl && imageUrl.trim() ? imageUrl.trim() : undefined,
        }),
      });

      setTitle('');
      setKeywords('');
      setAnswer('');
      setValidUntil('');
      setImageUrl('');
      setSelectedImage(null);
      onNotice?.('Respuesta agregada al Asistente 24/7.');
      await loadItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error guardando la ficha.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggle = async (item: KnowledgeItem) => {
    try {
      await apiFetch(`/api/assistant/knowledge/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !item.active }),
      });
      await loadItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error actualizando el estado.');
    }
  };

  const handleDelete = async (item: KnowledgeItem) => {
    if (!window.confirm(`¿Eliminar "${item.title}" del Asistente 24/7?`)) return;
    try {
      await apiFetch(`/api/assistant/knowledge/${item.id}`, { method: 'DELETE' });
      onNotice?.('Ficha eliminada del Asistente 24/7.');
      await loadItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error eliminando la ficha.');
    }
  };

  return (
    <div
      className="rounded-2xl border border-white/10 overflow-hidden mb-5"
      style={{ backgroundColor: 'var(--titan-surface)' }}
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full p-4 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-white/5 transition-colors"
      >
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center text-zinc-950 shrink-0"
            style={{ backgroundColor: 'var(--titan-primary)' }}
          >
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">Entrenar Asistente 24/7 (Horarios, Promociones y Flyers)</h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300">
                {items.filter((i) => i.active).length} activas
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Agrega horarios del gimnasio, promociones por temporada o imágenes informativas que el bot responderá al instante.
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/15 bg-black/30 text-xs font-semibold text-zinc-200">
          <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--titan-primary)' }} />
          <span>{expanded ? 'Ocultar gestor' : 'Configurar respuestas'}</span>
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {expanded && (
        <div className="p-4 border-t border-white/10 space-y-5">
          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">Categoría</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-white/10 bg-zinc-900 px-3 text-xs text-white"
              >
                {KB_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Título / Botón rápido en el chat
              </label>
              <input
                type="text"
                required
                placeholder="Ej. Horarios del Gym o Promo Navidad 2x1"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/30 px-3 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Palabras clave disparadoras (separadas por coma)
              </label>
              <input
                type="text"
                required
                placeholder="Ej. horario, hora, abren, cierran, domingo, feriado"
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/30 px-3 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Vigencia opcional (se oculta sola al vencer)
              </label>
              <input
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/30 px-3 text-xs text-white"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Respuesta del Asistente 24/7
              </label>
              <textarea
                rows={3}
                required
                placeholder="Ej. Lunes a Viernes de 05:30 a 22:30. Sábados de 07:00 a 16:00. Domingos cerrado."
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/30 p-3 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Subir imagen o flyer (PNG/JPG/WEBP, máx. 3 MB — opcional)
              </label>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(e) => setSelectedImage(e.target.files?.[0] || null)}
                className="w-full rounded-xl border border-dashed border-white/20 bg-black/25 p-2 text-xs text-zinc-300"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                O pegar URL externa de imagen (opcional)
              </label>
              <input
                type="url"
                placeholder="https://..."
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                disabled={Boolean(selectedImage)}
                className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/30 px-3 text-xs text-white disabled:opacity-40"
              />
            </div>

            <div className="md:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[40px] px-4 rounded-xl text-xs font-bold text-zinc-950 inline-flex items-center gap-1.5 disabled:opacity-50"
                style={{ backgroundColor: 'var(--titan-primary)' }}
              >
                <Plus className="w-4 h-4" />
                <span>{submitting ? 'Guardando...' : 'Guardar en Asistente 24/7'}</span>
              </button>
            </div>
          </form>

          {/* Lista de fichas configuradas */}
          <div className="border-t border-white/10 pt-4 space-y-2">
            <h4 className="text-xs font-bold text-zinc-300">Respuestas personalizadas del gimnasio ({items.length})</h4>
            {loading ? (
              <p className="text-xs text-zinc-500">Cargando...</p>
            ) : items.length === 0 ? (
              <p className="text-xs text-zinc-500">
                Aún no has creado fichas personalizadas. Agrega arriba tus horarios o promociones vigentes.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-white/10 bg-black/30 p-3 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/10 text-zinc-200">
                          {item.category}
                        </span>
                        <p className="text-xs font-bold text-white truncate">{item.title}</p>
                        {!item.active && (
                          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-rose-500/20 text-rose-300">
                            Pausada
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-300 line-clamp-2">{item.answer}</p>
                      <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-400">
                        <span>Claves: {item.keywords.join(', ')}</span>
                        {item.validUntil && (
                          <span className="inline-flex items-center gap-1 text-amber-300">
                            <CalendarClock className="w-3 h-3" />
                            Hasta {new Date(item.validUntil).toLocaleDateString('es-ES')}
                          </span>
                        )}
                        {item.imageUrl && (
                          <span className="inline-flex items-center gap-1 text-sky-300">
                            <ImageIcon className="w-3 h-3" />
                            Con flyer
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggle(item)}
                        className={`p-1.5 rounded-lg border ${
                          item.active
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                            : 'border-white/10 text-zinc-400'
                        }`}
                        title={item.active ? 'Pausar respuesta' : 'Activar respuesta'}
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(item)}
                        className="p-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                        title="Eliminar ficha"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};