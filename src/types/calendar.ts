export type RegionalCountryCode =
  | 'NONE'
  | 'AR'
  | 'BO'
  | 'BR'
  | 'CL'
  | 'CO'
  | 'CR'
  | 'CU'
  | 'EC'
  | 'SV'
  | 'GT'
  | 'HT'
  | 'HN'
  | 'MX'
  | 'NI'
  | 'PA'
  | 'PY'
  | 'PE'
  | 'DO'
  | 'UY'
  | 'VE'
  | 'ES'
  | 'US';

export type VisualThemeMode = 'dark' | 'light' | 'mixed';

export type TypographyPresetId = 'athletic' | 'luxury' | 'swiss';

export type NichePresetId =
  | 'fitness'
  | 'gastronomy'
  | 'fashion'
  | 'realestate'
  | 'automotive'
  | 'wellness'
  | 'corporate';

export type EditorialLayoutId =
  | 'diagonal-velocity'
  | 'editorial-split'
  | 'cinema-vignette'
  | 'gallery-arch'
  | 'horizon-cut'
  | 'monolith-pillar'
  | 'noir-spotlight'
  | 'geometric-duet'
  | 'swiss-grid'
  | 'studio-rim'
  | 'asymmetric-column'
  | 'gala-finale';

export interface CMYKColor {
  c: number; // 0..100
  m: number; // 0..100
  y: number; // 0..100
  k: number; // 0..100
}

export interface BrandPalette {
  id: string;
  name: string;
  primary: string; // HEX e.g. #F2C200
  secondary: string; // HEX e.g. #111318
  accent: string; // HEX for Sundays & holidays e.g. #DC2626
  surface: string; // HEX for calendar surface
  textOnSurface: string; // HEX for day numbers
  mutedText: string; // HEX for subtle metadata
}

export interface BrandLogo {
  dataUrl: string;
  fileName: string;
  mimeType: string;
  width: number;
  height: number;
  aspectRatio: number;
  isSvg: boolean;
  isBulletFitPreset?: boolean;
  dpiAtPrintWidth: number;
}

export interface PhotoAsset {
  id: string;
  fileName: string;
  dataUrl: string;
  width: number;
  height: number;
  shortSide: number;
  dHash: string; // 16-char hex string representing 64-bit dHash
  duplicateOfId: string | null;
  effectiveDpiAtCrop: number;
  meetsMinResolution: boolean; // shortSide >= 2000
  meetsPrintDpi: boolean; // >= 300 DPI at A4 60% zone
}

export interface MonthSlotConfig {
  monthIndex: number; // 0..11
  photoId: string | null;
  layoutId: EditorialLayoutId;
  focalX: number; // 0..100 (% horizontal focal)
  focalY: number; // 0..100 (% vertical focal, default 22 for headroom protection)
  zoom: number; // 1.0..1.4
  exposure: number; // -20..+20
  contrast: number; // -20..+20
  motto?: string; // Optional concise editorial tagline outside subject
}

export interface CoverConfig {
  enabled: boolean;
  title: string;
  subtitle: string;
  includeBackAndSpine: boolean;
  spineMm: number;
  heroPhotoIndex: number; // 0..11
}

export interface ExportOptions {
  individualPdfs: boolean;
  consolidatedPdf: boolean;
  highResPngs: boolean;
  includeCover: boolean;
  includeBleed3mm: boolean;
  includeCropMarks: boolean;
  cmykProfile: 'FOGRA39' | 'SWOP';
}

export interface CalendarDayCell {
  day: number | null; // null for leading/trailing empty cells
  isoDate: string | null;
  dayOfWeekIndex: number; // 0 = Lunes .. 6 = Domingo
  isSunday: boolean;
  isHoliday: boolean;
  holidayName: string | null;
}

export interface GeneratedMonthGrid {
  year: number;
  monthIndex: number; // 0..11
  monthName: string; // ENERO .. DICIEMBRE
  daysInMonth: number;
  firstWeekdayOffset: number; // 0 = Lunes .. 6 = Domingo
  lastWeekdayOffset: number;
  cells: CalendarDayCell[]; // Always multiples of 7 (35 or 42)
  weeksCount: number;
  holidays: Array<{ day: number; name: string }>;
}

export interface QACheckItem {
  id: string;
  label: string;
  passed: boolean;
  details: string;
  metric?: string;
}

export interface SavedProject {
  id: string;
  name: string;
  savedAt: string;
  brandName: string;
  year: number;
  country: RegionalCountryCode;
  themeMode: VisualThemeMode;
  typography: TypographyPresetId;
  cinematicYellowLight: boolean;
  palette: BrandPalette;
}
