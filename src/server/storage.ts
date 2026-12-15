import 'dotenv/config';
import crypto from 'crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const BUCKET = process.env.SUPABASE_STORAGE_BUCKET || 'titan-media';

let supabaseAdmin: SupabaseClient | null = null;

function getSupabaseAdmin(): SupabaseClient {
  if (supabaseAdmin) return supabaseAdmin;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Configura SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY para subir archivos multimedia.');
  }
  supabaseAdmin = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
  realtime: {
    params: {
      eventsPerSecond: 0
    }
  }
});
  return supabaseAdmin;
}

let ensureBucketPromise: Promise<void> | null = null;

async function ensurePublicBucket(client: SupabaseClient): Promise<void> {
  if (!ensureBucketPromise) {
    ensureBucketPromise = (async () => {
      const { error } = await client.storage.createBucket(BUCKET, {
        public: true,
        fileSizeLimit: 15 * 1024 * 1024,
      });
      if (error && !/already exists|duplicate/i.test(error.message)) {
        throw new Error(`No se pudo crear el bucket "${BUCKET}" en Supabase Storage: ${error.message}`);
      }
    })().finally(() => {
      ensureBucketPromise = null;
    });
  }
  await ensureBucketPromise;
}

export type AllowedImageFormat = 'png' | 'jpeg' | 'webp' | 'gif';

export interface DetectedImageSignature {
  format: AllowedImageFormat;
  contentType: string;
  extension: string;
}

/**
 * Inspects the leading binary Magic Bytes of an image buffer:
 *  - PNG:  89 50 4E 47
 *  - JPEG: FF D8 FF
 *  - WEBP: 52 49 46 46 .... 57 45 42 50 (RIFF ... WEBP)
 *  - GIF:  47 49 46 38 37|39 61 (GIF87a / GIF89a)
 */
export function detectImageMagicBytes(buffer: Buffer): DetectedImageSignature | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null;

  // PNG: 89 50 4E 47
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return { format: 'png', contentType: 'image/png', extension: 'png' };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { format: 'jpeg', contentType: 'image/jpeg', extension: 'jpg' };
  }

  // WEBP: 52 49 46 46 (RIFF) + bytes 8..11 = 57 45 42 50 (WEBP)
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { format: 'webp', contentType: 'image/webp', extension: 'webp' };
  }

  // GIF: 47 49 46 38 (GIF8) followed by 7a (GIF87a) or 9a (GIF89a)
  if (
    buffer.length >= 6 &&
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38 &&
    (buffer[4] === 0x37 || buffer[4] === 0x39) &&
    buffer[5] === 0x61
  ) {
    return { format: 'gif', contentType: 'image/gif', extension: 'gif' };
  }

  return null;
}

export function validateImageMagicBytes(
  buffer: Buffer,
  allowedFormats: AllowedImageFormat[] = ['png', 'jpeg', 'webp', 'gif'],
): DetectedImageSignature | null {
  const detected = detectImageMagicBytes(buffer);
  if (!detected) return null;
  return allowedFormats.includes(detected.format) ? detected : null;
}

export async function uploadToSupabaseStorage(params: {
  buffer: Buffer;
  contentType: string;
  folder: string;
  extension: string;
}): Promise<string> {
  if (params.contentType.startsWith('image/')) {
    const detected = validateImageMagicBytes(params.buffer);
    if (!detected) {
      throw new Error('Firma binaria inválida: el archivo no corresponde a una imagen PNG, JPEG, WEBP o GIF válida.');
    }
  }

  const client = getSupabaseAdmin();
  const safeFolder = params.folder.replace(/[^a-zA-Z0-9/_-]/g, '').replace(/^\/+|\/+$/g, '') || 'media';
  const safeExt = params.extension.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin';
  const objectPath = `${safeFolder}/${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${safeExt}`;

  const uploadOnce = () =>
    client.storage.from(BUCKET).upload(objectPath, params.buffer, {
      contentType: params.contentType,
      cacheControl: '31536000',
      upsert: false,
    });

  let { error } = await uploadOnce();
  if (error && /bucket not found/i.test(error.message)) {
    await ensurePublicBucket(client);
    const retry = await uploadOnce();
    error = retry.error;
  }

  if (error) {
    throw new Error(`Error subiendo archivo a Supabase Storage: ${error.message}`);
  }

  const { data } = client.storage.from(BUCKET).getPublicUrl(objectPath);
  if (!data?.publicUrl) {
    throw new Error('Supabase Storage no devolvió una URL pública válida.');
  }
  return data.publicUrl;
}

export interface DetectedAudioSignature {
  format: 'mp3' | 'm4a' | 'ogg';
  contentType: string;
  extension: string;
}

export function validateAudioMagicBytes(buffer: Buffer): DetectedAudioSignature | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  // ID3v2 tag ("ID3") -> MP3
  if (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) {
    return { format: 'mp3', contentType: 'audio/mpeg', extension: 'mp3' };
  }

  // Raw MPEG Audio Frame Sync (0xFF 0xFB / 0xF3 / 0xF2 / 0xFA) -> MP3
  if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) {
    return { format: 'mp3', contentType: 'audio/mpeg', extension: 'mp3' };
  }

  // OggS -> OGG
  if (buffer[0] === 0x4f && buffer[1] === 0x67 && buffer[2] === 0x67 && buffer[3] === 0x53) {
    return { format: 'ogg', contentType: 'audio/ogg', extension: 'ogg' };
  }

  // ISO Base Media ftyp (bytes 4..7 = "ftyp") -> M4A / MP4 audio
  if (buffer[4] === 0x66 && buffer[5] === 0x74 && buffer[6] === 0x79 && buffer[7] === 0x70) {
    return { format: 'm4a', contentType: 'audio/mp4', extension: 'm4a' };
  }

  return null;
}

export async function uploadAudioToSupabaseStorage(params: {
  buffer: Buffer;
  contentType: string;
  folder: string;
  extension: string;
}): Promise<{ publicUrl: string; storagePath: string }> {
  const client = getSupabaseAdmin();
  const safeFolder = params.folder.replace(/[^a-zA-Z0-9/_-]/g, '').replace(/^\/+|\/+$/g, '') || 'audio';
  const safeExt = params.extension.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'mp3';
  const objectPath = `${safeFolder}/${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${safeExt}`;

  const uploadOnce = () =>
    client.storage.from(BUCKET).upload(objectPath, params.buffer, {
      contentType: params.contentType,
      cacheControl: '31536000',
      upsert: false,
    });

  let { error } = await uploadOnce();
  if (error && /bucket not found/i.test(error.message)) {
    await ensurePublicBucket(client);
    const retry = await uploadOnce();
    error = retry.error;
  }

  if (error) {
    throw new Error(`Error subiendo audio a Supabase Storage: ${error.message}`);
  }

  const { data } = client.storage.from(BUCKET).getPublicUrl(objectPath);
  if (!data?.publicUrl) {
    throw new Error('Supabase Storage no devolvió una URL pública de audio.');
  }
  return { publicUrl: data.publicUrl, storagePath: objectPath };
}

export async function deleteFromSupabaseStorage(objectPath: string | null | undefined): Promise<void> {
  if (!objectPath) return;
  try {
    const client = getSupabaseAdmin();
    await client.storage.from(BUCKET).remove([objectPath]);
  } catch {
    // Non-blocking cleanup if storage key was already removed
  }
}
