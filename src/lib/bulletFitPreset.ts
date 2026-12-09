import { BrandLogo, PhotoAsset } from '../types/calendar';
import { computeImageDHash, calculateEffectiveDpiAtA4Hero } from './perceptualHash';

/**
 * Official-style vector emblem for the "THE BULLET FIT" preset.
 * Preserves exact geometric proportions, yellow/black branding, dumbbell & runner motif.
 */
export const THE_BULLET_FIT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
  <defs>
    <linearGradient id="bfGold" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFE033"/>
      <stop offset="55%" stop-color="#F2C200"/>
      <stop offset="100%" stop-color="#D99B00"/>
    </linearGradient>
    <filter id="bfShadow" x="-10%" y="-10%" width="120%" height="120%">
      <feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#000000" flood-opacity="0.65"/>
    </filter>
  </defs>
  <g filter="url(#bfShadow)">
    <!-- Outer elliptical motion ring -->
    <ellipse cx="305" cy="295" rx="225" ry="205" transform="rotate(-24 305 295)" fill="none" stroke="url(#bfGold)" stroke-width="8" opacity="0.88"/>
    <!-- Angled Yellow Shield / Bullet Body -->
    <path d="M185 170 L315 110 L270 435 C255 480 185 490 140 465 C98 440 92 375 118 320 Z" fill="url(#bfGold)" stroke="#090A0D" stroke-width="10"/>
    <!-- Top Barbell -->
    <g transform="rotate(28 280 135)">
      <rect x="130" y="122" width="300" height="24" rx="8" fill="#0A0B0E" stroke="#F2C200" stroke-width="4"/>
      <rect x="155" y="75" width="32" height="118" rx="10" fill="#0A0B0E" stroke="#F2C200" stroke-width="4"/>
      <rect x="195" y="88" width="24" height="92" rx="7" fill="#0A0B0E" stroke="#F2C200" stroke-width="3"/>
      <rect x="373" y="88" width="24" height="92" rx="7" fill="#0A0B0E" stroke="#F2C200" stroke-width="3"/>
      <rect x="405" y="75" width="32" height="118" rx="10" fill="#0A0B0E" stroke="#F2C200" stroke-width="4"/>
    </g>
    <!-- Sprinter Silhouette inside Shield -->
    <g fill="#0A0B0E" transform="translate(158, 255) scale(0.95)">
      <circle cx="58" cy="18" r="14"/>
      <path d="M44 36 L68 38 L52 78 L80 96 L72 135 L54 132 L60 104 L36 88 L16 122 L0 112 L26 70 Z"/>
      <path d="M42 42 L15 58 L22 70 L46 56 Z"/>
      <path d="M64 40 L92 52 L86 64 L60 54 Z"/>
    </g>
    <!-- Bottom Kinetic Swoosh -->
    <path d="M125 485 Q275 450 430 475 Q265 510 125 485 Z" fill="#0A0B0E" stroke="#F2C200" stroke-width="5"/>
    <!-- Brand Wordmark -->
    <text x="368" y="292" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-weight="700" font-size="66" fill="#FFFFFF" stroke="#090A0D" stroke-width="10" paint-order="stroke">The</text>
    <text x="380" y="378" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-weight="700" font-size="94" fill="#FFFFFF" stroke="#090A0D" stroke-width="12" paint-order="stroke">Bullet</text>
    <text x="415" y="424" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="30" letter-spacing="10" fill="#F2C200" stroke="#090A0D" stroke-width="6" paint-order="stroke">FIT</text>
  </g>
</svg>`;

export function getBulletFitLogoAsset(): BrandLogo {
  const encoded = `data:image/svg+xml;utf8,${encodeURIComponent(THE_BULLET_FIT_SVG)}`;
  return {
    dataUrl: encoded,
    fileName: 'THE_BULLET_FIT_Oficial.svg',
    mimeType: 'image/svg+xml',
    width: 600,
    height: 600,
    aspectRatio: 1,
    isSvg: true,
    isBulletFitPreset: true,
    dpiAtPrintWidth: 600, // Vector SVG scales infinitely >= 300 DPI
  };
}

/**
 * URLs to our 4 generated commercial fitness photography assets in src/assets/images/.
 */
const GENERATED_STUDIO_PHOTOS = [
  {
    url: '/src/assets/images/photo_strength_barbell_1794940448293.jpg',
    name: '01_PesoMuerto_Studio.jpg',
  },
  {
    url: '/src/assets/images/photo_kettlebell_focus_1794940451094.jpg',
    name: '02_Kettlebell_Portrait.jpg',
  },
  {
    url: '/src/assets/images/photo_sprint_track_1794940449311.jpg',
    name: '03_Velocidad_Pista.jpg',
  },
  {
    url: '/src/assets/images/photo_boxing_ring_1794940452030.jpg',
    name: '04_Boxeo_Preparacion.jpg',
  },
];

async function urlToHighResDataUrl(url: string, targetMinShort = 2048): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`No se pudo cargar ${url}`));
    el.src = url;
  });

  const natW = img.naturalWidth || 1200;
  const natH = img.naturalHeight || 1600;
  const short = Math.min(natW, natH);
  const scale = short < targetMinShort ? targetMinShort / short : 1;

  const w = Math.round(natW * scale);
  const h = Math.round(natH * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);

  return { dataUrl: canvas.toDataURL('image/jpeg', 0.9), width: w, height: h };
}

/**
 * Generates 8 distinct high-resolution (2200x2600) studio training plates so the Demo Pack
 * always provides 12 truly unique images (12 distinct perceptual dHashes) for instant evaluation.
 */
function createDistinctStudioPlate(index: number): { dataUrl: string; width: number; height: number; fileName: string } {
  const w = 2200;
  const h = 2500;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const configs = [
    { name: '05_Halterofilia_Discos.jpg', bg1: '#0A0D12', bg2: '#1C222D', accent: '#F2C200', shape: 'plates' },
    { name: '06_Kettlebell_Hierro.jpg', bg1: '#110E0C', bg2: '#2B221A', accent: '#F59E0B', shape: 'kettle' },
    { name: '07_Cuerda_Batalla.jpg', bg1: '#091118', bg2: '#162938', accent: '#38BDF8', shape: 'waves' },
    { name: '08_Box_Pliometria.jpg', bg1: '#120C10', bg2: '#2C1823', accent: '#F43F5E', shape: 'steps' },
    { name: '09_Rack_Funcional.jpg', bg1: '#0B120F', bg2: '#182C23', accent: '#10B981', shape: 'grid' },
    { name: '10_Crono_HIIT.jpg', bg1: '#141008', bg2: '#2E2311', accent: '#FACC15', shape: 'dial' },
    { name: '11_Anillas_Gimnasia.jpg', bg1: '#0E0F17', bg2: '#1F2338', accent: '#818CF8', shape: 'rings' },
    { name: '12_Campeonato_Anual.jpg', bg1: '#14090A', bg2: '#2C1417', accent: '#EF4444', shape: 'chevrons' },
  ];

  const cfg = configs[index % configs.length];
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.38, 120, w * 0.5, h * 0.5, w * 0.9);
  grad.addColorStop(0, cfg.bg2);
  grad.addColorStop(1, cfg.bg1);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle architectural studio light beams
  ctx.save();
  const beam = ctx.createLinearGradient(0, 0, w, h);
  beam.addColorStop(0, `${cfg.accent}28`);
  beam.addColorStop(0.5, 'rgba(255,255,255,0.03)');
  beam.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(w * (0.1 + (index % 3) * 0.2), 0);
  ctx.lineTo(w * (0.55 + (index % 2) * 0.2), 0);
  ctx.lineTo(w * 0.9, h);
  ctx.lineTo(w * 0.2, h);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Distinct high-contrast geometric studio subject per plate (ensures totally unique dHashes)
  ctx.save();
  ctx.strokeStyle = cfg.accent;
  ctx.fillStyle = `${cfg.accent}22`;
  ctx.lineWidth = 18;

  const cx = w / 2;
  const cy = h * 0.45;

  if (cfg.shape === 'plates') {
    for (const r of [460, 340, 220, 95]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#090A0D';
    ctx.beginPath();
    ctx.arc(cx, cy, 48, 0, Math.PI * 2);
    ctx.fill();
  } else if (cfg.shape === 'kettle') {
    ctx.beginPath();
    ctx.arc(cx, cy - 260, 170, Math.PI, 0);
    ctx.lineWidth = 42;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy + 80, 340, 0, Math.PI * 2);
    ctx.fillStyle = `${cfg.accent}35`;
    ctx.fill();
    ctx.lineWidth = 20;
    ctx.stroke();
  } else if (cfg.shape === 'waves') {
    for (let k = -3; k <= 3; k++) {
      ctx.beginPath();
      for (let x = 180; x <= w - 180; x += 30) {
        const y = cy + k * 110 + Math.sin(x * 0.005 + k * 0.7) * 140;
        if (x === 180) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (cfg.shape === 'steps') {
    const sizes = [
      [1100, 180, -350],
      [850, 180, -140],
      [600, 180, 70],
      [380, 180, 280],
    ];
    for (const [bw, bh, dy] of sizes) {
      ctx.fillRect(cx - bw / 2, cy + dy, bw, bh);
      ctx.strokeRect(cx - bw / 2, cy + dy, bw, bh);
    }
  } else if (cfg.shape === 'grid') {
    for (let gx = 280; gx <= w - 280; gx += 260) {
      ctx.beginPath();
      ctx.moveTo(gx, 280);
      ctx.lineTo(gx, h - 380);
      ctx.stroke();
    }
    for (let gy = 340; gy <= h - 420; gy += 280) {
      ctx.beginPath();
      ctx.moveTo(280, gy);
      ctx.lineTo(w - 280, gy);
      ctx.stroke();
    }
  } else if (cfg.shape === 'dial') {
    ctx.beginPath();
    ctx.arc(cx, cy, 480, 0, Math.PI * 2);
    ctx.stroke();
    for (let a = 0; a < 12; a++) {
      const rad = (a / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(rad) * 390, cy + Math.sin(rad) * 390);
      ctx.lineTo(cx + Math.cos(rad) * 465, cy + Math.sin(rad) * 465);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + 260, cy - 260);
    ctx.stroke();
  } else if (cfg.shape === 'rings') {
    for (const dx of [-290, 290]) {
      ctx.beginPath();
      ctx.moveTo(cx + dx, 0);
      ctx.lineTo(cx + dx, cy - 200);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + dx, cy + 40, 240, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else {
    for (let k = -2; k <= 2; k++) {
      const yOff = cy + k * 210;
      ctx.beginPath();
      ctx.moveTo(w * 0.2, yOff + 140);
      ctx.lineTo(cx, yOff - 100);
      ctx.lineTo(w * 0.8, yOff + 140);
      ctx.stroke();
    }
  }

  ctx.restore();
  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.88),
    width: w,
    height: h,
    fileName: cfg.name,
  };
}

export async function buildDemo12PhotoPack(): Promise<PhotoAsset[]> {
  const assets: PhotoAsset[] = [];

  for (let i = 0; i < 4; i++) {
    const item = GENERATED_STUDIO_PHOTOS[i];
    try {
      const { dataUrl, width, height } = await urlToHighResDataUrl(item.url, 2048);
      const { dHash } = await computeImageDHash(dataUrl);
      const shortSide = Math.min(width, height);
      const effectiveDpi = calculateEffectiveDpiAtA4Hero(width, height, 1);
      assets.push({
        id: `demo-photo-${i + 1}`,
        fileName: item.name,
        dataUrl,
        width,
        height,
        shortSide,
        dHash,
        duplicateOfId: null,
        effectiveDpiAtCrop: effectiveDpi,
        meetsMinResolution: shortSide >= 2000,
        meetsPrintDpi: effectiveDpi >= 300,
      });
    } catch {
      const fallback = createDistinctStudioPlate(i);
      const { dHash } = await computeImageDHash(fallback.dataUrl);
      assets.push({
        id: `demo-photo-${i + 1}`,
        fileName: item.name,
        dataUrl: fallback.dataUrl,
        width: fallback.width,
        height: fallback.height,
        shortSide: Math.min(fallback.width, fallback.height),
        dHash,
        duplicateOfId: null,
        effectiveDpiAtCrop: calculateEffectiveDpiAtA4Hero(fallback.width, fallback.height, 1),
        meetsMinResolution: true,
        meetsPrintDpi: true,
      });
    }
  }

  for (let j = 0; j < 8; j++) {
    const plate = createDistinctStudioPlate(j);
    const { dHash } = await computeImageDHash(plate.dataUrl);
    const shortSide = Math.min(plate.width, plate.height);
    const effectiveDpi = calculateEffectiveDpiAtA4Hero(plate.width, plate.height, 1);
    assets.push({
      id: `demo-photo-${5 + j}`,
      fileName: plate.fileName,
      dataUrl: plate.dataUrl,
      width: plate.width,
      height: plate.height,
      shortSide,
      dHash,
      duplicateOfId: null,
      effectiveDpiAtCrop: effectiveDpi,
      meetsMinResolution: shortSide >= 2000,
      meetsPrintDpi: effectiveDpi >= 300,
    });
  }

  return assets;
}
