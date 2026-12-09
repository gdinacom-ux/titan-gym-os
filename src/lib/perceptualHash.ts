/**
 * Computes a 64-bit Difference Hash (dHash) from an image DataURL.
 * Resizes to 9x8 grayscale and compares horizontal adjacent pixel luminance.
 * Used strictly to guarantee 12 distinct user photographs without duplicates.
 */
export async function computeImageDHash(dataUrl: string): Promise<{
  dHash: string;
  width: number;
  height: number;
}> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Error al decodificar la imagen.'));
    el.src = dataUrl;
  });

  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;

  const canvas = document.createElement('canvas');
  canvas.width = 9;
  canvas.height = 8;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D no disponible');

  ctx.drawImage(img, 0, 0, 9, 8);
  const { data } = ctx.getImageData(0, 0, 9, 8);

  const gray = new Float32Array(9 * 8);
  for (let i = 0; i < 9 * 8; i++) {
    const idx = i * 4;
    gray[i] = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
  }

  let bits = '';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = gray[y * 9 + x];
      const right = gray[y * 9 + x + 1];
      bits += left > right ? '1' : '0';
    }
  }

  // Convert 64 binary bits to 16-char hex string
  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }

  return { dHash: hex, width, height };
}

export function hammingDistanceHex(hashA: string, hashB: string): number {
  if (hashA.length !== hashB.length) return 64;
  let dist = 0;
  for (let i = 0; i < hashA.length; i++) {
    const xor = parseInt(hashA[i], 16) ^ parseInt(hashB[i], 16);
    // Count set bits in 4-bit nibble
    dist += ((xor & 1) + ((xor >> 1) & 1) + ((xor >> 2) & 1) + ((xor >> 3) & 1));
  }
  return dist;
}

/**
 * Estimates effective DPI when the photo fills the A4 58% top hero zone (210mm x 172mm).
 */
export function calculateEffectiveDpiAtA4Hero(
  imgWidth: number,
  imgHeight: number,
  zoom = 1,
): number {
  // Target physical print zone: 210mm (~8.27 in) wide x 172mm (~6.77 in) tall
  const targetWidthInches = 210 / 25.4;
  const targetHeightInches = 172 / 25.4;
  const dpiW = imgWidth / zoom / targetWidthInches;
  const dpiH = imgHeight / zoom / targetHeightInches;
  return Math.round(Math.min(dpiW, dpiH));
}
