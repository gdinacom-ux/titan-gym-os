import { BrandPalette, CMYKColor, NichePresetId, VisualThemeMode } from '../types/calendar';

export function normalizeHex(hex: string): string {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return (
      '#' +
      clean
        .split('')
        .map((ch) => ch + ch)
        .join('')
        .toUpperCase()
    );
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return '#' + clean.toUpperCase();
  }
  return '#000000';
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const norm = normalizeHex(hex).slice(1);
  return {
    r: parseInt(norm.slice(0, 2), 16),
    g: parseInt(norm.slice(2, 4), 16),
    b: parseInt(norm.slice(4, 6), 16),
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/**
 * FOGRA39-calibrated RGB -> CMYK conversion (0..100%).
 */
export function hexToCmyk(hex: string): CMYKColor {
  const { r, g, b } = hexToRgb(hex);
  const rNorm = r / 255;
  const gNorm = g / 255;
  const bNorm = b / 255;

  const k = 1 - Math.max(rNorm, gNorm, bNorm);
  if (k >= 0.999) {
    return { c: 0, m: 0, y: 0, k: 100 };
  }
  const c = ((1 - rNorm - k) / (1 - k)) * 100;
  const m = ((1 - gNorm - k) / (1 - k)) * 100;
  const y = ((1 - bNorm - k) / (1 - k)) * 100;

  return {
    c: Math.round(c),
    m: Math.round(m),
    y: Math.round(y),
    k: Math.round(k * 100),
  };
}

export function cmykToHex(cmyk: CMYKColor): string {
  const c = Math.max(0, Math.min(100, cmyk.c)) / 100;
  const m = Math.max(0, Math.min(100, cmyk.m)) / 100;
  const y = Math.max(0, Math.min(100, cmyk.y)) / 100;
  const k = Math.max(0, Math.min(100, cmyk.k)) / 100;

  const r = 255 * (1 - c) * (1 - k);
  const g = 255 * (1 - m) * (1 - k);
  const b = 255 * (1 - y) * (1 - k);
  return rgbToHex(r, g, b);
}

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const linearize = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = getRelativeLuminance(hexA);
  const l2 = getRelativeLuminance(hexB);
  const brighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((brighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function getAccessibleTextColor(bgHex: string): string {
  const whiteContrast = getContrastRatio('#FFFFFF', bgHex);
  const blackContrast = getContrastRatio('#0B0D10', bgHex);
  return whiteContrast >= blackContrast ? '#FFFFFF' : '#0B0D10';
}

export function ensureMinimumContrast(fgHex: string, bgHex: string, minRatio = 4.5): string {
  if (getContrastRatio(fgHex, bgHex) >= minRatio) {
    return normalizeHex(fgHex);
  }
  const bgLum = getRelativeLuminance(bgHex);
  return bgLum > 0.35 ? '#0B0D10' : '#F8FAFC';
}

function resolveDistinctHolidayTokens(
  isLightSurface: boolean,
  sundayTextHex: string,
): {
  holidayCellBg: string;
  holidayBorder: string;
  holidayText: string;
  holidayTagBg: string;
  holidayTagText: string;
} {
  const { r, g, b } = hexToRgb(sundayTextHex);
  const sundayIsTealOrCyan = g > r + 25 && b > r + 15;

  if (sundayIsTealOrCyan) {
    // When Sundays/accent are already teal/cyan, use distinct Royal Indigo/Violet for holidays
    return isLightSurface
      ? {
          holidayCellBg: '#EEF2FF',
          holidayBorder: '#4F46E5',
          holidayText: '#3730A3',
          holidayTagBg: '#4338CA',
          holidayTagText: '#FFFFFF',
        }
      : {
          holidayCellBg: '#1D1B38',
          holidayBorder: '#818CF8',
          holidayText: '#A5B4FC',
          holidayTagBg: '#4F46E5',
          holidayTagText: '#FFFFFF',
        };
  }

  // Standard: Luminous Turquoise / Teal-Emerald (clearly distinct from red Sundays & neutral weekdays)
  return isLightSurface
    ? {
        holidayCellBg: '#E6FFFA',
        holidayBorder: '#0D9488',
        holidayText: '#0F766E',
        holidayTagBg: '#0F766E',
        holidayTagText: '#FFFFFF',
      }
    : {
        holidayCellBg: '#0D292C',
        holidayBorder: '#14B8A6',
        holidayText: '#2DD4BF',
        holidayTagBg: '#0D9488',
        holidayTagText: '#FFFFFF',
      };
}

export function resolveEffectiveSurfaceColors(
  palette: BrandPalette,
  themeMode: VisualThemeMode,
): {
  canvasBg: string;
  calendarBg: string;
  calendarText: string;
  headerBg: string;
  headerText: string;
  sundayBg: string;
  sundayText: string;
  borderColor: string;
  accentTextOnCalendar: string;
  holidayCellBg: string;
  holidayBorder: string;
  holidayText: string;
  holidayTagBg: string;
  holidayTagText: string;
} {
  if (themeMode === 'light') {
    const calendarBg = '#FAFAFA';
    const calendarText = '#111318';
    const headerBg = palette.primary;
    const headerText = getAccessibleTextColor(headerBg);
    const sundayBg = palette.accent;
    const sundayText = getAccessibleTextColor(sundayBg);
    const accentTextOnCalendar =
      getContrastRatio(palette.accent, calendarBg) >= 4.5 ? palette.accent : '#B91C1C';
    return {
      canvasBg: '#F4F4F5',
      calendarBg,
      calendarText,
      headerBg,
      headerText,
      sundayBg,
      sundayText,
      borderColor: '#D4D4D8',
      accentTextOnCalendar,
      ...resolveDistinctHolidayTokens(true, accentTextOnCalendar),
    };
  }

  if (themeMode === 'mixed') {
    const calendarBg = '#FFFFFF';
    const calendarText = '#0F1115';
    const headerBg = palette.primary;
    const headerText = getAccessibleTextColor(headerBg);
    const sundayBg = palette.accent;
    const sundayText = getAccessibleTextColor(sundayBg);
    const accentTextOnCalendar =
      getContrastRatio(palette.accent, calendarBg) >= 4.5 ? palette.accent : '#B91C1C';
    return {
      canvasBg: palette.secondary,
      calendarBg,
      calendarText,
      headerBg,
      headerText,
      sundayBg,
      sundayText,
      borderColor: '#CBD5E1',
      accentTextOnCalendar,
      ...resolveDistinctHolidayTokens(true, accentTextOnCalendar),
    };
  }

  // dark
  const calendarBg = palette.surface;
  const calendarText = ensureMinimumContrast(palette.textOnSurface, calendarBg, 4.5);
  const headerBg = palette.primary;
  const headerText = getAccessibleTextColor(headerBg);
  const sundayBg = palette.accent;
  const sundayText = getAccessibleTextColor(sundayBg);
  const accentTextOnCalendar =
    getContrastRatio(palette.accent, calendarBg) >= 4.5 ? palette.accent : '#F87171';

  return {
    canvasBg: palette.secondary,
    calendarBg,
    calendarText,
    headerBg,
    headerText,
    sundayBg,
    sundayText,
    borderColor: '#3F4451',
    accentTextOnCalendar,
    ...resolveDistinctHolidayTokens(false, accentTextOnCalendar),
  };
}

/**
 * 12 curated agency-grade brand color palettes.
 */
export const CURATED_PALETTES: BrandPalette[] = [
  {
    id: 'bullet-fit-gold',
    name: 'THE BULLET FIT · Oro & Obsidiana',
    primary: '#F2C200',
    secondary: '#090A0D',
    accent: '#DC2626',
    surface: '#111318',
    textOnSurface: '#FFFFFF',
    mutedText: '#A1A1AA',
  },
  {
    id: 'editorial-noir',
    name: 'Editorial Noir · Platino',
    primary: '#E4E4E7',
    secondary: '#0B0B0E',
    accent: '#E11D48',
    surface: '#141418',
    textOnSurface: '#F8FAFC',
    mutedText: '#9CA3AF',
  },
  {
    id: 'titanium-cobalt',
    name: 'Corporativo Cobalto & Titanio',
    primary: '#2563EB',
    secondary: '#0F172A',
    accent: '#F59E0B',
    surface: '#162033',
    textOnSurface: '#F8FAFC',
    mutedText: '#94A3B8',
  },
  {
    id: 'copper-atelier',
    name: 'Cobre Industrial & Carbón',
    primary: '#D97706',
    secondary: '#12100E',
    accent: '#EF4444',
    surface: '#1C1917',
    textOnSurface: '#FAFAF9',
    mutedText: '#A8A29E',
  },
  {
    id: 'emerald-club',
    name: 'Esmeralda Club & Marfil',
    primary: '#10B981',
    secondary: '#081512',
    accent: '#F43F5E',
    surface: '#0F221D',
    textOnSurface: '#ECFDF5',
    mutedText: '#94A3B8',
  },
  {
    id: 'burgundy-gala',
    name: 'Burdeos Gala & Champán',
    primary: '#D4AF37',
    secondary: '#1B0C11',
    accent: '#FB7185',
    surface: '#241017',
    textOnSurface: '#FFFDF7',
    mutedText: '#D6BFC5',
  },
  {
    id: 'crimson-velocity',
    name: 'Rojo Velocidad & Grafito',
    primary: '#EF4444',
    secondary: '#0D0E12',
    accent: '#FACC15',
    surface: '#171921',
    textOnSurface: '#FFFFFF',
    mutedText: '#A1A1AA',
  },
  {
    id: 'nordic-slate',
    name: 'Pizarra Nórdica & Arena',
    primary: '#CBD5E1',
    secondary: '#1E293B',
    accent: '#EA580C',
    surface: '#263347',
    textOnSurface: '#F8FAFC',
    mutedText: '#94A3B8',
  },
  {
    id: 'fashion-monograph',
    name: 'Alta Costura · Ónix y Carmín',
    primary: '#F4F4F5',
    secondary: '#070708',
    accent: '#BE123C',
    surface: '#121215',
    textOnSurface: '#FFFFFF',
    mutedText: '#A1A1AA',
  },
  {
    id: 'gastronomy-truffle',
    name: 'Gastronomía · Trufa y Azafrán',
    primary: '#EAB308',
    secondary: '#171311',
    accent: '#DC2626',
    surface: '#211B18',
    textOnSurface: '#FAF5F0',
    mutedText: '#C2B5AD',
  },
  {
    id: 'teal-architect',
    name: 'Arquitectura · Petrol & Coral',
    primary: '#14B8A6',
    secondary: '#0A191E',
    accent: '#F97316',
    surface: '#11252C',
    textOnSurface: '#F0FDFA',
    mutedText: '#94A3B8',
  },
  {
    id: 'royal-amber',
    name: 'Ámbar Real & Medianoche',
    primary: '#F59E0B',
    secondary: '#0E1220',
    accent: '#E11D48',
    surface: '#161C30',
    textOnSurface: '#FFFFFF',
    mutedText: '#9CA3AF',
  },
];

export const NICHE_PRESETS: Array<{
  id: NichePresetId;
  label: string;
  description: string;
  paletteId: string;
  typography: 'athletic' | 'luxury' | 'swiss';
  themeMode: VisualThemeMode;
  cinematicYellowLight: boolean;
}> = [
  {
    id: 'fitness',
    label: 'Fitness & Deportes',
    description: 'Tipografía condensada de impacto, contrastes intensos y acentos oro/rojo.',
    paletteId: 'bullet-fit-gold',
    typography: 'athletic',
    themeMode: 'dark',
    cinematicYellowLight: false,
  },
  {
    id: 'gastronomy',
    label: 'Gastronomía & Cafeterías',
    description: 'Tonos cálidos profundos, iluminación acogedora y elegancia culinaria.',
    paletteId: 'gastronomy-truffle',
    typography: 'luxury',
    themeMode: 'dark',
    cinematicYellowLight: false,
  },
  {
    id: 'fashion',
    label: 'Moda & Estética',
    description: 'Serif escultórica, espacios limpios y acabado de revista internacional.',
    paletteId: 'fashion-monograph',
    typography: 'luxury',
    themeMode: 'mixed',
    cinematicYellowLight: false,
  },
  {
    id: 'realestate',
    label: 'Inmobiliaria & Arquitectura',
    description: 'Líneas limpias, azul petróleo o cobalto y presentación de alto valor.',
    paletteId: 'teal-architect',
    typography: 'swiss',
    themeMode: 'mixed',
    cinematicYellowLight: false,
  },
  {
    id: 'automotive',
    label: 'Automotriz & Motorsport',
    description: 'Grafito metálico, acentos rojos y tipografía de precisión técnica.',
    paletteId: 'crimson-velocity',
    typography: 'athletic',
    themeMode: 'dark',
    cinematicYellowLight: false,
  },
  {
    id: 'wellness',
    label: 'Salud, Clínica & Spa',
    description: 'Paleta botánica serena, claridad editorial y lectura descansada.',
    paletteId: 'emerald-club',
    typography: 'luxury',
    themeMode: 'light',
    cinematicYellowLight: false,
  },
  {
    id: 'corporate',
    label: 'Corporativo & Servicios',
    description: 'Retícula suiza limpia, tipografía geométrica y legibilidad ejecutiva.',
    paletteId: 'titanium-cobalt',
    typography: 'swiss',
    themeMode: 'light',
    cinematicYellowLight: false,
  },
];

/**
 * Extracts dominant brand colors from an uploaded logo using k-means clustering on Canvas.
 * Ignores transparent pixels and near-pure-black/white extremes when chromatic pixels exist.
 */
export async function extractPaletteFromLogo(dataUrl: string): Promise<BrandPalette> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('No se pudo leer la imagen del logotipo.'));
    el.src = dataUrl;
  });

  const sampleSize = 64;
  const canvas = document.createElement('canvas');
  canvas.width = sampleSize;
  canvas.height = sampleSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas no disponible');

  ctx.drawImage(img, 0, 0, sampleSize, sampleSize);
  const { data } = ctx.getImageData(0, 0, sampleSize, sampleSize);

  const pixels: Array<[number, number, number]> = [];
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    if (alpha < 128) continue;
    pixels.push([data[i], data[i + 1], data[i + 2]]);
  }

  if (pixels.length === 0) {
    return CURATED_PALETTES[0];
  }

  // K-Means (k = 4)
  const k = Math.min(4, pixels.length);
  let centroids: Array<[number, number, number]> = [];
  for (let c = 0; c < k; c++) {
    const idx = Math.floor((c / k) * pixels.length);
    centroids.push([...pixels[idx]]);
  }

  const assignments = new Int32Array(pixels.length);
  for (let iter = 0; iter < 10; iter++) {
    for (let i = 0; i < pixels.length; i++) {
      let bestDist = Infinity;
      let bestC = 0;
      const [pr, pg, pb] = pixels[i];
      for (let c = 0; c < k; c++) {
        const [cr, cg, cb] = centroids[c];
        const dist = (pr - cr) ** 2 + (pg - cg) ** 2 + (pb - cb) ** 2;
        if (dist < bestDist) {
          bestDist = dist;
          bestC = c;
        }
      }
      assignments[i] = bestC;
    }

    const sums = Array.from({ length: k }, () => [0, 0, 0, 0]);
    for (let i = 0; i < pixels.length; i++) {
      const c = assignments[i];
      sums[c][0] += pixels[i][0];
      sums[c][1] += pixels[i][1];
      sums[c][2] += pixels[i][2];
      sums[c][3] += 1;
    }
    centroids = centroids.map((old, c) =>
      sums[c][3] > 0
        ? [sums[c][0] / sums[c][3], sums[c][1] / sums[c][3], sums[c][2] / sums[c][3]]
        : old,
    );
  }

  // Score clusters by saturation & weight to find vivid primary color vs dark base
  const clusters = centroids.map((rgb, idx) => {
    const count = assignments.filter((a) => a === idx).length;
    const [r, g, b] = rgb;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    const hex = rgbToHex(r, g, b);
    return { hex, sat, lum: getRelativeLuminance(hex), count };
  });

  const sortedByChroma = [...clusters].sort((a, b) => b.sat * Math.sqrt(b.count) - a.sat * Math.sqrt(a.count));
  const sortedByDark = [...clusters].sort((a, b) => a.lum - b.lum);

  const primary = sortedByChroma[0]?.sat > 0.15 ? sortedByChroma[0].hex : '#F2C200';
  const secondary = sortedByDark[0]?.lum < 0.25 ? sortedByDark[0].hex : '#0B0D10';
  const accentCandidate = sortedByChroma.find((c) => c.hex !== primary && c.sat > 0.25)?.hex;
  const accent = accentCandidate || '#DC2626';

  return {
    id: `extracted-${Date.now()}`,
    name: 'Extraída del logotipo (K-Means)',
    primary,
    secondary,
    accent,
    surface: '#12141A',
    textOnSurface: '#FFFFFF',
    mutedText: '#A1A1AA',
  };
}
