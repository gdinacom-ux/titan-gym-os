import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FolderOpen,
  Layers,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  GRUPO_MUSCULAR_VALUES,
  MUSCLE_GROUP_META,
  detectMuscleGroupFromFile,
  type DetectionStatus,
  type GrupoMuscular,
} from '../lib/muscleGroups';
import { useTitanStore } from '../store/useTitanStore';
import type { Exercise } from '../types/titan';

interface BulkGifUploadWizardProps {
  existingExercises: Exercise[];
  onClose: () => void;
  onCompleted: (uploadedCount: number) => void;
}

type ConflictStrategy = 'overwrite' | 'rename';
type UploadItemStatus = 'idle' | 'reading' | 'uploading' | 'success' | 'error';

interface QueuedGifItem {
  id: string;
  file: File;
  filename: string;
  relativePath: string;
  sizeBytes: number;
  previewUrl: string;
  name: string;
  muscleGroup: GrupoMuscular | '';
  detectionStatus: DetectionStatus;
  detectionReason: string;
  conflictStrategy: ConflictStrategy;
  uploadStatus: UploadItemStatus;
  uploadProgress: number;
  uploadError?: string;
  uploadedMode?: 'created' | 'overwritten' | 'renamed';
}

interface RejectedFileInfo {
  id: string;
  filename: string;
  reason: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsDataUrl(file: File, onProgress?: (pct: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.min(45, Math.round((ev.loaded / ev.total) * 45)));
      }
    };
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('No se pudo leer el archivo GIF.'));
      }
    };
    reader.onerror = () => reject(new Error('Error leyendo el archivo desde tu equipo.'));
    reader.readAsDataURL(file);
  });
}

async function extractDroppedEntries(dataTransfer: DataTransfer): Promise<Array<{ file: File; relativePath: string }>> {
  const results: Array<{ file: File; relativePath: string }> = [];
  const items = Array.from(dataTransfer.items || []);
  // Snapshot files synchronously before any await (Chromium/Brave clears dataTransfer after event tick)
  const fallbackFiles = Array.from(dataTransfer.files || []);

  type EntryLike = {
    isFile: boolean;
    isDirectory: boolean;
    name?: string;
    fullPath?: string;
    file?: (cb: (f: File) => void, err?: (e: unknown) => void) => void;
    createReader?: () => { readEntries: (cb: (entries: EntryLike[]) => void, err?: (e: unknown) => void) => void };
  };

  // Extract all FileSystemEntry handles synchronously before awaiting traversal
  const rootEntries: EntryLike[] = [];
  for (const item of items) {
    if (!item) continue;
    const getEntry = (item as unknown as { webkitGetAsEntry?: () => EntryLike | null }).webkitGetAsEntry;
    if (typeof getEntry === 'function') {
      try {
        const entry = getEntry.call(item);
        if (entry) rootEntries.push(entry);
      } catch {
        // ignore unsupported entry
      }
    }
  }

  const traverse = async (entry: EntryLike | null | undefined, prefix: string): Promise<void> => {
    if (!entry) return;
    if (entry.isFile && typeof entry.file === 'function') {
      try {
        const f = await new Promise<File>((resolve, reject) => entry.file!(resolve, reject));
        if (!f || typeof f.name !== 'string') return;
        const rel = prefix ? `${prefix}/${f.name}` : f.name;
        results.push({ file: f, relativePath: rel });
      } catch {
        // skip unreadable file entry
      }
    } else if (entry.isDirectory && typeof entry.createReader === 'function') {
      try {
        const reader = entry.createReader();
        const readAll = async (): Promise<EntryLike[]> => {
          const all: EntryLike[] = [];
          while (true) {
            const batch = await new Promise<EntryLike[]>((resolve, reject) => reader.readEntries(resolve, reject));
            if (!batch || batch.length === 0) break;
            all.push(...batch);
          }
          return all;
        };
        const children = await readAll();
        const dirName = typeof entry.name === 'string' ? entry.name : '';
        const nextPrefix = prefix && dirName ? `${prefix}/${dirName}` : prefix || dirName;
        for (const child of children) {
          await traverse(child, nextPrefix);
        }
      } catch {
        // skip unreadable directory
      }
    }
  };

  if (rootEntries.length > 0) {
    for (const entry of rootEntries) {
      await traverse(entry, '');
    }
    if (results.length > 0) return results;
  }

  fallbackFiles.forEach((file) => {
    if (!file || typeof file.name !== 'string') return;
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    results.push({ file, relativePath: rel });
  });
  return results;
}

export const BulkGifUploadWizard: React.FC<BulkGifUploadWizardProps> = ({
  existingExercises,
  onClose,
  onCompleted,
}) => {
  const apiFetch = useTitanStore((s) => s.apiFetch);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [maxFiles, setMaxFiles] = useState<number>(50);
  const [maxSizeMb, setMaxSizeMb] = useState<number>(5);
  const [isDragging, setIsDragging] = useState(false);

  const [items, setItems] = useState<QueuedGifItem[]>([]);
  const [rejected, setRejected] = useState<RejectedFileInfo[]>([]);
  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([]);
  const [bulkAssignGroup, setBulkAssignGroup] = useState<GrupoMuscular | ''>('');

  // Step 3 options
  const [markAsGlobal, setMarkAsGlobal] = useState(false);
  const [defaultEquipment, setDefaultEquipment] = useState('Peso libre / Máquina');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadFinished, setUploadFinished] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlsRef = useRef<Set<string>>(new Set());
  const itemsCountRef = useRef<number>(0);
  itemsCountRef.current = items.length;

  useEffect(() => {
    const urls = previewUrlsRef.current;
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
    };
  }, []);

  const existingNamesSet = useMemo(() => {
    const set = new Set<string>();
    (Array.isArray(existingExercises) ? existingExercises : []).forEach((ex) => {
      if (!ex || typeof ex.name !== 'string') return;
      const sameScope = markAsGlobal ? ex.isGlobal : !ex.isGlobal || Boolean(ex.replacesGlobalId);
      if (sameScope) set.add(ex.name.trim().toLowerCase());
    });
    return set;
  }, [existingExercises, markAsGlobal]);

  const auditClientRejection = useCallback(
    (filename: string, reason: string) => {
      void apiFetch('/api/exercises/bulk-audit', {
        method: 'POST',
        body: JSON.stringify({ status: 'error', filename, reason }),
      }).catch(() => undefined);
    },
    [apiFetch],
  );

  const addIncomingFiles = useCallback(
    (incoming: Array<{ file: File; relativePath: string }>) => {
      const maxBytes = maxSizeMb * 1024 * 1024;
      const newRejected: RejectedFileInfo[] = [];
      const newQueued: QueuedGifItem[] = [];
      let availableSlots = Math.max(0, maxFiles - itemsCountRef.current);
      let auditCalls = 0;

      for (const entry of incoming) {
        if (!entry || !entry.file || typeof entry.file.name !== 'string') continue;
        const { file } = entry;
        const fileName = file.name.trim() || 'archivo.gif';
        const relativePath = typeof entry.relativePath === 'string' && entry.relativePath ? entry.relativePath : fileName;
        const lower = fileName.toLowerCase();
        const isGifMime = file.type === 'image/gif' || file.type === '';

        if (!lower.endsWith('.gif') || !isGifMime) {
          const reason = 'Solo se aceptan archivos .gif animados.';
          newRejected.push({ id: `rej-${Date.now()}-${Math.random()}`, filename: fileName, reason });
          if (auditCalls < 10) {
            auditClientRejection(fileName, reason);
            auditCalls += 1;
          }
          continue;
        }
        if (file.size > maxBytes) {
          const reason = `Pesa ${formatBytes(file.size)} y supera el máximo de ${maxSizeMb} MB.`;
          newRejected.push({ id: `rej-${Date.now()}-${Math.random()}`, filename: fileName, reason });
          if (auditCalls < 10) {
            auditClientRejection(fileName, reason);
            auditCalls += 1;
          }
          continue;
        }
        if (availableSlots <= 0) {
          const reason = `Límite del lote alcanzado (${maxFiles} GIFs máximo).`;
          newRejected.push({ id: `rej-${Date.now()}-${Math.random()}`, filename: fileName, reason });
          if (auditCalls < 10) {
            auditClientRejection(fileName, reason);
            auditCalls += 1;
          }
          continue;
        }

        availableSlots -= 1;
        const previewUrl = URL.createObjectURL(file);
        previewUrlsRef.current.add(previewUrl);
        const detection = detectMuscleGroupFromFile(fileName, relativePath);

        newQueued.push({
          id: `gif-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          filename: fileName,
          relativePath,
          sizeBytes: file.size,
          previewUrl,
          name: detection.suggestedName || 'Ejercicio Nuevo',
          muscleGroup: detection.muscleGroup,
          detectionStatus: detection.status,
          detectionReason: detection.reason,
          conflictStrategy: 'rename',
          uploadStatus: 'idle',
          uploadProgress: 0,
        });
      }

      if (newQueued.length > 0) {
        itemsCountRef.current += newQueued.length;
        setItems((prev) => [...prev, ...newQueued]);
      }

      if (newRejected.length > 0) {
        setRejected((prev) => [...newRejected, ...prev].slice(0, 30));
      }
    },
    [auditClientRejection, maxFiles, maxSizeMb],
  );

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
      .filter((file): file is File => Boolean(file && typeof file.name === 'string'))
      .map((file) => ({
        file,
        relativePath: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
      }));
    if (files.length > 0) addIncomingFiles(files);
    e.target.value = '';
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    try {
      const extracted = await extractDroppedEntries(e.dataTransfer);
      if (extracted.length > 0) addIncomingFiles(extracted);
    } catch {
      // ignore unsupported drag payload
    }
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        previewUrlsRef.current.delete(target.previewUrl);
      }
      return prev.filter((i) => i.id !== id);
    });
    setSelectedRowIds((prev) => prev.filter((rid) => rid !== id));
  };

  const handleBulkAssignGroup = () => {
    if (!bulkAssignGroup || selectedRowIds.length === 0) return;
    const selectedSet = new Set(selectedRowIds);
    setItems((prev) =>
      prev.map((item) =>
        selectedSet.has(item.id)
          ? {
              ...item,
              muscleGroup: bulkAssignGroup,
              detectionStatus: 'detected',
              detectionReason: 'Asignado en lote',
            }
          : item,
      ),
    );
    setSelectedRowIds([]);
    setBulkAssignGroup('');
  };

  const handleBulkRemove = () => {
    if (selectedRowIds.length === 0) return;
    const selectedSet = new Set(selectedRowIds);
    setItems((prev) => {
      prev.forEach((item) => {
        if (selectedSet.has(item.id)) {
          URL.revokeObjectURL(item.previewUrl);
          previewUrlsRef.current.delete(item.previewUrl);
        }
      });
      return prev.filter((item) => !selectedSet.has(item.id));
    });
    setSelectedRowIds([]);
  };

  const autoClassifiedCount = useMemo(
    () => items.filter((i) => i.muscleGroup !== '' && i.detectionStatus === 'detected').length,
    [items],
  );
  const unclassifiedCount = useMemo(() => items.filter((i) => !i.muscleGroup).length, [items]);
  const reviewCount = useMemo(
    () => items.filter((i) => i.muscleGroup !== '' && i.detectionStatus === 'review').length,
    [items],
  );
  const canProceedToStep3 =
    items.length > 0 && items.every((i) => i.muscleGroup !== '' && (i.name || '').trim().length >= 2);

  const summaryByGroup = useMemo(() => {
    const counts = new Map<GrupoMuscular, number>();
    items.forEach((item) => {
      if (item.muscleGroup) {
        counts.set(item.muscleGroup, (counts.get(item.muscleGroup) || 0) + 1);
      }
    });
    return Array.from(counts.entries()).map(([group, count]) => ({
      group,
      label: MUSCLE_GROUP_META[group]?.label || group,
      count,
    }));
  }, [items]);

  const uploadSingleItem = async (item: QueuedGifItem): Promise<boolean> => {
    setItems((prev) =>
      prev.map((x) =>
        x.id === item.id ? { ...x, uploadStatus: 'reading', uploadProgress: 15, uploadError: undefined } : x,
      ),
    );
    try {
      const dataUrl = await readFileAsDataUrl(item.file, (pct) => {
        setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, uploadProgress: pct } : x)));
      });

      setItems((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, uploadStatus: 'uploading', uploadProgress: 70 } : x)),
      );

      const res = await apiFetch<{ exercise?: Exercise; mode?: 'created' | 'overwritten' | 'renamed' }>(
        '/api/exercises/bulk-item',
        {
          method: 'POST',
          body: JSON.stringify({
            name: (item.name || '').trim(),
            muscleGroupCode: item.muscleGroup,
            equipment: defaultEquipment.trim() || 'Peso libre / Máquina',
            isGlobal: markAsGlobal,
            conflictStrategy: item.conflictStrategy,
            filename: item.filename,
            dataUrl,
          }),
        },
      );

      if (!res || typeof res !== 'object' || !res.exercise || typeof res.exercise.name !== 'string') {
        throw new Error('El servidor devolvió una respuesta incompleta al guardar el GIF.');
      }

      const savedName = res.exercise.name;
      const savedMode = res.mode || 'created';

      setItems((prev) =>
        prev.map((x) =>
          x.id === item.id
            ? {
                ...x,
                uploadStatus: 'success',
                uploadProgress: 100,
                uploadedMode: savedMode,
                name: savedName || x.name,
              }
            : x,
        ),
      );
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error inesperado subiendo el GIF.';
      setItems((prev) =>
        prev.map((x) =>
          x.id === item.id ? { ...x, uploadStatus: 'error', uploadProgress: 0, uploadError: msg } : x,
        ),
      );
      return false;
    }
  };

  const runBatchUpload = async (onlyFailed: boolean) => {
    const queue = items.filter((item) =>
      onlyFailed ? item.uploadStatus === 'error' : item.uploadStatus !== 'success',
    );
    if (queue.length === 0) return;

    setIsUploading(true);
    setUploadFinished(false);

    // Concurrency of 2 files at a time for predictable progress and clean UX
    let idx = 0;
    let okCount = 0;
    let errCount = 0;

    const worker = async () => {
      while (idx < queue.length) {
        const current = queue[idx];
        idx += 1;
        const ok = await uploadSingleItem(current);
        if (ok) okCount += 1;
        else errCount += 1;
      }
    };

    await Promise.all([worker(), worker()]);

    void apiFetch('/api/exercises/bulk-audit', {
      method: 'POST',
      body: JSON.stringify({
        status: 'summary',
        reason: `Lote finalizado: ${okCount} exitosos, ${errCount} fallidos.`,
        details: { okCount, errCount, total: queue.length, isGlobal: markAsGlobal },
      }),
    }).catch(() => undefined);

    setIsUploading(false);
    setUploadFinished(true);
  };

  const successCount = items.filter((i) => i.uploadStatus === 'success').length;
  const errorCount = items.filter((i) => i.uploadStatus === 'error').length;
  const overallProgressPct = useMemo(() => {
    if (items.length === 0) return 0;
    const sum = items.reduce((acc, i) => acc + i.uploadProgress, 0);
    return Math.round(sum / items.length);
  }, [items]);

  const handleCloseModal = () => {
    if (isUploading) return;
    if (successCount > 0) {
      onCompleted(successCount);
    } else {
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Carga masiva de GIFs de ejercicios"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
    >
      <div
        className="w-full max-w-5xl max-h-[92vh] rounded-2xl border border-white/15 flex flex-col overflow-hidden"
        style={{ backgroundColor: 'var(--titan-surface)' }}
      >
        {/* Wizard Header */}
        <div className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-white">Cargar GIFs masivamente</h2>
            <p className="text-xs text-zinc-400">
              Sube hasta {maxFiles} GIFs por lote (máx. {maxSizeMb} MB c/u), clasificados por grupo muscular.
            </p>
          </div>
          <button
            type="button"
            disabled={isUploading}
            onClick={handleCloseModal}
            aria-label="Cerrar asistente"
            className="min-h-[38px] min-w-[38px] rounded-xl border border-white/10 bg-white/5 text-zinc-300 hover:text-white flex items-center justify-center disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3-Step Indicator */}
        <div className="px-5 py-3 border-b border-white/10 bg-black/25 grid grid-cols-3 gap-2 text-xs">
          {[
            { num: 1, title: '1. Selección de GIFs' },
            { num: 2, title: '2. Clasificación muscular' },
            { num: 3, title: '3. Confirmación y subida' },
          ].map((s) => {
            const active = step === s.num;
            const done = step > s.num;
            return (
              <div
                key={s.num}
                className={`px-3 py-2 rounded-lg border text-center font-medium transition-colors truncate ${
                  active
                    ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                    : done
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-white/5 bg-white/[0.02] text-zinc-500'
                }`}
              >
                {s.title}
              </div>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* STEP 1: FILE SELECTION */}
          {step === 1 && (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept=".gif,image/gif"
                multiple
                onChange={handleFileInputChange}
                className="hidden"
              />
              <input
                ref={folderInputRef}
                type="file"
                multiple
                onChange={handleFileInputChange}
                className="hidden"
                {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
              />

              {/* Limits configuration strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/30 px-4 py-2.5 text-xs">
                <span className="text-zinc-300">
                  Reglas del lote: solo formato <strong className="text-white">.gif</strong> animado
                </span>
                <div className="flex flex-wrap items-center gap-4 font-mono-tabular text-zinc-300">
                  <label className="flex items-center gap-1.5">
                    <span>Máx. GIFs:</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={maxFiles}
                      onChange={(e) => setMaxFiles(Math.max(1, Math.min(100, Number(e.target.value) || 50)))}
                      className="w-16 rounded-md border border-white/10 bg-black/50 px-2 py-1 text-white text-center"
                    />
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span>Máx. MB/GIF:</span>
                    <input
                      type="number"
                      min={1}
                      max={15}
                      value={maxSizeMb}
                      onChange={(e) => setMaxSizeMb(Math.max(1, Math.min(15, Number(e.target.value) || 5)))}
                      className="w-14 rounded-md border border-white/10 bg-black/50 px-2 py-1 text-white text-center"
                    />
                  </label>
                </div>
              </div>

              {/* Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => void handleDrop(e)}
                className={`rounded-2xl border-2 border-dashed p-8 text-center transition-colors space-y-3 ${
                  isDragging
                    ? 'border-amber-400 bg-amber-500/10'
                    : 'border-white/15 bg-black/25 hover:border-white/30'
                }`}
              >
                <Upload className="w-9 h-9 text-amber-400 mx-auto" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-white">
                    Arrastra tus archivos .gif o carpetas completas aquí
                  </p>
                  <p className="text-xs text-zinc-400">
                    Si subes carpetas por músculo (ej. <span className="font-mono text-zinc-300">/piernas/sentadilla.gif</span>), detectaremos el grupo muscular automáticamente.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl font-semibold text-xs text-zinc-950"
                    style={{ backgroundColor: 'var(--titan-primary)' }}
                  >
                    <Upload className="w-4 h-4" />
                    <span>Seleccionar archivos</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => folderInputRef.current?.click()}
                    className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl border border-white/15 bg-white/5 text-xs font-medium text-white hover:bg-white/10"
                  >
                    <FolderOpen className="w-4 h-4 text-amber-300" />
                    <span>Seleccionar carpeta</span>
                  </button>
                </div>
              </div>

              {/* Rejected validation errors */}
              {rejected.length > 0 && (
                <div className="rounded-xl border border-rose-500/35 bg-rose-950/25 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-semibold text-rose-300">
                      <XCircle className="w-4 h-4" />
                      <span>Archivos rechazados ({rejected.length})</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRejected([])}
                      className="text-xs text-rose-300 underline"
                    >
                      Limpiar avisos
                    </button>
                  </div>
                  <div className="max-h-32 overflow-y-auto space-y-1 text-xs text-rose-200/90">
                    {rejected.map((r) => (
                      <p key={r.id}>
                        <span className="font-medium text-white">{r.filename}</span> — {r.reason}
                      </p>
                    ))}
                  </div>
                </div>
              )}

              {/* Selected queue list */}
              {items.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-zinc-300">
                    <span className="font-semibold text-white font-mono-tabular">
                      {items.length} de {maxFiles} GIFs seleccionados
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        items.forEach((i) => {
                          URL.revokeObjectURL(i.previewUrl);
                          previewUrlsRef.current.delete(i.previewUrl);
                        });
                        setItems([]);
                      }}
                      className="text-rose-300 hover:text-rose-200 underline"
                    >
                      Vaciar lista
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-64 overflow-y-auto pr-1">
                    {items.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl border border-white/10 bg-black/35 p-2.5 flex items-center gap-3"
                      >
                        <img
                          src={item.previewUrl}
                          alt={item.filename}
                          className="w-14 h-14 rounded-lg object-cover bg-black shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-white truncate">{item.filename}</p>
                          <p className="text-[11px] font-mono-tabular text-zinc-400">
                            {formatBytes(item.sizeBytes)}
                            {item.relativePath.includes('/') ? ` · ${item.relativePath.split('/').slice(0, -1).join('/')}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          aria-label={`Quitar ${item.filename}`}
                          className="min-h-[32px] min-w-[32px] rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-white/5 flex items-center justify-center shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: MUSCLE GROUP CLASSIFICATION */}
          {step === 2 && (
            <div className="space-y-4">
              {/* Auto-classification summary & bulk actions */}
              <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-semibold text-white font-mono-tabular">
                    {autoClassifiedCount} de {items.length} clasificados automáticamente
                  </span>
                  {reviewCount > 0 && (
                    <span className="text-amber-300 font-mono-tabular">· {reviewCount} por revisar</span>
                  )}
                  {unclassifiedCount > 0 && (
                    <span className="text-rose-300 font-mono-tabular">· {unclassifiedCount} sin clasificar</span>
                  )}
                </div>

                {selectedRowIds.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-zinc-300 font-mono-tabular">
                      {selectedRowIds.length} selec.:
                    </span>
                    <select
                      aria-label="Asignar grupo a seleccionados"
                      value={bulkAssignGroup}
                      onChange={(e) => setBulkAssignGroup(e.target.value as GrupoMuscular | '')}
                      className="min-h-[36px] rounded-lg border border-white/15 bg-black/50 px-2.5 text-xs text-white"
                    >
                      <option value="">Asignar grupo a seleccionados...</option>
                      {GRUPO_MUSCULAR_VALUES.map((code) => (
                        <option key={code} value={code}>
                          {MUSCLE_GROUP_META[code].label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!bulkAssignGroup}
                      onClick={handleBulkAssignGroup}
                      className="min-h-[36px] px-3 rounded-lg bg-amber-500 text-zinc-950 text-xs font-semibold disabled:opacity-40"
                    >
                      Aplicar
                    </button>
                    <button
                      type="button"
                      onClick={handleBulkRemove}
                      className="min-h-[36px] px-3 rounded-lg border border-rose-500/30 bg-rose-950/30 text-xs text-rose-300 hover:bg-rose-950/50"
                    >
                      Quitar de la lista
                    </button>
                  </div>
                )}
              </div>

              {/* Editable table */}
              <div className="rounded-xl border border-white/10 overflow-x-auto bg-black/25">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-zinc-400 bg-black/30">
                      <th className="p-3 w-10">
                        <input
                          type="checkbox"
                          aria-label="Seleccionar todos"
                          checked={items.length > 0 && selectedRowIds.length === items.length}
                          onChange={(e) =>
                            setSelectedRowIds(e.target.checked ? items.map((i) => i.id) : [])
                          }
                        />
                      </th>
                      <th className="p-3 w-20">Preview</th>
                      <th className="p-3 min-w-[220px]">Nombre del ejercicio</th>
                      <th className="p-3 min-w-[180px]">Grupo muscular</th>
                      <th className="p-3 min-w-[165px]">Estado de detección</th>
                      <th className="p-3 w-14 text-right">Quitar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {items.map((item) => {
                      const isDup = existingNamesSet.has((item.name || '').trim().toLowerCase());
                      const checked = selectedRowIds.includes(item.id);
                      return (
                        <tr key={item.id} className="hover:bg-white/[0.02]">
                          <td className="p-3 align-middle">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setSelectedRowIds((prev) =>
                                  e.target.checked ? [...prev, item.id] : prev.filter((x) => x !== item.id),
                                )
                              }
                            />
                          </td>
                          <td className="p-3 align-middle">
                            <img
                              src={item.previewUrl}
                              alt={item.name}
                              className="w-14 h-14 rounded-lg object-cover bg-black border border-white/10"
                            />
                          </td>
                          <td className="p-3 align-middle space-y-1.5">
                            <input
                              value={item.name}
                              onChange={(e) =>
                                setItems((prev) =>
                                  prev.map((x) => (x.id === item.id ? { ...x, name: e.target.value } : x)),
                                )
                              }
                              className="w-full min-h-[38px] rounded-lg border border-white/15 bg-black/40 px-2.5 text-sm text-white"
                            />
                            <p className="text-[11px] text-zinc-500 truncate">{item.relativePath}</p>
                            {isDup && (
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-amber-300 pt-0.5">
                                <span>Nombre existente:</span>
                                <select
                                  value={item.conflictStrategy}
                                  onChange={(e) =>
                                    setItems((prev) =>
                                      prev.map((x) =>
                                        x.id === item.id
                                          ? { ...x, conflictStrategy: e.target.value as ConflictStrategy }
                                          : x,
                                      ),
                                    )
                                  }
                                  className="rounded border border-amber-500/35 bg-amber-950/40 px-2 py-0.5 text-[11px] text-amber-200"
                                >
                                  <option value="rename">Renombrar automáticamente</option>
                                  <option value="overwrite">Sobrescribir GIF existente</option>
                                </select>
                              </div>
                            )}
                          </td>
                          <td className="p-3 align-middle">
                            <select
                              value={item.muscleGroup}
                              onChange={(e) => {
                                const val = e.target.value as GrupoMuscular | '';
                                setItems((prev) =>
                                  prev.map((x) =>
                                    x.id === item.id
                                      ? {
                                          ...x,
                                          muscleGroup: val,
                                          detectionStatus: val ? 'detected' : 'unclassified',
                                          detectionReason: val ? 'Clasificado manualmente' : 'Sin clasificar',
                                        }
                                      : x,
                                  ),
                                );
                              }}
                              className={`w-full min-h-[38px] rounded-lg border px-2.5 text-xs text-white ${
                                !item.muscleGroup
                                  ? 'border-rose-500/50 bg-rose-950/30'
                                  : 'border-white/15 bg-black/40'
                              }`}
                            >
                              <option value="">-- Seleccionar grupo --</option>
                              {GRUPO_MUSCULAR_VALUES.map((code) => (
                                <option key={code} value={code}>
                                  {MUSCLE_GROUP_META[code].label} ({code})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-3 align-middle">
                            {item.detectionStatus === 'detected' && (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  <span>Detectado</span>
                                </span>
                                <p className="text-[11px] text-zinc-400">{item.detectionReason}</p>
                              </div>
                            )}
                            {item.detectionStatus === 'review' && (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1.5 text-amber-300 font-medium">
                                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                  <span>Revisar</span>
                                </span>
                                <p className="text-[11px] text-zinc-400">{item.detectionReason}</p>
                              </div>
                            )}
                            {item.detectionStatus === 'unclassified' && (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1.5 text-rose-300 font-medium">
                                  <XCircle className="w-3.5 h-3.5 shrink-0" />
                                  <span>Sin clasificar</span>
                                </span>
                                <p className="text-[11px] text-zinc-400">{item.detectionReason}</p>
                              </div>
                            )}
                          </td>
                          <td className="p-3 align-middle text-right">
                            <button
                              type="button"
                              onClick={() => removeItem(item.id)}
                              aria-label={`Eliminar ${item.name}`}
                              className="min-h-[34px] min-w-[34px] rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-white/5 inline-flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* STEP 3: CONFIRMATION & UPLOAD PROGRESS */}
          {step === 3 && (
            <div className="space-y-5">
              {/* Summary card */}
              <div className="rounded-xl border border-white/10 bg-black/30 p-4 space-y-3">
                <p className="text-sm font-semibold text-white">
                  Vas a subir <span className="font-mono-tabular">{items.length}</span> GIFs:{' '}
                  <span className="text-zinc-300 font-normal">
                    {summaryByGroup.map((g) => `${g.count} en ${g.label}`).join(', ')}.
                  </span>
                </p>

                <div className="flex flex-wrap gap-2">
                  {summaryByGroup.map((g) => (
                    <span
                      key={g.group}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium ${MUSCLE_GROUP_META[g.group]?.badgeStyle || ''}`}
                    >
                      <span>{g.label}</span>
                      <span className="font-mono-tabular font-bold">{g.count}</span>
                    </span>
                  ))}
                </div>

                {!isUploading && !uploadFinished && (
                  <div className="pt-2 border-t border-white/10 grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                    <label className="flex items-center gap-2.5 text-xs text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={markAsGlobal}
                        onChange={(e) => setMarkAsGlobal(e.target.checked)}
                      />
                      <span>Marcar como globales (visibles para todos los gyms)</span>
                    </label>

                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-zinc-400 whitespace-nowrap">Equipamiento base:</span>
                      <input
                        value={defaultEquipment}
                        onChange={(e) => setDefaultEquipment(e.target.value)}
                        className="flex-1 min-h-[36px] rounded-lg border border-white/10 bg-black/40 px-2.5 text-xs text-white"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Overall progress */}
              {(isUploading || uploadFinished) && (
                <div className="rounded-xl border border-white/10 bg-black/30 p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">
                      Progreso global del lote
                    </span>
                    <span className="font-mono-tabular text-zinc-300">
                      {successCount} exitosos · {errorCount} fallidos · {overallProgressPct}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full transition-all duration-200"
                      style={{
                        width: `${overallProgressPct}%`,
                        backgroundColor: errorCount > 0 && !isUploading ? '#F59E0B' : 'var(--titan-primary)',
                      }}
                    />
                  </div>

                  {uploadFinished && errorCount > 0 && !isUploading && (
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
                      <span className="text-rose-300">
                        Algunos GIFs fallaron al subirse y no se registraron en la base de datos.
                      </span>
                      <button
                        type="button"
                        onClick={() => void runBatchUpload(true)}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-lg bg-amber-500 text-zinc-950 font-semibold"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Reintentar fallidos ({errorCount})</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Per-file progress & retry rows */}
              <div className="rounded-xl border border-white/10 divide-y divide-white/10 bg-black/25 max-h-72 overflow-y-auto">
                {items.map((item) => {
                  const meta = item.muscleGroup ? MUSCLE_GROUP_META[item.muscleGroup] : null;
                  return (
                    <div key={item.id} className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <img
                          src={item.previewUrl}
                          alt={item.name}
                          className="w-11 h-11 rounded-lg object-cover bg-black shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-white truncate">{item.name}</span>
                            {meta && (
                              <span className={`px-2 py-0.5 rounded border text-[10px] font-medium ${meta.badgeStyle}`}>
                                {meta.label}
                              </span>
                            )}
                          </div>
                          {(item.uploadStatus === 'reading' || item.uploadStatus === 'uploading') && (
                            <div className="h-1.5 w-full max-w-xs rounded-full bg-white/10 overflow-hidden">
                              <div
                                className="h-full bg-amber-400 transition-all duration-150"
                                style={{ width: `${item.uploadProgress}%` }}
                              />
                            </div>
                          )}
                          {item.uploadError && (
                            <p className="text-rose-300">{item.uploadError}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {item.uploadStatus === 'idle' && <span className="text-zinc-400">Listo</span>}
                        {(item.uploadStatus === 'reading' || item.uploadStatus === 'uploading') && (
                          <span className="inline-flex items-center gap-1.5 text-amber-300 font-mono-tabular">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>{item.uploadProgress}%</span>
                          </span>
                        )}
                        {item.uploadStatus === 'success' && (
                          <span className="inline-flex items-center gap-1 text-emerald-300 font-medium">
                            <CheckCircle2 className="w-4 h-4" />
                            <span>
                              {item.uploadedMode === 'overwritten'
                                ? 'Sobrescrito'
                                : item.uploadedMode === 'renamed'
                                  ? 'Renombrado y guardado'
                                  : 'Subido'}
                            </span>
                          </span>
                        )}
                        {item.uploadStatus === 'error' && (
                          <button
                            type="button"
                            disabled={isUploading}
                            onClick={() => void uploadSingleItem(item)}
                            className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border border-rose-500/40 bg-rose-950/30 text-rose-200 hover:bg-rose-950/50"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Reintentar</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Wizard Footer */}
        <div className="px-5 py-3.5 border-t border-white/10 bg-black/30 flex flex-wrap items-center justify-between gap-3">
          <div>
            {step > 1 && !uploadFinished && (
              <button
                type="button"
                disabled={isUploading}
                onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl border border-white/10 bg-white/5 text-xs font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-40"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Anterior</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            {step === 1 && (
              <button
                type="button"
                disabled={items.length === 0}
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-2 min-h-[42px] px-5 rounded-xl font-semibold text-xs text-zinc-950 disabled:opacity-40"
                style={{ backgroundColor: 'var(--titan-primary)' }}
              >
                <span>Siguiente ({items.length})</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            {step === 2 && (
              <button
                type="button"
                disabled={!canProceedToStep3}
                onClick={() => setStep(3)}
                className="inline-flex items-center gap-2 min-h-[42px] px-5 rounded-xl font-semibold text-xs text-zinc-950 disabled:opacity-40"
                style={{ backgroundColor: 'var(--titan-primary)' }}
              >
                <span>
                  {unclassifiedCount > 0
                    ? `Clasifica ${unclassifiedCount} restante(s)`
                    : `Siguiente (${items.length} listos)`}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            {step === 3 && !uploadFinished && (
              <button
                type="button"
                disabled={isUploading || items.length === 0}
                onClick={() => void runBatchUpload(false)}
                className="inline-flex items-center gap-2 min-h-[42px] px-5 rounded-xl font-semibold text-xs text-zinc-950 disabled:opacity-50"
                style={{ backgroundColor: 'var(--titan-primary)' }}
              >
                {isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4" />}
                <span>{isUploading ? 'Subiendo GIFs...' : `Subir todo (${items.length})`}</span>
              </button>
            )}

            {step === 3 && uploadFinished && (
              <button
                type="button"
                onClick={handleCloseModal}
                className="inline-flex items-center gap-2 min-h-[42px] px-5 rounded-xl font-semibold text-xs text-zinc-950"
                style={{ backgroundColor: 'var(--titan-primary)' }}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Finalizar y actualizar biblioteca</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
