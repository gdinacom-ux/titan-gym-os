import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  GripVertical,
  Images,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCalendarStore } from '../store/calendarStore';
import { SPANISH_MONTHS } from '../lib/calendarEngine';
import {
  calculateEffectiveDpiAtA4Hero,
  computeImageDHash,
  hammingDistanceHex,
} from '../lib/perceptualHash';
import { buildBusiness12DemoPack, getBusinessProfile } from '../lib/businessCatalog';
import { BusinessDemoGallery } from './BusinessDemoGallery';
import { PhotoAsset } from '../types/calendar';

export const StepPhotosManager: React.FC = () => {
  const {
    businessType,
    photos,
    addPhotos,
    removePhoto,
    clearPhotos,
    replaceAllPhotos,
    slots,
    assignPhotoToMonth,
    swapMonthAssignments,
    updateMonthSlot,
    setActiveStep,
  } = useCalendarStore();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceAllInputRef = useRef<HTMLInputElement>(null);
  const replaceSingleInputRef = useRef<HTMLInputElement>(null);

  const [dragSourceMonth, setDragSourceMonth] = useState<number | null>(null);
  const [replaceSingleMonth, setReplaceSingleMonth] = useState<number | null>(null);
  const [uploadAlert, setUploadAlert] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [showDemoDrawer, setShowDemoDrawer] = useState<boolean>(photos.length === 0);

  const currentBusiness = getBusinessProfile(businessType);

  const parseFileToPhotoAsset = async (file: File, index: number): Promise<PhotoAsset> => {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error('Error leyendo archivo'));
      reader.readAsDataURL(file);
    });

    const { dHash, width, height } = await computeImageDHash(dataUrl);
    const shortSide = Math.min(width, height);
    const effectiveDpi = calculateEffectiveDpiAtA4Hero(width, height, 1);

    return {
      id: `photo-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
      fileName: file.name,
      dataUrl,
      width,
      height,
      shortSide,
      dHash,
      duplicateOfId: null,
      effectiveDpiAtCrop: effectiveDpi,
      meetsMinResolution: shortSide >= 2000,
      meetsPrintDpi: effectiveDpi >= 300,
    };
  };

  const handleFilesSelected = async (fileList: FileList | null, replaceMode = false) => {
    if (!fileList || fileList.length === 0) return;
    setProcessing(true);
    setUploadAlert(null);

    const parsed: PhotoAsset[] = [];
    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      if (!file.type.startsWith('image/')) continue;
      parsed.push(await parseFileToPhotoAsset(file, i));
    }

    if (replaceMode) {
      // Replace current demo/existing photos cleanly with user's uploaded batch (deduplicating via dHash)
      const uniqueBatch: PhotoAsset[] = [];
      let skipped = 0;
      for (const item of parsed) {
        if (uniqueBatch.length >= 12) break;
        if (uniqueBatch.some((p) => hammingDistanceHex(p.dHash, item.dHash) <= 4)) {
          skipped++;
        } else {
          uniqueBatch.push(item);
        }
      }
      replaceAllPhotos(uniqueBatch);
      setUploadAlert(
        `Se reemplazó la selección con ${uniqueBatch.length} fotografías propias${
          skipped > 0 ? ` (${skipped} duplicadas omitidas)` : ''
        }.`,
      );
    } else {
      const { added, duplicatesSkipped } = addPhotos(parsed);
      if (duplicatesSkipped > 0) {
        setUploadAlert(
          `Se agregaron ${added} fotografías únicas. Se rechazaron ${duplicatesSkipped} duplicadas detectadas por hash perceptual (dHash).`,
        );
      } else if (added > 0) {
        setUploadAlert(`${added} fotografías cargadas y asignadas automáticamente.`);
      }
    }

    setProcessing(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (replaceAllInputRef.current) replaceAllInputRef.current.value = '';
  };

  const handleReplaceSingleMonthFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || replaceSingleMonth === null) return;
    setProcessing(true);
    setUploadAlert(null);

    try {
      const asset = await parseFileToPhotoAsset(file, replaceSingleMonth);
      const currentSlotPhotoId = slots[replaceSingleMonth]?.photoId;

      const otherPhotos = photos.filter((p) => p.id !== currentSlotPhotoId);
      const isDuplicate = otherPhotos.some((p) => hammingDistanceHex(p.dHash, asset.dHash) <= 4);
      if (isDuplicate) {
        setUploadAlert(
          `La foto "${file.name}" es visualmente idéntica a otra ya asignada en otro mes (bloqueada por dHash).`,
        );
        return;
      }

      const nextList = [...otherPhotos, asset];
      useCalendarStore.setState({ photos: nextList });
      assignPhotoToMonth(replaceSingleMonth, asset.id);
      setUploadAlert(
        `Fotografía de ${SPANISH_MONTHS[replaceSingleMonth]} reemplazada con "${file.name}".`,
      );
    } finally {
      setProcessing(false);
      setReplaceSingleMonth(null);
      if (replaceSingleInputRef.current) replaceSingleInputRef.current.value = '';
    }
  };

  const handleLoadDemoPhotos = async () => {
    setProcessing(true);
    try {
      const pack = await buildBusiness12DemoPack(businessType);
      replaceAllPhotos(pack);
      setUploadAlert(
        `12 fotografías únicas para "${currentBusiness.shortName}" cargadas en todos los meses.`,
      );
    } finally {
      setProcessing(false);
    }
  };

  const assignedCount = slots.filter((s) => s.photoId !== null).length;
  const uniqueHashesCount = new Set(photos.map((p) => p.dHash)).size;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <input
        ref={replaceAllInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => handleFilesSelected(e.target.files, true)}
        className="hidden"
      />
      <input
        ref={replaceSingleInputRef}
        type="file"
        accept="image/*"
        onChange={handleReplaceSingleMonthFile}
        className="hidden"
      />

      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-800/80 pb-5">
        <div>
          <p className="text-xs font-medium tracking-wider text-amber-400 uppercase">
            Paso 2 · Curaduría y Validación Perceptual
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold tracking-tight text-white">
            Banco de 12 Fotografías Protagonistas
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Haz <strong className="text-zinc-200">doble clic</strong> sobre cualquier mes para reemplazar su foto, reemplaza las 12 a la vez o continúa con las fotografías seleccionadas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowDemoDrawer((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              showDemoDrawer
                ? 'border-amber-500/60 bg-amber-500/10 text-amber-300'
                : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-zinc-500'
            }`}
          >
            <Images className="h-3.5 w-3.5" />
            {showDemoDrawer ? 'Ocultar Galería Demo' : 'Galería Demo'}
          </button>

          <button
            type="button"
            disabled={processing}
            onClick={handleLoadDemoPhotos}
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:border-amber-500/60 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-400" />
            Usar 12 de {currentBusiness.shortName}
          </button>

          <button
            type="button"
            disabled={processing}
            onClick={() => replaceAllInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-amber-500/50 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reemplazar las 12 fotos
          </button>

          {photos.length > 0 && (
            <button
              type="button"
              onClick={clearPhotos}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-400 hover:text-rose-400 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Limpiar
            </button>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => handleFilesSelected(e.target.files, false)}
            className="hidden"
          />
          {photos.length < 12 && (
            <button
              type="button"
              disabled={processing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {processing ? 'Analizando...' : `Subir Fotos (${photos.length}/12)`}
            </button>
          )}
        </div>
      </div>

      {/* Expandable Demo Gallery */}
      {showDemoDrawer && <BusinessDemoGallery />}

      {/* Validation Status Summary */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-800 bg-[#13161C] px-5 py-3.5 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-zinc-300 font-mono-tabular">
          <span className={assignedCount === 12 ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
            {assignedCount}/12 meses asignados
          </span>
          <span aria-hidden="true" className="text-zinc-600">·</span>
          <span>
            Hashes únicos: {uniqueHashesCount}/{photos.length}
          </span>
          <span aria-hidden="true" className="text-zinc-600">·</span>
          <span>Requisito lado corto: ≥ 2000 px</span>
        </div>
        <span className="text-zinc-400">
          Doble clic en cualquier mes para cambiar su foto · Arrastra para reordenar meses
        </span>
      </div>

      {uploadAlert && (
        <div className="flex items-center gap-2.5 rounded-lg border border-amber-500/30 bg-amber-950/30 px-4 py-3 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>{uploadAlert}</span>
        </div>
      )}

      {/* Dropzone when < 12 photos */}
      {photos.length < 12 && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files?.length > 0) {
              handleFilesSelected(e.dataTransfer.files, false);
            }
          }}
          onClick={() => fileInputRef.current?.click()}
          className="cursor-pointer rounded-xl border border-dashed border-zinc-700 bg-zinc-950/60 px-6 py-7 text-center transition-colors hover:border-amber-500/60"
        >
          <Upload className="mx-auto h-6 w-6 text-zinc-500" />
          <p className="mt-2 text-sm font-medium text-zinc-200">
            Arrastra aquí tus fotografías o haz clic para seleccionarlas ({12 - photos.length} restantes)
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            JPG, PNG o WebP de alta resolución. O usa las 12 fotos demo del negocio.
          </p>
        </div>
      )}

      {/* 12 Monthly Assignment Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {slots.map((slot) => {
          const photo = photos.find((p) => p.id === slot.photoId) ?? null;
          const monthName = SPANISH_MONTHS[slot.monthIndex];

          return (
            <div
              key={slot.monthIndex}
              draggable={Boolean(photo)}
              onDragStart={() => setDragSourceMonth(slot.monthIndex)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (dragSourceMonth !== null && dragSourceMonth !== slot.monthIndex) {
                  swapMonthAssignments(dragSourceMonth, slot.monthIndex);
                }
                setDragSourceMonth(null);
              }}
              onDoubleClick={() => {
                setReplaceSingleMonth(slot.monthIndex);
                replaceSingleInputRef.current?.click();
              }}
              title="Doble clic para reemplazar esta fotografía"
              className={`group flex flex-col overflow-hidden rounded-xl border bg-[#13161C] transition-colors ${
                dragSourceMonth === slot.monthIndex
                  ? 'border-amber-500 opacity-70'
                  : 'border-zinc-800 hover:border-amber-500/50'
              }`}
            >
              {/* Card Header */}
              <div className="flex items-center justify-between border-b border-zinc-800/80 px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <GripVertical className="h-3.5 w-3.5 cursor-grab text-zinc-600" />
                  <span className="font-mono-tabular text-xs font-semibold text-amber-400">
                    {String(slot.monthIndex + 1).padStart(2, '0')}
                  </span>
                  <span className="text-xs font-bold tracking-wide text-white">{monthName}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setReplaceSingleMonth(slot.monthIndex);
                      replaceSingleInputRef.current?.click();
                    }}
                    className="text-zinc-500 hover:text-amber-400"
                    title="Reemplazar foto de este mes"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                  {photo && (
                    <button
                      type="button"
                      onClick={() => removePhoto(photo.id)}
                      className="text-zinc-500 hover:text-rose-400"
                      title="Quitar fotografía"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Photo Thumbnail */}
              <div className="relative aspect-[4/3] w-full cursor-pointer bg-zinc-950">
                {photo ? (
                  <>
                    <img
                      src={photo.dataUrl}
                      alt={`${monthName} - ${photo.fileName}`}
                      className="h-full w-full object-cover"
                      style={{ objectPosition: `${slot.focalX}% ${slot.focalY}%` }}
                    />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-black/70 py-1 text-center text-[10px] font-medium text-zinc-200 opacity-0 transition-opacity group-hover:opacity-100">
                      Doble clic para reemplazar
                    </div>
                  </>
                ) : (
                  <div className="flex h-full flex-col items-center justify-center p-4 text-center">
                    <ArrowLeftRight className="h-5 w-5 text-zinc-700" />
                    <span className="mt-1.5 text-xs text-zinc-500">
                      Vacío · Doble clic para subir foto
                    </span>
                  </div>
                )}
              </div>

              {/* Controls & Metrics */}
              {photo ? (
                <div className="space-y-2.5 p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-zinc-300">{photo.fileName}</span>
                    {photo.meetsMinResolution && photo.meetsPrintDpi ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400 shrink-0">
                        <CheckCircle2 className="h-3 w-3" />
                        300+ DPI
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-amber-400 shrink-0" title="Resolución inferior a 300 DPI al recorte final">
                        <AlertTriangle className="h-3 w-3" />
                        {photo.effectiveDpiAtCrop} DPI
                      </span>
                    )}
                  </div>

                  <div className="font-mono-tabular flex items-center justify-between text-[11px] text-zinc-500">
                    <span>
                      {photo.width}×{photo.height} px
                    </span>
                    <span>dHash: {photo.dHash.slice(0, 8)}</span>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] text-zinc-400">
                      <span>Encuadre vertical (protege rostro)</span>
                      <span className="font-mono-tabular">{slot.focalY}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={slot.focalY}
                      onChange={(e) =>
                        updateMonthSlot(slot.monthIndex, { focalY: Number(e.target.value) })
                      }
                      className="mt-1 h-1.5 w-full cursor-pointer accent-amber-500"
                    />
                  </div>
                </div>
              ) : (
                <div className="p-3.5 text-[11px] text-zinc-500">
                  Pendiente de asignación para {monthName}.
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom Next — Always allows user to continue with current/demo photos */}
      <div className="flex justify-between">
        <button
          type="button"
          onClick={() => setActiveStep('brand')}
          className="rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-medium text-zinc-200 hover:bg-zinc-800"
        >
          ← Volver a Marca
        </button>
        <button
          type="button"
          onClick={() => setActiveStep('style')}
          className="rounded-lg bg-zinc-100 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-white"
        >
          Continuar a Paleta y Estilo →
        </button>
      </div>
    </div>
  );
};
