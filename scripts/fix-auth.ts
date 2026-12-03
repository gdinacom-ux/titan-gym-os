import 'dotenv/config';
import crypto from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL no está definida en .env');
}

const pool = new pg.Pool({
  connectionString,
  ssl: { rejectUnauthorized: false },
});

const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

function hashPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

async function main() {
  console.log('--- Sincronizando credenciales nativas (Titan2026*) ---');

  // 1. Super Admin (Global sin tenant)
  const superAdminCreds = hashPassword('Titan2026*');
  const superAdmin = await prisma.user.upsert({
    where: { email: 'superadmin@titangym.io' },
    update: {
      role: 'super_admin',
      active: true,
      salt: superAdminCreds.salt,
      passwordHash: superAdminCreds.hash,
      tenantId: null,
    },
    create: {
      id: 'usr-super-admin',
      email: 'superadmin@titangym.io',
      name: 'Super Administrador TITAN',
      role: 'super_admin',
      active: true,
      salt: superAdminCreds.salt,
      passwordHash: superAdminCreds.hash,
      tenantId: null,
      createdAt: new Date(),
    },
  });
  console.log(`[OK] Super Admin sincronizado: ${superAdmin.email}`);

  // 2. Cuentas de sede The Bullet Fit
  const gymEmails = [
    'admin@thebulletfit.com',
    'coach@thebulletfit.com',
    'atleta@thebulletfit.com',
    'recepcion@thebulletfit.com',
  ];

  for (const email of gymEmails) {
    const user = await prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
    });

    if (!user) {
      console.log(`[!] Usuario no encontrado en BD: ${email}`);
      continue;
    }

    const { salt, hash } = hashPassword('Titan2026*');

    await prisma.user.update({
      where: { id: user.id },
      data: {
        salt,
        passwordHash: hash,
        active: true,
      },
    });

    console.log(`[OK] Usuario actualizado: ${user.email} (${user.role})`);
  }
}

main()
  .catch((err) => {
    console.error('Error en ejecución:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });