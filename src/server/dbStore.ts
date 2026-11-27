import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import type { AuditLog, Role, User } from '../types/titan.ts';
import {
  buildDefaultMembershipPlans,
  buildDefaultSubscriptionPlans,
  buildSeedDatabase,
  type StoredUserRecord,
  type TitanDatabase,
} from './seedData.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../.data');
const DB_FILE = path.join(DATA_DIR, 'titan-db.json');

// --- PostgreSQL / Supabase Pool & Prisma 7 Client ---
function resolveSupabaseCa(): string | undefined {
  if (process.env.SUPABASE_CA_CERT) {
    return process.env.SUPABASE_CA_CERT.replace(/\\n/g, '\n');
  }
  const localCertPath = path.resolve(process.cwd(), 'prod-ca-2021.crt');
  if (fs.existsSync(localCertPath)) {
    return fs.readFileSync(localCertPath, 'utf8');
  }
  return undefined;
}

const caCert = resolveSupabaseCa();

export const pgPool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.PG_POOL_MAX || 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
  ssl: caCert ? { ca: caCert, rejectUnauthorized: false } : { rejectUnauthorized: false },
});

const adapter = new PrismaPg(pgPool);
export const prisma = new PrismaClient({ adapter });

/**
 * Executes a Prisma transaction with PostgreSQL session-local RLS context
 * (`app.current_tenant_id` and `app.current_role`) using parameterized queries.
 */
export async function withTenantRlsContext<T>(
  tenantId: string,
  role: Role,
  fn: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;
    await tx.$executeRaw`SELECT set_config('app.current_role', ${role}, true)`;
    return fn(tx);
  });
}

// --- Synchronous / In-Memory JSON Store (compatible con backend actual) ---
let cachedDb: TitanDatabase | null = null;

function ensureDbShape(raw: Partial<TitanDatabase>): TitanDatabase {
  const seed = buildSeedDatabase();
  return {
    tenants: Array.isArray(raw.tenants) && raw.tenants.length > 0 ? raw.tenants : seed.tenants,
    subscriptionPlans:
      Array.isArray(raw.subscriptionPlans) && raw.subscriptionPlans.length > 0
        ? raw.subscriptionPlans
        : buildDefaultSubscriptionPlans(),
    membershipPlans:
      Array.isArray(raw.membershipPlans) && raw.membershipPlans.length > 0
        ? raw.membershipPlans
        : buildDefaultMembershipPlans(),
    users: Array.isArray(raw.users) && raw.users.length > 0 ? raw.users : seed.users,
    exercises: Array.isArray(raw.exercises) && raw.exercises.length > 0 ? raw.exercises : seed.exercises,
    programs: Array.isArray(raw.programs) ? raw.programs : seed.programs,
    workoutLogs: Array.isArray(raw.workoutLogs) ? raw.workoutLogs : seed.workoutLogs,
    measurements: Array.isArray(raw.measurements) ? raw.measurements : seed.measurements,
    conversations: Array.isArray(raw.conversations) ? raw.conversations : seed.conversations,
    messages: Array.isArray(raw.messages) ? raw.messages : seed.messages,
    auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : seed.auditLogs,
    revokedRefreshTokens: Array.isArray(raw.revokedRefreshTokens) ? raw.revokedRefreshTokens : [],
    passwordResetTokens: Array.isArray(raw.passwordResetTokens) ? raw.passwordResetTokens : [],
  };
}

export function loadDb(): TitanDatabase {
  if (cachedDb) return cachedDb;

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) as Partial<TitanDatabase>;
      cachedDb = ensureDbShape(raw);
      return cachedDb;
    } catch {
      // Fall through to seed if local JSON is unreadable
    }
  }

  cachedDb = buildSeedDatabase();
  saveDb(cachedDb);
  return cachedDb;
}

export function saveDb(db: TitanDatabase): void {
  cachedDb = db;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

// --- JWT ---
const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || crypto.randomBytes(32).toString('hex');
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || crypto.randomBytes(32).toString('hex');

export interface JwtPayload {
  sub: string;
  tenantId: string;
  role: Role;
  email: string;
  jti: string;
  exp: number;
  impersonatedBy?: string;
}

function signJwt(payload: JwtPayload, secret: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

function verifyJwt(token: string, secret: string): JwtPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
    if (sig.length !== expected.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as JwtPayload;
    if (typeof parsed.exp !== 'number' || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function issueAccessToken(
  user: Pick<StoredUserRecord, 'id' | 'tenantId' | 'role' | 'email'>,
  impersonatedBy?: string,
): string {
  return signJwt(
    {
      sub: user.id,
      tenantId: user.tenantId || 'platform',
      role: user.role,
      email: user.email,
      jti: crypto.randomUUID(),
      exp: Date.now() + 15 * 60 * 1000,
      impersonatedBy,
    },
    ACCESS_SECRET,
  );
}

export function issueRefreshToken(
  user: Pick<StoredUserRecord, 'id' | 'tenantId' | 'role' | 'email'>,
): string {
  return signJwt(
    {
      sub: user.id,
      tenantId: user.tenantId || 'platform',
      role: user.role,
      email: user.email,
      jti: crypto.randomUUID(),
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    },
    REFRESH_SECRET,
  );
}

export function verifyAccessToken(token: string): JwtPayload | null {
  return verifyJwt(token, ACCESS_SECRET);
}

export function verifyRefreshToken(token: string): JwtPayload | null {
  return verifyJwt(token, REFRESH_SECRET);
}

// --- Seguridad ---
export function sanitizeUser(user: StoredUserRecord): User {
  const { salt: _salt, passwordHash: _passwordHash, ...safe } = user;
  return safe;
}

// --- Rate Limiting ---
interface LoginAttemptBucket {
  failures: number;
  lockedUntil: number;
  lastAttemptAt: number;
}

const loginBuckets = new Map<string, LoginAttemptBucket>();
const MAX_FAILURES = 5;
const LOCKOUT_MS = 5 * 60 * 1000;
const WINDOW_MS = 15 * 60 * 1000;

export function checkLoginRateLimit(key: string): { allowed: boolean; retryAfterSec: number; remaining: number } {
  const now = Date.now();
  const bucket = loginBuckets.get(key);
  if (!bucket) {
    return { allowed: true, retryAfterSec: 0, remaining: MAX_FAILURES };
  }
  if (bucket.lockedUntil > now) {
    return {
      allowed: false,
      retryAfterSec: Math.ceil((bucket.lockedUntil - now) / 1000),
      remaining: 0,
    };
  }
  if (now - bucket.lastAttemptAt > WINDOW_MS) {
    loginBuckets.delete(key);
    return { allowed: true, retryAfterSec: 0, remaining: MAX_FAILURES };
  }
  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: Math.max(0, MAX_FAILURES - bucket.failures),
  };
}

export function recordLoginFailure(key: string): { locked: boolean; remaining: number; retryAfterSec: number } {
  const now = Date.now();
  const existing = loginBuckets.get(key);
  const bucket: LoginAttemptBucket =
    existing && now - existing.lastAttemptAt <= WINDOW_MS
      ? existing
      : { failures: 0, lockedUntil: 0, lastAttemptAt: now };

  bucket.failures += 1;
  bucket.lastAttemptAt = now;

  if (bucket.failures >= MAX_FAILURES) {
    bucket.lockedUntil = now + LOCKOUT_MS;
    loginBuckets.set(key, bucket);
    return {
      locked: true,
      remaining: 0,
      retryAfterSec: Math.ceil(LOCKOUT_MS / 1000),
    };
  }

  loginBuckets.set(key, bucket);
  return {
    locked: false,
    remaining: Math.max(0, MAX_FAILURES - bucket.failures),
    retryAfterSec: 0,
  };
}

export function clearLoginFailures(key: string): void {
  loginBuckets.delete(key);
}

// --- Audit Log ---
export function appendAuditLog(
  db: TitanDatabase,
  params: {
    tenantId?: string;
    userId?: string;
    userEmail?: string;
    action: string;
    entity: string;
    entityId?: string;
    metadata?: Record<string, unknown>;
    ip?: string;
  },
): AuditLog {
  const entry: AuditLog = {
    id: `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    tenantId: params.tenantId || 'platform',
    userId: params.userId || 'anonymous',
    userEmail: params.userEmail || 'unknown',
    action: params.action || 'UNKNOWN_ACTION',
    entity: params.entity || 'System',
    entityId: params.entityId || 'n/a',
    metadata: params.metadata || {},
    ip: params.ip || '127.0.0.1',
    timestamp: new Date().toISOString(),
  };
  if (!Array.isArray(db.auditLogs)) {
    db.auditLogs = [];
  }
  db.auditLogs.unshift(entry);
  if (db.auditLogs.length > 500) {
    db.auditLogs.length = 500;
  }
  return entry;
}