import 'dotenv/config';
import { ensureDatabaseConnection, pgPool, prisma } from '../src/server/prisma.ts';

const REFERENCE_ADMIN_EMAIL = 'gdinacom@gmail.com';
const SUPER_ADMIN_EMAIL = 'superadmin@titangym.io';
const SUPER_ADMIN_DEFAULT_ID = 'usr-super-admin';

async function main() {
  const connMode = await ensureDatabaseConnection();
  if (connMode === 'error') {
    throw new Error(
      'No se pudo establecer conexión con PostgreSQL/Supabase. Verifica DATABASE_URL o DIRECT_URL.',
    );
  }

  console.log(`[fix-auth] Conectado a PostgreSQL (modo: ${connMode}).`);

  const referenceUser = await prisma.user.findFirst({
    where: {
      email: {
        equals: REFERENCE_ADMIN_EMAIL,
        mode: 'insensitive',
      },
    },
    select: {
      id: true,
      email: true,
      salt: true,
      passwordHash: true,
    },
  });

  if (!referenceUser || !referenceUser.salt || !referenceUser.passwordHash) {
    throw new Error(
      `No se encontró el usuario de referencia "${REFERENCE_ADMIN_EMAIL}" con credenciales válidas en Supabase.`,
    );
  }

  const existingSuperAdmin = await prisma.user.findFirst({
    where: {
      OR: [
        {
          email: {
            equals: SUPER_ADMIN_EMAIL,
            mode: 'insensitive',
          },
        },
        { id: SUPER_ADMIN_DEFAULT_ID },
      ],
    },
    select: {
      id: true,
      email: true,
    },
  });

  const targetId = existingSuperAdmin?.id ?? SUPER_ADMIN_DEFAULT_ID;

  const syncedSuperAdmin = await prisma.user.upsert({
    where: { id: targetId },
    create: {
      id: targetId,
      tenantId: null,
      email: SUPER_ADMIN_EMAIL,
      name: 'Dirección Plataforma TITAN',
      role: 'super_admin',
      active: true,
      salt: referenceUser.salt,
      passwordHash: referenceUser.passwordHash,
      mustChangePassword: false,
      avatarUrl: '/src/assets/images/avatar_coach_titan_1795133653182.jpg',
    },
    update: {
      tenantId: null,
      email: SUPER_ADMIN_EMAIL,
      name: 'Dirección Plataforma TITAN',
      role: 'super_admin',
      active: true,
      salt: referenceUser.salt,
      passwordHash: referenceUser.passwordHash,
      mustChangePassword: false,
    },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      active: true,
      tenantId: true,
      createdAt: true,
    },
  });

  console.log('[fix-auth] Super Admin sincronizado y listo para producción:', {
    id: syncedSuperAdmin.id,
    email: syncedSuperAdmin.email,
    name: syncedSuperAdmin.name,
    role: syncedSuperAdmin.role,
    active: syncedSuperAdmin.active,
    tenantId: syncedSuperAdmin.tenantId,
    syncedFrom: referenceUser.email,
  });
}

main()
  .catch((err) => {
    console.error('[fix-auth] Error:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect().catch(() => {});
    await pgPool.end().catch(() => {});
  });
