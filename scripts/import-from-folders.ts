import fs from 'fs';
import path from 'path';
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { ensureDatabaseConnection, pgPool, prisma } from '../src/server/prisma.ts';

const ROOT_DIR = 'E:\\GifsTheBullet';
const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const bucketName = process.env.SUPABASE_STORAGE_BUCKET || 'titan-media';

const supabase = createClient(supabaseUrl, supabaseKey);

const FOLDER_MAP: Record<string, { code: string; label: string }> = {
  'BICEPS': { code: 'BICEPS', label: 'Bíceps' },
  'CORE': { code: 'CORE', label: 'Core' },
  'CUERPO COMPLETO': { code: 'CUERPO_COMPLETO', label: 'Cuerpo Completo' },
  'ESPALDA': { code: 'ESPALDA', label: 'Espalda' },
  'CARDIO': { code: 'CARDIO', label: 'Cardio' },
  'GLUTEOS': { code: 'GLUTEOS', label: 'Glúteos' },
  'HOMBROS': { code: 'HOMBROS', label: 'Hombros' },
  'PECHO': { code: 'PECHO', label: 'Pecho' },
  'PIERNAS': { code: 'PIERNAS', label: 'Piernas' },
  'TRICEPS': { code: 'TRICEPS', label: 'Tríceps' },
  'TRÍCEPS': { code: 'TRICEPS', label: 'Tríceps' },
};

function formatTitle(filename: string): string {
  const withoutExt = filename.replace(/\.[^/.]+$/, '');
  const clean = withoutExt
    .replace(/^\d+[-_.\s]+/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : withoutExt;
}

function getMimeType(ext: string): string {
  const map: Record<string, string> = {
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.mp4': 'video/mp4',
  };
  return map[ext.toLowerCase()] || 'image/gif';
}

async function main() {
  if (!fs.existsSync(ROOT_DIR)) {
    console.error(`❌ No se encontró la ruta ${ROOT_DIR}. Verifica que la unidad E: esté conectada.`);
    return;
  }

  await ensureDatabaseConnection();

  console.log('🧹 Limpiando ejercicios previos importados sin categoría (ex-sb-*)...');
  const deleted = await prisma.exercise.deleteMany({
    where: { id: { startsWith: 'ex-sb-' } },
  });
  console.log(`🗑️ Eliminados ${deleted.count} registros mezclados.`);

  const folders = fs.readdirSync(ROOT_DIR, { withFileTypes: true }).filter((d) => d.isDirectory());
  let totalImported = 0;

  for (const folder of folders) {
    const folderUpper = folder.name.trim().toUpperCase();
    if (folderUpper.includes('BONO')) continue;

    const folderPath = path.join(ROOT_DIR, folder.name);
    const files = fs
      .readdirSync(folderPath, { withFileTypes: true })
      .filter((f) => f.isFile() && /\.(gif|webp|png|jpg|jpeg|mp4)$/i.test(f.name));

    if (files.length === 0) {
      console.log(`⏭️ Carpeta "${folder.name}" vacía, omitida.`);
      continue;
    }

    const category = FOLDER_MAP[folderUpper] || { code: 'CUERPO_COMPLETO', label: folder.name };
    console.log(`\n📂 Procesando carpeta "${folder.name}" -> [${category.code}] (${files.length} archivos)...`);

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const localFilePath = path.join(folderPath, file.name);
      const ext = path.extname(file.name);
      const safeFileName = file.name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9._-]/g, '_');

      const storagePath = `catalog/${category.code.toLowerCase()}/${safeFileName}`;
      const fileBuffer = fs.readFileSync(localFilePath);

      const { error: uploadError } = await supabase.storage
        .from(bucketName)
        .upload(storagePath, fileBuffer, {
          contentType: getMimeType(ext),
          upsert: true,
        });

      if (uploadError) {
        console.error(`   ⚠️ Error subiendo ${file.name}: ${uploadError.message}`);
        continue;
      }

      const { data: publicUrlData } = supabase.storage.from(bucketName).getPublicUrl(storagePath);
      const exerciseName = formatTitle(file.name);
      const slugId = `ex-cat-${category.code.toLowerCase()}-${i + 1}-${safeFileName.slice(0, 25).toLowerCase()}`;
      const isGif = /\.(gif|webp)$/i.test(ext);

      await prisma.exercise.upsert({
        where: { id: slugId },
        create: {
          id: slugId,
          tenantId: null,
          name: exerciseName,
          muscleGroup: category.label,
          muscleGroupCode: category.code,
          equipment: 'Gimnasio / Estándar',
          instructions: 'Ejecuta el movimiento con técnica controlada y rango completo.',
          mediaUrl: publicUrlData.publicUrl,
          mediaType: isGif ? 'gif' : 'image',
          isGlobal: true,
        },
        update: {
          name: exerciseName,
          muscleGroup: category.label,
          muscleGroupCode: category.code,
          mediaUrl: publicUrlData.publicUrl,
          mediaType: isGif ? 'gif' : 'image',
          isGlobal: true,
        },
      });

      totalImported++;
    }
    console.log(`   ✅ ${files.length} ejercicios cargados en ${category.label}`);
  }

  console.log(`\n🎉 ¡IMPORTACIÓN FINALIZADA! Total de ejercicios categorizados: ${totalImported}`);
}

main()
  .catch((err) => console.error('❌ Error fatal:', err))
  .finally(async () => {
    await prisma.$disconnect();
    await pgPool.end();
  });
