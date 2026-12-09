import React, { useState } from 'react';
import { BookmarkPlus, Check, Palette, Sparkles, Wand2 } from 'lucide-react';
import { useCalendarStore } from '../store/calendarStore';
import {
  cmykToHex,
  CURATED_PALETTES,
  extractPaletteFromLogo,
  getContrastRatio,
  hexToCmyk,
  NICHE_PRESETS,
  normalizeHex,
  resolveEffectiveSurfaceColors,
} from '../lib/colorUtils';
import { TYPOGRAPHY_PRESETS } from '../lib/editorialLayouts';
import { BrandPalette, TypographyPresetId, VisualThemeMode } from '../types/calendar';

export const StepPaletteStyle: React.FC = () => {
  const {
    businessType,
    logo,
    palette,
    setPalette,
    savedPalettes,
    saveCurrentPalette,
    themeMode,
    setThemeMode,
    typography,
    setTypography,
    cinematicYellowLight,
    setCinematicYellowLight,
    applyNichePreset,
    setActiveStep,
  } = useCalendarStore();

  const [paletteMode, setPaletteMode] = useState<'curated' | 'manual' | 'extract'>('curated');
  const [extracting, setExtracting] = useState(false);
  const [extractMsg, setExtractMsg] = useState<string | null>(null);
  const [customThemeName, setCustomThemeName] = useState('');

  const effectiveColors = resolveEffectiveSurfaceColors(palette, themeMode);
  const contrastNum = getContrastRatio(effectiveColors.calendarText, effectiveColors.calendarBg);
  const contrastSunday = getContrastRatio(effectiveColors.accentTextOnCalendar, effectiveColors.calendarBg);

  const handleExtractFromLogo = async () => {
    if (!logo) {
      setExtractMsg('Carga primero un logotipo en el Paso 1 para extraer su paleta.');
      return;
    }
    setExtracting(true);
    setExtractMsg(null);
    try {
      const extracted = await extractPaletteFromLogo(logo.dataUrl);
      setPalette(extracted);
      setExtractMsg('Paleta extraída automáticamente mediante clustering K-Means del logotipo.');
    } catch {
      setExtractMsg('No se pudo extraer la paleta de este archivo.');
    } finally {
      setExtracting(false);
    }
  };

  const updateColorField = (field: keyof BrandPalette, hexValue: string) => {
    setPalette({
      ...palette,
      id: 'custom-manual',
      name: 'Personalizada Manual',
      [field]: normalizeHex(hexValue),
    });
  };

  const colorFields: Array<{ key: 'primary' | 'secondary' | 'accent' | 'surface'; label: string }> = [
    { key: 'primary', label: 'Color Primario (Acentos, Barras y Año)' },
    { key: 'secondary', label: 'Fondo Maestro del Lienzo' },
    { key: 'accent', label: 'Acento Domingos y Feriados' },
    { key: 'surface', label: 'Fondo Cuadrícula (Modo Oscuro)' },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-800/80 pb-5">
        <div>
          <p className="text-xs font-medium tracking-wider text-amber-400 uppercase">
            Paso 3 · Dirección de Arte y Colorimetría CMYK
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold tracking-tight text-white">
            Paleta de Marca, Tipografía y Estilo Visual
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Configura colores sincronizados en HEX / CMYK (FOGRA39), contraste WCAG AA verificado y sistema tipográfico editorial.
          </p>
        </div>

        {/* Contrast Verification Summary */}
        <div className="flex items-center gap-4 rounded-xl border border-zinc-800 bg-[#13161C] px-4 py-2.5 text-xs">
          <div>
            <span className="text-zinc-400">Contraste Días: </span>
            <span className={`font-mono-tabular font-semibold ${contrastNum >= 4.5 ? 'text-emerald-400' : 'text-amber-400'}`}>
              {contrastNum}:1 {contrastNum >= 4.5 ? '(AA OK)' : '(Auto-ajustado)'}
            </span>
          </div>
          <span aria-hidden="true" className="text-zinc-700">|</span>
          <div>
            <span className="text-zinc-400">Contraste Domingos: </span>
            <span className={`font-mono-tabular font-semibold ${contrastSunday >= 4.5 ? 'text-emerald-400' : 'text-amber-400'}`}>
              {contrastSunday}:1
            </span>
          </div>
        </div>
      </div>

      {/* Niche Presets Bar */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-zinc-200">Presets por Tipo de Negocio (Multimarca)</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {NICHE_PRESETS.map((niche) => {
            const isSelected = businessType === niche.id;
            return (
              <button
                key={niche.id}
                type="button"
                onClick={() => applyNichePreset(niche.id)}
                className={`rounded-xl border p-4 text-left transition-colors ${
                  isSelected
                    ? 'border-amber-500 bg-amber-500/10'
                    : 'border-zinc-800 bg-[#13161C] hover:border-amber-500/60'
                }`}
              >
                <p className="text-sm font-semibold text-white">{niche.label}</p>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">{niche.description}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: 3-Mode Palette Selector */}
        <div className="space-y-5 rounded-xl border border-zinc-800 bg-[#13161C] p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <Palette className="h-4 w-4 text-amber-400" />
              Paleta Cromática de Marca
            </h2>

            {/* 3 Modes Segmented Tabs */}
            <div className="flex items-center gap-1 rounded-lg bg-zinc-950 p-1">
              <button
                type="button"
                onClick={() => setPaletteMode('curated')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  paletteMode === 'curated'
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                12 Paletas Curadas
              </button>
              <button
                type="button"
                onClick={() => setPaletteMode('manual')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  paletteMode === 'manual'
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Manual HEX / CMYK
              </button>
              <button
                type="button"
                onClick={() => setPaletteMode('extract')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  paletteMode === 'extract'
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Extraer del Logo
              </button>
            </div>
          </div>

          {paletteMode === 'curated' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {CURATED_PALETTES.map((p) => {
                  const active = palette.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPalette(p)}
                      className={`flex items-center justify-between gap-3 rounded-lg border p-3 text-left transition-colors ${
                        active
                          ? 'border-amber-500 bg-zinc-900'
                          : 'border-zinc-800 bg-zinc-950 hover:border-zinc-700'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-white">{p.name}</p>
                        <p className="font-mono-tabular mt-0.5 text-[11px] text-zinc-400">
                          {p.primary} · {p.accent}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {[p.primary, p.secondary, p.accent, p.surface].map((hex, i) => (
                          <span
                            key={i}
                            className="h-5 w-5 rounded border border-white/15"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>

              {savedPalettes.length > 0 && (
                <div className="border-t border-zinc-800 pt-4">
                  <p className="mb-2 text-xs font-medium text-zinc-400">Tus Temas Guardados</p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {savedPalettes.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPalette(p)}
                        className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs ${
                          palette.id === p.id ? 'border-amber-500 bg-zinc-900' : 'border-zinc-800 bg-zinc-950'
                        }`}
                      >
                        <span className="truncate font-medium text-white">{p.name}</span>
                        <div className="flex gap-1">
                          <span className="h-4 w-4 rounded" style={{ backgroundColor: p.primary }} />
                          <span className="h-4 w-4 rounded" style={{ backgroundColor: p.accent }} />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {paletteMode === 'manual' && (
            <div className="space-y-4">
              {colorFields.map(({ key, label }) => {
                const hexVal = palette[key];
                const cmyk = hexToCmyk(hexVal);
                return (
                  <div
                    key={key}
                    className="rounded-lg border border-zinc-800 bg-zinc-950 p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <input
                          type="color"
                          value={hexVal}
                          onChange={(e) => updateColorField(key, e.target.value)}
                          className="h-8 w-10 cursor-pointer rounded border border-zinc-700 bg-transparent"
                        />
                        <div>
                          <p className="text-xs font-semibold text-white">{label}</p>
                          <p className="font-mono-tabular text-[11px] text-zinc-400">
                            HEX {hexVal} · CMYK ({cmyk.c}%, {cmyk.m}%, {cmyk.y}%, {cmyk.k}%)
                          </p>
                        </div>
                      </div>
                      <input
                        type="text"
                        value={hexVal}
                        onChange={(e) => {
                          if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) {
                            updateColorField(key, e.target.value);
                          }
                        }}
                        className="font-mono-tabular w-24 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-white uppercase"
                      />
                    </div>

                    {/* CMYK Sliders */}
                    <div className="mt-3 grid grid-cols-4 gap-2">
                      {(['c', 'm', 'y', 'k'] as const).map((channel) => (
                        <div key={channel}>
                          <div className="flex justify-between text-[10px] text-zinc-400 uppercase font-mono-tabular">
                            <span>{channel}</span>
                            <span>{cmyk[channel]}%</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={cmyk[channel]}
                            onChange={(e) => {
                              const nextCmyk = { ...cmyk, [channel]: Number(e.target.value) };
                              updateColorField(key, cmykToHex(nextCmyk));
                            }}
                            className="h-1 w-full cursor-pointer accent-amber-500"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {paletteMode === 'extract' && (
            <div className="space-y-4 rounded-lg border border-zinc-800 bg-zinc-950 p-5">
              <p className="text-sm text-zinc-300">
                Analiza los píxeles del logotipo cargado mediante clustering <strong>K-Means</strong> sin alterar ni recolorear el archivo original.
              </p>
              <button
                type="button"
                disabled={extracting}
                onClick={handleExtractFromLogo}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
              >
                <Wand2 className="h-3.5 w-3.5" />
                {extracting ? 'Calculando clusters K-Means...' : 'Extraer Paleta del Logotipo'}
              </button>
              {extractMsg && <p className="text-xs text-emerald-400">{extractMsg}</p>}
            </div>
          )}

          {/* Save Custom Theme */}
          <div className="flex flex-wrap items-center gap-2 border-t border-zinc-800 pt-4">
            <input
              type="text"
              value={customThemeName}
              onChange={(e) => setCustomThemeName(e.target.value)}
              placeholder="Nombre para guardar esta paleta como tema..."
              className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                saveCurrentPalette(customThemeName);
                setCustomThemeName('');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-amber-500/60 whitespace-nowrap shrink-0"
            >
              <BookmarkPlus className="h-3.5 w-3.5 text-amber-400" />
              Guardar Tema
            </button>
          </div>
        </div>

        {/* Right: Visual Theme, Lighting Effect, Typography */}
        <div className="space-y-6 rounded-xl border border-zinc-800 bg-[#13161C] p-6 lg:col-span-5">
          {/* Theme Mode */}
          <div>
            <h2 className="text-sm font-semibold text-white">Tema Editorial del Calendario</h2>
            <div className="mt-3 grid grid-cols-3 gap-2.5">
              {(
                [
                  { id: 'dark', label: 'Oscuro Elegante', desc: 'Lienzo profundo + alto impacto' },
                  { id: 'light', label: 'Claro Editorial', desc: 'Papel marfil limpio' },
                  { id: 'mixed', label: 'Mixto', desc: 'Foto oscura + tabla clara' },
                ] as Array<{ id: VisualThemeMode; label: string; desc: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setThemeMode(opt.id)}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    themeMode === opt.id
                      ? 'border-amber-500 bg-zinc-900'
                      : 'border-zinc-800 bg-zinc-950 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">{opt.label}</span>
                    {themeMode === opt.id && <Check className="h-3.5 w-3.5 text-amber-400" />}
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-400">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Cinematic Yellow Lighting Toggle (OFF by default) */}
          <div className="border-t border-zinc-800/80 pt-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Sparkles className="h-4 w-4 text-amber-400" />
                  Iluminación cinematográfica amarilla
                </h2>
                <p className="mt-1 text-xs text-zinc-400">
                  Aplica un halo lateral cálido dorado y viñeta sutil sin alterar rostros, cuerpos ni colores del logotipo (desactivado por defecto).
                </p>
              </div>
              <label className="relative inline-flex cursor-pointer items-center shrink-0">
                <input
                  type="checkbox"
                  checked={cinematicYellowLight}
                  onChange={(e) => setCinematicYellowLight(e.target.checked)}
                  className="peer sr-only"
                />
                <div className="h-5 w-9 rounded-full bg-zinc-700 peer-checked:bg-amber-500 after:absolute after:top-0.5 after:left-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-all peer-checked:after:translate-x-4" />
              </label>
            </div>
          </div>

          {/* Master Typography Pairing */}
          <div className="border-t border-zinc-800/80 pt-5">
            <h2 className="text-sm font-semibold text-white">Familia Tipográfica Maestra</h2>
            <div className="mt-3 space-y-2.5">
              {(Object.keys(TYPOGRAPHY_PRESETS) as TypographyPresetId[]).map((key) => {
                const preset = TYPOGRAPHY_PRESETS[key];
                const active = typography === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTypography(key)}
                    className={`flex w-full items-center justify-between gap-3 rounded-lg border px-4 py-3 text-left transition-colors ${
                      active
                        ? 'border-amber-500 bg-zinc-900'
                        : 'border-zinc-800 bg-zinc-950 hover:border-zinc-700'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-semibold text-white">{preset.label}</p>
                      <p className="mt-0.5 text-[11px] text-zinc-400">{preset.description}</p>
                    </div>
                    {active && <Check className="h-4 w-4 shrink-0 text-amber-400" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <div className="flex justify-between">
        <button
          type="button"
          onClick={() => setActiveStep('photos')}
          className="rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-medium text-zinc-200 hover:bg-zinc-800"
        >
          ← Volver a 12 Fotos
        </button>
        <button
          type="button"
          onClick={() => setActiveStep('preview')}
          className="rounded-lg bg-zinc-100 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-white"
        >
          Abrir Visor Editorial A4 →
        </button>
      </div>
    </div>
  );
};
