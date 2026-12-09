import crypto from 'crypto';
import type { Role, User } from '../../types/titan.ts';
import type { DbUserWithCredentials } from '../prisma.ts';

// ---------------------------------------------------------------------------
// Standardized Password Hashing (scryptSync 64-byte hex + timingSafeEqual)
// Supports both dedicated (salt, passwordHash) columns and combined salt:hash.
// ---------------------------------------------------------------------------
export function generatePasswordSalt(): string {
  return crypto.randomBytes(16).toString('hex');
}

export function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

export function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  if (!password || !storedHash) return false;

  let resolvedSalt = salt;
  let resolvedHash = storedHash;

  // Transparently support unified "salt:hash" storage format as well as separate columns
  if (storedHash.includes(':')) {
    const [embeddedSalt, embeddedHash] = storedHash.split(':');
    if (embeddedSalt && embeddedHash) {
      resolvedSalt = embeddedSalt;
      resolvedHash = embeddedHash;
    }
  }

  if (!resolvedSalt || !resolvedHash) return false;

  try {
    const actual = Buffer.from(hashPassword(password, resolvedSalt), 'hex');
    const expected = Buffer.from(resolvedHash, 'hex');
    if (actual.length === 0 || actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/**
 * Cryptographically secure 10-character alphanumeric temporary password generator.
 * Excludes visually ambiguous characters (0, O, I, l, 1) and guarantees uppercase,
 * lowercase, and numeric coverage.
 */
export function generateTemporaryPassword(length = 10): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const all = `${upper}${lower}${digits}`;
  const safeLength = Math.max(10, Math.min(length, 32));

  const chars: string[] = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    digits[crypto.randomInt(digits.length)],
  ];
  while (chars.length < safeLength) {
    chars.push(all[crypto.randomInt(all.length)]);
  }
  // Fisher-Yates shuffle using crypto.randomInt
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

// ---------------------------------------------------------------------------
// JWT Issuance & Verification (HMAC-SHA256)
// ---------------------------------------------------------------------------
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
  user: Pick<DbUserWithCredentials, 'id' | 'tenantId' | 'role' | 'email'>,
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
  user: Pick<DbUserWithCredentials, 'id' | 'tenantId' | 'role' | 'email'>,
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

export function sanitizeUser(user: DbUserWithCredentials): User {
  const { salt: _salt, passwordHash: _passwordHash, ...safe } = user;
  return safe;
}

// ---------------------------------------------------------------------------
// Brute-Force Protection (Login Rate Limiting)
// ---------------------------------------------------------------------------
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
