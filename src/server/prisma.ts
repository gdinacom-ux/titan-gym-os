import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '@prisma/client';
import type {
  AthleteProfile,
  AuditLog,
  Conversation,
  Exercise,
  GrupoMuscular,
  Measurement,
  MembershipPlan,
  Message,
  Program,
  ProgramWeek,
  Role,
  SubscriptionPlan,
  Tenant,
  TenantConfig,
  TenantPalette,
  TenantStatus,
  TrainerProfile,
  User,
  WorkoutLog,
} from '../types/titan.ts';

// ---------------------------------------------------------------------------
// Supabase PgBouncer (port 6543) & Render Connection Pool Resilience
// ---------------------------------------------------------------------------
function resolveSupabaseCa(): string | undefined {
  const envVal = process.env.SUPABASE_CA_CERT?.trim();
  if (envVal) {
    if (envVal.includes('BEGIN CERTIFICATE')) {
      return envVal.replace(/\\n/g, '\n');
    }
    const resolvedEnvPath = path.resolve(process.cwd(), envVal);
    if (fs.existsSync(resolvedEnvPath)) {
      const content = fs.readFileSync(resolvedEnvPath, 'utf8');
      if (content.includes('BEGIN CERTIFICATE')) {
        return content;
      }
    }
  }
  const localCertPath = path.resolve(process.cwd(), 'prod-ca-2021.crt');
  if (fs.existsSync(localCertPath)) {
    const content = fs.readFileSync(localCertPath, 'utf8');
    if (content.includes('BEGIN CERTIFICATE')) {
      return content;
    }
  }
  return undefined;
}

function stripPgSslMode(connectionString: string | undefined): string | undefined {
  if (!connectionString) return undefined;
  try {
    const url = new URL(connectionString);
    if (url.searchParams.has('sslmode')) {
      url.searchParams.delete('sslmode');
      return url.toString();
    }
    return connectionString;
  } catch {
    return connectionString;
  }
}

function resolvePoolMax(connectionString: string | undefined): number {
  if (process.env.PG_POOL_MAX) {
    const parsed = Number(process.env.PG_POOL_MAX);
    if (Number.isFinite(parsed) && parsed >= 1) return Math.min(parsed, 20);
  }
  if (connectionString) {
    try {
      const url = new URL(connectionString);
      const limitParam = url.searchParams.get('connection_limit');
      if (limitParam) {
        const parsed = Number(limitParam);
        if (Number.isFinite(parsed) && parsed >= 1) return Math.min(parsed, 20);
      }
      // Supabase PgBouncer pooler (port 6543) or Render worker: keep low socket count by default
      if (url.port === '6543' || url.searchParams.get('pgbouncer') === 'true') {
        return process.env.NODE_ENV === 'production' ? 1 : 3;
      }
    } catch {
      // ignore malformed URL here; pg Pool will report connection error on query
    }
  }
  return process.env.NODE_ENV === 'production' ? 1 : 5;
}

declare global {
  var __titanPgPool: Pool | undefined;
  var __titanPrisma: PrismaClient | undefined;
}

function createPgPool(rawUrl?: string): Pool {
  const rawConnectionString = (rawUrl ?? process.env.DATABASE_URL)?.trim();
  const connectionString = stripPgSslMode(rawConnectionString);
  const caCert = resolveSupabaseCa();
  const maxConnections = resolvePoolMax(rawConnectionString);

  const pool = new Pool({
    connectionString,
    max: maxConnections,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: false,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    ssl: caCert ? { ca: caCert, rejectUnauthorized: false } : { rejectUnauthorized: false },
  });

  // Prevent unhandled idle socket drops from PgBouncer / Supabase pooler from crashing Node
  pool.on('error', (err) => {
    console.error('[PostgreSQL Pool] Idle client error (auto-recovering on next query):', err.message);
  });

  return pool;
}

function createPrismaClient(pool: Pool): PrismaClient {
  const adapter = new PrismaPg(pool);
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === 'development' ? ['warn'] : ['error'],
  });
}

export let pgPool: Pool = globalThis.__titanPgPool ?? createPgPool();
export let prisma: PrismaClient = globalThis.__titanPrisma ?? createPrismaClient(pgPool);

if (process.env.NODE_ENV !== 'production') {
  globalThis.__titanPgPool = pgPool;
  globalThis.__titanPrisma = prisma;
}

async function ensureSchemaReady(pool: Pool): Promise<void> {
  try {
    await pool.query(`
      ALTER TABLE "User"
      ADD COLUMN IF NOT EXISTS "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;

      CREATE TABLE IF NOT EXISTS "Subscription" (
        "id" TEXT NOT NULL,
        "tenantId" TEXT NOT NULL,
        "userId" TEXT NOT NULL,
        "membershipPlanId" TEXT,
        "status" TEXT NOT NULL DEFAULT 'active',
        "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "expiresAt" TIMESTAMP(3),
        "autoRenew" BOOLEAN NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
      );
      CREATE INDEX IF NOT EXISTS "Subscription_tenantId_userId_status_idx"
        ON "Subscription"("tenantId", "userId", "status");

      CREATE TABLE IF NOT EXISTS "Payment" (
        "id" TEXT NOT NULL,
        "tenantId" TEXT NOT NULL,
        "userId" TEXT NOT NULL,
        "subscriptionId" TEXT,
        "amount" DOUBLE PRECISION NOT NULL,
        "currency" TEXT NOT NULL DEFAULT 'USD',
        "method" TEXT NOT NULL,
        "status" TEXT NOT NULL DEFAULT 'paid',
        "reference" TEXT,
        "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "validUntil" TIMESTAMP(3),
        "notes" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
      );
      CREATE INDEX IF NOT EXISTS "Payment_tenantId_paidAt_idx" ON "Payment"("tenantId", "paidAt");
      CREATE INDEX IF NOT EXISTS "Payment_tenantId_userId_idx" ON "Payment"("tenantId", "userId");

      CREATE TABLE IF NOT EXISTS "CheckIn" (
        "id" TEXT NOT NULL,
        "tenantId" TEXT NOT NULL,
        "userId" TEXT NOT NULL,
        "method" TEXT NOT NULL DEFAULT 'manual',
        "checkedInAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "notes" TEXT,
        CONSTRAINT "CheckIn_pkey" PRIMARY KEY ("id")
      );
      CREATE INDEX IF NOT EXISTS "CheckIn_tenantId_checkedInAt_idx" ON "CheckIn"("tenantId", "checkedInAt");
      CREATE INDEX IF NOT EXISTS "CheckIn_tenantId_userId_idx" ON "CheckIn"("tenantId", "userId");

      ALTER TABLE "Program" ADD COLUMN IF NOT EXISTS "category" TEXT NOT NULL DEFAULT 'Fuerza & Hipertrofia';
      ALTER TABLE "Program" ADD COLUMN IF NOT EXISTS "level" TEXT NOT NULL DEFAULT 'intermediate';
      ALTER TABLE "Program" ADD COLUMN IF NOT EXISTS "active" BOOLEAN NOT NULL DEFAULT true;
      ALTER TABLE "Program" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
    `);
  } catch (err) {
    console.warn(
      '[PostgreSQL] Non-blocking schema sync check skipped:',
      err instanceof Error ? err.message : String(err),
    );
  }
}

/**
 * Verifies PostgreSQL connectivity at startup. If DATABASE_URL fails authentication
 * (28P01 / P1000) or is unset while DIRECT_URL is configured and valid, switches the
 * active pool and PrismaClient live bindings to DIRECT_URL so the app remains operational.
 */
export async function ensureDatabaseConnection(): Promise<'primary' | 'direct_fallback' | 'error'> {
  try {
    await pgPool.query('SELECT 1');
    await ensureSchemaReady(pgPool);
    return 'primary';
  } catch (primaryErr) {
    const code =
      primaryErr && typeof primaryErr === 'object' && 'code' in primaryErr
        ? String((primaryErr as { code?: unknown }).code)
        : '';
    const directUrl = process.env.DIRECT_URL?.trim();
    const primaryUrl = process.env.DATABASE_URL?.trim();

    if (directUrl && directUrl !== primaryUrl) {
      const candidatePool = createPgPool(directUrl);
      try {
        await candidatePool.query('SELECT 1');
        const oldPool = pgPool;
        pgPool = candidatePool;
        prisma = createPrismaClient(candidatePool);
        if (process.env.NODE_ENV !== 'production') {
          globalThis.__titanPgPool = pgPool;
          globalThis.__titanPrisma = prisma;
        }
        void oldPool.end().catch(() => {});
        await ensureSchemaReady(pgPool);
        console.warn(
          `[PostgreSQL] DATABASE_URL failed (${code || 'connection error'}). Using DIRECT_URL fallback — sync the password in DATABASE_URL when possible.`,
        );
        return 'direct_fallback';
      } catch {
        void candidatePool.end().catch(() => {});
      }
    }

    console.warn(
      `[PostgreSQL] Startup probe failed (${code || 'unknown'}): ${primaryErr instanceof Error ? primaryErr.message : String(primaryErr)}`,
    );
    return 'error';
  }
}

/**
 * Executes a Prisma transaction with PostgreSQL session-local RLS context
 * (`app.current_tenant_id` and `app.current_role`) using parameterized queries.
 */
export async function withTenantRlsContext<T>(
  tenantId: string,
  role: Role,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;
    await tx.$executeRaw`SELECT set_config('app.current_role', ${role}, true)`;
    return fn(tx);
  });
}

/**
 * Persists an immutable audit trail event directly into PostgreSQL via Prisma.
 * Never throws to avoid blocking primary business operations if audit logging fails.
 */
export async function appendAuditLog(params: {
  tenantId?: string | null;
  userId?: string;
  userEmail?: string;
  action: string;
  entity: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
}): Promise<AuditLog | null> {
  try {
    const created = await prisma.auditLog.create({
      data: {
        id: `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        tenantId: params.tenantId || 'platform',
        userId: params.userId || 'anonymous',
        userEmail: params.userEmail || 'unknown',
        action: params.action || 'UNKNOWN_ACTION',
        entity: params.entity || 'System',
        entityId: params.entityId || 'n/a',
        metadata: (params.metadata ?? {}) as Prisma.InputJsonValue,
        ip: params.ip || '127.0.0.1',
      },
    });
    return mapPrismaAuditLog(created);
  } catch (err) {
    console.error('[AuditLog] Failed to persist audit entry:', err instanceof Error ? err.message : err);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Strictly Typed Prisma -> Domain Model Mappers
// ---------------------------------------------------------------------------
const DEFAULT_PALETTE: TenantPalette = {
  primary: '#F59E0B',
  accent: '#FDE047',
  background: '#0A0B0E',
  surface: '#12141A',
  text: '#F4F4F5',
};

const DEFAULT_CONFIG: TenantConfig = {
  leaderboardOptIn: true,
  autoDeloadRpe: true,
  allowGoogleAuth: false,
  maxAthletes: 200,
  complianceRegion: 'GDPR',
};

export function mapPrismaTenant(row: {
  id: string;
  slug: string;
  brandName: string;
  shortName: string;
  logoUrl: string | null;
  faviconUrl: string | null;
  palette: Prisma.JsonValue;
  typography: string;
  customDomain: string | null;
  phone: string | null;
  contactEmail: string | null;
  address: string | null;
  timezone: string;
  currency: string;
  language: string;
  plan: string;
  status: string;
  trialEndsAt: Date | null;
  config: Prisma.JsonValue;
  createdAt: Date;
}): Tenant {
  const paletteObj =
    row.palette && typeof row.palette === 'object' && !Array.isArray(row.palette)
      ? ({ ...DEFAULT_PALETTE, ...(row.palette as unknown as Partial<TenantPalette>) } as TenantPalette)
      : DEFAULT_PALETTE;
  const configObj =
    row.config && typeof row.config === 'object' && !Array.isArray(row.config)
      ? ({ ...DEFAULT_CONFIG, ...(row.config as unknown as Partial<TenantConfig>) } as TenantConfig)
      : DEFAULT_CONFIG;

  return {
    id: row.id,
    slug: row.slug,
    brandName: row.brandName,
    shortName: row.shortName,
    logoUrl: row.logoUrl || '/icon.svg',
    faviconUrl: row.faviconUrl || '/icon.svg',
    palette: paletteObj,
    typography: (row.typography as Tenant['typography']) || 'Barlow Condensed',
    customDomain: row.customDomain || undefined,
    phone: row.phone || '',
    contactEmail: row.contactEmail || '',
    address: row.address || '',
    timezone: row.timezone,
    currency: (row.currency as Tenant['currency']) || 'USD',
    language: (row.language as Tenant['language']) || 'es',
    plan: row.plan,
    status: (row.status as TenantStatus) || 'active',
    trialEndsAt: row.trialEndsAt ? row.trialEndsAt.toISOString() : '',
    createdAt: row.createdAt.toISOString(),
    config: configObj,
  };
}

export interface DbUserWithCredentials extends User {
  salt: string;
  passwordHash: string;
}

export function mapPrismaUser(row: {
  id: string;
  tenantId: string | null;
  email: string;
  passwordHash: string;
  salt: string;
  mustChangePassword: boolean;
  acceptedTermsAt?: Date | null;
  termsVersion?: string | null;
  role: string;
  name: string;
  avatarUrl: string | null;
  active: boolean;
  assignedTrainerId: string | null;
  athleteProfile: Prisma.JsonValue | null;
  trainerProfile: Prisma.JsonValue | null;
  createdAt: Date;
}): DbUserWithCredentials {
  return {
    id: row.id,
    tenantId: row.tenantId || 'platform',
    email: row.email,
    passwordHash: row.passwordHash,
    salt: row.salt,
    mustChangePassword: row.mustChangePassword,
    acceptedTermsAt: row.acceptedTermsAt ? row.acceptedTermsAt.toISOString() : null,
    termsVersion: row.termsVersion ?? null,
    role: row.role as Role,
    name: row.name,
    avatarUrl: row.avatarUrl || '/src/assets/images/avatar_coach_titan_1795133653182.jpg',
    active: row.active,
    assignedTrainerId: row.assignedTrainerId || undefined,
    athleteProfile:
      row.athleteProfile && typeof row.athleteProfile === 'object' && !Array.isArray(row.athleteProfile)
        ? (row.athleteProfile as unknown as AthleteProfile)
        : undefined,
    trainerProfile:
      row.trainerProfile && typeof row.trainerProfile === 'object' && !Array.isArray(row.trainerProfile)
        ? (row.trainerProfile as unknown as TrainerProfile)
        : undefined,
    createdAt: row.createdAt.toISOString(),
  };
}

export function mapPrismaExercise(row: {
  id: string;
  tenantId: string | null;
  name: string;
  muscleGroup: string;
  muscleGroupCode: string;
  equipment: string;
  mediaUrl: string;
  mediaType: string;
  instructions: string;
  isGlobal: boolean;
  replacesGlobalId: string | null;
  createdById: string | null;
  createdAt: Date;
}): Exercise {
  return {
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    muscleGroup: row.muscleGroup,
    muscleGroupCode: row.muscleGroupCode as GrupoMuscular,
    equipment: row.equipment,
    mediaUrl: row.mediaUrl,
    gifUrl: row.mediaUrl,
    mediaType: (row.mediaType as Exercise['mediaType']) || 'image',
    instructions: row.instructions,
    isGlobal: row.isGlobal,
    replacesGlobalId: row.replacesGlobalId || undefined,
    createdById: row.createdById || undefined,
    createdAt: row.createdAt.toISOString(),
  };
}

export function mapPrismaProgram(row: {
  id: string;
  tenantId: string;
  name: string;
  description: string | null;
  category?: string;
  level?: string;
  durationWeeks: number;
  goal: string;
  active?: boolean;
  assignedAthleteIds: string[];
  createdByTrainerId: string;
  weeks: Prisma.JsonValue;
  createdAt?: Date;
  updatedAt: Date;
}): Program {
  const rawWeeks = Array.isArray(row.weeks) ? (row.weeks as unknown as ProgramWeek[]) : [];
  const normalizedWeeks: ProgramWeek[] = rawWeeks.map((wk, wIdx) => ({
    id: wk.id || `wk-${row.id}-${wIdx + 1}`,
    weekNumber: typeof wk.weekNumber === 'number' ? wk.weekNumber : wIdx + 1,
    days: Array.isArray(wk.days)
      ? wk.days.map((d, dIdx) => ({
          id: d.id || `day-${row.id}-${wIdx + 1}-${dIdx + 1}`,
          dayOfWeek: typeof d.dayOfWeek === 'number' ? d.dayOfWeek : dIdx + 1,
          sessionName: d.sessionName || `Día ${dIdx + 1}`,
          description: d.description || '',
          type: d.type || 'fuerza',
          prescriptions: Array.isArray(d.prescriptions)
            ? d.prescriptions.map((pr, pIdx) => ({
                id: pr.id || `pr-${row.id}-${pIdx + 1}`,
                exerciseId: pr.exerciseId,
                sets: Number(pr.sets) || 3,
                reps: String(pr.reps || '10'),
                weightKg: Number(pr.weightKg) || 0,
                restSec: Number(pr.restSec) || 60,
                tempo: pr.tempo || '2-0-1-0',
                rpe: pr.rpe || undefined,
                targetWeight: pr.targetWeight || undefined,
                notes: pr.notes || '',
                order: typeof pr.order === 'number' ? pr.order : pIdx + 1,
              }))
            : [],
        }))
      : [],
  }));

  return {
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    description: row.description || '',
    category: row.category || 'Fuerza & Hipertrofia',
    level: (row.level as Program['level']) || 'intermediate',
    durationWeeks: row.durationWeeks,
    goal: row.goal,
    active: row.active ?? true,
    assignedAthleteIds: Array.isArray(row.assignedAthleteIds) ? row.assignedAthleteIds : [],
    createdByTrainerId: row.createdByTrainerId,
    weeks: normalizedWeeks,
    createdAt: row.createdAt ? row.createdAt.toISOString() : row.updatedAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function hydrateProgramWithExercises(program: Program, exercises: Exercise[]): Program {
  const exMap = new Map<string, Exercise>();
  for (const ex of exercises) {
    exMap.set(ex.id, ex);
  }
  return {
    ...program,
    weeks: program.weeks.map((wk) => ({
      ...wk,
      days: wk.days.map((day) => ({
        ...day,
        prescriptions: [...day.prescriptions]
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
          .map((pr, idx) => ({
            ...pr,
            restSeconds: pr.restSec,
            order: idx + 1,
            exercise: exMap.get(pr.exerciseId),
          })),
      })),
    })),
  };
}

export function mapPrismaWorkoutLog(row: {
  id: string;
  tenantId: string;
  athleteId: string;
  programId: string;
  dayId: string;
  sessionName: string;
  date: string;
  completedPrescriptionIds: string[];
  completed: boolean;
  rpe: number | null;
  notes: string | null;
  durationMin: number | null;
  synced: boolean;
  createdAt: Date;
}): WorkoutLog {
  return {
    id: row.id,
    tenantId: row.tenantId,
    athleteId: row.athleteId,
    programId: row.programId,
    dayId: row.dayId,
    sessionName: row.sessionName,
    date: row.date,
    completedPrescriptionIds: Array.isArray(row.completedPrescriptionIds) ? row.completedPrescriptionIds : [],
    completed: row.completed,
    rpe: row.rpe ?? undefined,
    notes: row.notes ?? undefined,
    durationMin: row.durationMin ?? undefined,
    synced: row.synced,
    createdAt: row.createdAt.toISOString(),
  };
}

export function mapPrismaMeasurement(row: {
  id: string;
  tenantId: string;
  athleteId: string;
  date: string;
  weightKg: number;
  bodyFatPct: number | null;
  waistCm: number | null;
}): Measurement {
  return {
    id: row.id,
    tenantId: row.tenantId,
    athleteId: row.athleteId,
    date: row.date,
    weightKg: row.weightKg,
    bodyFatPct: row.bodyFatPct ?? 0,
    waistCm: row.waistCm ?? undefined,
  };
}

export function mapPrismaMembershipPlan(row: {
  id: string;
  tenantId: string;
  name: string;
  description: string | null;
  price: number;
  currency: string;
  billingCycle: string;
  durationDays?: number | null;
  sessionsPerWeek: number;
  benefits: string[];
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}): MembershipPlan {
  return {
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    description: row.description || '',
    price: row.price,
    currency: (row.currency as MembershipPlan['currency']) || 'USD',
    billingCycle: (row.billingCycle as MembershipPlan['billingCycle']) || 'mensual',
    durationDays: row.durationDays ?? 30,
    sessionsPerWeek: row.sessionsPerWeek,
    benefits: Array.isArray(row.benefits) ? row.benefits : [],
    active: row.active,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapPrismaSubscriptionPlan(row: {
  id: string;
  code: string;
  name: string;
  audience: string;
  priceUsd: number;
  billingCycle: string;
  maxAthletes: number;
  features: string[];
  highlight: boolean;
  active: boolean;
  sortOrder: number;
  updatedAt: Date;
}): SubscriptionPlan {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    audience: row.audience,
    priceUsd: row.priceUsd,
    billingCycle: (row.billingCycle as SubscriptionPlan['billingCycle']) || 'monthly',
    maxAthletes: row.maxAthletes,
    features: Array.isArray(row.features) ? row.features : [],
    highlight: row.highlight,
    active: row.active,
    sortOrder: row.sortOrder,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapPrismaConversation(row: {
  id: string;
  tenantId: string;
  participantIds: string[];
  lastMessageAt: Date;
  lastMessagePreview: string;
}): Conversation {
  return {
    id: row.id,
    tenantId: row.tenantId,
    participantIds: Array.isArray(row.participantIds) ? row.participantIds : [],
    lastMessageAt: row.lastMessageAt.toISOString(),
    lastMessagePreview: row.lastMessagePreview,
  };
}

export function mapPrismaMessage(row: {
  id: string;
  tenantId: string;
  conversationId: string;
  senderId: string;
  receiverId: string;
  body: string;
  mediaUrl: string | null;
  mediaKind: string | null;
  readAt: Date | null;
  createdAt: Date;
}): Message {
  return {
    id: row.id,
    tenantId: row.tenantId,
    conversationId: row.conversationId,
    senderId: row.senderId,
    receiverId: row.receiverId,
    body: row.body,
    mediaUrl: row.mediaUrl || undefined,
    mediaKind: (row.mediaKind as Message['mediaKind']) || undefined,
    readAt: row.readAt ? row.readAt.toISOString() : undefined,
    createdAt: row.createdAt.toISOString(),
  };
}

export function mapPrismaAuditLog(row: {
  id: string;
  tenantId: string;
  userId: string;
  userEmail: string;
  action: string;
  entity: string;
  entityId: string;
  metadata: Prisma.JsonValue | null;
  ip: string | null;
  timestamp: Date;
}): AuditLog {
  return {
    id: row.id,
    tenantId: row.tenantId,
    userId: row.userId,
    userEmail: row.userEmail,
    action: row.action,
    entity: row.entity,
    entityId: row.entityId,
    metadata:
      row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
        ? (row.metadata as Record<string, unknown>)
        : {},
    ip: row.ip || '127.0.0.1',
    timestamp: row.timestamp.toISOString(),
  };
}
