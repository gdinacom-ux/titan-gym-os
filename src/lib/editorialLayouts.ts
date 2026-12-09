import { EditorialLayoutId, TypographyPresetId } from '../types/calendar';

export interface EditorialLayoutSpec {
  id: EditorialLayoutId;
  title: string;
  subtitle: string;
  /** Photo upper zone height as % of trim height (297mm): strictly between 55 and 60 */
  photoZonePct: number;
  logoCorner: 'top-left' | 'top-right';
  /** Photographic treatment preset */
  photoTreatment: 'high-contrast' | 'warm-rim' | 'clean-studio' | 'dramatic-vignette';
  /** Geometric mask style for the photo container */
  maskStyle:
    | 'diagonal-bottom'
    | 'split-inset'
    | 'vignette-bleed'
    | 'arch-frame'
    | 'horizon-step'
    | 'pillar-right'
    | 'fade-horizon'
    | 'double-border'
    | 'swiss-clean'
    | 'chamfer-cut'
    | 'asymmetric-right'
    | 'gala-frame';
  bannerStyle: 'skewed-bar' | 'editorial-rule' | 'centered-display' | 'left-spine' | 'clean-block';
}

export const EDITORIAL_LAYOUTS: EditorialLayoutSpec[] = [
  {
    id: 'diagonal-velocity',
    title: '01. Diagonal Velocity',
    subtitle: 'Banda diagonal metálica, logotipo esquina superior izquierda y acento angular.',
    photoZonePct: 57.5,
    logoCorner: 'top-left',
    photoTreatment: 'high-contrast',
    maskStyle: 'diagonal-bottom',
    bannerStyle: 'skewed-bar',
  },
  {
    id: 'editorial-split',
    title: '02. Editorial Split Mask',
    subtitle: 'Encuadre asimétrico con filete vertical y año en margen editorial.',
    photoZonePct: 56,
    logoCorner: 'top-right',
    photoTreatment: 'clean-studio',
    maskStyle: 'split-inset',
    bannerStyle: 'editorial-rule',
  },
  {
    id: 'cinema-vignette',
    title: '03. Cinema Vignette',
    subtitle: 'Viñeta radial cinematográfica con titular centrado sobre banda limpia.',
    photoZonePct: 58,
    logoCorner: 'top-left',
    photoTreatment: 'dramatic-vignette',
    maskStyle: 'vignette-bleed',
    bannerStyle: 'centered-display',
  },
  {
    id: 'gallery-arch',
    title: '04. Gallery Arch Frame',
    subtitle: 'Marco superior de galería con aire perimetral y bloque tipográfico lateral.',
    photoZonePct: 56.5,
    logoCorner: 'top-right',
    photoTreatment: 'clean-studio',
    maskStyle: 'arch-frame',
    bannerStyle: 'clean-block',
  },
  {
    id: 'horizon-cut',
    title: '05. Horizon Cut',
    subtitle: 'Corte horizontal escalonado con insignia de año flotante en zona segura.',
    photoZonePct: 57,
    logoCorner: 'top-left',
    photoTreatment: 'warm-rim',
    maskStyle: 'horizon-step',
    bannerStyle: 'editorial-rule',
  },
  {
    id: 'monolith-pillar',
    title: '06. Monolith Pillar',
    subtitle: 'Columna tipográfica vertical izquierda combinada con retrato en 10 columnas.',
    photoZonePct: 58,
    logoCorner: 'top-right',
    photoTreatment: 'high-contrast',
    maskStyle: 'pillar-right',
    bannerStyle: 'left-spine',
  },
  {
    id: 'noir-spotlight',
    title: '07. Noir Spotlight',
    subtitle: 'Transición degradada suave al lienzo con numeral de mes editorial.',
    photoZonePct: 58.5,
    logoCorner: 'top-left',
    photoTreatment: 'dramatic-vignette',
    maskStyle: 'fade-horizon',
    bannerStyle: 'centered-display',
  },
  {
    id: 'geometric-duet',
    title: '08. Geometric Duet',
    subtitle: 'Doble línea técnica de precisión con barra bicolor de mes y año.',
    photoZonePct: 56,
    logoCorner: 'top-right',
    photoTreatment: 'clean-studio',
    maskStyle: 'double-border',
    bannerStyle: 'clean-block',
  },
  {
    id: 'swiss-grid',
    title: '09. Swiss Grid Classic',
    subtitle: 'Retícula suiza de 12 columnas con divisores finos y alineación estricta.',
    photoZonePct: 55.5,
    logoCorner: 'top-left',
    photoTreatment: 'clean-studio',
    maskStyle: 'swiss-clean',
    bannerStyle: 'editorial-rule',
  },
  {
    id: 'studio-rim',
    title: '10. Studio Rim Glow',
    subtitle: 'Corte biselado inferior con acento perimetral sutil y transición limpia.',
    photoZonePct: 57.5,
    logoCorner: 'top-right',
    photoTreatment: 'warm-rim',
    maskStyle: 'chamfer-cut',
    bannerStyle: 'skewed-bar',
  },
  {
    id: 'asymmetric-column',
    title: '11. Asymmetric Column',
    subtitle: 'Retrato desplazado a la derecha con bloque editorial izquierdo.',
    photoZonePct: 57,
    logoCorner: 'top-left',
    photoTreatment: 'high-contrast',
    maskStyle: 'asymmetric-right',
    bannerStyle: 'left-spine',
  },
  {
    id: 'gala-finale',
    title: '12. Gala Finale',
    subtitle: 'Composición de cierre anual con marco fino metálico y cabecera solemne.',
    photoZonePct: 58,
    logoCorner: 'top-right',
    photoTreatment: 'dramatic-vignette',
    maskStyle: 'gala-frame',
    bannerStyle: 'centered-display',
  },
];

export function getLayoutById(id: EditorialLayoutId): EditorialLayoutSpec {
  return EDITORIAL_LAYOUTS.find((l) => l.id === id) ?? EDITORIAL_LAYOUTS[0];
}

export const TYPOGRAPHY_PRESETS: Record<
  TypographyPresetId,
  {
    label: string;
    description: string;
    displayFont: string;
    bodyFont: string;
    monoFont: string;
  }
> = {
  athletic: {
    label: 'Atlético Condensado',
    description: 'Oswald Bold + Plus Jakarta Sans — Impacto comercial de alto contraste.',
    displayFont: '"Oswald", "Outfit", sans-serif',
    bodyFont: '"Plus Jakarta Sans", sans-serif',
    monoFont: '"JetBrains Mono", monospace',
  },
  luxury: {
    label: 'Editorial Lujo',
    description: 'Playfair Display + Plus Jakarta Sans — Elegancia de revista internacional.',
    displayFont: '"Playfair Display", Georgia, serif',
    bodyFont: '"Plus Jakarta Sans", sans-serif',
    monoFont: '"JetBrains Mono", monospace',
  },
  swiss: {
    label: 'Suizo Arquitectónico',
    description: 'Outfit Bold + Plus Jakarta Sans — Precisión corporativa y minimalismo.',
    displayFont: '"Outfit", sans-serif',
    bodyFont: '"Plus Jakarta Sans", sans-serif',
    monoFont: '"JetBrains Mono", monospace',
  },
};
