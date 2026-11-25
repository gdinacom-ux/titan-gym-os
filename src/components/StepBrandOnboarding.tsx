import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  FolderOpen,
  ImagePlus,
  Layers,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCalendarStore } from '../store/calendarStore';
import {
  buildExportFileName,
  COUNTRY_OPTIONS,
  getCountryHolidaysList,
  SPANISH_MONTHS,
  SUPPORTED_YEARS,
} from '../lib/calendarEngine';
import {
  BUSINESS_CATALOG,
  buildBusiness12DemoPack,
  getBusinessProfile,
  getSampleLogoForBusiness,
} from '../lib/businessCatalog';
import { getBulletFitLogoAsset } from '../lib/bulletFitPreset';
import { BusinessDemoGallery } from './BusinessDemoGallery';
import { BrandLogo, NichePresetId, RegionalCountryCode } from '../types/calendar';

export const StepBrandOnboarding: React.FC = () => {
  const {
    businessType,
    brandName,
    setBrandName,
    logo,
    setLogo,
    year,
    setYear,
    country,
    setCountry,
    cover,
    updateCover,
    replaceAllPhotos,
    applyNichePreset,
    savedProjects,
    saveCurrentProject,
    loadProjectConfig,
    deleteSavedProject,
    setActiveStep,
  } = useCalendarStore();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const currentBusiness = getBusinessProfile(businessType);

  const handleSelectBusinessType = (id: NichePresetId) => {
    applyNichePreset(id, false);
    const biz = getBusinessProfile(id);
    setStatusMessage(`Rubro "${biz.name}" seleccionado. Paleta y galería demo actualizadas.`);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isSvg = file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || 600;
        const h = img.naturalHeight || 600;
        const dpiAtPrint = isSvg ? 600 : Math.round(w / (34 / 25.4));
        const nextLogo: BrandLogo = {
          dataUrl,
          fileName: file.name,
          mimeType: file.type || (isSvg ? 'image/svg+xml' : 'image/png'),
          width: w,
          height: h,
          aspectRatio: w / Math.max(1, h),
          isSvg,
          dpiAtPrintWidth: dpiAtPrint,
        };
        setLogo(nextLogo);
        setStatusMessage(`Logotipo "${file.name}" cargado preservando proporciones y colores originales.`);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleLoadBusinessFullDemo = async () => {
    setLoadingDemo(true);
    try {
      applyNichePreset(businessType, true);
      const effectiveName =
        brandName === 'Mi Marca' || !brandName.trim() ? currentBusiness.sampleBrandName : brandName;
      if (brandName === 'Mi Marca' || !brandName.trim()) {
        setBrandName(effectiveName);
      }
      if (!logo) {
        setLogo(getSampleLogoForBusiness(businessType, effectiveName));
      }
      const pack = await buildBusiness12DemoPack(businessType);
      replaceAllPhotos(pack);
      setStatusMessage(
        `Configuración completa para "${currentBusiness.shortName}" + 12 fotografías demo cargadas.`,
      );
    } finally {
      setLoadingDemo(false);
    }
  };

  const handleLoadBulletFitPreset = async () => {
    setLoadingDemo(true);
    try {
      setBrandName('THE BULLET FIT');
      setLogo(getBulletFitLogoAsset());
      applyNichePreset('fitness', false);
      updateCover({
        title: 'THE BULLET FIT',
        subtitle: 'Disciplina · Fuerza · Resultados — Edición Oficial',
      });
      const pack = await buildBusiness12DemoPack('fitness');
      replaceAllPhotos(pack);
      setStatusMessage('Preset THE BULLET FIT + 12 fotografías fitness cargadas.');
    } finally {
      setLoadingDemo(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-800/80 pb-5">
        <div>
          <p className="text-xs font-medium tracking-wider text-amber-400 uppercase">
            Paso 1 · Estudio Multimarca
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold tracking-tight text-white">
            Tipo de Negocio, Marca y Calendario
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Adapta el calendario a cualquier industria. Carga tu logotipo oficial o prueba con un pack demo del rubro elegido.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={loadingDemo}
            onClick={handleLoadBulletFitPreset}
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-amber-500/60 hover:text-white whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Layers className="h-3.5 w-3.5 text-amber-400" />
            Ejemplo THE BULLET FIT
          </button>
          <button
            type="button"
            disabled={loadingDemo}
            onClick={handleLoadBusinessFullDemo}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-amber-400 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {loadingDemo ? 'Cargando Pack...' : `Cargar Demo ${currentBusiness.shortName}`}
          </button>
        </div>
      </div>

      {/* Popular Business Type Picker */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Briefcase className="h-4 w-4 text-amber-400" />
          <h2 className="text-sm font-semibold text-white">
            Selecciona el Tipo de Negocio / Industria
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {BUSINESS_CATALOG.map((biz) => {
            const active = biz.id === businessType;
            return (
              <button
                key={biz.id}
                type="button"
                onClick={() => handleSelectBusinessType(biz.id)}
                className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-colors ${
                  active
                    ? 'border-amber-500 bg-amber-500/10'
                    : 'border-zinc-800 bg-[#13161C] hover:border-zinc-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">{biz.shortName}</span>
                    <span
                      className="h-3 w-3 rounded-full border border-white/20 shrink-0"
                      style={{ backgroundColor: biz.accentHex }}
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">
                    {biz.description}
                  </p>
                </div>
                <span className="mt-2.5 text-[10px] font-medium text-amber-400">
                  {active ? 'Seleccionado · 12 fotos demo disponibles' : 'Ver galería demo →'}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {statusMessage && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-200">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{statusMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setActiveStep('photos')}
            className="text-xs font-semibold text-emerald-300 underline-offset-4 hover:underline whitespace-nowrap shrink-0"
          >
            Ir a 12 Fotografías →
          </button>
        </div>
      )}

      {/* Main 2-Column Brand Configuration */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Brand Name + Logo */}
        <div className="space-y-6 rounded-xl border border-zinc-800 bg-[#13161C] p-6 lg:col-span-7">
          <div>
            <label htmlFor="brandNameInput" className="block text-sm font-medium text-zinc-200">
              Nombre de la Marca o Empresa
            </label>
            <input
              id="brandNameInput"
              type="text"
              value={brandName}
              onChange={(e) => {
                setBrandName(e.target.value);
                if (!cover.enabled) {
                  updateCover({ title: e.target.value.toUpperCase() });
                }
              }}
              placeholder={`Ej. ${currentBusiness.sampleBrandName}`}
              className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
            />
            <p className="font-mono-tabular mt-2 text-xs text-zinc-400">
              Nomenclatura de archivos:{' '}
              <span className="text-amber-400">
                {buildExportFileName(brandName, year, 'month-pdf', 0)}
              </span>
            </p>
          </div>

          <div className="border-t border-zinc-800/80 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-medium text-zinc-200">Logotipo Oficial (PNG / SVG)</h2>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Se integra respetando proporción exacta, diseño y colores originales (≥ 300 DPI).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setLogo(getSampleLogoForBusiness(businessType, brandName))
                  }
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-300 hover:border-amber-500/60 whitespace-nowrap"
                >
                  Generar Emblema Base
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/svg+xml,image/webp"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-zinc-500 whitespace-nowrap shrink-0"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Subir Logotipo
                </button>
              </div>
            </div>

            {logo ? (
              <div className="mt-4 flex flex-col gap-4 rounded-lg border border-zinc-800 bg-zinc-950 p-4 sm:flex-row sm:items-center">
                <div className="flex h-24 w-28 shrink-0 items-center justify-center rounded-md border border-zinc-800 bg-[repeating-conic-gradient(#1a1d24_0%_25%,#12141a_0%_50%)] bg-[length:16px_16px] p-2">
                  <img
                    src={logo.dataUrl}
                    alt={logo.fileName}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-white">{logo.fileName}</p>
                    <button
                      type="button"
                      onClick={() => setLogo(null)}
                      className="text-xs text-zinc-400 hover:text-rose-400"
                      title="Quitar logotipo"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400 font-mono-tabular">
                    <span>
                      {logo.width} × {logo.height} px
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Ratio {logo.aspectRatio.toFixed(2)}:1</span>
                    <span aria-hidden="true">·</span>
                    <span className={logo.dpiAtPrintWidth >= 300 ? 'text-emerald-400' : 'text-amber-400'}>
                      {logo.isSvg ? 'Vectorial ∞ DPI' : `${logo.dpiAtPrintWidth} DPI impreso`}
                    </span>
                  </div>
                  {!logo.isSvg && logo.dpiAtPrintWidth < 300 && (
                    <p className="flex items-center gap-1.5 text-xs text-amber-400">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      Resolución inferior a 300 DPI al tamaño de impresión (34 mm). Se recomienda PNG ≥ 450 px o SVG.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 flex w-full flex-col items-center justify-center rounded-lg border border-dashed border-zinc-700 bg-zinc-950/60 py-8 text-center transition-colors hover:border-amber-500/60"
              >
                <ImagePlus className="h-7 w-7 text-zinc-500" />
                <span className="mt-2 text-sm font-medium text-zinc-300">
                  Haz clic para cargar el logotipo PNG transparente o SVG de tu cliente
                </span>
                <span className="mt-1 text-xs text-zinc-500">
                  También puedes generar un emblema temporal o usar el ejemplo THE BULLET FIT
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Right: Year + Country + Cover Config */}
        <div className="space-y-6 rounded-xl border border-zinc-800 bg-[#13161C] p-6 lg:col-span-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="yearSelect" className="block text-sm font-medium text-zinc-200">
                Año del Calendario
              </label>
              <select
                id="yearSelect"
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="font-mono-tabular mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
              >
                {SUPPORTED_YEARS.map((y) => (
                  <option key={y} value={y}>
                    {y} {y === 2027 ? '(Por defecto)' : [2028, 2032, 2036, 2040].includes(y) ? '(Bisiesto)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="countrySelect" className="block text-sm font-medium text-zinc-200">
                Feriados Regionales
              </label>
              <select
                id="countrySelect"
                value={country}
                onChange={(e) => setCountry(e.target.value as RegionalCountryCode)}
                className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
              >
                {COUNTRY_OPTIONS.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {country !== 'NONE' && (
            <div className="rounded-lg border border-teal-500/30 bg-teal-950/20 p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-teal-300">
                  {COUNTRY_OPTIONS.find((c) => c.code === country)?.label} ·{' '}
                  {getCountryHolidaysList(year, country).length} feriados ({year})
                </span>
                <span className="text-[11px] text-zinc-400">
                  {country === 'EC'
                    ? 'Incluye traslados automáticos (Art. 65 CT / LOSEP)'
                    : 'Marcados en color diferenciado en cada mes'}
                </span>
              </div>
              <div className="mt-2.5 grid max-h-28 grid-cols-1 gap-x-4 gap-y-1 overflow-y-auto pr-1 text-[11px] sm:grid-cols-2">
                {getCountryHolidaysList(year, country).map((h) => (
                  <div key={`${h.monthIndex}-${h.day}`} className="flex items-center gap-1.5 truncate">
                    <span className="font-mono-tabular font-semibold text-teal-400 shrink-0">
                      {String(h.day).padStart(2, '0')} {SPANISH_MONTHS[h.monthIndex].slice(0, 3)}
                    </span>
                    <span className="truncate text-zinc-300">{h.name}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="border-t border-zinc-800/80 pt-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-medium text-zinc-200">Portada Especial ({year})</h2>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Pieza adicional A4 para encuadernación o dossier comercial.
                </p>
              </div>
              <label className="relative inline-flex cursor-pointer items-center">
                <input
                  type="checkbox"
                  checked={cover.enabled}
                  onChange={(e) => updateCover({ enabled: e.target.checked })}
                  className="peer sr-only"
                />
                <div className="h-5 w-9 rounded-full bg-zinc-700 peer-checked:bg-amber-500 after:absolute after:top-0.5 after:left-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-all peer-checked:after:translate-x-4" />
              </label>
            </div>

            {cover.enabled && (
              <div className="mt-4 space-y-3">
                <input
                  type="text"
                  value={cover.title}
                  onChange={(e) => updateCover({ title: e.target.value })}
                  placeholder="Título de portada"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={cover.subtitle}
                  onChange={(e) => updateCover({ subtitle: e.target.value })}
                  placeholder="Subtítulo editorial"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
                <label className="flex items-center gap-2 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={cover.includeBackAndSpine}
                    onChange={(e) => updateCover({ includeBackAndSpine: e.target.checked })}
                    className="rounded border-zinc-600 bg-zinc-950 text-amber-500 focus:ring-0"
                  />
                  Incluir contraportada y lomo ({cover.spineMm} mm) para impresión comercial
                </label>
              </div>
            )}
          </div>

          <div className="border-t border-zinc-800/80 pt-5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-zinc-200">Historial de Proyectos</span>
              <button
                type="button"
                onClick={saveCurrentProject}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-amber-500/60"
              >
                <Save className="h-3.5 w-3.5 text-amber-400" />
                Guardar actual
              </button>
            </div>

            {savedProjects.length === 0 ? (
              <p className="mt-2 text-xs text-zinc-500">
                Guarda configuraciones por cliente (marca, paleta y año) para reutilizarlas después.
              </p>
            ) : (
              <div className="mt-3 max-h-36 space-y-2 overflow-y-auto pr-1">
                {savedProjects.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => loadProjectConfig(p.id)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs text-zinc-200 hover:text-amber-400"
                    >
                      <FolderOpen className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                      <span className="truncate font-medium">{p.name}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSavedProject(p.id)}
                      className="text-zinc-500 hover:text-rose-400"
                      title="Eliminar proyecto guardado"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Industry Demo Gallery Preview Right in Step 1 */}
      <BusinessDemoGallery compact />

      {/* Bottom Step Progression */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setActiveStep('photos')}
          className="rounded-lg bg-zinc-100 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-white"
        >
          Continuar a Banco de 12 Fotos →
        </button>
      </div>
    </div>
  );
};
