import React, { useEffect, useRef, useState } from 'react';
import {
  Eye,
  Grid3X3,
  Layers,
  Maximize2,
  Printer,
  RotateCcw,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCalendarStore } from '../store/calendarStore';
import { SPANISH_MONTHS } from '../lib/calendarEngine';
import { EDITORIAL_LAYOUTS, getLayoutById } from '../lib/editorialLayouts';
import { renderCoverToCanvas, renderMonthToCanvas } from '../lib/canvasRenderer';
import { getContrastRatio, resolveEffectiveSurfaceColors } from '../lib/colorUtils';
import { EditorialLayoutId } from '../types/calendar';

export const StepA4Viewer: React.FC = () => {
  const {
    brandName,
    logo,
    palette,
    year,
    country,
    themeMode,
    setThemeMode,
    typography,
    cinematicYellowLight,
    setCinematicYellowLight,
    slots,
    photos,
    selectedPreviewPage,
    setSelectedPreviewPage,
    updateMonthSlot,
    setMonthLayout,
    cover,
    setActiveStep,
  } = useCalendarStore();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [zoomPct, setZoomPct] = useState<number>(65);
  const [showBleed, setShowBleed] = useState<boolean>(true);
  const [showPrepressGuides, setShowPrepressGuides] = useState<boolean>(true);
  const [showGridGuides, setShowGridGuides] = useState<boolean>(false);
  const [rendering, setRendering] = useState<boolean>(false);

  const isCover = selectedPreviewPage === 'cover';
  const activeMonthIdx = typeof selectedPreviewPage === 'number' ? selectedPreviewPage : 0;
  const activeSlot = slots[activeMonthIdx];
  const activePhoto = photos.find((p) => p.id === activeSlot.photoId) ?? null;
  const activeLayout = getLayoutById(activeSlot.layoutId);

  const effectiveColors = resolveEffectiveSurfaceColors(palette, themeMode);
  const numContrast = getContrastRatio(effectiveColors.calendarText, effectiveColors.calendarBg);

  useEffect(() => {
    let cancelled = false;
    const draw = async () => {
      if (!canvasRef.current) return;
      setRendering(true);
      try {
        if (isCover) {
          const heroPhoto = photos.find((p) => p.id === slots[cover.heroPhotoIndex]?.photoId) ?? photos[0] ?? null;
          await renderCoverToCanvas(
            canvasRef.current,
            {
              brandName,
              logo,
              palette,
              year,
              themeMode,
              typography,
              cinematicYellowLight,
              cover,
              heroPhoto,
            },
            {
              dpi: 130,
              includeBleed: showBleed,
              includeCropMarks: showBleed,
              showPrepressGuides,
              showGridGuides,
            },
          );
        } else {
          await renderMonthToCanvas(
            canvasRef.current,
            {
              brandName,
              logo,
              palette,
              year,
              country,
              themeMode,
              typography,
              cinematicYellowLight,
              slot: activeSlot,
              photo: activePhoto,
            },
            {
              dpi: 130,
              includeBleed: showBleed,
              includeCropMarks: showBleed,
              showPrepressGuides,
              showGridGuides,
            },
          );
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    };
    draw();
    return () => {
      cancelled = true;
    };
  }, [
    isCover,
    brandName,
    logo,
    palette,
    year,
    country,
    themeMode,
    typography,
    cinematicYellowLight,
    activeSlot,
    activePhoto,
    cover,
    photos,
    slots,
    showBleed,
    showPrepressGuides,
    showGridGuides,
  ]);

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      {/* Top Workspace Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-[#13161C] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-white">
            {isCover ? 'Portada Oficial' : `${SPANISH_MONTHS[activeMonthIdx]} ${year}`}
          </span>
          <span aria-hidden="true" className="text-zinc-600">·</span>
          <span className="font-mono-tabular text-xs text-zinc-400">
            {showBleed ? '216 × 303 mm (Sangrado 3 mm)' : '210 × 297 mm (Corte A4)'}
          </span>
          <span aria-hidden="true" className="text-zinc-600">·</span>
          <span className="font-mono-tabular text-xs text-emerald-400">
            Contraste {numContrast}:1
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Prepress Guide Toggles */}
          <button
            type="button"
            onClick={() => setShowBleed((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              showBleed
                ? 'border-amber-500/60 bg-amber-500/10 text-amber-300'
                : 'border-zinc-700 bg-zinc-900 text-zinc-400'
            }`}
          >
            <Printer className="h-3.5 w-3.5" />
            Sangrado 3mm
          </button>
          <button
            type="button"
            onClick={() => setShowPrepressGuides((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              showPrepressGuides
                ? 'border-cyan-500/60 bg-cyan-500/10 text-cyan-300'
                : 'border-zinc-700 bg-zinc-900 text-zinc-400'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            Guías Imprenta (5mm)
          </button>
          <button
            type="button"
            onClick={() => setShowGridGuides((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              showGridGuides
                ? 'border-indigo-500/60 bg-indigo-500/10 text-indigo-300'
                : 'border-zinc-700 bg-zinc-900 text-zinc-400'
            }`}
          >
            <Grid3X3 className="h-3.5 w-3.5" />
            Retícula 12 col
          </button>

          {/* Zoom Controls */}
          <div className="flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-950 px-1.5 py-1">
            <button
              type="button"
              onClick={() => setZoomPct((z) => Math.max(40, z - 15))}
              className="p-1 text-zinc-400 hover:text-white"
              title="Alejar"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="font-mono-tabular w-11 text-center text-xs text-zinc-200">{zoomPct}%</span>
            <button
              type="button"
              onClick={() => setZoomPct((z) => Math.min(125, z + 15))}
              className="p-1 text-zinc-400 hover:text-white"
              title="Acercar"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoomPct(65)}
              className="p-1 text-zinc-400 hover:text-white"
              title="Ajustar vista"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 3-Column Studio Viewer */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Month Selector Rail */}
        <div className="space-y-1.5 rounded-xl border border-zinc-800 bg-[#13161C] p-3 lg:col-span-3 xl:col-span-2">
          <p className="px-2 pb-1 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
            Páginas A4 (12 + Portada)
          </p>
          <button
            type="button"
            onClick={() => setSelectedPreviewPage('cover')}
            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
              isCover
                ? 'bg-amber-500 text-zinc-950 font-semibold'
                : 'text-zinc-300 hover:bg-zinc-900'
            }`}
          >
            <span>00 · PORTADA</span>
            <span className="text-[10px] opacity-80">{cover.enabled ? 'Activa' : 'Opcional'}</span>
          </button>

          <div className="max-h-[620px] space-y-1 overflow-y-auto pr-1">
            {slots.map((s) => {
              const active = !isCover && activeMonthIdx === s.monthIndex;
              const layoutSpec = getLayoutById(s.layoutId);
              return (
                <button
                  key={s.monthIndex}
                  type="button"
                  onClick={() => setSelectedPreviewPage(s.monthIndex)}
                  className={`flex w-full flex-col rounded-lg px-2.5 py-2 text-left transition-colors ${
                    active
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-300 hover:bg-zinc-900'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>
                      {String(s.monthIndex + 1).padStart(2, '0')} · {SPANISH_MONTHS[s.monthIndex]}
                    </span>
                    <span className={`text-[10px] ${active ? 'text-zinc-900' : s.photoId ? 'text-emerald-400' : 'text-zinc-500'}`}>
                      {s.photoId ? 'OK' : 'Sin foto'}
                    </span>
                  </div>
                  <span className={`truncate text-[10px] ${active ? 'text-zinc-800' : 'text-zinc-500'}`}>
                    {layoutSpec.title}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Center A4 Canvas Stage */}
        <div className="flex min-h-[680px] flex-col items-center justify-start overflow-auto rounded-xl border border-zinc-800 bg-[#080A0D] p-6 lg:col-span-6 xl:col-span-7">
          <div
            className="relative shadow-[0_24px_70px_rgba(0,0,0,0.75)] transition-transform duration-150"
            style={{
              width: `${Math.round(520 * (zoomPct / 65))}px`,
            }}
          >
            <canvas
              ref={canvasRef}
              className="block h-auto w-full rounded-sm border border-zinc-800 bg-zinc-950"
            />
            {rendering && (
              <div className="absolute top-3 right-3 rounded bg-black/75 px-2.5 py-1 text-[11px] text-zinc-200">
                Renderizando...
              </div>
            )}
          </div>

          {showPrepressGuides && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-[11px] text-zinc-400">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-4 border-t-2 border-dashed border-rose-500" />
                Línea de corte A4 (210 × 297 mm)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-4 border-t-2 border-dashed border-cyan-400" />
                Margen de seguridad (≥ 5 mm)
              </span>
            </div>
          )}
        </div>

        {/* Right Month Composition & Photo Framing Inspector */}
        <div className="space-y-5 rounded-xl border border-zinc-800 bg-[#13161C] p-4 lg:col-span-3">
          <div>
            <h2 className="flex items-center gap-2 text-xs font-semibold tracking-wider text-zinc-300 uppercase">
              <Layers className="h-3.5 w-3.5 text-amber-400" />
              Ajustes de Página
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              {isCover
                ? 'Configuración visual de portada.'
                : `${SPANISH_MONTHS[activeMonthIdx]} utiliza la composición ${activeLayout.title}.`}
            </p>
          </div>

          {!isCover && (
            <>
              <div>
                <label className="block text-xs font-medium text-zinc-300">
                  Composición Editorial del Mes
                </label>
                <select
                  value={activeSlot.layoutId}
                  onChange={(e) =>
                    setMonthLayout(activeMonthIdx, e.target.value as EditorialLayoutId)
                  }
                  className="mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                >
                  {EDITORIAL_LAYOUTS.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.title}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-zinc-500">{activeLayout.subtitle}</p>
              </div>

              <div className="space-y-3 border-t border-zinc-800 pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-zinc-300">Encuadre Fotográfico</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateMonthSlot(activeMonthIdx, {
                        focalX: 50,
                        focalY: 22,
                        zoom: 1,
                        exposure: 0,
                        contrast: 0,
                      })
                    }
                    className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-amber-400"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Restablecer
                  </button>
                </div>

                <div>
                  <div className="flex justify-between text-[11px] text-zinc-400">
                    <span>Posición vertical (protege cabezas)</span>
                    <span className="font-mono-tabular">{activeSlot.focalY}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={activeSlot.focalY}
                    onChange={(e) =>
                      updateMonthSlot(activeMonthIdx, { focalY: Number(e.target.value) })
                    }
                    className="mt-1 h-1.5 w-full cursor-pointer accent-amber-500"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[11px] text-zinc-400">
                    <span>Posición horizontal</span>
                    <span className="font-mono-tabular">{activeSlot.focalX}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={activeSlot.focalX}
                    onChange={(e) =>
                      updateMonthSlot(activeMonthIdx, { focalX: Number(e.target.value) })
                    }
                    className="mt-1 h-1.5 w-full cursor-pointer accent-amber-500"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[11px] text-zinc-400">
                    <span>Zoom de recorte</span>
                    <span className="font-mono-tabular">{activeSlot.zoom.toFixed(2)}×</span>
                  </div>
                  <input
                    type="range"
                    min={100}
                    max={140}
                    value={Math.round(activeSlot.zoom * 100)}
                    onChange={(e) =>
                      updateMonthSlot(activeMonthIdx, { zoom: Number(e.target.value) / 100 })
                    }
                    className="mt-1 h-1.5 w-full cursor-pointer accent-amber-500"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[11px] text-zinc-400">
                    <span>Exposición</span>
                    <span className="font-mono-tabular">
                      {activeSlot.exposure > 0 ? `+${activeSlot.exposure}` : activeSlot.exposure}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-15}
                    max={15}
                    value={activeSlot.exposure}
                    onChange={(e) =>
                      updateMonthSlot(activeMonthIdx, { exposure: Number(e.target.value) })
                    }
                    className="mt-1 h-1.5 w-full cursor-pointer accent-amber-500"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[11px] text-zinc-400">
                    <span>Contraste</span>
                    <span className="font-mono-tabular">
                      {activeSlot.contrast > 0 ? `+${activeSlot.contrast}` : activeSlot.contrast}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-15}
                    max={15}
                    value={activeSlot.contrast}
                    onChange={(e) =>
                      updateMonthSlot(activeMonthIdx, { contrast: Number(e.target.value) })
                    }
                    className="mt-1 h-1.5 w-full cursor-pointer accent-amber-500"
                  />
                </div>
              </div>

              <div className="border-t border-zinc-800 pt-4">
                <label className="block text-xs font-medium text-zinc-300">
                  Frase pie de página (zona segura)
                </label>
                <input
                  type="text"
                  value={activeSlot.motto ?? ''}
                  onChange={(e) => updateMonthSlot(activeMonthIdx, { motto: e.target.value })}
                  placeholder="Ej. Entrena Hoy, Vive Mejor"
                  className="mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </>
          )}

          {/* Quick Style Toggles */}
          <div className="space-y-3 border-t border-zinc-800 pt-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                Iluminación amarilla
              </span>
              <input
                type="checkbox"
                checked={cinematicYellowLight}
                onChange={(e) => setCinematicYellowLight(e.target.checked)}
                className="h-4 w-4 accent-amber-500"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-zinc-950 p-1">
              {(['dark', 'light', 'mixed'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setThemeMode(m)}
                  className={`flex-1 rounded py-1 text-[11px] font-medium capitalize transition-colors ${
                    themeMode === m ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {m === 'dark' ? 'Oscuro' : m === 'light' ? 'Claro' : 'Mixto'}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveStep('export')}
            className="w-full rounded-lg bg-amber-500 py-2.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-amber-400"
          >
            Ir a Exportación y QA →
          </button>
        </div>
      </div>
    </div>
  );
};
