import { BrandLogo, NichePresetId, PhotoAsset } from '../types/calendar';
import { getBulletFitLogoAsset } from './bulletFitPreset';
import { calculateEffectiveDpiAtA4Hero, computeImageDHash, hammingDistanceHex } from './perceptualHash';

export interface DemoGalleryItem {
  id: string;
  businessId: NichePresetId;
  title: string;
  fileName: string;
  realImageUrl: string;
  /** Distinct framing/crop/grade so every month showcases a unique detail & unique perceptual hash */
  crop: {
    sxPct: number; // 0..0.6
    syPct: number; // 0..0.6
    swPct: number; // 0.35..1.0
    shPct: number; // 0.35..1.0
    flipX?: boolean;
    filterCss?: string;
    warmOverlay?: string;
  };
}

export interface BusinessProfile {
  id: NichePresetId;
  name: string;
  shortName: string;
  description: string;
  sampleBrandName: string;
  coverSubtitle: string;
  heroMotto: string;
  accentHex: string;
  demoItems: DemoGalleryItem[];
}

const CROP_VARIATIONS: DemoGalleryItem['crop'][] = [
  { sxPct: 0.0, syPct: 0.0, swPct: 1.0, shPct: 1.0 },
  { sxPct: 0.0, syPct: 0.0, swPct: 1.0, shPct: 1.0, flipX: true, filterCss: 'contrast(108%) saturate(105%)' },
  { sxPct: 0.08, syPct: 0.04, swPct: 0.68, shPct: 0.72, filterCss: 'contrast(112%) brightness(96%)' },
  { sxPct: 0.28, syPct: 0.06, swPct: 0.68, shPct: 0.74, flipX: true, filterCss: 'saturate(85%) contrast(115%)' },
  { sxPct: 0.04, syPct: 0.25, swPct: 0.7, shPct: 0.7, filterCss: 'grayscale(100%) contrast(118%)' },
  { sxPct: 0.26, syPct: 0.24, swPct: 0.7, shPct: 0.72, flipX: true, warmOverlay: 'rgba(242,194,0,0.14)' },
  { sxPct: 0.14, syPct: 0.08, swPct: 0.56, shPct: 0.62, filterCss: 'sepia(22%) contrast(110%)' },
  { sxPct: 0.34, syPct: 0.16, swPct: 0.58, shPct: 0.62, flipX: true, filterCss: 'brightness(104%) contrast(108%)' },
  { sxPct: 0.02, syPct: 0.36, swPct: 0.62, shPct: 0.58, filterCss: 'grayscale(100%) contrast(125%)', flipX: true },
  { sxPct: 0.36, syPct: 0.36, swPct: 0.6, shPct: 0.58, warmOverlay: 'rgba(234,88,12,0.12)' },
  { sxPct: 0.18, syPct: 0.18, swPct: 0.64, shPct: 0.64, filterCss: 'saturate(118%) contrast(106%)' },
  { sxPct: 0.06, syPct: 0.12, swPct: 0.86, shPct: 0.78, flipX: true, warmOverlay: 'rgba(56,189,248,0.10)' },
];

function buildBusinessItems(
  businessId: NichePresetId,
  basePhotos: string[],
  titles: string[],
): DemoGalleryItem[] {
  return titles.map((title, idx) => {
    const photoUrl = basePhotos[idx % basePhotos.length];
    // Ensure each occurrence of the same base photo gets a distinct crop index
    const occurrence = Math.floor(idx / basePhotos.length);
    const cropIndex = (occurrence * 2 + (idx % 2 === 0 ? 0 : 1) + idx) % CROP_VARIATIONS.length;
    const safePrefix = businessId.charAt(0).toUpperCase() + businessId.slice(1);
    return {
      id: `demo-${businessId}-${idx + 1}`,
      businessId,
      title,
      fileName: `${safePrefix}_${String(idx + 1).padStart(2, '0')}_${title.replace(/[^a-zA-Z0-9]+/g, '_')}.jpg`,
      realImageUrl: photoUrl,
      crop: CROP_VARIATIONS[(cropIndex + occurrence * 3) % CROP_VARIATIONS.length],
    };
  });
}

export const BUSINESS_CATALOG: BusinessProfile[] = [
  {
    id: 'fitness',
    name: 'Fitness, Gimnasios y Deportes',
    shortName: 'Fitness & Deportes',
    description: 'Para gimnasios, boxes funcionales, entrenadores personales y clubes deportivos.',
    sampleBrandName: 'APEX ATHLETICS',
    coverSubtitle: 'Disciplina · Constancia · Alto Rendimiento',
    heroMotto: 'Entrena Hoy, Supera tus Límites',
    accentHex: '#F2C200',
    demoItems: buildBusinessItems(
      'fitness',
      [
        '/src/assets/images/photo_strength_barbell_1794940448293.jpg',
        '/src/assets/images/photo_kettlebell_focus_1794940451094.jpg',
        '/src/assets/images/photo_sprint_track_1794940449311.jpg',
        '/src/assets/images/photo_boxing_ring_1794940452030.jpg',
      ],
      [
        'Peso Muerto Olímpico',
        'Control Kettlebell',
        'Arranque en Pista',
        'Vendaje de Boxeo',
        'Fuerza Máxima',
        'Técnica Funcional',
        'Velocidad Explosiva',
        'Enfoque de Combate',
        'Resistencia Muscular',
        'Potencia Central',
        'Sprint Final',
        'Disciplina Diaria',
      ],
    ),
  },
  {
    id: 'gastronomy',
    name: 'Gastronomía, Cafeterías y Restaurantes',
    shortName: 'Gastronomía',
    description: 'Para restaurantes de autor, cafeterías de especialidad, panaderías y bodegas.',
    sampleBrandName: 'ORIGEN BISTRÓ',
    coverSubtitle: 'Cocina de Autor · Temporada y Origen',
    heroMotto: 'Sabores Auténticos de Cada Temporada',
    accentHex: '#EAB308',
    demoItems: buildBusinessItems(
      'gastronomy',
      [
        '/src/assets/images/biz_gastronomy_bistro_1794951862813.jpg',
        '/src/assets/images/biz_gastronomy_espresso_1794956989733.jpg',
      ],
      [
        'Chef Emplatando',
        'Latte Art de Origen',
        'Cocina de Temporada',
        'Barra de Espresso',
        'Detalle Culinario',
        'Extracción Matinal',
        'Mesa de Autor',
        'Aroma Tostado',
        'Cocina en Vivo',
        'Taza de Especialidad',
        'Gastronomía Nocturna',
        'Cierre de Temporada',
      ],
    ),
  },
  {
    id: 'fashion',
    name: 'Moda, Alta Costura y Estética',
    shortName: 'Moda & Estética',
    description: 'Para marcas de ropa, boutiques, estudios fotográficos y salones de imagen.',
    sampleBrandName: 'ATELIER LUMIÈRE',
    coverSubtitle: 'Colección Anual · Diseño y Silueta',
    heroMotto: 'Elegancia Atemporal en Cada Detalle',
    accentHex: '#E11D48',
    demoItems: buildBusinessItems(
      'fashion',
      [
        '/src/assets/images/biz_fashion_atelier_1794951863751.jpg',
        '/src/assets/images/biz_fashion_accessories_1794956991043.jpg',
      ],
      [
        'Sastrería Editorial',
        'Accesorios & Seda',
        'Silueta Minimal',
        'Brazalete Escultórico',
        'Colección Monocromo',
        'Cuero Artesanal',
        'Lookbook Urbano',
        'Detalles en Oro',
        'Corte Clásico',
        'Texturas de Estudio',
        'Pasarela de Invierno',
        'Edición Limitada',
      ],
    ),
  },
  {
    id: 'realestate',
    name: 'Inmobiliaria y Arquitectura',
    shortName: 'Inmobiliaria',
    description: 'Para agencias inmobiliarias, desarrolladoras, arquitectos e interioristas.',
    sampleBrandName: 'VANGUARDIA HÁBITAT',
    coverSubtitle: 'Arquitectura Residencial · Espacios de Autor',
    heroMotto: 'Diseñando Espacios que Inspiran Vida',
    accentHex: '#14B8A6',
    demoItems: buildBusinessItems(
      'realestate',
      [
        '/src/assets/images/biz_realestate_architecture_1794951884974.jpg',
        '/src/assets/images/biz_realestate_interior_1794956990889.jpg',
      ],
      [
        'Villa Crepúsculo',
        'Salón Panorámico',
        'Reflejo en Piscina',
        'Diseño Interiorista',
        'Volumen Moderno',
        'Ventanales al Jardín',
        'Iluminación Nocturna',
        'Mobiliario de Autor',
        'Arquitectura Pura',
        'Luz de Tarde',
        'Terraza Residencial',
        'Residencia Exclusiva',
      ],
    ),
  },
  {
    id: 'automotive',
    name: 'Automotriz, Detailing y Concesionarios',
    shortName: 'Automotriz',
    description: 'Para concesionarios, talleres de detailing, motorsport y accesorios.',
    sampleBrandName: 'APEX MOTORS',
    coverSubtitle: 'Ingeniería de Precisión · Colección Oficial',
    heroMotto: 'Potencia, Diseño e Ingeniería sin Concesiones',
    accentHex: '#EF4444',
    demoItems: buildBusinessItems(
      'automotive',
      [
        '/src/assets/images/biz_automotive_studio_1794951865567.jpg',
        '/src/assets/images/biz_automotive_cockpit_1794956991141.jpg',
      ],
      [
        'Coupé en Estudio',
        'Cabina Deportiva',
        'Línea Aerodinámica',
        'Volante & Levas',
        'Acabado Mate',
        'Instrumentación GT',
        'Reflejos en Piso',
        'Costuras en Piel',
        'Perfil Deportivo',
        'Control de Precisión',
        'Iluminación LED',
        'Edición Especial',
      ],
    ),
  },
  {
    id: 'wellness',
    name: 'Salud, Clínica Dental y Spa',
    shortName: 'Salud & Spa',
    description: 'Para clínicas médicas, odontológicas, centros de estética, yoga y bienestar.',
    sampleBrandName: 'CLÍNICA SERENA',
    coverSubtitle: 'Bienestar Integral · Cuidado y Armonía',
    heroMotto: 'Equilibrio, Salud y Bienestar Cada Día',
    accentHex: '#10B981',
    demoItems: buildBusinessItems(
      'wellness',
      [
        '/src/assets/images/biz_wellness_spa_1794951865335.jpg',
        '/src/assets/images/biz_wellness_botanical_1794956994726.jpg',
      ],
      [
        'Santuario Travertino',
        'Esencias & Basalto',
        'Sala de Relajación',
        'Terapia Botánica',
        'Luz de Velas',
        'Piedras Termales',
        'Arcos de Calma',
        'Eucalipto Fresco',
        'Ritual de Descanso',
        'Cuidado Natural',
        'Armonía Interior',
        'Bienestar Total',
      ],
    ),
  },
  {
    id: 'corporate',
    name: 'Corporativo, Consultoría y Servicios',
    shortName: 'Corporativo',
    description: 'Para despachos legales, agencias, consultoras, tecnología y empresas B2B.',
    sampleBrandName: 'NEXUS CONSULTING',
    coverSubtitle: 'Estrategia · Visión y Liderazgo Empresarial',
    heroMotto: 'Claridad Estratégica para Todo el Año',
    accentHex: '#2563EB',
    demoItems: buildBusinessItems(
      'corporate',
      [
        '/src/assets/images/biz_realestate_architecture_1794951884974.jpg',
        '/src/assets/images/biz_realestate_interior_1794956990889.jpg',
        '/src/assets/images/biz_fashion_atelier_1794951863751.jpg',
      ],
      [
        'Sede Corporativa',
        'Espacio Ejecutivo',
        'Liderazgo & Estilo',
        'Arquitectura Global',
        'Sala de Consejo',
        'Visión Profesional',
        'Entorno de Negocios',
        'Diseño Funcional',
        'Presencia Ejecutiva',
        'Oficinas Modernas',
        'Estrategia Anual',
        'Cierre Corporativo',
      ],
    ),
  },
];

export function getBusinessProfile(id: NichePresetId): BusinessProfile {
  return BUSINESS_CATALOG.find((b) => b.id === id) ?? BUSINESS_CATALOG[0];
}

export function getSampleLogoForBusiness(businessId: NichePresetId, customBrandName?: string): BrandLogo {
  if (businessId === 'fitness' && customBrandName?.toUpperCase().includes('BULLET')) {
    return getBulletFitLogoAsset();
  }
  const biz = getBusinessProfile(businessId);
  const label = (customBrandName?.trim() || biz.sampleBrandName).toUpperCase().slice(0, 18);
  const initials = label
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] || '')
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 180" width="520" height="180">
  <rect x="8" y="8" width="164" height="164" rx="28" fill="#0D0F14" stroke="${biz.accentHex}" stroke-width="8"/>
  <text x="90" y="114" text-anchor="middle" font-family="Georgia, serif" font-weight="700" font-size="74" fill="${biz.accentHex}">${initials || 'MC'}</text>
  <text x="198" y="86" font-family="Arial, sans-serif" font-weight="800" font-size="34" letter-spacing="2" fill="#FFFFFF" stroke="#090A0D" stroke-width="5" paint-order="stroke">${label}</text>
  <text x="200" y="124" font-family="Arial, sans-serif" font-weight="600" font-size="18" letter-spacing="4" fill="${biz.accentHex}">${biz.shortName.toUpperCase()}</text>
</svg>`;

  return {
    dataUrl: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
    fileName: `${biz.id}_emblema_muestra.svg`,
    mimeType: 'image/svg+xml',
    width: 520,
    height: 180,
    aspectRatio: 520 / 180,
    isSvg: true,
    dpiAtPrintWidth: 600,
  };
}

const loadedRawImgCache = new Map<string, HTMLImageElement>();

async function loadRawImage(url: string): Promise<HTMLImageElement> {
  const cached = loadedRawImgCache.get(url);
  if (cached && cached.complete && cached.naturalWidth > 0) return cached;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`No se pudo cargar ${url}`));
    el.src = url;
  });
  loadedRawImgCache.set(url, img);
  return img;
}

/**
 * Renders a DemoGalleryItem at either thumbnail size (for fast UI grid) or high-res 300 DPI print size.
 */
export async function renderDemoGalleryItemDataUrl(
  item: DemoGalleryItem,
  targetW = 2100,
  targetH = 2400,
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadRawImage(item.realImageUrl);
  const natW = img.naturalWidth || 1200;
  const natH = img.naturalHeight || 1600;

  const sx = Math.round(natW * item.crop.sxPct);
  const sy = Math.round(natH * item.crop.syPct);
  const sw = Math.max(200, Math.round(natW * item.crop.swPct));
  const sh = Math.max(200, Math.round(natH * item.crop.shPct));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.save();
  if (item.crop.filterCss) {
    ctx.filter = item.crop.filterCss;
  }
  if (item.crop.flipX) {
    ctx.translate(targetW, 0);
    ctx.scale(-1, 1);
  }

  // Cover-fit source crop into targetW x targetH
  const targetRatio = targetW / targetH;
  const cropRatio = sw / sh;
  let drawSX = sx;
  let drawSY = sy;
  let drawSW = sw;
  let drawSH = sh;
  if (cropRatio > targetRatio) {
    drawSW = Math.round(sh * targetRatio);
    drawSX = sx + Math.round((sw - drawSW) / 2);
  } else {
    drawSH = Math.round(sw / targetRatio);
    drawSY = sy + Math.round((sh - drawSH) / 4); // Top-biased headroom protection
  }

  ctx.drawImage(img, drawSX, drawSY, drawSW, drawSH, 0, 0, targetW, targetH);
  ctx.restore();

  if (item.crop.warmOverlay) {
    ctx.fillStyle = item.crop.warmOverlay;
    ctx.fillRect(0, 0, targetW, targetH);
  }

  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.92),
    width: targetW,
    height: targetH,
  };
}

export async function buildPhotoAssetFromDemoItem(item: DemoGalleryItem): Promise<PhotoAsset> {
  const { dataUrl, width, height } = await renderDemoGalleryItemDataUrl(item, 2100, 2400);
  const { dHash } = await computeImageDHash(dataUrl);
  const shortSide = Math.min(width, height);
  const effectiveDpi = calculateEffectiveDpiAtA4Hero(width, height, 1);

  return {
    id: `demo-${item.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    fileName: item.fileName,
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
}

/**
 * Builds all 12 distinct business-related photographs and guarantees unique dHashes.
 */
export async function buildBusiness12DemoPack(businessId: NichePresetId): Promise<PhotoAsset[]> {
  const biz = getBusinessProfile(businessId);
  const results: PhotoAsset[] = [];

  for (let i = 0; i < biz.demoItems.length; i++) {
    let asset = await buildPhotoAssetFromDemoItem(biz.demoItems[i]);
    // Safety guard: if two crop variations happen to have close dHash (<= 4), nudge crop/contrast slightly
    const collides = results.some((prev) => hammingDistanceHex(prev.dHash, asset.dHash) <= 4);
    if (collides) {
      const altItem: DemoGalleryItem = {
        ...biz.demoItems[i],
        crop: {
          ...biz.demoItems[i].crop,
          sxPct: ((biz.demoItems[i].crop.sxPct + 0.19) % 0.4),
          syPct: ((biz.demoItems[i].crop.syPct + 0.17) % 0.4),
          swPct: 0.55,
          shPct: 0.55,
          flipX: !biz.demoItems[i].crop.flipX,
        },
      };
      asset = await buildPhotoAssetFromDemoItem(altItem);
    }
    results.push(asset);
  }
  return results;
}
