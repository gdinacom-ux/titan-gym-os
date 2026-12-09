import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, RefreshCw, Sparkles, Upload } from 'lucide-react';
import {
  BUSINESS_CATALOG,
  buildPhotoAssetFromDemoItem,
  getBusinessProfile,
  renderDemoGalleryItemDataUrl,
} from '../lib/businessCatalog';
import { SPANISH_MONTHS } from '../lib/calendarEngine';
import { calculateEffectiveDpiAtA4Hero, computeImageDHash } from '../lib/perceptualHash';
import { useCalendarStore } from '../store/calendarStore';
import { NichePresetId, PhotoAsset } from '../types/calendar';

interface BusinessDemoGalleryProps {
  compact?: boolean;
  onAfterApplyPack?: () => void;
}

export const BusinessDemoGallery: React.FC<BusinessDemoGalleryProps> = ({
  compact = false,
  onAfterApplyPack,
}) => {
  const {
    businessType,
    applyNichePreset,
    replaceAllPhotos,
    setActiveStep,
  } = useCalendarStore();

  const profile = getBusinessProfile(businessType);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [customOverrides, setCustomOverrides] = useState<Record<number, PhotoAsset>>({});
  const [replaceTargetIdx, setReplaceTargetIdx] = useState<number | null>(null);
  const [loadingPack, setLoadingPack] = useState(false);
  const [acceptedAndContinue, setAcceptedAndContinue] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Render crisp photographic thumbnails for the 12 items of the selected business
  useEffect(() => {
    let cancelled = false;
    setCustomOverrides({});
    setAcceptedAndContinue(false);

    const buildThumbs = async () => {
      const next: Record<string, string> = {};
      for (const item of profile.demoItems) {
        try {
          const res = await renderDemoGalleryItemDataUrl(item, 360, 420);
          next[item.id] = res.dataUrl;
        } catch {
          next[item.id] = item.realImageUrl;
        }
      }
      if (!cancelled) {
        setThumbs(next);
      }
    };
    buildThumbs();
    return () => {
      cancelled = true;
    };
  }, [profile]);

  const handleSelectBusiness = (id: NichePresetId) => {
    applyNichePreset(id, false);
    setFeedback(null);
  };

  const handleDoubleClickCard = (slotIndex: number) => {
    setReplaceTargetIdx(slotIndex);
    replaceInputRef.current?.click();
  };

  const handleReplaceFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || replaceTargetIdx === null) return;

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error('Error leyendo imagen'));
      reader.readAsDataURL(file);
    });

    const { dHash, width, height } = await computeImageDHash(dataUrl);
    const shortSide = Math.min(width, height);
    const effectiveDpi = calculateEffectiveDpiAtA4Hero(width, height, 1);

    const customAsset: PhotoAsset = {
      id: `custom-slot-${replaceTargetIdx}-${Date.now()}`,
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

    setCustomOverrides((prev) => ({ ...prev, [replaceTargetIdx]: customAsset }));
    setFeedback(`Fotografía de ${SPANISH_MONTHS[replaceTargetIdx]} reemplazada con "${file.name}".`);
    setReplaceTargetIdx(null);
    if (replaceInputRef.current) replaceInputRef.current.value = '';
  };

  const applyAll12ToCalendar = async (goToPhotosStep: boolean) => {
    setLoadingPack(true);
    setFeedback(null);
    try {
      const final12: PhotoAsset[] = [];
      for (let i = 0; i < 12; i++) {
        if (customOverrides[i]) {
          final12.push(customOverrides[i]);
        } else {
          const item = profile.demoItems[i];
          const asset = await buildPhotoAssetFromDemoItem(item);
          final12.push(asset);
        }
      }
      replaceAllPhotos(final12);
      setFeedback(`12 fotografías de "${profile.shortName}" cargadas en los 12 meses.`);
      onAfterApplyPack?.();
      if (goToPhotosStep) {
        setActiveStep('photos');
      }
    } finally {
      setLoadingPack(false);
    }
  };

  return (
    <div className="space-y-4 rounded-xl border border-zinc-800 bg-[#13161C] p-5">
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/*"
        onChange={handleReplaceFileChange}
        className="hidden"
      />

      {/* Header + Primary Action */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-white">
            Galería de Fotografías Demo por Tipo de Negocio
          </h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Visualiza las 12 fotografías del rubro elegido. Haz <strong className="text-zinc-200">doble clic</strong> sobre cualquier foto si deseas reemplazarla por una propia.
          </p>
        </div>

        <button
          type="button"
          disabled={loadingPack}
          onClick={() => applyAll12ToCalendar(false)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-amber-400 whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {loadingPack ? 'Cargando 12 fotografías...' : 'Usar las 12 fotografías'}
        </button>
      </div>

      {/* Popular Business Type Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {BUSINESS_CATALOG.map((biz) => {
          const active = biz.id === businessType;
          return (
            <button
              key={biz.id}
              type="button"
              onClick={() => handleSelectBusiness(biz.id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
              }`}
            >
              {biz.shortName}
            </button>
          );
        })}
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-3.5 py-2 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{feedback}</span>
        </div>
      )}

      {/* 12 Photo Cards (Double-click to replace any individual photo) */}
      <div
        className={`grid gap-3 ${
          compact
            ? 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-6'
            : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6'
        }`}
      >
        {profile.demoItems.map((item, idx) => {
          const override = customOverrides[idx];
          const previewSrc = override ? override.dataUrl : thumbs[item.id] || item.realImageUrl;
          const displayTitle = override ? override.fileName : item.title;

          return (
            <div
              key={item.id}
              onDoubleClick={() => handleDoubleClickCard(idx)}
              title="Doble clic para reemplazar esta fotografía"
              className="group relative flex cursor-pointer flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950 transition-colors hover:border-amber-500/60"
            >
              <div className="relative aspect-[3/4] w-full overflow-hidden bg-zinc-900">
                <img
                  src={previewSrc}
                  alt={displayTitle}
                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                />
                <span className="font-mono-tabular absolute top-1.5 left-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                  {SPANISH_MONTHS[idx].slice(0, 3)}
                </span>
                {override && (
                  <span className="absolute top-1.5 right-1.5 rounded bg-emerald-600/90 px-1.5 py-0.5 text-[10px] font-medium text-white">
                    Propia
                  </span>
                )}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-black/75 py-1 text-[10px] font-medium text-zinc-200 opacity-0 transition-opacity group-hover:opacity-100">
                  <RefreshCw className="h-3 w-3 text-amber-400" />
                  Doble clic: reemplazar
                </div>
              </div>

              <div className="flex items-center justify-between gap-1.5 p-2">
                <p className="truncate text-[11px] font-medium text-zinc-200" title={displayTitle}>
                  {displayTitle}
                </p>
                <button
                  type="button"
                  onClick={() => handleDoubleClickCard(idx)}
                  className="shrink-0 rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-amber-400"
                  title="Reemplazar esta fotografía"
                >
                  <Upload className="h-3 w-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Confirmation Check -> Automatically Applies 12 Photos and Proceeds to Step 2 (12 Fotos) */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-zinc-800 pt-4">
        <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-zinc-200">
          <input
            type="checkbox"
            checked={acceptedAndContinue}
            disabled={loadingPack}
            onChange={async (e) => {
              const checked = e.target.checked;
              setAcceptedAndContinue(checked);
              if (checked) {
                await applyAll12ToCalendar(true);
              }
            }}
            className="h-4 w-4 rounded border-zinc-600 bg-zinc-950 accent-amber-500"
          />
          <span>
            Elegir estas 12 fotografías mostradas y pasar al apartado <strong className="text-amber-400">2. 12 Fotos</strong>
          </span>
        </label>

        <span className="text-[11px] text-zinc-500">
          En el siguiente paso también podrás reemplazar las 12 fotos o continuar directamente.
        </span>
      </div>
    </div>
  );
};
