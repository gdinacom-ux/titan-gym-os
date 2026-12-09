import {
  BrandLogo,
  BrandPalette,
  CoverConfig,
  MonthSlotConfig,
  PhotoAsset,
  RegionalCountryCode,
  TypographyPresetId,
  VisualThemeMode,
} from '../types/calendar';
import { generateMonthGrid, SPANISH_MONTHS, SPANISH_WEEKDAYS } from './calendarEngine';
import { getAccessibleTextColor, resolveEffectiveSurfaceColors } from './colorUtils';
import { getLayoutById, TYPOGRAPHY_PRESETS } from './editorialLayouts';

export const A4_TRIM_MM = { width: 210, height: 297 };
export const BLEED_MM = 3;
export const SAFE_MARGIN_MM = 6; // >= 5mm hard rule

export interface RenderOptions {
  dpi: number; // e.g., 120 for fast UI preview, 300 for exact 2480x3508 / 2551x3579 export
  includeBleed: boolean;
  includeCropMarks: boolean;
  showPrepressGuides?: boolean;
  showGridGuides?: boolean;
}

export interface RenderPayload {
  brandName: string;
  logo: BrandLogo | null;
  palette: BrandPalette;
  year: number;
  country: RegionalCountryCode;
  themeMode: VisualThemeMode;
  typography: TypographyPresetId;
  cinematicYellowLight: boolean;
  slot: MonthSlotConfig;
  photo: PhotoAsset | null;
}

export interface CoverRenderPayload {
  brandName: string;
  logo: BrandLogo | null;
  palette: BrandPalette;
  year: number;
  themeMode: VisualThemeMode;
  typography: TypographyPresetId;
  cinematicYellowLight: boolean;
  cover: CoverConfig;
  heroPhoto: PhotoAsset | null;
}

const imageCache = new Map<string, HTMLImageElement>();

export async function loadImageCached(dataUrl: string): Promise<HTMLImageElement> {
  const existing = imageCache.get(dataUrl);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return existing;
  }
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('No se pudo cargar la imagen'));
    el.src = dataUrl;
  });
  imageCache.set(dataUrl, img);
  return img;
}

function mmToPx(mm: number, dpi: number): number {
  return (mm / 25.4) * dpi;
}

/**
 * Draws an image into a target box using object-cover geometry with focal point protection
 * (focalY defaults to 22% so faces/heads are preserved) and zero aspect distortion.
 */
function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  focalX: number,
  focalY: number,
  zoom: number,
  filterCss: string,
) {
  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;
  if (!imgW || !imgH) return;

  const boxRatio = boxW / boxH;
  const imgRatio = imgW / imgH;

  let drawW: number;
  let drawH: number;
  if (imgRatio > boxRatio) {
    drawH = boxH * zoom;
    drawW = drawH * imgRatio;
  } else {
    drawW = boxW * zoom;
    drawH = drawW / imgRatio;
  }

  const extraW = Math.max(0, drawW - boxW);
  const extraH = Math.max(0, drawH - boxH);

  const dx = boxX - extraW * (focalX / 100);
  const dy = boxY - extraH * (focalY / 100);

  ctx.save();
  if (filterCss) {
    ctx.filter = filterCss;
  }
  ctx.drawImage(img, dx, dy, drawW, drawH);
  ctx.restore();
}

function applyPhotoMaskPath(
  ctx: CanvasRenderingContext2D,
  maskStyle: string,
  x: number,
  y: number,
  w: number,
  h: number,
  mm: (v: number) => number,
) {
  ctx.beginPath();
  if (maskStyle === 'diagonal-bottom') {
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - mm(12));
    ctx.lineTo(x, y + h + mm(2));
    ctx.closePath();
  } else if (maskStyle === 'chamfer-cut') {
    const cut = mm(12);
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - cut);
    ctx.lineTo(x + w - cut, y + h);
    ctx.lineTo(x + cut, y + h);
    ctx.lineTo(x, y + h - cut);
    ctx.closePath();
  } else if (maskStyle === 'horizon-step') {
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - mm(8));
    ctx.lineTo(x + w * 0.62, y + h - mm(8));
    ctx.lineTo(x + w * 0.57, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
  } else if (maskStyle === 'arch-frame') {
    const r = mm(16);
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  } else {
    ctx.rect(x, y, w, h);
  }
}

function drawPrepressAndCropMarks(
  ctx: CanvasRenderingContext2D,
  totalW: number,
  totalH: number,
  bleedPx: number,
  trimW: number,
  trimH: number,
  safePx: number,
  options: RenderOptions,
) {
  if (options.includeBleed && options.includeCropMarks && bleedPx > 0) {
    const markLen = bleedPx * 0.78;
    const offset = bleedPx * 0.15;
    ctx.save();
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = Math.max(1, bleedPx * 0.04);

    const corners = [
      [bleedPx, bleedPx, -1, -1],
      [bleedPx + trimW, bleedPx, 1, -1],
      [bleedPx, bleedPx + trimH, -1, 1],
      [bleedPx + trimW, bleedPx + trimH, 1, 1],
    ];
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * offset, cy);
      ctx.lineTo(cx + sx * (offset + markLen), cy);
      ctx.moveTo(cx, cy + sy * offset);
      ctx.lineTo(cx, cy + sy * (offset + markLen));
      ctx.stroke();
    }
    ctx.restore();
  }

  if (options.showPrepressGuides) {
    ctx.save();
    // Trim line
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(bleedPx, bleedPx, trimW, trimH);

    // Safe margin 5-6mm line
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    ctx.strokeRect(bleedPx + safePx, bleedPx + safePx, trimW - safePx * 2, trimH - safePx * 2);
    ctx.restore();
  }

  if (options.showGridGuides) {
    ctx.save();
    const innerLeft = bleedPx + safePx;
    const innerW = trimW - safePx * 2;
    const colW = innerW / 12;
    ctx.strokeStyle = 'rgba(129, 140, 248, 0.28)';
    ctx.lineWidth = 1;
    for (let c = 0; c <= 12; c++) {
      const gx = innerLeft + c * colW;
      ctx.beginPath();
      ctx.moveTo(gx, bleedPx + safePx);
      ctx.lineTo(gx, bleedPx + trimH - safePx);
      ctx.stroke();
    }
    ctx.restore();
  }
}

export async function renderMonthToCanvas(
  canvas: HTMLCanvasElement,
  payload: RenderPayload,
  options: RenderOptions,
): Promise<void> {
  const { dpi, includeBleed } = options;
  const mm = (val: number) => mmToPx(val, dpi);

  const bleedMm = includeBleed ? BLEED_MM : 0;
  const bleedPx = Math.round(mm(bleedMm));
  const trimW = Math.round(mm(A4_TRIM_MM.width));
  const trimH = Math.round(mm(A4_TRIM_MM.height));

  // Guarantee exact 2480x3508 at 300 DPI trim, or 2551x3579 with 3mm bleed
  const totalW = dpi === 300 && !includeBleed ? 2480 : dpi === 300 && includeBleed ? 2551 : trimW + bleedPx * 2;
  const totalH = dpi === 300 && !includeBleed ? 3508 : dpi === 300 && includeBleed ? 3579 : trimH + bleedPx * 2;

  canvas.width = totalW;
  canvas.height = totalH;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const safePx = mm(SAFE_MARGIN_MM);
  const trimLeft = bleedPx;
  const trimTop = bleedPx;
  const safeLeft = trimLeft + safePx;
  const safeRight = trimLeft + trimW - safePx;
  const safeTop = trimTop + safePx;
  const safeBottom = trimTop + trimH - safePx;
  const safeW = safeRight - safeLeft;

  const layout = getLayoutById(payload.slot.layoutId);
  const colors = resolveEffectiveSurfaceColors(payload.palette, payload.themeMode);
  const typo = TYPOGRAPHY_PRESETS[payload.typography];
  const gridData = generateMonthGrid(payload.year, payload.slot.monthIndex, payload.country);

  // 1. Canvas Background (fills entire bleed area)
  ctx.fillStyle = colors.canvasBg;
  ctx.fillRect(0, 0, totalW, totalH);

  // 2. Calculate Photo Zone (55%..60% of trim height) & Banner / Calendar zones
  const photoZoneH = trimH * (layout.photoZonePct / 100);
  let photoX = 0;
  let photoY = 0;
  let photoW = totalW;
  let photoH = trimTop + photoZoneH;

  if (layout.maskStyle === 'split-inset' || layout.maskStyle === 'arch-frame' || layout.maskStyle === 'double-border' || layout.maskStyle === 'gala-frame') {
    photoX = safeLeft;
    photoY = safeTop;
    photoW = safeW;
    photoH = photoZoneH - safePx - mm(4);
  } else if (layout.maskStyle === 'pillar-right') {
    photoX = safeLeft + safeW * 0.19;
    photoY = safeTop;
    photoW = safeW * 0.81;
    photoH = photoZoneH - safePx - mm(3);
  } else if (layout.maskStyle === 'asymmetric-right') {
    photoX = safeLeft + safeW * 0.28;
    photoY = safeTop;
    photoW = safeW * 0.72;
    photoH = photoZoneH - safePx - mm(3);
  } else if (layout.maskStyle === 'swiss-clean') {
    photoX = safeLeft;
    photoY = safeTop;
    photoW = safeW;
    photoH = photoZoneH - safePx - mm(6);
  }

  // 3. Draw Hero Photograph with artistic mask & non-destructive tone polish
  ctx.save();
  applyPhotoMaskPath(ctx, layout.maskStyle, photoX, photoY, photoW, photoH, mm);
  ctx.clip();

  if (payload.photo) {
    const photoImg = await loadImageCached(payload.photo.dataUrl);
    const baseBrightness = 100 + payload.slot.exposure;
    const treatmentContrast =
      layout.photoTreatment === 'high-contrast'
        ? 108
        : layout.photoTreatment === 'dramatic-vignette'
          ? 110
          : 103;
    const finalContrast = treatmentContrast + payload.slot.contrast;
    const saturate = layout.photoTreatment === 'warm-rim' ? 104 : 100;
    const filterCss = `brightness(${baseBrightness}%) contrast(${finalContrast}%) saturate(${saturate}%)`;

    drawCoverImage(
      ctx,
      photoImg,
      photoX,
      photoY,
      photoW,
      photoH,
      payload.slot.focalX,
      payload.slot.focalY,
      payload.slot.zoom,
      filterCss,
    );
  } else {
    const emptyGrad = ctx.createLinearGradient(photoX, photoY, photoX + photoW, photoY + photoH);
    emptyGrad.addColorStop(0, '#181B22');
    emptyGrad.addColorStop(1, '#0D0F14');
    ctx.fillStyle = emptyGrad;
    ctx.fillRect(photoX, photoY, photoW, photoH);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.font = `600 ${Math.round(mm(5.5))}px ${typo.bodyFont}`;
    ctx.textAlign = 'center';
    ctx.fillText(
      `Sin fotografía asignada para ${gridData.monthName}`,
      photoX + photoW / 2,
      photoY + photoH / 2,
    );
  }

  // Subtle editorial edge vignette
  if (layout.photoTreatment === 'dramatic-vignette' || layout.photoTreatment === 'high-contrast') {
    const vig = ctx.createRadialGradient(
      photoX + photoW * 0.5,
      photoY + photoH * 0.42,
      photoW * 0.25,
      photoX + photoW * 0.5,
      photoY + photoH * 0.5,
      photoW * 0.85,
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = vig;
    ctx.fillRect(photoX, photoY, photoW, photoH);
  }

  // Bottom transition scrim so photo blends into lower editorial band cleanly
  if (layout.maskStyle === 'fade-horizon') {
    const fade = ctx.createLinearGradient(0, photoY + photoH * 0.6, 0, photoY + photoH);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(1, colors.canvasBg);
    ctx.fillStyle = fade;
    ctx.fillRect(photoX, photoY + photoH * 0.6, photoW, photoH * 0.42);
  }

  // Optional "Iluminación cinematográfica amarilla" (OFF by default)
  if (payload.cinematicYellowLight) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const rimLeft = ctx.createRadialGradient(
      photoX,
      photoY + photoH * 0.25,
      0,
      photoX,
      photoY + photoH * 0.25,
      photoW * 0.65,
    );
    rimLeft.addColorStop(0, 'rgba(242, 194, 0, 0.34)');
    rimLeft.addColorStop(0.55, 'rgba(245, 158, 11, 0.10)');
    rimLeft.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = rimLeft;
    ctx.fillRect(photoX, photoY, photoW, photoH);

    const rimRight = ctx.createRadialGradient(
      photoX + photoW,
      photoY + photoH * 0.72,
      0,
      photoX + photoW,
      photoY + photoH * 0.72,
      photoW * 0.55,
    );
    rimRight.addColorStop(0, 'rgba(250, 204, 21, 0.26)');
    rimRight.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = rimRight;
    ctx.fillRect(photoX, photoY, photoW, photoH);
    ctx.restore();
  }

  ctx.restore(); // end photo clip

  // Optional framing borders for geometric/gala/arch layouts
  if (layout.maskStyle === 'double-border' || layout.maskStyle === 'gala-frame') {
    ctx.save();
    ctx.strokeStyle = payload.palette.primary;
    ctx.lineWidth = mm(0.6);
    ctx.strokeRect(photoX, photoY, photoW, photoH);
    if (layout.maskStyle === 'double-border') {
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = mm(0.3);
      ctx.strokeRect(photoX + mm(2.2), photoY + mm(2.2), photoW - mm(4.4), photoH - mm(4.4));
    }
    ctx.restore();
  }

  // 4. Discreet Brand Logo Integration (strictly unaltered proportions & colors, >= safe margin)
  if (payload.logo) {
    try {
      const logoImg = await loadImageCached(payload.logo.dataUrl);
      const maxLogoW = mm(34);
      const maxLogoH = mm(32);
      const natRatio = payload.logo.aspectRatio || (logoImg.naturalWidth / Math.max(1, logoImg.naturalHeight));

      let drawLogoW = maxLogoW;
      let drawLogoH = drawLogoW / natRatio;
      if (drawLogoH > maxLogoH) {
        drawLogoH = maxLogoH;
        drawLogoW = drawLogoH * natRatio;
      }

      const marginInset = mm(3);
      let logoX = safeLeft + marginInset;
      const logoY = safeTop + marginInset;

      if (layout.logoCorner === 'top-right') {
        logoX = safeRight - drawLogoW - marginInset;
      }
      if (layout.maskStyle === 'pillar-right' || layout.maskStyle === 'asymmetric-right') {
        // Place logo cleanly in the left editorial spine so it never touches the subject
        logoX = safeLeft;
      }

      ctx.save();
      ctx.globalAlpha = 0.96;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = mm(3);
      ctx.drawImage(logoImg, logoX, logoY, drawLogoW, drawLogoH);
      ctx.restore();
    } catch {
      // Ignore logo decode error
    }
  }

  // 5. Left Editorial Spine for Pillar/Asymmetric layouts
  if (layout.bannerStyle === 'left-spine') {
    const spineW = layout.maskStyle === 'asymmetric-right' ? safeW * 0.25 : safeW * 0.16;
    const spineX = safeLeft;
    const spineTopY = safeTop + mm(42);

    ctx.save();
    ctx.fillStyle = payload.palette.primary;
    ctx.fillRect(spineX, spineTopY, mm(1.2), photoH - mm(44));

    // Month number badge
    ctx.fillStyle = payload.palette.primary;
    ctx.font = `700 ${Math.round(mm(11))}px ${typo.monoFont}`;
    ctx.textAlign = 'left';
    ctx.fillText(String(payload.slot.monthIndex + 1).padStart(2, '0'), spineX + mm(4), spineTopY + mm(10));

    // Vertical rotated month name
    ctx.save();
    ctx.translate(spineX + spineW * 0.46, photoY + photoH - mm(6));
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = payload.themeMode === 'light' ? '#111318' : '#FFFFFF';
    ctx.font = `700 ${Math.round(mm(13.5))}px ${typo.displayFont}`;
    ctx.textAlign = 'left';
    ctx.fillText(`${gridData.monthName}  ${payload.year}`, 0, 0);
    ctx.restore();

    if (payload.slot.motto) {
      ctx.fillStyle = payload.themeMode === 'light' ? '#52525B' : '#A1A1AA';
      ctx.font = `500 ${Math.round(mm(3.4))}px ${typo.bodyFont}`;
      ctx.fillText(payload.slot.motto.slice(0, 26), spineX + mm(4), spineTopY + mm(18));
    }
    ctx.restore();
  }

  // 6. Month & Year Banner Zone (between photo zone and calendar grid)
  const bannerTop = trimTop + photoZoneH + mm(1.5);
  const bannerH = mm(17);
  const calendarTop = bannerTop + bannerH + mm(3);
  const footerReserve = mm(10);
  const calendarBottom = safeBottom - footerReserve;
  const calendarH = calendarBottom - calendarTop;

  ctx.save();
  if (layout.bannerStyle === 'skewed-bar') {
    const skew = mm(5);
    const splitX = safeLeft + safeW * 0.72;

    // Left month bar
    ctx.fillStyle = colors.calendarBg;
    ctx.strokeStyle = payload.palette.primary;
    ctx.lineWidth = mm(0.7);
    ctx.beginPath();
    ctx.moveTo(safeLeft + skew, bannerTop);
    ctx.lineTo(splitX, bannerTop);
    ctx.lineTo(splitX - skew, bannerTop + bannerH);
    ctx.lineTo(safeLeft, bannerTop + bannerH);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Right year bar
    ctx.fillStyle = payload.palette.primary;
    ctx.beginPath();
    ctx.moveTo(splitX + mm(2), bannerTop);
    ctx.lineTo(safeRight, bannerTop);
    ctx.lineTo(safeRight - skew, bannerTop + bannerH);
    ctx.lineTo(splitX - skew + mm(2), bannerTop + bannerH);
    ctx.closePath();
    ctx.fill();

    // Month text
    ctx.fillStyle = colors.calendarText;
    ctx.font = `700 ${Math.round(mm(12.2))}px ${typo.displayFont}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(gridData.monthName, safeLeft + mm(9), bannerTop + bannerH * 0.53);

    // Year text
    ctx.fillStyle = getAccessibleTextColor(payload.palette.primary);
    ctx.font = `700 ${Math.round(mm(11.5))}px ${typo.displayFont}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(payload.year), (splitX + safeRight) / 2, bannerTop + bannerH * 0.53);
  } else if (layout.bannerStyle === 'editorial-rule') {
    ctx.strokeStyle = payload.palette.primary;
    ctx.lineWidth = mm(0.7);
    ctx.beginPath();
    ctx.moveTo(safeLeft, bannerTop + bannerH);
    ctx.lineTo(safeRight, bannerTop + bannerH);
    ctx.stroke();

    ctx.fillStyle = payload.themeMode === 'light' ? '#0F1115' : '#FFFFFF';
    ctx.font = `700 ${Math.round(mm(13.5))}px ${typo.displayFont}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(gridData.monthName, safeLeft, bannerTop + bannerH * 0.48);

    ctx.fillStyle = payload.palette.primary;
    ctx.font = `700 ${Math.round(mm(11))}px ${typo.monoFont}`;
    ctx.textAlign = 'right';
    ctx.fillText(String(payload.year), safeRight, bannerTop + bannerH * 0.5);
  } else if (layout.bannerStyle === 'centered-display') {
    const monthNum = String(payload.slot.monthIndex + 1).padStart(2, '0');
    ctx.fillStyle = payload.palette.primary;
    ctx.font = `600 ${Math.round(mm(4.5))}px ${typo.monoFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${monthNum}  ·  ${payload.year}`, safeLeft + safeW / 2, bannerTop + mm(3));

    ctx.fillStyle = payload.themeMode === 'light' ? '#0F1115' : '#FFFFFF';
    ctx.font = `700 ${Math.round(mm(12.8))}px ${typo.displayFont}`;
    ctx.fillText(gridData.monthName, safeLeft + safeW / 2, bannerTop + mm(11.5));
  } else if (layout.bannerStyle === 'left-spine') {
    // Clean horizontal summary bar above calendar
    ctx.fillStyle = payload.themeMode === 'light' ? '#0F1115' : '#FFFFFF';
    ctx.font = `700 ${Math.round(mm(11.2))}px ${typo.displayFont}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${gridData.monthName}`, safeLeft, bannerTop + bannerH * 0.5);

    ctx.fillStyle = payload.palette.primary;
    ctx.font = `600 ${Math.round(mm(6.5))}px ${typo.monoFont}`;
    ctx.textAlign = 'right';
    ctx.fillText(`${payload.brandName.toUpperCase()} · ${payload.year}`, safeRight, bannerTop + bannerH * 0.5);
  } else {
    // clean-block
    ctx.fillStyle = payload.palette.primary;
    ctx.fillRect(safeLeft, bannerTop + mm(2), mm(2.2), bannerH - mm(4));

    ctx.fillStyle = payload.themeMode === 'light' ? '#0F1115' : '#FFFFFF';
    ctx.font = `700 ${Math.round(mm(13))}px ${typo.displayFont}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(gridData.monthName, safeLeft + mm(6), bannerTop + bannerH * 0.5);

    ctx.fillStyle = payload.themeMode === 'light' ? '#3F3F46' : '#D4D4D8';
    ctx.font = `600 ${Math.round(mm(9.5))}px ${typo.monoFont}`;
    ctx.textAlign = 'right';
    ctx.fillText(String(payload.year), safeRight, bannerTop + bannerH * 0.5);
  }
  ctx.restore();

  // 7. Lower Zone: Exact Programmatic Gregorian Calendar Grid (LUNES .. DOMINGO)
  const cols = 7;
  const rows = gridData.weeksCount; // 5 or 6 rows
  const colW = safeW / cols;
  const headerH = mm(9);
  const bodyH = calendarH - headerH;
  const rowH = bodyH / rows;

  // Calendar surface container
  ctx.save();
  ctx.fillStyle = colors.calendarBg;
  ctx.fillRect(safeLeft, calendarTop, safeW, calendarH);

  // Weekday headers (LUNES .. DOMINGO)
  for (let c = 0; c < cols; c++) {
    const cellX = safeLeft + c * colW;
    const isSundayCol = c === 6;
    ctx.fillStyle = isSundayCol ? colors.sundayBg : colors.headerBg;
    ctx.fillRect(cellX, calendarTop, colW, headerH);

    ctx.fillStyle = isSundayCol ? colors.sundayText : colors.headerText;
    ctx.font = `700 ${Math.round(mm(3.4))}px ${typo.bodyFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(SPANISH_WEEKDAYS[c], cellX + colW / 2, calendarTop + headerH / 2);
  }

  // Day Cells
  for (let i = 0; i < gridData.cells.length; i++) {
    const cell = gridData.cells[i];
    const r = Math.floor(i / cols);
    const c = i % cols;
    const cellX = safeLeft + c * colW;
    const cellY = calendarTop + headerH + r * rowH;

    if (cell.day !== null && cell.isHoliday) {
      // Distinct holiday background & top marker bar to separate from regular days and Sundays
      ctx.fillStyle = colors.holidayCellBg;
      ctx.fillRect(cellX, cellY, colW, rowH);

      ctx.fillStyle = colors.holidayBorder;
      ctx.fillRect(cellX, cellY, colW, mm(0.95));

      ctx.strokeStyle = colors.holidayBorder;
      ctx.lineWidth = mm(0.35);
      ctx.strokeRect(cellX, cellY, colW, rowH);
    } else {
      // Subtle cell borders for regular days & Sundays
      ctx.strokeStyle = colors.borderColor;
      ctx.lineWidth = mm(0.25);
      ctx.strokeRect(cellX, cellY, colW, rowH);
    }

    if (cell.day !== null) {
      if (cell.isHoliday) {
        ctx.fillStyle = colors.holidayText;
      } else if (cell.isSunday) {
        ctx.fillStyle = colors.accentTextOnCalendar;
      } else {
        ctx.fillStyle = colors.calendarText;
      }

      const numSize = rows >= 6 ? mm(8.2) : mm(9.4);
      ctx.font = `700 ${Math.round(numSize)}px ${typo.displayFont}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const numY = cell.holidayName ? cellY + rowH * 0.41 : cellY + rowH * 0.52;
      ctx.fillText(String(cell.day), cellX + colW / 2, numY);

      if (cell.holidayName) {
        ctx.fillStyle = colors.holidayText;
        ctx.font = `700 ${Math.round(mm(2.15))}px ${typo.bodyFont}`;
        const shortHoliday =
          cell.holidayName.length > 22 ? `${cell.holidayName.slice(0, 20)}.` : cell.holidayName;
        ctx.fillText(shortHoliday, cellX + colW / 2, cellY + rowH * 0.78, colW - mm(2.2));
      }
    }
  }

  // Outer crisp border around grid
  ctx.strokeStyle = colors.borderColor;
  ctx.lineWidth = mm(0.45);
  ctx.strokeRect(safeLeft, calendarTop, safeW, calendarH);
  ctx.restore();

  // 8. Quiet Editorial Footer inside Safe Margins (>= 6mm from trim bottom)
  ctx.save();
  const footerY = safeBottom - mm(3);
  ctx.fillStyle = payload.themeMode === 'light' ? '#52525B' : '#A1A1AA';
  ctx.font = `500 ${Math.round(mm(2.8))}px ${typo.bodyFont}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const footerLeft = payload.slot.motto
    ? payload.slot.motto
    : `${payload.brandName} · ${gridData.monthName} ${payload.year}`;
  ctx.fillText(footerLeft, safeLeft, footerY);

  if (gridData.holidays.length > 0) {
    const holidaySummary = `Feriado: ${gridData.holidays
      .slice(0, 3)
      .map((h) => `${h.day} ${h.name}`)
      .join(' · ')}`;
    ctx.font = `600 ${Math.round(mm(2.65))}px ${typo.bodyFont}`;
    const textWidth = ctx.measureText(holidaySummary).width;
    const swatchSize = mm(2.3);
    const swatchX = Math.max(safeLeft + safeW * 0.42, safeRight - textWidth - swatchSize - mm(1.8));
    ctx.fillStyle = colors.holidayTagBg;
    ctx.fillRect(swatchX, footerY - swatchSize / 2, swatchSize, swatchSize);

    ctx.textAlign = 'right';
    ctx.fillStyle = colors.holidayText;
    ctx.fillText(holidaySummary, safeRight, footerY, safeRight - (swatchX + swatchSize + mm(1.2)));
  } else {
    ctx.textAlign = 'right';
    ctx.fillText(`${String(payload.slot.monthIndex + 1).padStart(2, '0')} / 12`, safeRight, footerY);
  }
  ctx.restore();

  // 9. Prepress & Crop Marks
  drawPrepressAndCropMarks(ctx, totalW, totalH, bleedPx, trimW, trimH, safePx, options);
}

export async function renderCoverToCanvas(
  canvas: HTMLCanvasElement,
  payload: CoverRenderPayload,
  options: RenderOptions,
): Promise<void> {
  const { dpi, includeBleed } = options;
  const mm = (val: number) => mmToPx(val, dpi);
  const bleedMm = includeBleed ? BLEED_MM : 0;
  const bleedPx = Math.round(mm(bleedMm));
  const trimW = Math.round(mm(A4_TRIM_MM.width));
  const trimH = Math.round(mm(A4_TRIM_MM.height));

  const spinePx = payload.cover.includeBackAndSpine ? Math.round(mm(payload.cover.spineMm)) : 0;
  const backW = payload.cover.includeBackAndSpine ? trimW : 0;
  const totalW = backW + spinePx + trimW + bleedPx * 2;
  const totalH = trimH + bleedPx * 2;

  canvas.width = totalW;
  canvas.height = totalH;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const colors = resolveEffectiveSurfaceColors(payload.palette, payload.themeMode);
  const typo = TYPOGRAPHY_PRESETS[payload.typography];

  ctx.fillStyle = colors.canvasBg;
  ctx.fillRect(0, 0, totalW, totalH);

  const frontLeft = bleedPx + backW + spinePx;
  const safePx = mm(SAFE_MARGIN_MM);

  // Back cover + Spine if spread mode enabled
  if (payload.cover.includeBackAndSpine) {
    ctx.fillStyle = payload.palette.secondary;
    ctx.fillRect(bleedPx, bleedPx, backW, trimH);

    // Spine
    ctx.fillStyle = payload.palette.primary;
    ctx.fillRect(bleedPx + backW, bleedPx, spinePx, trimH);
    ctx.save();
    ctx.translate(bleedPx + backW + spinePx / 2, bleedPx + trimH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = getAccessibleTextColor(payload.palette.primary);
    ctx.font = `700 ${Math.round(mm(3.4))}px ${typo.displayFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${payload.brandName.toUpperCase()}  ·  ${payload.year}`, 0, 0);
    ctx.restore();

    // Back cover colophon
    ctx.fillStyle = '#E4E4E7';
    ctx.font = `600 ${Math.round(mm(5))}px ${typo.displayFont}`;
    ctx.textAlign = 'center';
    ctx.fillText(payload.brandName.toUpperCase(), bleedPx + backW / 2, bleedPx + trimH * 0.48);
    ctx.fillStyle = '#A1A1AA';
    ctx.font = `400 ${Math.round(mm(3.2))}px ${typo.bodyFont}`;
    ctx.fillText(
      `Edición Oficial ${payload.year} · Enero — Diciembre`,
      bleedPx + backW / 2,
      bleedPx + trimH * 0.52,
    );
  }

  // Front Cover Hero Photo
  const heroBoxX = frontLeft + safePx;
  const heroBoxY = bleedPx + safePx;
  const heroBoxW = trimW - safePx * 2;
  const heroBoxH = trimH * 0.64;

  ctx.save();
  ctx.beginPath();
  ctx.rect(heroBoxX, heroBoxY, heroBoxW, heroBoxH);
  ctx.clip();

  if (payload.heroPhoto) {
    const img = await loadImageCached(payload.heroPhoto.dataUrl);
    drawCoverImage(ctx, img, heroBoxX, heroBoxY, heroBoxW, heroBoxH, 50, 22, 1.0, 'contrast(106%)');
  } else {
    ctx.fillStyle = '#181B22';
    ctx.fillRect(heroBoxX, heroBoxY, heroBoxW, heroBoxH);
  }

  if (payload.cinematicYellowLight) {
    ctx.globalCompositeOperation = 'screen';
    const g = ctx.createRadialGradient(heroBoxX, heroBoxY, 0, heroBoxX, heroBoxY, heroBoxW * 0.8);
    g.addColorStop(0, 'rgba(242,194,0,0.32)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(heroBoxX, heroBoxY, heroBoxW, heroBoxH);
  }
  ctx.restore();

  // Logo centered above title or top-left
  if (payload.logo) {
    try {
      const logoImg = await loadImageCached(payload.logo.dataUrl);
      const maxW = mm(46);
      const ratio = payload.logo.aspectRatio || 1;
      const lw = maxW;
      const lh = lw / ratio;
      ctx.drawImage(logoImg, heroBoxX + mm(4), heroBoxY + mm(4), lw, lh);
    } catch {
      // ignore
    }
  }

  // Title Block
  const titleY = heroBoxY + heroBoxH + mm(18);
  ctx.fillStyle = payload.palette.primary;
  ctx.fillRect(frontLeft + safePx, titleY - mm(8), mm(24), mm(1.5));

  ctx.fillStyle = payload.themeMode === 'light' ? '#0F1115' : '#FFFFFF';
  ctx.font = `700 ${Math.round(mm(16))}px ${typo.displayFont}`;
  ctx.textAlign = 'left';
  ctx.fillText(payload.cover.title || payload.brandName.toUpperCase(), frontLeft + safePx, titleY + mm(4));

  ctx.fillStyle = payload.palette.primary;
  ctx.font = `700 ${Math.round(mm(26))}px ${typo.displayFont}`;
  ctx.fillText(String(payload.year), frontLeft + safePx, titleY + mm(28));

  ctx.fillStyle = payload.themeMode === 'light' ? '#52525B' : '#A1A1AA';
  ctx.font = `500 ${Math.round(mm(4.2))}px ${typo.bodyFont}`;
  ctx.fillText(
    payload.cover.subtitle || 'Calendario Editorial · Enero a Diciembre',
    frontLeft + safePx,
    titleY + mm(39),
  );

  // Month index dots strip
  ctx.fillStyle = payload.palette.primary;
  ctx.font = `600 ${Math.round(mm(2.8))}px ${typo.monoFont}`;
  ctx.fillText(
    SPANISH_MONTHS.map((m) => m.slice(0, 3)).join('  ·  '),
    frontLeft + safePx,
    bleedPx + trimH - safePx - mm(4),
  );

  drawPrepressAndCropMarks(ctx, totalW, totalH, bleedPx, totalW - bleedPx * 2, trimH, safePx, options);
}
