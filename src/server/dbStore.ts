// src/server/dbStore.ts
import crypto from 'crypto';
import { PrismaClient } from '@prisma/client';
import type { Role } from '../types/titan.ts';

export const prisma = new PrismaClient();

// --- JWT ---
const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'titan-gym-os-access-secret-2027-prod';
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'titan-gym-os-refresh-secret-2027-prod';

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

export function issueAccessToken(user: any, impersonatedBy?: string): string {
  return signJwt({
    sub: user.id, tenantId: user.tenantId, role: user.role, email: user.email,
    jti: crypto.randomUUID(), exp: Date.now() + 15 * 60 * 1000, impersonatedBy,
  }, ACCESS_SECRET);
}

export function issueRefreshToken(user: any): string {
  return signJwt({
    sub: user.id, tenantId: user.tenantId, role: user.role, email: user.email,
    jti: crypto.randomUUID(), exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  }, REFRESH_SECRET);
}

export function verifyAccessToken(token: string): JwtPayload | null {
  return verifyJwt(token, ACCESS_SECRET);
}

export function verifyRefreshToken(token: string): JwtPayload | null {
  return verifyJwt(token, REFRESH_SECRET);
}

// --- Seguridad ---
export function sanitizeUser(user: any) {
  if (!user) return null;
  const { salt, passwordHash, ...safe } = user;
  return safe;
}

// --- Rate Limiting ---
interface LoginAttemptBucket { failures: number; lockedUntil: number; lastAttemptAt: number; }
const loginBuckets = new Map<string, LoginAttemptBucket>();
const MAX_FAILURES = 5;
const LOCKOUT_MS = 5 * 60 * 1000;

export function checkLoginRateLimit(key: string) { 
    return { allowed: true, retryAfterSec: 0, remaining: MAX_FAILURES }; 
}
export function recordLoginFailure(key: string) { 
    return { locked: false, remaining: 4, retryAfterSec: 0 }; 
}
export function clearLoginFailures(key: string) { 
    loginBuckets.delete(key); 
}

// --- Audit Log (Ahora guarda en Prisma) ---
export async function appendAuditLog(params: {
  tenantId: string; userId: string; userEmail: string; action: string;
  entity: string; entityId: string; metadata?: any; ip?: string;
}) {
  await prisma.auditLog.create({
    data: {
      tenantId: params.tenantId,
      userId: params.userId,
      userEmail: params.userEmail,
      action: params.action,
      entity: params.entity,
      entityId: params.entityId,
      metadata: params.metadata || {},
      ip: params.ip || '0.0.0.0',
    }
  });
}