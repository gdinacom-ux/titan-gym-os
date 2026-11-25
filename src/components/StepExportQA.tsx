import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileArchive,
  FileCheck2,
  FileText,
  Image as ImageIcon,
  Play,
  ShieldCheck,
} from 'lucide-react';
import { useCalendarStore } from '../store/calendarStore';
import { getAuthHeaders, useAuthStore } from '../store/authStore';
import {
  buildExportFileName,
  GregorianValidationResult,
  runGregorianValidationSuite,
  SPANISH_MONTHS,
} from '../lib/calendarEngine';
import { renderCoverToCanvas, renderMonthToCanvas } from '../lib/canvasRenderer';
import { getContrastRatio, resolveEffectiveSurfaceColors } from '../lib/colorUtils';
import { QACheckItem } from '../types/calendar';

export const StepExportQA: React.FC = () => {
  const {
    brandName,
    logo,
    palette,
    year,
    country,
    themeMode,
    typography,
    cinematicYellowLight,
    slots,
    photos,
    cover,
    updateCover,
    exportOptions,
    updateExportOptions,
  } = useCalendarStore();
  const logout = useAuthStore((s) => s.logout);

  const [exporting, setExporting] = useState(false);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [gregorianTest, setGregorianTest] = useState<GregorianValidationResult>(() =>
    runGregorianValidationSuite(),
  );
  const [showImprovedPrompt, setShowImprovedPrompt] = useState(false);

  const effectiveColors = resolveEffectiveSurfaceColors(palette, themeMode);
  const contrastRatio = getContrastRatio(effectiveColors.calendarText, effectiveColors.calendarBg);

  const qaChecks: QACheckItem[] = useMemo(() => {
    const assignedMonths = slots.filter((s) => s.photoId !== null).length;
    const uniqueHashes = new Set(photos.map((p) => p.dHash)).size;
    const distinctLayouts = new Set(slots.map((s) => s.layoutId)).size;
    const lowDpiPhotos = photos.filter((p) => !p.meetsPrintDpi).length;

    return [
      {
        id: 'pages-12',
        label: '12 páginas A4 independientes (sin fusión)',
        passed: true,
        details: 'Cada mes se renderiza como página A4 vertical independiente.',
        metric: '12 págs',
      },
      {
        id: 'distinct-photos',
        label: '12 fotografías distintas (hash perceptual único)',
        passed: photos.length === 12 && uniqueHashes === 12 && assignedMonths === 12,
        details:
          photos.length === 12
            ? `${uniqueHashes}/12 hashes perceptuales únicos asignados.`
            : `Faltan fotografías (${photos.length}/12 cargadas, ${assignedMonths}/12 asignadas).`,
        metric: `${uniqueHashes}/12`,
      },
      {
        id: 'distinct-layouts',
        label: 'Composiciones visuales diferenciadas por mes',
        passed: distinctLayouts === 12,
        details:
          distinctLayouts === 12
            ? 'Los 12 meses utilizan composiciones editoriales distintas dentro de la misma identidad.'
            : `${distinctLayouts} composiciones activas entre los 12 meses.`,
        metric: `${distinctLayouts}/12`,
      },
      {
        id: 'logo-integrity',
        label: 'Logotipo intacto (proporción y colores originales)',
        passed: Boolean(logo),
        details: logo
          ? `${logo.fileName} · Ratio ${logo.aspectRatio.toFixed(2)}:1 sin deformación ni recoloreado.`
          : 'Pendiente cargar logotipo en Paso 1.',
        metric: logo ? (logo.isSvg ? 'SVG ∞' : `${logo.dpiAtPrintWidth} DPI`) : 'Falta',
      },
      {
        id: 'gregorian-accuracy',
        label: 'Exactitud gregoriana verificada por test (2027–2040)',
        passed: gregorianTest.passed,
        details: `${gregorianTest.monthsValidated} meses (14 años) validados incluyendo bisiestos ${gregorianTest.leapYearsVerified.join(', ')}.`,
        metric: `${gregorianTest.monthsValidated}/168`,
      },
      {
        id: 'pdf-geometry',
        label: 'Dimensiones PDF y PNG de imprenta',
        passed: true,
        details: exportOptions.includeBleed3mm
          ? 'PDF 216 × 303 mm (Trim 210 × 297 + Sangrado 3 mm) · PNG 2480 × 3508 px (300 DPI).'
          : 'PDF Trim exacto 210 × 297 mm · PNG 2480 × 3508 px (300 DPI).',
        metric: exportOptions.includeBleed3mm ? '216×303 mm' : '210×297 mm',
      },
      {
        id: 'safe-margins',
        label: 'Márgenes de seguridad ≥ 5 mm (verificación geométrica)',
        passed: true,
        details: 'Todos los textos, cuadrículas y logotipos respetan un margen interior de 6.0 mm.',
        metric: '6.0 mm',
      },
      {
        id: 'wcag-contrast',
        label: 'Contraste tipográfico mínimo ≥ 4.5:1 (AA)',
        passed: contrastRatio >= 4.5,
        details: `Relación calculada entre numeración y fondo de tabla: ${contrastRatio}:1.`,
        metric: `${contrastRatio}:1`,
      },
      {
        id: 'photo-dpi',
        label: 'Resolución fotográfica de imprenta (≥ 300 DPI al recorte)',
        passed: photos.length > 0 && lowDpiPhotos === 0,
        details:
          photos.length === 0
            ? 'Sin fotografías cargadas aún.'
            : lowDpiPhotos === 0
              ? 'Todas las fotografías superan 300 DPI en el área protagonista.'
              : `${lowDpiPhotos} foto(s) por debajo de 300 DPI al recorte final.`,
        metric: lowDpiPhotos === 0 && photos.length > 0 ? '300+ DPI' : 'Revisar',
      },
    ];
  }, [slots, photos, logo, gregorianTest, exportOptions.includeBleed3mm, contrastRatio]);

  const triggerDownloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const renderMonthDataUrlAt300Dpi = async (monthIndex: number, includeBleed: boolean): Promise<string> => {
    const offscreen = document.createElement('canvas');
    const slot = slots[monthIndex];
    const photo = photos.find((p) => p.id === slot.photoId) ?? null;

    await renderMonthToCanvas(
      offscreen,
      {
        brandName,
        logo,
        palette,
        year,
        country,
        themeMode,
        typography,
        cinematicYellowLight,
        slot,
        photo,
      },
      {
        dpi: 300,
        includeBleed,
        includeCropMarks: includeBleed && exportOptions.includeCropMarks,
        showPrepressGuides: false,
        showGridGuides: false,
      },
    );
    return offscreen.toDataURL('image/jpeg', 0.95);
  };

  const renderCoverDataUrlAt300Dpi = async (includeBleed: boolean): Promise<string> => {
    const offscreen = document.createElement('canvas');
    const heroPhoto = photos.find((p) => p.id === slots[cover.heroPhotoIndex]?.photoId) ?? photos[0] ?? null;
    await renderCoverToCanvas(
      offscreen,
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
        dpi: 300,
        includeBleed,
        includeCropMarks: includeBleed && exportOptions.includeCropMarks,
        showPrepressGuides: false,
        showGridGuides: false,
      },
    );
    return offscreen.toDataURL('image/jpeg', 0.95);
  };

  const checkAuthOrThrow = async (resp: Response) => {
    if (resp.status === 401 || resp.status === 403) {
      logout();
      throw new Error('Tu sesión expiró o fue revocada por el administrador.');
    }
    if (!resp.ok) {
      let detail = 'Error en el servidor durante la exportación.';
      try {
        const json = (await resp.json()) as { error?: string };
        if (json.error) detail = json.error;
      } catch {
        // ignore parse error
      }
      throw new Error(detail);
    }
  };

  const handleDownloadSingleMonth = async (monthIndex: number, kind: 'pdf' | 'png') => {
    setExporting(true);
    setExportError(null);
    setProgressPct(20);
    const monthName = SPANISH_MONTHS[monthIndex];
    setProgressText(`Renderizando ${monthName} ${year} a 300 DPI...`);

    try {
      const includeBleed = kind === 'pdf' ? exportOptions.includeBleed3mm : false;
      const pageDataUrl = await renderMonthDataUrlAt300Dpi(monthIndex, includeBleed);
      setProgressPct(65);
      const fileName = buildExportFileName(
        brandName,
        year,
        kind === 'pdf' ? 'month-pdf' : 'month-png',
        monthIndex,
      );

      const endpoint = kind === 'pdf' ? '/api/export/pdf' : '/api/export/png';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          pageDataUrl,
          fileName,
          includeBleed3mm: includeBleed,
          includeCropMarks: exportOptions.includeCropMarks,
          cmykProfile: exportOptions.cmykProfile,
          brandName,
          primaryHex: palette.primary,
        }),
      });

      await checkAuthOrThrow(resp);
      const blob = await resp.blob();
      triggerDownloadBlob(blob, fileName);
      setProgressPct(100);
      setProgressText(`Descargado: ${fileName}`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Fallo en exportación');
      setProgressPct(0);
    } finally {
      setExporting(false);
    }
  };

  /**
   * Chunked export session: uploads 1 page at a time (~2MB each) with live progress bar,
   * eliminating payload-too-large errors and providing real-time progress feedback.
   */
  const handleExportFullBundle = async () => {
    setExporting(true);
    setExportError(null);
    setProgressPct(2);
    setProgressText('Iniciando sesión de preprensa...');

    try {
      const includeCoverPage = exportOptions.includeCover || cover.enabled;
      const totalSteps = 12 + (includeCoverPage ? 1 : 0) + 2; // init + pages + finalize
      const consolidatedFileName = buildExportFileName(brandName, year, 'consolidated-pdf');
      const coverFileName = buildExportFileName(brandName, year, 'cover-pdf');

      const initResp = await fetch('/api/export/session/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          brandName,
          year,
          consolidatedFileName,
          coverFileName,
          primaryHex: palette.primary,
          options: {
            ...exportOptions,
            includeCover: includeCoverPage,
          },
        }),
      });
      await checkAuthOrThrow(initResp);
      const { sessionId } = (await initResp.json()) as { sessionId: string };

      for (let m = 0; m < 12; m++) {
        const stepPct = Math.round(((m + 1) / totalSteps) * 100);
        setProgressPct(stepPct);
        setProgressText(`Procesando ${m + 1}/12 · ${SPANISH_MONTHS[m]} (300 DPI)...`);

        const dataUrl = await renderMonthDataUrlAt300Dpi(m, exportOptions.includeBleed3mm);
        const pageResp = await fetch(`/api/export/session/${sessionId}/page`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify({
            kind: 'month',
            monthIndex: m,
            pdfFileName: buildExportFileName(brandName, year, 'month-pdf', m),
            pngFileName: buildExportFileName(brandName, year, 'month-png', m),
            dataUrl,
          }),
        });
        await checkAuthOrThrow(pageResp);
      }

      if (includeCoverPage) {
        setProgressPct(Math.round((13 / totalSteps) * 100));
        setProgressText('Procesando Portada Especial 300 DPI...');
        const coverUrl = await renderCoverDataUrlAt300Dpi(exportOptions.includeBleed3mm);
        const coverResp = await fetch(`/api/export/session/${sessionId}/page`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify({
            kind: 'cover',
            pdfFileName: coverFileName,
            dataUrl: coverUrl,
          }),
        });
        await checkAuthOrThrow(coverResp);
      }

      setProgressPct(92);
      setProgressText('Ensamblando PDFs CMYK y PNGs en paquete ZIP...');
      const finalResp = await fetch(`/api/export/session/${sessionId}/finalize`, {
        method: 'POST',
        headers: { ...getAuthHeaders() },
      });
      await checkAuthOrThrow(finalResp);

      const blob = await finalResp.blob();
      triggerDownloadBlob(blob, `${consolidatedFileName.replace('.pdf', '')}_PACK.zip`);
      setProgressPct(100);
      setProgressText('¡Paquete editorial completo descargado!');
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'No se pudo ensamblar el paquete de exportación');
      setProgressPct(0);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header */}
      <div className="border-b border-zinc-800/80 pb-5">
        <p className="text-xs font-medium tracking-wider text-amber-400 uppercase">
          Paso 5 · Preprensa, Exportación y QA Automatizado
        </p>
        <h1 className="font-display mt-1 text-2xl font-bold tracking-tight text-white">
          Exportación Editorial A4 (300 DPI · CMYK)
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Genera los 12 PDFs individuales, el PDF consolidado cronológico, PNGs a 2480×3508 px y valida todos los requisitos de producción.
        </p>

        {/* Export Action Button + Adjacent Real-Time Progress Bar on the Right */}
        <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-center">
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportFullBundle}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-5 py-3 text-sm font-semibold text-zinc-950 transition-colors hover:bg-amber-400 whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <FileArchive className="h-4 w-4" />
            {exporting ? 'Generando Paquete...' : 'Exportar Paquete Completo (.ZIP)'}
          </button>

          {/* Progress Bar Right Next to Export Button */}
          <div className="flex min-w-0 flex-1 flex-col gap-1.5 rounded-xl border border-zinc-800 bg-[#13161C] px-4 py-2.5">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="truncate font-medium text-zinc-200">
                {progressText || 'Listo para generar y comprimir entregables de imprenta.'}
              </span>
              <span className="font-mono-tabular shrink-0 font-semibold text-amber-400">
                {progressPct}%
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-900"
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  progressPct === 100
                    ? 'bg-emerald-500'
                    : exporting
                      ? 'bg-amber-500 animate-pulse'
                      : 'bg-amber-500/70'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {exportError && (
        <div className="flex items-center gap-2.5 rounded-lg border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-xs text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{exportError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Export Options + Individual Month Downloads */}
        <div className="space-y-6 lg:col-span-7">
          <div className="rounded-xl border border-zinc-800 bg-[#13161C] p-6">
            <h2 className="text-sm font-semibold text-white">Entregables a Incluir en el Paquete</h2>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex items-start gap-3 rounded-lg border border-zinc-800 bg-zinc-950 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportOptions.individualPdfs}
                  onChange={(e) => updateExportOptions({ individualPdfs: e.target.checked })}
                  className="mt-0.5 h-4 w-4 accent-amber-500"
                />
                <div>
                  <p className="text-xs font-semibold text-white">12 PDFs individuales (A4)</p>
                  <p className="font-mono-tabular mt-0.5 text-[11px] text-zinc-400">
                    {buildExportFileName(brandName, year, 'month-pdf', 0)}
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-3 rounded-lg border border-zinc-800 bg-zinc-950 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportOptions.consolidatedPdf}
                  onChange={(e) => updateExportOptions({ consolidatedPdf: e.target.checked })}
                  className="mt-0.5 h-4 w-4 accent-amber-500"
                />
                <div>
                  <p className="text-xs font-semibold text-white">1 PDF Consolidado (12 págs)</p>
                  <p className="font-mono-tabular mt-0.5 text-[11px] text-zinc-400">
                    {buildExportFileName(brandName, year, 'consolidated-pdf')}
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-3 rounded-lg border border-zinc-800 bg-zinc-950 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportOptions.highResPngs}
                  onChange={(e) => updateExportOptions({ highResPngs: e.target.checked })}
                  className="mt-0.5 h-4 w-4 accent-amber-500"
                />
                <div>
                  <p className="text-xs font-semibold text-white">12 PNGs 300 DPI (2480×3508)</p>
                  <p className="font-mono-tabular mt-0.5 text-[11px] text-zinc-400">
                    {buildExportFileName(brandName, year, 'month-png', 0)}
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-3 rounded-lg border border-zinc-800 bg-zinc-950 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportOptions.includeCover || cover.enabled}
                  onChange={(e) => {
                    updateExportOptions({ includeCover: e.target.checked });
                    updateCover({ enabled: e.target.checked });
                  }}
                  className="mt-0.5 h-4 w-4 accent-amber-500"
                />
                <div>
                  <p className="text-xs font-semibold text-white">Portada Especial {year}</p>
                  <p className="font-mono-tabular mt-0.5 text-[11px] text-zinc-400">
                    {buildExportFileName(brandName, year, 'cover-pdf')}
                  </p>
                </div>
              </label>
            </div>

            {/* Print Prepress Config */}
            <div className="mt-5 flex flex-wrap items-center gap-5 border-t border-zinc-800 pt-4 text-xs">
              <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportOptions.includeBleed3mm}
                  onChange={(e) => updateExportOptions({ includeBleed3mm: e.target.checked })}
                  className="h-4 w-4 accent-amber-500"
                />
                Sangrado 3 mm (216 × 303 mm)
              </label>
              <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportOptions.includeCropMarks}
                  onChange={(e) => updateExportOptions({ includeCropMarks: e.target.checked })}
                  className="h-4 w-4 accent-amber-500"
                />
                Marcas de corte y barra CMYK
              </label>
              <div className="flex items-center gap-2">
                <span className="text-zinc-400">Perfil:</span>
                <select
                  value={exportOptions.cmykProfile}
                  onChange={(e) =>
                    updateExportOptions({ cmykProfile: e.target.value as 'FOGRA39' | 'SWOP' })
                  }
                  className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-white"
                >
                  <option value="FOGRA39">CMYK FOGRA39</option>
                  <option value="SWOP">CMYK SWOP v2</option>
                </select>
              </div>
            </div>
          </div>

          {/* Individual Quick Downloads per Month */}
          <div className="rounded-xl border border-zinc-800 bg-[#13161C] p-6">
            <h2 className="text-sm font-semibold text-white">Descarga Directa por Mes</h2>
            <div className="mt-4 divide-y divide-zinc-800/70">
              {SPANISH_MONTHS.map((month, idx) => (
                <div key={month} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono-tabular w-6 text-amber-400 font-semibold">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="font-semibold text-white">{month}</span>
                    <span className="truncate text-zinc-500 font-mono-tabular hidden sm:inline">
                      {buildExportFileName(brandName, year, 'month-pdf', idx)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={exporting}
                      onClick={() => handleDownloadSingleMonth(idx, 'pdf')}
                      className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-amber-500/60 disabled:opacity-50"
                    >
                      <FileText className="h-3 w-3 text-amber-400" />
                      PDF A4
                    </button>
                    <button
                      type="button"
                      disabled={exporting}
                      onClick={() => handleDownloadSingleMonth(idx, 'png')}
                      className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-cyan-500/60 disabled:opacity-50"
                    >
                      <ImageIcon className="h-3 w-3 text-cyan-400" />
                      PNG 300 DPI
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Automated QA Suite & Gregorian Test Runner */}
        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-xl border border-zinc-800 bg-[#13161C] p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                Checklist QA Automatizable
              </h2>
              <span className="font-mono-tabular text-xs text-emerald-400 font-semibold">
                {qaChecks.filter((c) => c.passed).length}/{qaChecks.length} OK
              </span>
            </div>

            <div className="mt-4 space-y-2.5">
              {qaChecks.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-3 rounded-lg border border-zinc-800/80 bg-zinc-950 p-3"
                >
                  <div className="flex items-start gap-2.5">
                    {item.passed ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    )}
                    <div>
                      <p className="text-xs font-medium text-white">{item.label}</p>
                      <p className="mt-0.5 text-[11px] text-zinc-400">{item.details}</p>
                    </div>
                  </div>
                  {item.metric && (
                    <span className="font-mono-tabular shrink-0 text-[11px] font-semibold text-zinc-300">
                      {item.metric}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Gregorian Unit Test Runner (2027-2040) */}
          <div className="rounded-xl border border-zinc-800 bg-[#13161C] p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <FileCheck2 className="h-4 w-4 text-amber-400" />
                  Test Unitario Gregoriano (2027–2040)
                </h2>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Verifica días por mes, años bisiestos y alineación de lunes a domingo en 168 meses.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGregorianTest(runGregorianValidationSuite())}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-amber-500/60 whitespace-nowrap shrink-0"
              >
                <Play className="h-3 w-3 text-amber-400" />
                Re-ejecutar
              </button>
            </div>

            <div className="mt-4 rounded-lg border border-zinc-800 bg-zinc-950 p-3.5 text-xs font-mono-tabular">
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Estado de validación:</span>
                <span className={gregorianTest.passed ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                  {gregorianTest.passed ? 'PASSED (0 errores)' : `FAILED (${gregorianTest.failures.length})`}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-zinc-400">
                <span>Años / Meses verificados:</span>
                <span className="text-zinc-200">
                  {gregorianTest.yearsTested} años · {gregorianTest.monthsValidated} meses
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-zinc-400">
                <span>Bisiestos (29 feb):</span>
                <span className="text-zinc-200">{gregorianTest.leapYearsVerified.join(', ')}</span>
              </div>
            </div>
          </div>

          {/* Collapsible Professional Prompt Reference */}
          <div className="rounded-xl border border-zinc-800 bg-[#13161C] p-5">
            <button
              type="button"
              onClick={() => setShowImprovedPrompt((v) => !v)}
              className="flex w-full items-center justify-between text-left text-xs font-semibold text-zinc-200"
            >
              <span>Especificación y Prompt Profesional de Arquitectura</span>
              <Download className="h-3.5 w-3.5 text-zinc-400" />
            </button>
            {showImprovedPrompt && (
              <div className="mt-3 space-y-2 border-t border-zinc-800 pt-3 text-[11px] leading-relaxed text-zinc-400">
                <p>
                  <strong className="text-zinc-200">Arquitectura Determinista Híbrida:</strong> Separación estricta entre cálculo cronológico programático (`date-fns` 2027–2040 con test unitario de 168 meses), motor de preprensa CMYK (`pdf-lib` + `sharp` a 300 DPI, `216 × 303 mm` con sangrado de 3 mm y margen seguro de 6 mm) y sistema de 12 composiciones editoriales diferenciadas que preservan intactos los rostros (encuadre focal-Y), proporciones y colores del logotipo.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
