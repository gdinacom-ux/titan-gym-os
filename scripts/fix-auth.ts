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
  console.log('🔄 Generando hash scrypt nativo para superadmin@titangym.io...');
  const { salt, hash } = hashPassword('Titan2026*');

  const superAdmin = await prisma.user.upsert({
    where: {
      email: 'superadmin@titangym.io',
    },
    update: {
      role: 'super_admin',
      active: true,
      salt,
      passwordHash: hash,
      tenantId: null,
    },
    create: {
      id: 'usr-super-admin',
      email: 'superadmin@titangym.io',
      name: 'Super Administrador TITAN',
      role: 'super_admin',
      active: true,
      salt,
      passwordHash: hash,
      tenantId: null,
      createdAt: new Date(),
    },
  });

  console.log('🚀 Super Admin creado/actualizado con éxito:');
  console.log(`   - ID: ${superAdmin.id}`);
  console.log(`   - Email: ${superAdmin.email}`);
  console.log(`   - Rol: ${superAdmin.role}`);
  console.log(`   - Contraseña activa: Titan2026*`);
}

main()
  .catch((err) => {
    console.error('❌ Error en ejecución:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
