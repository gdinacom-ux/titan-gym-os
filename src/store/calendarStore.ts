import { create } from 'zustand';
import {
  BrandLogo,
  BrandPalette,
  CoverConfig,
  EditorialLayoutId,
  ExportOptions,
  MonthSlotConfig,
  NichePresetId,
  PhotoAsset,
  RegionalCountryCode,
  SavedProject,
  TypographyPresetId,
  VisualThemeMode,
} from '../types/calendar';
import { CURATED_PALETTES, NICHE_PRESETS } from '../lib/colorUtils';
import { EDITORIAL_LAYOUTS } from '../lib/editorialLayouts';
import { hammingDistanceHex } from '../lib/perceptualHash';
import { getBusinessProfile } from '../lib/businessCatalog';

const SAVED_PROJECTS_KEY = 'pcs_saved_projects_v1';
const SAVED_PALETTES_KEY = 'pcs_saved_palettes_v1';

function loadSavedProjects(): SavedProject[] {
  try {
    const raw = localStorage.getItem(SAVED_PROJECTS_KEY);
    return raw ? (JSON.parse(raw) as SavedProject[]) : [];
  } catch {
    return [];
  }
}

function loadSavedPalettes(): BrandPalette[] {
  try {
    const raw = localStorage.getItem(SAVED_PALETTES_KEY);
    return raw ? (JSON.parse(raw) as BrandPalette[]) : [];
  } catch {
    return [];
  }
}

function createInitialMonthSlots(): MonthSlotConfig[] {
  return Array.from({ length: 12 }, (_, idx) => ({
    monthIndex: idx,
    photoId: null,
    layoutId: EDITORIAL_LAYOUTS[idx].id,
    focalX: 50,
    focalY: 22,
    zoom: 1,
    exposure: 0,
    contrast: 0,
    motto: '',
  }));
}

function recomputeDuplicates(photos: PhotoAsset[]): PhotoAsset[] {
  return photos.map((photo, idx) => {
    let dupId: string | null = null;
    for (let j = 0; j < idx; j++) {
      if (hammingDistanceHex(photo.dHash, photos[j].dHash) <= 4) {
        dupId = photos[j].id;
        break;
      }
    }
    return { ...photo, duplicateOfId: dupId };
  });
}

export type StudioStepId = 'brand' | 'photos' | 'style' | 'preview' | 'export' | 'admin';

interface CalendarStudioState {
  activeStep: StudioStepId;
  setActiveStep: (step: StudioStepId) => void;

  businessType: NichePresetId;
  setBusinessType: (businessType: NichePresetId) => void;

  brandName: string;
  setBrandName: (name: string) => void;

  logo: BrandLogo | null;
  setLogo: (logo: BrandLogo | null) => void;

  year: number;
  setYear: (year: number) => void;

  country: RegionalCountryCode;
  setCountry: (country: RegionalCountryCode) => void;

  themeMode: VisualThemeMode;
  setThemeMode: (mode: VisualThemeMode) => void;

  typography: TypographyPresetId;
  setTypography: (typo: TypographyPresetId) => void;

  cinematicYellowLight: boolean;
  setCinematicYellowLight: (enabled: boolean) => void;

  palette: BrandPalette;
  setPalette: (palette: BrandPalette) => void;
  savedPalettes: BrandPalette[];
  saveCurrentPalette: (customName?: string) => void;

  applyNichePreset: (nicheId: NichePresetId, syncSampleDetails?: boolean) => void;

  photos: PhotoAsset[];
  addPhotos: (incoming: PhotoAsset[]) => { added: number; duplicatesSkipped: number };
  removePhoto: (id: string) => void;
  clearPhotos: () => void;
  replaceAllPhotos: (list: PhotoAsset[]) => void;

  slots: MonthSlotConfig[];
  assignPhotoToMonth: (monthIndex: number, photoId: string | null) => void;
  swapMonthAssignments: (monthA: number, monthB: number) => void;
  updateMonthSlot: (monthIndex: number, patch: Partial<MonthSlotConfig>) => void;
  setMonthLayout: (monthIndex: number, layoutId: EditorialLayoutId) => void;

  selectedPreviewPage: number | 'cover';
  setSelectedPreviewPage: (page: number | 'cover') => void;

  cover: CoverConfig;
  updateCover: (patch: Partial<CoverConfig>) => void;

  exportOptions: ExportOptions;
  updateExportOptions: (patch: Partial<ExportOptions>) => void;

  savedProjects: SavedProject[];
  saveCurrentProject: () => void;
  loadProjectConfig: (id: string) => void;
  deleteSavedProject: (id: string) => void;
}

export const useCalendarStore = create<CalendarStudioState>((set, get) => ({
  activeStep: 'brand',
  setActiveStep: (activeStep) => set({ activeStep }),

  businessType: 'corporate',
  setBusinessType: (businessType) => set({ businessType }),

  brandName: 'Mi Marca',
  setBrandName: (brandName) => set({ brandName }),

  logo: null,
  setLogo: (logo) => set({ logo }),

  year: 2027,
  setYear: (year) => set({ year: Math.max(2027, Math.min(2040, year)) }),

  country: 'NONE',
  setCountry: (country) => set({ country }),

  themeMode: 'dark',
  setThemeMode: (themeMode) => set({ themeMode }),

  typography: 'swiss',
  setTypography: (typography) => set({ typography }),

  cinematicYellowLight: false,
  setCinematicYellowLight: (cinematicYellowLight) => set({ cinematicYellowLight }),

  palette: CURATED_PALETTES[2], // Neutral Cobalt/Titanium default until user picks industry or customizes
  setPalette: (palette) => set({ palette }),
  savedPalettes: loadSavedPalettes(),
  saveCurrentPalette: (customName) => {
    const current = get().palette;
    const saved: BrandPalette = {
      ...current,
      id: `custom-${Date.now()}`,
      name: customName?.trim() || `${get().brandName || 'Marca'} · Tema`,
    };
    const next = [saved, ...get().savedPalettes.slice(0, 11)];
    try {
      localStorage.setItem(SAVED_PALETTES_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota
    }
    set({ savedPalettes: next, palette: saved });
  },

  applyNichePreset: (nicheId, syncSampleDetails = false) => {
    const preset = NICHE_PRESETS.find((p) => p.id === nicheId);
    if (!preset) return;
    const pal = CURATED_PALETTES.find((c) => c.id === preset.paletteId) ?? CURATED_PALETTES[0];
    const biz = getBusinessProfile(nicheId);
    set((state) => ({
      businessType: nicheId,
      palette: pal,
      typography: preset.typography,
      themeMode: preset.themeMode,
      cinematicYellowLight: preset.cinematicYellowLight,
      ...(syncSampleDetails
        ? {
            brandName:
              state.brandName === 'Mi Marca' || !state.brandName.trim()
                ? biz.sampleBrandName
                : state.brandName,
            cover: {
              ...state.cover,
              title:
                state.brandName === 'Mi Marca' || !state.brandName.trim()
                  ? biz.sampleBrandName
                  : state.brandName,
              subtitle: biz.coverSubtitle,
            },
          }
        : {}),
    }));
  },

  photos: [],
  addPhotos: (incoming) => {
    const existing = get().photos;
    const combined = [...existing];
    let added = 0;
    let duplicatesSkipped = 0;

    for (const item of incoming) {
      if (combined.length >= 12) break;
      const isDup = combined.some((p) => hammingDistanceHex(p.dHash, item.dHash) <= 4);
      if (isDup) {
        duplicatesSkipped++;
        continue;
      }
      combined.push(item);
      added++;
    }

    const normalized = recomputeDuplicates(combined);
    const nextSlots = [...get().slots];
    const assignedIds = new Set(nextSlots.map((s) => s.photoId).filter(Boolean));
    for (const p of normalized) {
      if (!assignedIds.has(p.id)) {
        const emptySlot = nextSlots.find((s) => s.photoId === null);
        if (emptySlot) {
          emptySlot.photoId = p.id;
          assignedIds.add(p.id);
        }
      }
    }

    set({ photos: normalized, slots: nextSlots });
    return { added, duplicatesSkipped };
  },

  removePhoto: (id) => {
    const nextPhotos = recomputeDuplicates(get().photos.filter((p) => p.id !== id));
    const nextSlots = get().slots.map((s) => (s.photoId === id ? { ...s, photoId: null } : s));
    set({ photos: nextPhotos, slots: nextSlots });
  },

  clearPhotos: () => {
    set({
      photos: [],
      slots: get().slots.map((s) => ({ ...s, photoId: null })),
    });
  },

  replaceAllPhotos: (list) => {
    const normalized = recomputeDuplicates(list.slice(0, 12));
    const nextSlots = get().slots.map((s, idx) => ({
      ...s,
      photoId: normalized[idx]?.id ?? null,
    }));
    set({ photos: normalized, slots: nextSlots });
  },

  slots: createInitialMonthSlots(),
  assignPhotoToMonth: (monthIndex, photoId) => {
    set({
      slots: get().slots.map((s) => (s.monthIndex === monthIndex ? { ...s, photoId } : s)),
    });
  },

  swapMonthAssignments: (monthA, monthB) => {
    if (monthA === monthB) return;
    const slots = [...get().slots];
    const slotA = slots[monthA];
    const slotB = slots[monthB];
    if (!slotA || !slotB) return;

    const photoA = slotA.photoId;
    const focalXA = slotA.focalX;
    const focalYA = slotA.focalY;

    slots[monthA] = {
      ...slotA,
      photoId: slotB.photoId,
      focalX: slotB.focalX,
      focalY: slotB.focalY,
    };
    slots[monthB] = {
      ...slotB,
      photoId: photoA,
      focalX: focalXA,
      focalY: focalYA,
    };
    set({ slots });
  },

  updateMonthSlot: (monthIndex, patch) => {
    set({
      slots: get().slots.map((s) => (s.monthIndex === monthIndex ? { ...s, ...patch } : s)),
    });
  },

  setMonthLayout: (monthIndex, layoutId) => {
    set({
      slots: get().slots.map((s) => (s.monthIndex === monthIndex ? { ...s, layoutId } : s)),
    });
  },

  selectedPreviewPage: 0,
  setSelectedPreviewPage: (selectedPreviewPage) => set({ selectedPreviewPage }),

  cover: {
    enabled: false,
    title: 'MI MARCA',
    subtitle: 'Calendario Comercial Oficial · Enero a Diciembre',
    includeBackAndSpine: false,
    spineMm: 6,
    heroPhotoIndex: 0,
  },
  updateCover: (patch) => set({ cover: { ...get().cover, ...patch } }),

  exportOptions: {
    individualPdfs: true,
    consolidatedPdf: true,
    highResPngs: true,
    includeCover: false,
    includeBleed3mm: true,
    includeCropMarks: true,
    cmykProfile: 'FOGRA39',
  },
  updateExportOptions: (patch) =>
    set({ exportOptions: { ...get().exportOptions, ...patch } }),

  savedProjects: loadSavedProjects(),
  saveCurrentProject: () => {
    const s = get();
    const entry: SavedProject = {
      id: `proj-${Date.now()}`,
      name: `${s.brandName || 'Proyecto'} (${s.year})`,
      savedAt: new Date().toISOString(),
      brandName: s.brandName,
      year: s.year,
      country: s.country,
      themeMode: s.themeMode,
      typography: s.typography,
      cinematicYellowLight: s.cinematicYellowLight,
      palette: s.palette,
    };
    const next = [entry, ...s.savedProjects.slice(0, 9)];
    try {
      localStorage.setItem(SAVED_PROJECTS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota
    }
    set({ savedProjects: next });
  },
  loadProjectConfig: (id) => {
    const proj = get().savedProjects.find((p) => p.id === id);
    if (!proj) return;
    set({
      brandName: proj.brandName,
      year: proj.year,
      country: proj.country,
      themeMode: proj.themeMode,
      typography: proj.typography,
      cinematicYellowLight: proj.cinematicYellowLight,
      palette: proj.palette,
    });
  },
  deleteSavedProject: (id) => {
    const next = get().savedProjects.filter((p) => p.id !== id);
    try {
      localStorage.setItem(SAVED_PROJECTS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    set({ savedProjects: next });
  },
}));
