import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const webpush = require('web-push') as typeof import('web-push');
import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import cookieParser from 'cookie-parser';
import { Server as SocketIOServer } from 'socket.io';
import sharp from 'sharp';
import { z } from 'zod';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { Prisma } from '@prisma/client';
import {
  appendAuditLog,
  ensureDatabaseConnection,
  hydrateProgramWithExercises,
  mapPrismaAuditLog,
  mapPrismaConversation,
  mapPrismaExercise,
  mapPrismaMeasurement,
  mapPrismaMembershipPlan,
  mapPrismaMessage,
  mapPrismaProgram,
  mapPrismaSubscriptionPlan,
  mapPrismaTenant,
  mapPrismaUser,
  mapPrismaWorkoutLog,
  pgPool,
  prisma,
  type DbUserWithCredentials,
} from './src/server/prisma.ts';
import {
  checkLoginRateLimit,
  clearLoginFailures,
  generatePasswordSalt,
  generateTemporaryPassword,
  hashPassword,
  issueAccessToken,
  issueRefreshToken,
  recordLoginFailure,
  sanitizeUser,
  verifyAccessToken,
  verifyPassword,
  verifyRefreshToken,
  type JwtPayload,
} from './src/server/services/auth.service.ts';
import { mailService } from './src/server/services/mail.service.ts';
import {
  deleteFromSupabaseStorage,
  uploadAudioToSupabaseStorage,
  uploadToSupabaseStorage,
  validateAudioMagicBytes,
  validateImageMagicBytes,
} from './src/server/storage.ts';
import { registerBackupAndReportsRoutes } from './src/server/backupAndReports.routes.ts';
import { generateGymAssistantReply, getAssistantQuickSuggestions } from './src/server/assistant.service.ts';
import type {
  AthleteProfile,
  Exercise,
  GrupoMuscular,
  Message,
  Program,
  ProgramWeek,
  Role,
  Tenant,
  WorkoutLog,
} from './src/types/titan.ts';
import {
  GRUPO_MUSCULAR_VALUES,
  MUSCLE_GROUP_META,
  normalizeGrupoMuscular,
} from './src/lib/muscleGroups.ts';

const personNameRegex = /^[a-zA-ZáéíóúÁÉÍÓÚñÑüÜ\s'.-]+$/;
const strongPasswordSchema = z
  .string()
  .min(10, 'La contraseña debe tener al menos 10 caracteres.')
  .regex(/[A-Z]/, 'La contraseña debe incluir al menos una letra mayúscula.')
  .regex(/[a-z]/, 'La contraseña debe incluir al menos una letra minúscula.')
  .regex(/[0-9]/, 'La contraseña debe incluir al menos un número.')
  .regex(/[^A-Za-z0-9]/, 'La contraseña debe incluir al menos un carácter especial (ej. !@#$%).');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const REFRESH_COOKIE = 'titan_refresh_token';

interface AuthedRequest extends Request {
  auth?: JwtPayload;
  currentUser?: DbUserWithCredentials;
}

type AsyncRouteHandler = (req: AuthedRequest, res: Response, next: NextFunction) => Promise<unknown>;

function asyncHandler(fn: AsyncRouteHandler) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function sendError(res: Response, status: number, message: string, extra?: Record<string, unknown>) {
  return res.status(status).json({
    success: false,
    message,
    error: message,
    ...(extra || {}),
  });
}

function toWinAnsiSafe(text: string): string {
  return (text || '').replace(/[^\x20-\x7E\xA0-\xFF]/g, '-');
}

function getClientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || '127.0.0.1';
}

const requireAuth = asyncHandler(async (req: AuthedRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  const payload = bearer ? verifyAccessToken(bearer) : null;
  if (!payload) {
    return sendError(res, 401, 'Sesión expirada o no autenticada.');
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: payload.sub },
    include: { tenant: true },
  });

  if (!dbUser || !dbUser.active) {
    return sendError(res, 401, 'Usuario no encontrado o desactivado.');
  }

  if (dbUser.role !== 'super_admin') {
    if (!dbUser.tenant || dbUser.tenant.status === 'suspended') {
      return sendError(res, 403, 'Este gimnasio se encuentra suspendido.');
    }
  }

  req.auth = payload;
  req.currentUser = mapPrismaUser(dbUser);
  return next();
});

function requireRoles(...roles: (Role | string)[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.currentUser) {
      return sendError(res, 401, 'No autenticado.');
    }

    const currentRole = req.currentUser.role;

    // Super Admin siempre tiene acceso a todas las rutas
    if (currentRole === 'super_admin') {
      return next();
    }

    // Normalizar alias: 'admin' y 'gym_admin' son equivalentes
    const normalizedUserRole = String(currentRole) === 'admin' ? 'gym_admin' : currentRole;
    const normalizedAllowed = roles.map((r) => (r === 'admin' ? 'gym_admin' : r));

    if (!normalizedAllowed.includes(normalizedUserRole)) {
      return sendError(res, 403, 'No tienes permisos suficientes para esta operación.');
    }

    return next();
  };
}

const requireActiveTenant = asyncHandler(
  async (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.currentUser) {
      return sendError(res, 401, 'No autenticado.');
    }
    if (req.currentUser.role === 'super_admin') {
      return next();
    }
    const tenantId = req.currentUser.tenantId;
    if (!tenantId) {
      return next();
    }
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, status: true, trialEndsAt: true },
    });
    if (!tenant) {
      return sendError(res, 404, 'Gimnasio no encontrado.');
    }
    if (tenant.status === 'suspended') {
      return res.status(403).json({
        success: false,
        code: 'TENANT_SUSPENDED',
        message: 'La cuenta del gimnasio est? suspendida. Contacta a soporte.',
      });
    }
    if (
      tenant.status === 'trial' &&
      tenant.trialEndsAt &&
      tenant.trialEndsAt.getTime() <= Date.now()
    ) {
      return res.status(402).json({
        success: false,
        code: 'TRIAL_EXPIRED',
        trialEndsAt: tenant.trialEndsAt,
        message: 'Tu periodo de prueba de 14 días ha vencido. Activa un plan para continuar.',
      });
    }
    return next();
  },
);

async function checkAthleteLimit(tenantId: string): Promise<{
  allowed: boolean;
  current: number;
  max: number;
}> {
  const [tenant, current] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { config: true },
    }),
    prisma.user.count({
      where: { tenantId, role: 'athlete' },
    }),
  ]);
  const config = (tenant?.config ?? {}) as Record<string, unknown>;
  const rawMax = Number(config.maxAthletes);
  const max = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : 200;
  return { allowed: current < max, current, max };
}

function computeAutoDeloadAlert(logs: WorkoutLog[], athleteId: string, tenant: Tenant | undefined | null): boolean {
  if (!tenant?.config.autoDeloadRpe) return false;
  const completed = logs
    .filter((l) => l.athleteId === athleteId && l.completed && typeof l.rpe === 'number')
    .sort((a, b) => b.date.localeCompare(a.date));
  if (completed.length < 3) return false;
  return completed.slice(0, 3).every((l) => (l.rpe ?? 0) >= 9);
}

function getIsoDayOfWeek(): number {
  const jsDay = new Date().getDay();
  return jsDay === 0 ? 7 : jsDay;
}

async function resolveExercisesForTenant(tenantId: string): Promise<Exercise[]> {
  const rows = await prisma.exercise.findMany({
    where: {
      OR: [{ isGlobal: true }, { tenantId }],
    },
    orderBy: { createdAt: 'asc' },
  });
  const mapped = rows.map(mapPrismaExercise);
  const overrides = mapped.filter((e) => e.tenantId === tenantId && e.replacesGlobalId);
  const overrideByGlobalId = new Map(overrides.map((o) => [o.replacesGlobalId!, o]));
  const globalsResolved = mapped
    .filter((e) => e.isGlobal)
    .map((g) => {
      const ov = overrideByGlobalId.get(g.id);
      return ov ? { ...ov, id: g.id, replacesGlobalId: g.id } : g;
    });
  const customOnly = mapped.filter((e) => !e.isGlobal && e.tenantId === tenantId && !e.replacesGlobalId);
  return [...globalsResolved, ...customOnly];
}

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  await ensureDatabaseConnection();
  const vapidPublicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
const vapidPrivateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
const vapidSubject = (process.env.VAPID_SUBJECT || 'mailto:soporte@titangym.io').trim();
const pushConfigured = Boolean(vapidPublicKey && vapidPrivateKey);

if (pushConfigured) {
  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
}

async function sendPushToUser(
  userId: string,
  payload: { title: string; body: string; url?: string; tag?: string },
): Promise<void> {
  if (!pushConfigured) return;
  try {
    const subs = await prisma.pushSubscription.findMany({ where: { userId } });
    if (subs.length === 0) return;
    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            JSON.stringify(payload),
          );
        } catch (err: any) {
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
          }
        }
      }),
    );
  } catch (err) {
    console.warn('[Push] Error enviando notificación:', err);
  }
}
const app = express();
  app.set('trust proxy', 1);

  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    cors: {
      origin: isProd && process.env.APP_URL ? [process.env.APP_URL] : true,
      credentials: true,
    },
  });

  // Security headers (OWASP hardening)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (isProd) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Payload limits: 2 MB default; 15 MB reserved exclusively for media upload endpoints
  const defaultJsonParser = express.json({ limit: '2mb' });
  const uploadJsonParser = express.json({ limit: '15mb' });
  const audioUploadJsonParser = express.json({ limit: '22mb' });
  const LARGE_UPLOAD_PATHS = new Set(['/api/uploads/image', '/api/exercises/bulk-item', '/api/audio-tracks/upload', '/api/assistant/knowledge']);
  app.use((req, res, next) => {
    if (LARGE_UPLOAD_PATHS.has(req.path) || req.path.startsWith('/api/assistant/knowledge/')) {
      return next();
    }
    return defaultJsonParser(req, res, next);
  });
  app.use(cookieParser());

  const BULK_MAX_FILES = Number(process.env.BULK_GIF_MAX_FILES || 50);
  const BULK_MAX_GIF_BYTES = Number(process.env.BULK_GIF_MAX_BYTES || 5 * 1024 * 1024);

  function isValidGifMagicBytes(buf: Buffer): boolean {
    return validateImageMagicBytes(buf, ['gif']) !== null;
  }

  async function storeGifAsset(params: { rawBuffer: Buffer; tenantId: string }): Promise<string> {
    return uploadToSupabaseStorage({
      buffer: params.rawBuffer,
      contentType: 'image/gif',
      folder: `${params.tenantId}/exercises`,
      extension: 'gif',
    });
  }

  // --- Image Upload (Magic Bytes Verified + Supabase Storage) ---
  app.post(
    '/api/uploads/image',
    uploadJsonParser,
    requireAuth,
    requireRoles('super_admin', 'gym_admin', 'trainer'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        dataUrl: z.string().min(20),
        filename: z.string().max(180).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 400, 'Archivo de imagen inválido.');
      }

      const match = parsed.data.dataUrl.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/i);
      if (!match) {
        return sendError(res, 400, 'Formato no soportado. Usa PNG, JPG, WEBP o GIF.');
      }

      const declaredExt = match[1].toLowerCase();
      const rawBuffer = Buffer.from(match[2], 'base64');
      if (rawBuffer.length > 10 * 1024 * 1024) {
        return sendError(res, 413, 'La imagen supera el límite permitido de 10 MB.');
      }

      const detectedSig = validateImageMagicBytes(rawBuffer, ['png', 'jpeg', 'webp', 'gif']);
      if (!detectedSig) {
        return sendError(
          res,
          400,
          'Firma binaria inválida: el archivo no corresponde a una imagen PNG, JPEG, WEBP o GIF auténtica.',
        );
      }
      const normalizedDeclared = declaredExt === 'jpg' ? 'jpeg' : declaredExt;
      if (detectedSig.format !== normalizedDeclared) {
        return sendError(
          res,
          400,
          `El contenido binario (${detectedSig.format.toUpperCase()}) no coincide con el formato declarado (${normalizedDeclared.toUpperCase()}).`,
        );
      }

      const folder = `${req.auth!.tenantId}/media`;
      try {
        if (detectedSig.format === 'gif') {
          const url = await uploadToSupabaseStorage({
            buffer: rawBuffer,
            contentType: 'image/gif',
            folder,
            extension: 'gif',
          });
          return res.status(201).json({ success: true, message: 'Imagen cargada.', url, data: { url } });
        }

        try {
          const optimized = await sharp(rawBuffer)
            .rotate()
            .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 86 })
            .toBuffer();
          const url = await uploadToSupabaseStorage({
            buffer: optimized,
            contentType: 'image/webp',
            folder,
            extension: 'webp',
          });
          return res.status(201).json({ success: true, message: 'Imagen cargada.', url, data: { url } });
        } catch {
          const url = await uploadToSupabaseStorage({
            buffer: rawBuffer,
            contentType: detectedSig.contentType,
            folder,
            extension: detectedSig.extension,
          });
          return res.status(201).json({ success: true, message: 'Imagen cargada.', url, data: { url } });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error al subir la imagen a Supabase Storage.';
        return sendError(res, 502, msg);
      }
    }),
  );

  // --- Socket.IO Real-Time Hub (Direct Prisma Persistence) ---
  io.use((socket, next) => {
    const token = typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : '';
    const payload = token ? verifyAccessToken(token) : null;
    if (!payload) {
      return next(new Error('Unauthorized socket'));
    }
    socket.data.auth = payload;
    return next();
  });

  io.on('connection', (socket) => {
    const auth = socket.data.auth as JwtPayload;
    socket.join(`user:${auth.sub}`);
    socket.join(`tenant:${auth.tenantId}`);

    socket.on(
      'chat:send',
      async (rawPayload: unknown, ack?: (res: { ok: boolean; error?: string; message?: Message }) => void) => {
        try {
          const schema = z.object({
            receiverId: z.string().min(1).max(128),
            body: z.string().min(1).max(2000),
            mediaUrl: z.string().max(1000).optional(),
            mediaKind: z.enum(['image', 'audio', 'video']).optional(),
          });
          const parsed = schema.safeParse(rawPayload);
          if (!parsed.success) {
            ack?.({ ok: false, error: 'Mensaje inválido.' });
            return;
          }

          const [sender, receiver] = await Promise.all([
            prisma.user.findFirst({ where: { id: auth.sub, active: true } }),
            prisma.user.findFirst({
              where: { id: parsed.data.receiverId, tenantId: auth.tenantId, active: true },
            }),
          ]);

          if (!sender || !receiver) {
            ack?.({ ok: false, error: 'Destinatario no pertenece a tu gimnasio.' });
            return;
          }
          if (sender.role === 'athlete' && receiver.role === 'athlete') {
            ack?.({ ok: false, error: 'El chat entre atletas está deshabilitado por privacidad.' });
            return;
          }

          const bodyText = parsed.data.body.trim();
          const now = new Date();
          const existingConv = await prisma.conversation.findFirst({
            where: {
              tenantId: auth.tenantId,
              participantIds: { hasEvery: [sender.id, receiver.id] },
            },
          });

          const conv = existingConv
            ? await prisma.conversation.update({
                where: { id: existingConv.id },
                data: {
                  lastMessageAt: now,
                  lastMessagePreview: bodyText.slice(0, 120),
                },
              })
            : await prisma.conversation.create({
                data: {
                  id: `conv-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
                  tenantId: auth.tenantId,
                  participantIds: [sender.id, receiver.id],
                  lastMessageAt: now,
                  lastMessagePreview: bodyText.slice(0, 120),
                },
              });

          const createdMsg = await prisma.message.create({
            data: {
              id: `msg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
              tenantId: auth.tenantId,
              conversationId: conv.id,
              senderId: sender.id,
              receiverId: receiver.id,
              body: bodyText,
              mediaUrl: parsed.data.mediaUrl ?? null,
              mediaKind: parsed.data.mediaKind ?? null,
              createdAt: now,
            },
          });

          const msg = mapPrismaMessage(createdMsg);
          io.to(`user:${sender.id}`).emit('chat:message', msg);
          io.to(`user:${receiver.id}`).emit('chat:message', msg);
          ack?.({ ok: true, message: msg });
        } catch {
          ack?.({ ok: false, error: 'Error enviando mensaje.' });
        }
      },
    );
  });

  // --- Health & Public Directory ---
  app.get(
    '/api/health',
    asyncHandler(async (_req, res) => {
      try {
        await prisma.$queryRaw`SELECT 1`;
        return res.json({
          success: true,
          ok: true,
          db: 'connected',
          service: 'TITAN GYM OS',
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        const code = err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
        const isAuthError = code === 'P1000' || code === '28P01';
        return res.status(503).json({
          success: false,
          ok: false,
          db: isAuthError ? 'auth_failed' : 'disconnected',
          service: 'TITAN GYM OS',
          message: isAuthError
            ? 'Autenticación fallida contra PostgreSQL. Actualiza la contraseña de DATABASE_URL en las variables de entorno.'
            : 'No se pudo conectar con PostgreSQL.',
          timestamp: new Date().toISOString(),
        });
      }
    }),
  );

  app.get(
    '/api/public/tenants',
    asyncHandler(async (_req, res) => {
      const rows = await prisma.tenant.findMany({
        where: { status: { not: 'suspended' } },
        orderBy: { createdAt: 'asc' },
      });
      const list = rows.map((row) => {
        const t = mapPrismaTenant(row);
        return {
          id: t.id,
          slug: t.slug,
          brandName: t.brandName,
          shortName: t.shortName,
          logoUrl: t.logoUrl,
          palette: t.palette,
          typography: t.typography,
          plan: t.plan,
        };
      });
      return res.json({ success: true, message: 'Tenants cargados.', tenants: list, data: list });
    }),
  );

  app.get(
    '/api/public/tenant/:slug',
    asyncHandler(async (req, res) => {
      const row = await prisma.tenant.findUnique({ where: { slug: req.params.slug.toLowerCase() } });
      if (!row) return sendError(res, 404, 'Gimnasio no encontrado.');
      const tenant = mapPrismaTenant(row);
      return res.json({ success: true, message: 'Gimnasio encontrado.', tenant, data: tenant });
    }),
  );

  app.get(
    '/api/public/plans',
    asyncHandler(async (_req, res) => {
      const rows = await prisma.subscriptionPlan.findMany({
        where: { active: true },
        orderBy: { sortOrder: 'asc' },
      });
      const plans = rows.map(mapPrismaSubscriptionPlan);
      return res.json({ success: true, message: 'Planes cargados.', plans, data: plans });
    }),
  );

  // --- Authentication & Onboarding (No Public Forgot/Reset Password) ---
  app.post(
    '/api/auth/login',
    asyncHandler(async (req, res) => {
      const schema = z.object({
        email: z.string().email(),
        password: z.string().min(1),
        tenantSlug: z.string().nullish(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 400, 'Ingresa un correo y contraseña válidos.');
      }

      const email = parsed.data.email.trim().toLowerCase();
      const rateKey = `${getClientIp(req)}:${email}`;
      const rate = checkLoginRateLimit(rateKey);
      if (!rate.allowed) {
        return sendError(
          res,
          429,
          `Demasiados intentos fallidos. Cuenta bloqueada temporalmente por ${rate.retryAfterSec}s.`,
          { retryAfterSec: rate.retryAfterSec },
        );
      }

      const dbUser = await prisma.user.findFirst({
        where: {
          email: {
            equals: email,
            mode: 'insensitive',
          },
        },
        include: { tenant: true },
      });

      if (!dbUser || !verifyPassword(parsed.data.password, dbUser.salt, dbUser.passwordHash)) {
        const failState = recordLoginFailure(rateKey);
        await appendAuditLog({
          tenantId: dbUser?.tenantId || 'platform',
          userId: dbUser?.id || 'anonymous',
          userEmail: email,
          action: failState.locked ? 'LOGIN_LOCKED_OUT' : 'LOGIN_FAILED',
          entity: 'Auth',
          entityId: email,
          ip: getClientIp(req),
        });
        if (failState.locked) {
          return sendError(
            res,
            429,
            `Cuenta bloqueada tras 5 intentos fallidos. Espera ${failState.retryAfterSec}s.`,
            { retryAfterSec: failState.retryAfterSec },
          );
        }
        return sendError(
          res,
          401,
          `Credenciales inválidas. Te quedan ${failState.remaining} intentos antes del bloqueo.`,
          { remainingAttempts: failState.remaining },
        );
      }

      if (!dbUser.active) {
        return sendError(res, 403, 'Tu usuario está desactivado. Contacta al administrador del gym.');
      }

      const isSuperAdmin = dbUser.role === 'super_admin';
      const normalizedTenantSlug = parsed.data.tenantSlug?.trim().toLowerCase() || '';

      let tenant: Tenant | null = null;
      if (!isSuperAdmin) {
        if (normalizedTenantSlug) {
          const requestedTenant = await prisma.tenant.findUnique({
            where: { slug: normalizedTenantSlug },
          });
          if (requestedTenant && requestedTenant.id !== dbUser.tenantId) {
            return sendError(res, 403, 'Esta cuenta no pertenece al gimnasio seleccionado.');
          }
        }

        tenant = dbUser.tenant ? mapPrismaTenant(dbUser.tenant) : null;
        if (!tenant || tenant.status === 'suspended') {
          return sendError(res, 403, 'El gimnasio está suspendido actualmente.');
        }
      }

      const user = mapPrismaUser(dbUser);
      clearLoginFailures(rateKey);
      const accessToken = issueAccessToken(user);
      const refreshToken = issueRefreshToken(user);

      res.cookie(REFRESH_COOKIE, refreshToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: isProd,
        path: '/',
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      await appendAuditLog({
        tenantId: isSuperAdmin ? 'platform' : user.tenantId,
        userId: user.id,
        userEmail: user.email,
        action: 'LOGIN_SUCCESS',
        entity: 'Auth',
        entityId: user.id,
        ip: getClientIp(req),
      });

      const safeUser = sanitizeUser(user);
      const resolvedTenant = isSuperAdmin ? null : tenant;
      const redirectTo =
        user.role === 'super_admin'
          ? '/super-admin'
          : user.role === 'gym_admin' || user.role === 'staff'
            ? '/admin'
            : user.role === 'trainer'
              ? '/trainer'
              : '/athlete';

      return res.json({
        success: true,
        message: 'Inicio de sesión exitoso.',
        accessToken,
        user: safeUser,
        tenant: resolvedTenant,
        redirectTo,
        data: { accessToken, user: safeUser, tenant: resolvedTenant, redirectTo },
      });
    }),
  );

  app.post(
    '/api/auth/refresh',
    asyncHandler(async (req, res) => {
      const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
      if (!token) return sendError(res, 401, 'Sin refresh token.');
      const payload = verifyRefreshToken(token);
      if (!payload) return sendError(res, 401, 'Refresh token inválido o expirado.');

      const revoked = await prisma.revokedRefreshToken.findUnique({ where: { jti: payload.jti } });
      if (revoked) return sendError(res, 401, 'Sesión revocada.');

      const dbUser = await prisma.user.findUnique({
        where: { id: payload.sub },
        include: { tenant: true },
      });
      if (!dbUser || !dbUser.active) return sendError(res, 401, 'Usuario no válido.');

      const user = mapPrismaUser(dbUser);
      if (user.role !== 'super_admin' && (!dbUser.tenant || dbUser.tenant.status === 'suspended')) {
        return sendError(res, 403, 'El gimnasio está suspendido actualmente.');
      }

      const accessToken = issueAccessToken(user);
      const tenant = user.role === 'super_admin' || !dbUser.tenant ? null : mapPrismaTenant(dbUser.tenant);
      const safeUser = sanitizeUser(user);
      return res.json({
        success: true,
        message: 'Sesión renovada.',
        accessToken,
        user: safeUser,
        tenant,
        data: { accessToken, user: safeUser, tenant },
      });
    }),
  );

  app.post(
    '/api/auth/logout',
    asyncHandler(async (req, res) => {
      const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
      if (token) {
        const payload = verifyRefreshToken(token);
        if (payload) {
          await prisma.revokedRefreshToken.upsert({
            where: { jti: payload.jti },
            create: { jti: payload.jti },
            update: {},
          });
        }
      }
      res.clearCookie(REFRESH_COOKIE, {
        httpOnly: true,
        sameSite: 'lax',
        secure: isProd,
        path: '/',
      });
      return res.json({ success: true, ok: true, message: 'Sesión cerrada correctamente.' });
    }),
  );

  app.get(
    '/api/auth/me',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const user = req.currentUser!;
      const tenantRow =
        user.role === 'super_admin' || user.tenantId === 'platform'
          ? null
          : await prisma.tenant.findUnique({ where: { id: user.tenantId } });
      const tenant = tenantRow ? mapPrismaTenant(tenantRow) : null;
      const safeUser = sanitizeUser(user);
      return res.json({
        success: true,
        message: 'Perfil autenticado.',
        user: safeUser,
        tenant,
        impersonatedBy: req.auth?.impersonatedBy || null,
        data: { user: safeUser, tenant, impersonatedBy: req.auth?.impersonatedBy || null },
      });
    }),
  );

  // Authenticated terms & privacy acceptance (for admin-created accounts on first login)
  app.post(
    '/api/auth/accept-terms',
    requireAuth,
    asyncHandler(async (req, res) => {
      const schema = z.object({
        acceptTerms: z.literal(true),
        acceptWaiver: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 400, 'Debes aceptar los Términos y Condiciones para continuar.');
      }

      const me = req.currentUser!;
      const now = new Date();
      const tenantRow = me.tenantId && me.tenantId !== 'platform'
        ? await prisma.tenant.findUnique({ where: { id: me.tenantId }, select: { config: true } })
        : null;
      const tCfg = (tenantRow?.config && typeof tenantRow.config === 'object' ? tenantRow.config : {}) as Record<string, unknown>;
      const termsVersion = typeof tCfg.legalVersion === 'string' && tCfg.legalVersion.trim() ? tCfg.legalVersion.trim() : '1.0';
      const waiverVersion = typeof tCfg.waiverVersion === 'string' && tCfg.waiverVersion.trim() ? tCfg.waiverVersion.trim() : '1.0';
      const nextAthleteProfile = parsed.data.acceptWaiver
        ? ({
            ...(me.athleteProfile || {}),
            waiverAcceptedAt: now.toISOString(),
            waiverVersion,
          } as unknown as Prisma.InputJsonValue)
        : undefined;

      const updated = await prisma.user.update({
        where: { id: me.id },
        data: {
          acceptedTermsAt: now,
          termsVersion,
          ...(nextAthleteProfile ? { athleteProfile: nextAthleteProfile } : {}),
        },
      });

      res.json({
        ok: true,
        acceptedTermsAt: updated.acceptedTermsAt,
        termsVersion: updated.termsVersion,
      });
    }),
  );

  // Authenticated self-service password change (enforces mustChangePassword completion)
  app.post(
    '/api/auth/change-password',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        currentPassword: z.string().min(1).optional(),
        newPassword: strongPasswordSchema,
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 400, parsed.error.issues[0]?.message || 'Contraseña inválida.');
      }

      const me = req.currentUser!;
      if (!me.mustChangePassword) {
        if (!parsed.data.currentPassword || !verifyPassword(parsed.data.currentPassword, me.salt, me.passwordHash)) {
          return sendError(res, 401, 'La contraseña actual es incorrecta.');
        }
      }

      const salt = generatePasswordSalt();
      const passwordHash = hashPassword(parsed.data.newPassword, salt);

      const updated = await prisma.user.update({
        where: { id: me.id },
        data: {
          salt,
          passwordHash,
          mustChangePassword: false,
        },
      });

      await appendAuditLog({
        tenantId: me.tenantId,
        userId: me.id,
        userEmail: me.email,
        action: 'USER_PASSWORD_CHANGED',
        entity: 'User',
        entityId: me.id,
        metadata: { forcedByAdminReset: Boolean(me.mustChangePassword) },
        ip: getClientIp(req),
      });

      const safeUser = sanitizeUser(mapPrismaUser(updated));
      return res.json({
        success: true,
        message: 'Tu contraseña ha sido actualizada correctamente.',
        user: safeUser,
        data: { user: safeUser },
      });
    }),
  );

  // Admin-Triggered Password Reset (Replaces Public Forgot/Reset Password)
  app.post(
    '/api/admin/users/:id/reset-password',
    requireAuth,
    requireRoles('super_admin', 'gym_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        mode: z.enum(['random', 'manual']).default('random'),
        manualPassword: z
          .string()
          .min(8, 'La contraseña manual debe tener al menos 8 caracteres.')
          .max(128, 'La contraseña manual no puede superar 128 caracteres.')
          .optional(),
        mustChangePassword: z.boolean().default(true),
        sendEmail: z.boolean().default(true),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 400, parsed.error.issues[0]?.message || 'Parámetros de restablecimiento inválidos.');
      }

      const { mode, manualPassword, mustChangePassword, sendEmail } = parsed.data;
      if (mode === 'manual' && !manualPassword) {
        return sendError(res, 400, 'Debes ingresar una contraseña manual para el modo manual.');
      }

      const actor = req.currentUser!;
      const targetRow = await prisma.user.findUnique({
        where: { id: req.params.id },
        include: { tenant: true },
      });

      if (!targetRow) {
        return sendError(res, 404, 'Usuario no encontrado.');
      }

      // Strict Multi-Tenant + Role Guard
      if (actor.role !== 'super_admin') {
        if (targetRow.role === 'super_admin' || targetRow.tenantId !== actor.tenantId) {
          return sendError(res, 403, 'No tienes permisos para restablecer la contraseña de este usuario.');
        }
      }

      const temporaryPassword = mode === 'manual' ? manualPassword! : generateTemporaryPassword(10);
      const salt = generatePasswordSalt();
      const passwordHash = hashPassword(temporaryPassword, salt);

      await prisma.user.update({
        where: { id: targetRow.id },
        data: {
          salt,
          passwordHash,
          mustChangePassword,
        },
      });

      await appendAuditLog({
        tenantId: targetRow.tenantId || 'platform',
        userId: actor.id,
        userEmail: actor.email,
        action: 'ADMIN_PASSWORD_RESET',
        entity: 'User',
        entityId: targetRow.id,
        metadata: {
          performedById: actor.id,
          performedByEmail: actor.email,
          performedByRole: actor.role,
          targetUserId: targetRow.id,
          targetUserEmail: targetRow.email,
          mode,
          mustChangePassword,
        },
        ip: getClientIp(req),
      });

      let emailDelivery = { delivered: false, mocked: true, provider: 'mock' as 'resend' | 'mock' };
      if (sendEmail) {
        const result = await mailService.sendAdminPasswordResetEmail({
          to: targetRow.email,
          userName: targetRow.name,
          brandName: targetRow.tenant?.brandName || 'TITAN GYM OS',
          temporaryPassword,
          mustChangePassword,
          adminName: actor.name,
          tenantSlug: targetRow.tenant?.slug,
        });
        emailDelivery = {
          delivered: result.delivered,
          mocked: result.mocked,
          provider: result.provider,
        };
      }

      return res.json({
        success: true,
        message: `Contraseña restablecida para ${targetRow.name}.`,
        data: {
          userId: targetRow.id,
          userName: targetRow.name,
          userEmail: targetRow.email,
          temporaryPassword,
          mustChangePassword,
          emailDelivery,
        },
      });
    }),
  );

  // Self-service athlete registration per tenant (pending gym admin approval)
  app.post(
    '/api/auth/register-athlete',
    asyncHandler(async (req, res) => {
      const schema = z.object({
        acceptTerms: z.boolean().optional(),
        tenantSlug: z
          .string()
          .trim()
          .min(2, 'Identificador de gimnasio inválido.')
          .max(60)
          .regex(/^[a-z0-9-]+$/i, 'Identificador de gimnasio inválido.'),
        name: z
          .string()
          .trim()
          .min(2, 'El nombre debe tener al menos 2 caracteres.')
          .max(100)
          .regex(personNameRegex, 'El nombre solo puede contener letras y espacios.'),
        email: z.string().trim().email('Ingresa un correo electrónico válido.'),
        phone: z.string().trim().max(30).optional(),
        password: strongPasswordSchema,
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos de registro inválidos.');
      }

      const slug = parsed.data.tenantSlug.toLowerCase();
      const email = parsed.data.email.toLowerCase();

      const [tenant, existingUser] = await Promise.all([
        prisma.tenant.findUnique({ where: { slug } }),
        prisma.user.findUnique({ where: { email } }),
      ]);

      if (!tenant) {
        return sendError(res, 404, 'El gimnasio seleccionado no existe.');
      }
      if (tenant.status === 'suspended' || tenant.status === 'cancelled') {
        return sendError(res, 403, 'Este gimnasio no acepta registros en este momento.');
      }
      if (existingUser) {
        return sendError(res, 409, 'Ese correo electrónico ya está registrado en la plataforma.');
      }

      const userId = `usr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const salt = generatePasswordSalt();
      const passwordHash = hashPassword(parsed.data.password, salt);

      if (tenant.status === 'suspended') {
        return res.status(403).json({
          success: false,
          code: 'TENANT_SUSPENDED',
          message: 'Este gimnasio no acepta registros en este momento.',
        });
      }
      if (
        tenant.status === 'trial' &&
        tenant.trialEndsAt &&
        tenant.trialEndsAt.getTime() <= Date.now()
      ) {
        return res.status(402).json({
          success: false,
          code: 'TRIAL_EXPIRED',
          message: 'El periodo de prueba de este gimnasio ha vencido.',
        });
      }
      const athleteLimit = await checkAthleteLimit(tenant.id);
      if (!athleteLimit.allowed) {
        return res.status(409).json({
          success: false,
          code: 'PLAN_LIMIT_REACHED',
          maxAthletes: athleteLimit.max,
          currentAthletes: athleteLimit.current,
          message: `Este gimnasio alcanz? el l?mite de ${athleteLimit.max} atletas de su plan actual.`,
        });
      }

      const createdAthlete = await prisma.user.create({
        data: {
          id: userId,
          tenantId: tenant.id,
          email,
          role: 'athlete',
          name: parsed.data.name.trim(),
          active: false,
          mustChangePassword: false,
          acceptedTermsAt: parsed.data.acceptTerms === false ? null : new Date(),
          termsVersion: parsed.data.acceptTerms === false ? null : '1.0',
          salt,
          passwordHash,
          athleteProfile: {
            phone: parsed.data.phone || '',
            selfRegistered: true,
            pendingApproval: true,
            registeredAt: new Date().toISOString(),
          } as Prisma.InputJsonValue,
        },
      });

      await appendAuditLog({
        tenantId: tenant.id,
        userId: createdAthlete.id,
        userEmail: email,
        action: 'ATHLETE_SELF_REGISTERED',
        entity: 'User',
        entityId: createdAthlete.id,
        ip: getClientIp(req),
      });

      return res.status(201).json({
        success: true,
        gymName: tenant.brandName,
        message: 'Cuenta creada. Pendiente de aprobación por el gimnasio.',
      });
    }),
  );
  // Self-service multi-tenant gym onboarding wizard (14-day trial)
  app.post(
    '/api/auth/onboarding',
    (req, res, next) => {
      if (process.env.ALLOW_PUBLIC_ONBOARDING === 'false') {
        res.status(403).json({ error: 'El registro público de gimnasios está deshabilitado temporalmente.' });
        return;
      }
      next();
    },
    asyncHandler(async (req, res) => {
      const schema = z.object({
        brandName: z.string().trim().min(2, 'El nombre del gimnasio debe tener al menos 2 caracteres.').max(120),
        shortName: z.string().trim().max(20).optional(),
        slug: z
          .string()
          .trim()
          .min(2, 'El identificador URL (slug) debe tener al menos 2 caracteres.')
          .max(48)
          .regex(/^[a-z0-9-]+$/, 'El identificador (slug) solo permite letras minúsculas, números y guiones.'),
        logoUrl: z
          .string()
          .max(500)
          .refine(
            (val) => !val || new RegExp('^https://', 'i').test(val) || new RegExp('^/(?!/)').test(val),
            'URL de logo inv\u00e1lida.'
          )
          .optional(),
        primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color primario inválido.'),
        accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color acento inválido.'),
        typography: z.enum(['Barlow Condensed', 'Oswald', 'Outfit', 'Plus Jakarta Sans']),
        adminName: z.string().trim().min(2, 'El nombre del administrador debe tener al menos 2 caracteres.').max(100).regex(personNameRegex, 'El nombre del administrador solo puede contener letras y espacios.'),
        adminEmail: z.string().trim().email('Ingresa un correo electrónico válido.'),
        adminPassword: strongPasswordSchema,
        startDate: z.string().optional(),
        endDate: z.string().optional(),
        plan: z.string().trim().min(2).max(40).default('pro'),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos de registro inválidos.');
      }

      const slug = parsed.data.slug.toLowerCase();
      const email = parsed.data.adminEmail.toLowerCase();

      const [existingTenant, existingUser, subPlans] = await Promise.all([
        prisma.tenant.findUnique({ where: { slug } }),
        prisma.user.findUnique({ where: { email } }),
        prisma.subscriptionPlan.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } }),
      ]);

      if (existingTenant) {
        return sendError(res, 409, 'Ese identificador (slug) de gimnasio ya está en uso.');
      }
      if (existingUser) {
        return sendError(res, 409, 'Ese correo electrónico ya está registrado.');
      }

      const selectedSubPlan =
        subPlans.find((p) => p.code === parsed.data.plan) ||
        subPlans.find((p) => p.code === 'pro') ||
        subPlans[0];

      const resolvedShortName =
        parsed.data.shortName && parsed.data.shortName.length >= 2
          ? parsed.data.shortName.toUpperCase()
          : parsed.data.brandName.slice(0, 14).toUpperCase();

      const tenantId = `tenant-${slug}-${crypto.randomBytes(2).toString('hex')}`;
      const userId = `usr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const parsedStartDate = parsed.data.startDate ? new Date(`${parsed.data.startDate}T12:00:00.000Z`) : new Date();
      const validStartDate = Number.isNaN(parsedStartDate.getTime()) ? new Date() : parsedStartDate;
      const parsedEndDate = parsed.data.endDate ? new Date(`${parsed.data.endDate}T23:59:59.999Z`) : null;
      const validEndDate = parsedEndDate && !Number.isNaN(parsedEndDate.getTime()) ? parsedEndDate : null;
      const salt = generatePasswordSalt();
      const passwordHash = hashPassword(parsed.data.adminPassword, salt);

      const { createdTenant, createdAdmin } = await prisma.$transaction(async (tx) => {
        const createdTenantRow = await tx.tenant.create({
          data: {
            id: tenantId,
            slug,
            brandName: parsed.data.brandName,
            shortName: resolvedShortName,
            logoUrl: parsed.data.logoUrl || '/icon.svg',
            faviconUrl: '/icon.svg',
            palette: {
              primary: parsed.data.primaryColor,
              accent: parsed.data.accentColor,
              background: '#0A0B0E',
              surface: '#12141A',
              text: '#F4F4F5',
            } as Prisma.InputJsonValue,
            typography: parsed.data.typography,
            phone: '+57 300 000 0000',
            contactEmail: email,
            address: 'Sede Principal',
            timezone: 'America/Bogota',
            currency: 'USD',
            language: 'es',
            plan: selectedSubPlan?.code || parsed.data.plan,
            status: 'trial',
            trialEndsAt: new Date(Date.now() + 14 * 86400000),
            config: {
              leaderboardOptIn: true,
              autoDeloadRpe: true,
              allowGoogleAuth: false,
              maxAthletes: selectedSubPlan?.maxAthletes || 200,
              complianceRegion: 'GDPR',
            } as Prisma.InputJsonValue,
          },
        });

        const createdAdminRow = await tx.user.create({
          data: {
            id: userId,
            tenantId,
            email,
            role: 'gym_admin',
            name: parsed.data.adminName.trim(),
            avatarUrl: '/src/assets/images/avatar_coach_titan_1795133653182.jpg',
            active: true,
            mustChangePassword: false,
            salt,
            passwordHash,
          },
        });

        return { createdTenant: createdTenantRow, createdAdmin: createdAdminRow };
      });

      await appendAuditLog({
        tenantId,
        userId,
        userEmail: email,
        action: 'TENANT_ONBOARDED_TRIAL',
        entity: 'Tenant',
        entityId: tenantId,
        ip: getClientIp(req),
      });

      const mappedAdmin = mapPrismaUser(createdAdmin);
      const mappedTenant = mapPrismaTenant(createdTenant);
      const accessToken = issueAccessToken(mappedAdmin);
      const refreshToken = issueRefreshToken(mappedAdmin);

      res.cookie(REFRESH_COOKIE, refreshToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: isProd,
        path: '/',
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      const safeAdmin = sanitizeUser(mappedAdmin);
      return res.status(201).json({
        success: true,
        message: 'Gimnasio creado con éxito.',
        accessToken,
        user: safeAdmin,
        tenant: mappedTenant,
        data: { accessToken, user: safeAdmin, tenant: mappedTenant },
      });
    }),
  );

  // --- Tenant Branding & Settings ---
  app.patch(
    '/api/tenant/branding',
    requireAuth,
    requireRoles('gym_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        brandName: z.string().min(2).max(120).optional(),
        shortName: z.string().min(2).max(20).optional(),
        logoUrl: z.string().max(500).optional(),
        customDomain: z.string().max(120).optional(),
        phone: z.string().max(40).optional(),
        contactEmail: z.string().email().optional(),
        address: z.string().max(200).optional(),
        typography: z.enum(['Barlow Condensed', 'Oswald', 'Outfit', 'Plus Jakarta Sans']).optional(),
        currency: z.enum(['USD', 'EUR', 'COP', 'MXN']).optional(),
        timezone: z.string().min(2).max(60).optional(),
        language: z.enum(['es', 'en', 'pt']).optional(),
        plan: z.string().min(2).max(40).optional(),
        palette: z
          .object({
            primary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
            accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
            background: z.string().regex(/^#[0-9a-fA-F]{6}$/),
            surface: z.string().regex(/^#[0-9a-fA-F]{6}$/),
            text: z.string().regex(/^#[0-9a-fA-F]{6}$/),
          })
          .optional(),
        config: z
          .object({
            leaderboardOptIn: z.boolean(),
            autoDeloadRpe: z.boolean(),
            allowGoogleAuth: z.boolean(),
            maxAthletes: z.number().int().min(10).max(5000),
            complianceRegion: z.enum(['GDPR', 'COL_1581', 'MX_LFPDPPP']),
            termsTitle: z.string().max(160).optional(),
            termsContent: z.string().max(20000).optional(),
            privacyTitle: z.string().max(160).optional(),
            privacyContent: z.string().max(20000).optional(),
            legalVersion: z.string().max(20).optional(),
            legalUpdatedAt: z.string().max(40).optional(),
            waiverEnabled: z.boolean().optional(),
            waiverTitle: z.string().max(160).optional(),
            waiverContent: z.string().max(20000).optional(),
            waiverVersion: z.string().max(20).optional(),
          })
          .optional(),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 400, parsed.error.issues[0]?.message || 'Configuración inválida.');
      }

      const existing = await prisma.tenant.findUnique({ where: { id: req.auth!.tenantId } });
      if (!existing) return sendError(res, 404, 'Tenant no encontrado.');

      const updatedRow = await prisma.tenant.update({
        where: { id: existing.id },
        data: {
          ...(parsed.data.brandName ? { brandName: parsed.data.brandName } : {}),
          ...(parsed.data.shortName ? { shortName: parsed.data.shortName } : {}),
          ...(parsed.data.logoUrl ? { logoUrl: parsed.data.logoUrl } : {}),
          ...(parsed.data.customDomain !== undefined ? { customDomain: parsed.data.customDomain } : {}),
          ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone } : {}),
          ...(parsed.data.contactEmail ? { contactEmail: parsed.data.contactEmail } : {}),
          ...(parsed.data.address !== undefined ? { address: parsed.data.address } : {}),
          ...(parsed.data.typography ? { typography: parsed.data.typography } : {}),
          ...(parsed.data.currency ? { currency: parsed.data.currency } : {}),
          ...(parsed.data.timezone ? { timezone: parsed.data.timezone } : {}),
          ...(parsed.data.language ? { language: parsed.data.language } : {}),
          ...(parsed.data.plan ? { plan: parsed.data.plan } : {}),
          ...(parsed.data.palette ? { palette: parsed.data.palette as Prisma.InputJsonValue } : {}),
          ...(parsed.data.config ? { config: parsed.data.config as Prisma.InputJsonValue } : {}),
        },
      });

      const tenant = mapPrismaTenant(updatedRow);
      await appendAuditLog({
        tenantId: tenant.id,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'TENANT_BRANDING_UPDATED',
        entity: 'Tenant',
        entityId: tenant.id,
        ip: getClientIp(req),
      });

      io.to(`tenant:${tenant.id}`).emit('tenant:updated', tenant);
      return res.json({ success: true, message: 'Branding actualizado.', tenant, data: tenant });
    }),
  );

  // --- Super Admin (Aggregate Metrics, Account Access Directory, Plans Maintenance) ---
  app.get(
    '/api/super-admin/metrics',
    requireAuth,
    requireRoles('super_admin'),
    asyncHandler(async (_req, res) => {
      const [tenantRows, userGroups, subPlanRows] = await Promise.all([
        prisma.tenant.findMany({ orderBy: { createdAt: 'desc' } }),
        prisma.user.groupBy({
          by: ['tenantId', 'role'],
          _count: { _all: true },
        }),
        prisma.subscriptionPlan.findMany({ orderBy: { sortOrder: 'asc' } }),
      ]);

      const planPrices: Record<string, number> = {};
      subPlanRows.forEach((p) => {
        planPrices[p.code] = p.billingCycle === 'annual' ? Math.round(p.priceUsd / 12) : p.priceUsd;
      });

      const tenants = tenantRows.map((row) => {
        const t = mapPrismaTenant(row);
        const athletesCount =
          userGroups.find((g) => g.tenantId === t.id && g.role === 'athlete')?._count._all || 0;
        const trainersCount =
          userGroups.find((g) => g.tenantId === t.id && g.role === 'trainer')?._count._all || 0;
        return {
          id: t.id,
          slug: t.slug,
          brandName: t.brandName,
          customDomain: t.customDomain || '',
          maxAthletes: t.config.maxAthletes,
          plan: t.plan,
          status: t.status,
          athletesCount,
          trainersCount,
          createdAt: t.createdAt,
          trialEndsAt: t.trialEndsAt,
        };
      });

      const estimatedMrrUsd = tenants.reduce(
        (acc, t) => (t.status === 'active' ? acc + (planPrices[t.plan] || 0) : acc),
        0,
      );

      return res.json({
        success: true,
        message: 'Métricas globales cargadas.',
        totalTenants: tenants.length,
        activeTenants: tenants.filter((t) => t.status === 'active').length,
        trialTenants: tenants.filter((t) => t.status === 'trial').length,
        totalAthletesCount: tenants.reduce((s, t) => s + t.athletesCount, 0),
        totalTrainersCount: tenants.reduce((s, t) => s + t.trainersCount, 0),
        estimatedMrrUsd,
        planDistribution: subPlanRows.map((p) => ({
          plan: p.code,
          count: tenants.filter((t) => t.plan === p.code).length,
        })),
        tenants,
      });
    }),
  );

  // Super Admin user access directory (for cross-tenant administrative password reset)
  app.get(
    '/api/super-admin/users',
    requireAuth,
    requireRoles('super_admin'),
    asyncHandler(async (req, res) => {
      const tenantIdFilter = typeof req.query.tenantId === 'string' && req.query.tenantId.trim() ? req.query.tenantId.trim() : undefined;
      const roleFilter = typeof req.query.role === 'string' && req.query.role.trim() ? req.query.role.trim() : undefined;
      const searchFilter = typeof req.query.search === 'string' && req.query.search.trim() ? req.query.search.trim() : undefined;

      const where: Prisma.UserWhereInput = {
        ...(tenantIdFilter ? { tenantId: tenantIdFilter } : {}),
        ...(roleFilter ? { role: roleFilter } : {}),
        ...(searchFilter
          ? {
              OR: [
                { name: { contains: searchFilter, mode: 'insensitive' } },
                { email: { contains: searchFilter, mode: 'insensitive' } },
              ],
            }
          : {}),
      };

      const rows = await prisma.user.findMany({
        where,
        include: { tenant: { select: { id: true, brandName: true, slug: true } } },
        orderBy: { createdAt: 'desc' },
        take: 250,
      });

      const users = rows.map((u) => ({
        id: u.id,
        tenantId: u.tenantId,
        tenantName: u.tenant?.brandName || 'Plataforma Global',
        tenantSlug: u.tenant?.slug || null,
        email: u.email,
        name: u.name,
        role: u.role as Role,
        active: u.active,
        mustChangePassword: u.mustChangePassword,
        createdAt: u.createdAt.toISOString(),
      }));

      return res.json({ success: true, message: 'Usuarios cargados.', users, data: users });
    }),
  );

  app.post(
    '/api/super-admin/tenants',
    requireAuth,
    requireRoles('super_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        name: z.string().trim().min(2).max(120),
        slug: z
          .string()
          .trim()
          .min(2)
          .max(60)
          .regex(/^[a-z0-9-]+$/, 'Usa solo minúsculas, números y guiones.')
          .optional(),
        brandName: z.string().trim().min(2).max(120).optional(),
        plan: z.string().trim().min(2).max(40).default('starter'),
        status: z.enum(['trial', 'active', 'suspended']).default('trial'),
        trialDays: z.number().int().min(1).max(365).default(14),
        maxAthletes: z.number().int().min(10).max(10000).default(200),
        customDomain: z.string().trim().max(120).optional(),
        adminName: z.string().trim().min(2).max(120),
        adminEmail: z.string().trim().email().max(160),
        adminPassword: z.string().min(8).max(128),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos inválidos para crear el gimnasio.');
      }

      const data = parsed.data;
      const slug = (data.slug || data.name)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60);

      if (!slug || slug.length < 2) {
        return sendError(res, 400, 'El slug del gimnasio no es válido.');
      }

      const adminEmail = data.adminEmail.toLowerCase();
      const existingTenant = await prisma.tenant.findUnique({ where: { slug } });
      if (existingTenant) {
        return sendError(res, 409, 'Ya existe un gimnasio con ese slug.');
      }

      const existingUser = await prisma.user.findUnique({ where: { email: adminEmail } });
      if (existingUser) {
        return sendError(res, 409, 'Ya existe un usuario registrado con ese correo.');
      }

      const trialEndsAt =
        data.status === 'trial'
          ? new Date(Date.now() + data.trialDays * 24 * 60 * 60 * 1000)
          : null;

      const salt = crypto.randomBytes(16).toString('hex');
      const passwordHash = hashPassword(data.adminPassword, salt);

      const created = await prisma.$transaction(async (tx) => {
        const tenantId = `tnt-${crypto.randomUUID().slice(0, 8)}`;
        const tenant = await tx.tenant.create({
          data: {
            id: tenantId,
            slug,
            brandName: data.brandName || data.name,
            shortName: (data.brandName || data.name).slice(0, 24),
            logoUrl: '/icon.svg',
            faviconUrl: '/icon.svg',
            palette: {
              primary: '#F59E0B',
              accent: '#EAB308',
              background: '#0A0B0E',
              surface: '#12141A',
              text: '#F4F4F5',
            } as Prisma.InputJsonValue,
            typography: JSON.stringify({ display: 'Inter', body: 'Inter' }),
            timezone: 'America/Guayaquil',
            currency: 'USD',
            language: 'es',
            config: {} as Prisma.InputJsonValue,
            plan: data.plan,
            status: data.status,
            trialEndsAt,
            customDomain: data.customDomain || null,
          },
        });

        const adminUser = await tx.user.create({
          data: {
            tenantId: tenant.id,
            name: data.adminName,
            email: adminEmail,
            salt,
            passwordHash,
            role: 'gym_admin',
            mustChangePassword: true,
          },
        });

        return { tenant, adminUser };
      });

      await appendAuditLog({
        tenantId: 'platform',
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'SUPER_ADMIN_TENANT_CREATED',
        entity: 'tenant',
        entityId: created.tenant.id,
        metadata: {
          slug: created.tenant.slug,
          adminEmail: created.adminUser.email,
          status: created.tenant.status,
        },
      });

      return res.status(201).json({
        success: true,
        tenant: mapPrismaTenant(created.tenant),
        admin: {
          id: created.adminUser.id,
          name: created.adminUser.name,
          email: created.adminUser.email,
          role: created.adminUser.role,
        },
        urls: {
          login: '/login',
          athleteRegister: `/register/${created.tenant.slug}`,
        },
      });
    }),
  );

  app.patch(
    '/api/super-admin/tenants/:id',
    requireAuth,
    requireRoles('super_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        status: z.enum(['trial', 'active', 'suspended']).optional(),
        plan: z.string().min(2).max(40).optional(),
        brandName: z.string().trim().min(2).max(120).optional(),
        customDomain: z.string().max(120).optional(),
        maxAthletes: z.number().int().min(10).max(10000).optional(),
        trialEndsAt: z.string().nullable().optional(),
        extendTrialDays: z.number().int().min(1).max(365).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos inválidos.');

      const existingRow = await prisma.tenant.findUnique({ where: { id: req.params.id } });
      if (!existingRow) return sendError(res, 404, 'Gimnasio no encontrado.');

      const currentTenant = mapPrismaTenant(existingRow);
      const nextConfig = { ...currentTenant.config };

      if (parsed.data.plan && parsed.data.maxAthletes === undefined) {
        const subPlan = await prisma.subscriptionPlan.findUnique({ where: { code: parsed.data.plan } });
        if (subPlan) nextConfig.maxAthletes = subPlan.maxAthletes;
      }
      if (parsed.data.maxAthletes !== undefined) {
        nextConfig.maxAthletes = parsed.data.maxAthletes;
      }

      const updatedRow = await prisma.tenant.update({
        where: { id: existingRow.id },
        data: {
          ...(parsed.data.status ? { status: parsed.data.status } : {}),
          ...(parsed.data.extendTrialDays
            ? {
                trialEndsAt: new Date(
                  Math.max(
                    Date.now(),
                    existingRow.trialEndsAt ? new Date(existingRow.trialEndsAt).getTime() : Date.now(),
                  ) +
                    parsed.data.extendTrialDays * 86400000,
                ),
                status: 'trial',
              }
            : parsed.data.trialEndsAt !== undefined
              ? { trialEndsAt: parsed.data.trialEndsAt ? new Date(parsed.data.trialEndsAt) : null }
              : {}),
          ...(parsed.data.plan ? { plan: parsed.data.plan } : {}),
          ...(parsed.data.brandName ? { brandName: parsed.data.brandName } : {}),
          ...(parsed.data.customDomain !== undefined ? { customDomain: parsed.data.customDomain } : {}),
          config: nextConfig as unknown as Prisma.InputJsonValue,
        },
      });

      const tenant = mapPrismaTenant(updatedRow);
      await appendAuditLog({
        tenantId: tenant.id,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'SUPER_ADMIN_TENANT_UPDATED',
        entity: 'Tenant',
        entityId: tenant.id,
        metadata: parsed.data,
        ip: getClientIp(req),
      });

      return res.json({ success: true, message: 'Gimnasio actualizado.', tenant, data: tenant });
    }),
  );

  app.delete(
    '/api/super-admin/tenants/:id',
    requireAuth,
    requireRoles('super_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const existing = await prisma.tenant.findUnique({ where: { id: req.params.id } });
      if (!existing) return sendError(res, 404, 'Gimnasio no encontrado.');

      await prisma.tenant.delete({ where: { id: existing.id } });
      await appendAuditLog({
        tenantId: 'platform',
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'SUPER_ADMIN_TENANT_DELETED',
        entity: 'Tenant',
        entityId: existing.id,
        metadata: { slug: existing.slug, brandName: existing.brandName },
        ip: getClientIp(req),
      });

      return res.json({ success: true, ok: true, message: 'Gimnasio eliminado.' });
    }),
  );

  // --- Super Admin Subscription Plans Maintenance ---
  app.get(
    '/api/super-admin/plans',
    requireAuth,
    requireRoles('super_admin'),
    asyncHandler(async (_req, res) => {
      const rows = await prisma.subscriptionPlan.findMany({ orderBy: { sortOrder: 'asc' } });
      const plans = rows.map(mapPrismaSubscriptionPlan);
      return res.json({ success: true, message: 'Planes cargados.', plans, data: plans });
    }),
  );

  app.post(
    '/api/super-admin/plans',
    requireAuth,
    requireRoles('super_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        code: z.string().trim().min(2).max(40).regex(/^[a-z0-9-]+$/, 'El código solo acepta minúsculas, números y guiones.'),
        name: z.string().trim().min(2).max(80),
        audience: z.string().trim().min(2).max(160),
        priceUsd: z.number().min(0).max(50000),
        durationDays: z.number().int().positive().optional(),
        billingCycle: z.enum(['monthly', 'annual']).default('monthly'),
        maxAthletes: z.number().int().min(10).max(10000).default(200),
        features: z.array(z.string().trim().min(1)).min(1),
        highlight: z.boolean().default(false),
        active: z.boolean().default(true),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos de plan inválidos.');

      const code = parsed.data.code.toLowerCase();
      const [exists, totalCount] = await Promise.all([
        prisma.subscriptionPlan.findUnique({ where: { code } }),
        prisma.subscriptionPlan.count(),
      ]);
      if (exists) return sendError(res, 409, 'Ya existe un plan con ese código.');

      const createdRow = await prisma.subscriptionPlan.create({
        data: {
          id: `splan-${Date.now()}`,
          code,
          name: parsed.data.name,
          audience: parsed.data.audience,
          priceUsd: parsed.data.priceUsd,
          billingCycle: parsed.data.billingCycle,
          durationDays: parsed.data.durationDays,
          maxAthletes: parsed.data.maxAthletes,
          features: parsed.data.features,
          highlight: parsed.data.highlight,
          active: parsed.data.active,
          sortOrder: totalCount + 1,
        },
      });

      const plan = mapPrismaSubscriptionPlan(createdRow);
      return res.status(201).json({ success: true, message: 'Plan creado.', plan, data: plan });
    }),
  );

  app.patch(
    '/api/super-admin/plans/:id',
    requireAuth,
    requireRoles('super_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        name: z.string().trim().min(2).max(80).optional(),
        audience: z.string().trim().min(2).max(160).optional(),
        priceUsd: z.number().min(0).max(50000).optional(),
        billingCycle: z.enum(['monthly', 'annual']).optional(),
        maxAthletes: z.number().int().min(10).max(10000).optional(),
        features: z.array(z.string().trim().min(1)).optional(),
        highlight: z.boolean().optional(),
        active: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos inválidos.');

      const existing = await prisma.subscriptionPlan.findUnique({ where: { id: req.params.id } });
      if (!existing) return sendError(res, 404, 'Plan no encontrado.');

      const updatedRow = await prisma.subscriptionPlan.update({
        where: { id: existing.id },
        data: parsed.data,
      });
      const plan = mapPrismaSubscriptionPlan(updatedRow);
      return res.json({ success: true, message: 'Plan actualizado.', plan, data: plan });
    }),
  );

  app.delete(
    '/api/super-admin/plans/:id',
    requireAuth,
    requireRoles('super_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const plan = await prisma.subscriptionPlan.findUnique({ where: { id: req.params.id } });
      if (!plan) return sendError(res, 404, 'Plan no encontrado.');

      const inUseCount = await prisma.tenant.count({ where: { plan: plan.code } });
      if (inUseCount > 0) {
        return sendError(res, 409, 'Hay gimnasios activos usando este plan. Cambia su plan o desactívalo primero.');
      }

      await prisma.subscriptionPlan.delete({ where: { id: plan.id } });
      return res.json({ success: true, ok: true, message: 'Plan eliminado.' });
    }),
  );

  // --- Gym Membership Plans Maintenance (Tenant Isolated) ---
  app.get(
    '/api/membership-plans',
    requireAuth,
    requireRoles('gym_admin', 'staff', 'trainer', 'athlete'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const rows = await prisma.membershipPlan.findMany({
        where: { tenantId: req.auth!.tenantId },
        orderBy: { createdAt: 'asc' },
      });
      const plans = rows.map(mapPrismaMembershipPlan);
      return res.json({ success: true, message: 'Planes de membresía cargados.', plans, data: plans });
    }),
  );

  app.post(
    '/api/membership-plans',
    requireAuth,
    requireRoles('gym_admin'),
    requireActiveTenant,
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        name: z.string().trim().min(2, 'El nombre del plan debe tener mínimo 2 caracteres.').max(100),
        description: z.string().trim().max(300).default(''),
        price: z.number().min(0, 'El precio no puede ser negativo.').max(1000000),
        currency: z.enum(['USD', 'EUR', 'COP', 'MXN']).default('USD'),
        billingCycle: z.enum(['mensual', 'trimestral', 'semestral', 'anual', 'paquete']).default('mensual'),
        durationDays: z.number().int().min(1).max(3650).default(30),
        sessionsPerWeek: z.number().int().min(1).max(14).default(4),
        benefits: z.array(z.string().trim().min(1)).default([]),
        active: z.boolean().default(true),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos de plan inválidos.');

      const createdRow = await prisma.membershipPlan.create({
        data: {
          id: `mplan-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          tenantId: req.auth!.tenantId,
          name: parsed.data.name,
          description: parsed.data.description,
          price: parsed.data.price,
          currency: parsed.data.currency,
          billingCycle: parsed.data.billingCycle,
          durationDays: parsed.data.durationDays,
          sessionsPerWeek: parsed.data.sessionsPerWeek,
          benefits: parsed.data.benefits,
          active: parsed.data.active,
        },
      });

      const plan = mapPrismaMembershipPlan(createdRow);
      await appendAuditLog({
        tenantId: req.auth!.tenantId,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'MEMBERSHIP_PLAN_CREATED',
        entity: 'MembershipPlan',
        entityId: plan.id,
        metadata: { name: plan.name, price: plan.price },
        ip: getClientIp(req),
      });

      return res.status(201).json({ success: true, message: 'Plan de membresía creado.', plan, data: plan });
    }),
  );

  app.patch(
    '/api/membership-plans/:id',
    requireAuth,
    requireRoles('gym_admin'),
    requireActiveTenant,
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        name: z.string().trim().min(2).max(100).optional(),
        description: z.string().trim().max(300).optional(),
        price: z.number().min(0).max(1000000).optional(),
        currency: z.enum(['USD', 'EUR', 'COP', 'MXN']).optional(),
        billingCycle: z.enum(['mensual', 'trimestral', 'semestral', 'anual', 'paquete']).optional(),
        durationDays: z.number().int().min(1).max(3650).optional(),
        sessionsPerWeek: z.number().int().min(1).max(14).optional(),
        benefits: z.array(z.string().trim().min(1)).optional(),
        active: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos inválidos.');

      const existing = await prisma.membershipPlan.findFirst({
        where: { id: req.params.id, tenantId: req.auth!.tenantId },
      });
      if (!existing) return sendError(res, 404, 'Plan no encontrado.');

      const updatedRow = await prisma.membershipPlan.update({
        where: { id: existing.id },
        data: parsed.data,
      });
      const plan = mapPrismaMembershipPlan(updatedRow);
      await appendAuditLog({
        tenantId: req.auth!.tenantId,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'MEMBERSHIP_PLAN_UPDATED',
        entity: 'MembershipPlan',
        entityId: plan.id,
        ip: getClientIp(req),
      });

      return res.json({ success: true, message: 'Plan actualizado.', plan, data: plan });
    }),
  );

  app.delete(
    '/api/membership-plans/:id',
    requireAuth,
    requireRoles('gym_admin'),
    requireActiveTenant,
    asyncHandler(async (req: AuthedRequest, res) => {
      const existing = await prisma.membershipPlan.findFirst({
        where: { id: req.params.id, tenantId: req.auth!.tenantId },
      });
      if (!existing) return sendError(res, 404, 'Plan no encontrado.');

      await prisma.membershipPlan.delete({ where: { id: existing.id } });

      // Clear references inside athleteProfile JSON for tenant athletes
      const tenantAthletes = await prisma.user.findMany({
        where: { tenantId: req.auth!.tenantId, role: 'athlete' },
      });
      for (const ath of tenantAthletes) {
        const profile = ath.athleteProfile as AthleteProfile | null;
        if (profile && profile.membershipPlanId === existing.id) {
          const nextProfile: AthleteProfile = { ...profile, membershipPlanId: undefined };
          await prisma.user.update({
            where: { id: ath.id },
            data: { athleteProfile: nextProfile as unknown as Prisma.InputJsonValue },
          });
        }
      }

      await appendAuditLog({
        tenantId: req.auth!.tenantId,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'MEMBERSHIP_PLAN_DELETED',
        entity: 'MembershipPlan',
        entityId: existing.id,
        ip: getClientIp(req),
      });

      return res.json({ success: true, ok: true, message: 'Plan eliminado.' });
    }),
  );

  // --- Users & Athletes Management (Strict Tenant + Role Isolation) ---
  app.get(
    '/api/users',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const me = req.currentUser!;
      if (me.role === 'super_admin') {
        return sendError(res, 403, 'Usa /api/super-admin/users para gestión administrativa de cuentas.');
      }

      const now = new Date();
      const expiredSubs = await prisma.subscription.findMany({
        where: {
          tenantId: me.tenantId,
          status: 'active',
          expiresAt: { lt: now },
        },
        select: { id: true, userId: true },
      });

      if (expiredSubs.length > 0) {
        const expiredSubIds = expiredSubs.map((s) => s.id);
        const expiredUserIds = [...new Set(expiredSubs.map((s) => s.userId))];
        await prisma.subscription.updateMany({
          where: { id: { in: expiredSubIds } },
          data: { status: 'expired' },
        });
        const expUsers = await prisma.user.findMany({ where: { id: { in: expiredUserIds } } });
        for (const eu of expUsers) {
          const ap = (eu.athleteProfile as Record<string, unknown> | null) || {};
          if (ap.membershipStatus === 'active') {
            await prisma.user.update({
              where: { id: eu.id },
              data: { athleteProfile: { ...ap, membershipStatus: 'overdue' } as Prisma.InputJsonValue },
            });
          }
        }
        await appendAuditLog({
          tenantId: me.tenantId,
          userId: me.id,
          userEmail: me.email,
          action: 'AUTO_MEMBERSHIP_OVERDUE',
          entity: 'Subscription',
          entityId: expiredSubIds[0],
          metadata: { expiredCount: expiredUserIds.length },
          ip: getClientIp(req),
        });
      }

      const rows = await prisma.user.findMany({
        where: { tenantId: me.tenantId },
        orderBy: { createdAt: 'asc' },
      });
      const tenantUsers = rows.map(mapPrismaUser);

      if (me.role === 'athlete') {
        const visible = tenantUsers.filter((u) => u.id === me.id || u.id === me.assignedTrainerId);
        const safe = visible.map(sanitizeUser);
        return res.json({ success: true, message: 'Usuarios cargados.', users: safe, data: safe });
      }
      if (me.role === 'trainer') {
        const visible = tenantUsers.filter(
          (u) => u.id === me.id || (u.role === 'athlete' && u.assignedTrainerId === me.id),
        );
        const safe = visible.map(sanitizeUser);
        return res.json({ success: true, message: 'Usuarios cargados.', users: safe, data: safe });
      }
      if (me.role === 'staff') {
        const sanitized = tenantUsers
          .filter((u) => u.role === 'athlete' || u.role === 'trainer' || u.id === me.id)
          .map((u) => {
            const s = sanitizeUser(u);
            if (s.athleteProfile) {
              s.athleteProfile = { ...s.athleteProfile, privateCoachNotes: '' };
            }
            return s;
          });
        return res.json({ success: true, message: 'Usuarios cargados.', users: sanitized, data: sanitized });
      }

      const safe = tenantUsers.map(sanitizeUser);
      return res.json({ success: true, message: 'Usuarios cargados.', users: safe, data: safe });
    }),
  );

  app.post(
    '/api/users',
    requireAuth,
    requireRoles('gym_admin', 'staff'),
    requireActiveTenant,
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        name: z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres.').max(100).regex(personNameRegex, 'El nombre solo puede contener letras y espacios.'),
        email: z.string().email(),
        password: strongPasswordSchema,
        role: z.enum(['athlete', 'trainer', 'staff', 'gym_admin']),
        phone: z.string().trim().max(30).optional(),
        assignedTrainerId: z.string().optional(),
        membershipPlanId: z.string().optional(),
        assignedProgramId: z.string().optional(),
        goal: z.string().max(200).optional(),
        weightKg: z.number().min(30).max(300).optional(),
        age: z.number().int().min(12).max(100).optional(),
        level: z.enum(['beginner', 'intermediate', 'elite']).optional(),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
        monthsPaid: z.number().int().min(1).max(36).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos inválidos.');

      if (req.currentUser!.role === 'staff' && parsed.data.role !== 'athlete') {
        return sendError(res, 403, 'Recepción solo puede registrar atletas.');
      }

      const email = parsed.data.email.trim().toLowerCase();
      const exists = await prisma.user.findUnique({ where: { email } });
      if (exists) return sendError(res, 409, 'Ya existe un usuario con ese correo.');

      const tenantId = req.auth!.tenantId;
      const salt = generatePasswordSalt();
      const passwordHash = hashPassword(parsed.data.password, salt);
      const userId = `usr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const parsedStartDate = parsed.data.startDate ? new Date(`${parsed.data.startDate}T12:00:00.000Z`) : new Date();
      const validStartDate = Number.isNaN(parsedStartDate.getTime()) ? new Date() : parsedStartDate;
      const parsedEndDate = parsed.data.endDate ? new Date(`${parsed.data.endDate}T23:59:59.999Z`) : null;
      const validEndDate = parsedEndDate && !Number.isNaN(parsedEndDate.getTime()) ? parsedEndDate : null;

      const cleanPhone = parsed.data.phone?.trim() || '';
      const athleteProfile: Record<string, unknown> | undefined =
        parsed.data.role === 'athlete'
          ? {
              age: parsed.data.age || 27,
              weightKg: parsed.data.weightKg || 75,
              heightCm: 175,
              goal: parsed.data.goal || 'Fuerza y acondicionamiento',
              injuries: 'Ninguna',
              level: parsed.data.level || 'intermediate',
              privateCoachNotes: '',
              leaderboardOptIn: true,
              consentProgressPhotos: false,
              membershipStatus: 'active',
              membershipPlanId: parsed.data.membershipPlanId,
              phone: cleanPhone,
              lastActiveAt: new Date().toISOString(),
            }
          : cleanPhone
            ? { phone: cleanPhone }
            : undefined;

      const trainerProfile =
        parsed.data.role !== 'athlete'
          ? { specialty: parsed.data.role === 'trainer' ? 'Entrenamiento Funcional & Fuerza' : 'Gestión Operativa', bio: '', certifications: [], ...(validEndDate ? { endDate: validEndDate.toISOString().slice(0, 10) } : {}) }
          : undefined;

      if (parsed.data.role === 'athlete' && tenantId) {
        const athleteLimit = await checkAthleteLimit(tenantId);
        if (!athleteLimit.allowed) {
          return res.status(409).json({
            success: false,
            code: 'PLAN_LIMIT_REACHED',
            maxAthletes: athleteLimit.max,
            currentAthletes: athleteLimit.current,
            message: `Alcanzaste el l?mite de ${athleteLimit.max} atletas de tu plan actual.`,
          });
        }
      }

      const createdRow = await prisma.user.create({
        data: {
          id: userId,
          tenantId,
          email,
          role: parsed.data.role,
          name: parsed.data.name.trim(),
          avatarUrl:
            parsed.data.role === 'trainer'
              ? '/src/assets/images/avatar_coach_titan_1795133653182.jpg'
              : '/src/assets/images/exercise_barbell_squat_1795133652464.jpg',
          active: true,
          mustChangePassword: false,
          assignedTrainerId: parsed.data.assignedTrainerId || null,
          athleteProfile: athleteProfile ? (athleteProfile as unknown as Prisma.InputJsonValue) : undefined,
          trainerProfile: trainerProfile ? (trainerProfile as unknown as Prisma.InputJsonValue) : undefined,
          salt,
          passwordHash,
        },
      });

      // Optionally link active Subscription record if membershipPlanId was provided
      let membershipPlanName: string | undefined;
      if (parsed.data.role === 'athlete' && parsed.data.membershipPlanId) {
        const mPlan = await prisma.membershipPlan.findFirst({
          where: { id: parsed.data.membershipPlanId, tenantId },
        });
        if (mPlan) {
          membershipPlanName = mPlan.name;
          await prisma.subscription.create({
            data: {
              tenantId,
              userId: createdRow.id,
              membershipPlanId: mPlan.id,
              status: validEndDate && validEndDate.getTime() < Date.now() ? 'expired' : 'active',
              startsAt: validStartDate,
              expiresAt: validEndDate || new Date(validStartDate.getTime() + (mPlan.durationDays || 30) * 86400000),
            },
          });
        }
      }

      if (
        parsed.data.role === 'athlete' &&
        req.currentUser!.role === 'gym_admin' &&
        parsed.data.assignedProgramId
      ) {
        const targetProgram = await prisma.program.findFirst({
          where: { id: parsed.data.assignedProgramId, tenantId },
        });
        if (targetProgram && !targetProgram.assignedAthleteIds.includes(createdRow.id)) {
          await prisma.program.update({
            where: { id: targetProgram.id },
            data: {
              assignedAthleteIds: [...targetProgram.assignedAthleteIds, createdRow.id],
            },
          });
        }
      }

      await appendAuditLog({
        tenantId,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'USER_CREATED',
        entity: 'User',
        entityId: createdRow.id,
        metadata: { role: createdRow.role },
        ip: getClientIp(req),
      });

      // Dispatch transactional welcome email (non-blocking / safe degraded fallback)
      const tenantRow = await prisma.tenant.findUnique({ where: { id: tenantId } });
      const roleMap: Record<string, string> = {
        athlete: 'Atleta',
        trainer: 'Entrenador / Coach',
        staff: 'Recepción / Staff',
        gym_admin: 'Administrador (Gym Admin)',
      };
      void mailService.sendWelcomeMemberEmail({
        to: createdRow.email,
        userName: createdRow.name,
        brandName: tenantRow?.brandName || 'TITAN GYM OS',
        membershipPlanName,
        initialPassword: parsed.data.password,
        roleLabel: roleMap[createdRow.role] || createdRow.role,
      });

      const safeUser = sanitizeUser(mapPrismaUser(createdRow));
      return res.status(201).json({ success: true, message: 'Usuario registrado.', user: safeUser, data: safeUser });
    }),
  );

  app.patch(
    '/api/users/:id',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const targetRow = await prisma.user.findFirst({
        where: { id: req.params.id, tenantId: req.auth!.tenantId },
      });
      if (!targetRow) return sendError(res, 404, 'Usuario no encontrado en tu gimnasio.');

      const target = mapPrismaUser(targetRow);
      const me = req.currentUser!;
      const isSelf = me.id === target.id;
      const isAdminOrStaff = me.role === 'gym_admin' || me.role === 'staff';
      const isAssignedTrainer = me.role === 'trainer' && target.assignedTrainerId === me.id;

      if (!isSelf && !isAdminOrStaff && !isAssignedTrainer) {
        return sendError(res, 403, 'No autorizado para editar este perfil.');
      }

      const body = req.body as Record<string, unknown>;
      const updateData: Prisma.UserUpdateInput = {};
      let nextProfile: Record<string, unknown> | undefined = target.athleteProfile ? { ...(target.athleteProfile as unknown as Record<string, unknown>) } : undefined;

      if (isAdminOrStaff) {
        if (typeof body.name === 'string' && body.name.trim().length >= 2) {
          updateData.name = body.name.trim().slice(0, 100);
        }
        if (typeof body.email === 'string' && body.email.includes('@')) {
          const nextEmail = body.email.trim().toLowerCase();
          if (nextEmail !== target.email.toLowerCase()) {
            const clash = await prisma.user.findUnique({ where: { email: nextEmail } });
            if (clash) return sendError(res, 409, 'Ya existe otro usuario con ese correo.');
            updateData.email = nextEmail;
          }
        }
        if (
          me.role === 'gym_admin' &&
          typeof body.role === 'string' &&
          ['athlete', 'trainer', 'staff', 'gym_admin'].includes(body.role) &&
          target.id !== me.id
        ) {
          updateData.role = body.role;
        }
        if (typeof body.assignedTrainerId === 'string') {
          updateData.assignedTrainerId = body.assignedTrainerId || null;
        }
        if (typeof body.active === 'boolean' && me.role === 'gym_admin' && target.id !== me.id) {
          updateData.active = body.active;
        }
        if (typeof body.phone === 'string') {
          const cleanPhone = body.phone.trim().slice(0, 30);
          if (nextProfile) {
            nextProfile.phone = cleanPhone;
          } else if (cleanPhone) {
            nextProfile = { phone: cleanPhone };
          }
        }
        if (nextProfile) {
          if (typeof body.membershipStatus === 'string') {
            nextProfile.membershipStatus = body.membershipStatus as 'active' | 'overdue' | 'paused';
          }
          if (typeof body.membershipPlanId === 'string') {
            nextProfile.membershipPlanId = body.membershipPlanId || undefined;
          }
          if (typeof body.goal === 'string') nextProfile.goal = body.goal.slice(0, 200);
          if (typeof body.injuries === 'string') nextProfile.injuries = body.injuries.slice(0, 300);
          if (typeof body.level === 'string' && ['beginner', 'intermediate', 'elite'].includes(body.level)) {
            nextProfile.level = body.level as 'beginner' | 'intermediate' | 'elite';
          }
          if (typeof body.weightKg === 'number' && body.weightKg >= 30 && body.weightKg <= 300) {
            nextProfile.weightKg = body.weightKg;
          }
          if (typeof body.heightCm === 'number' && body.heightCm >= 100 && body.heightCm <= 250) {
            nextProfile.heightCm = body.heightCm;
          }
          if (typeof body.age === 'number' && body.age >= 12 && body.age <= 100) {
            nextProfile.age = body.age;
          }
        }
      }

      if ((isAssignedTrainer || me.role === 'gym_admin') && nextProfile) {
        if (typeof body.privateCoachNotes === 'string') {
          nextProfile.privateCoachNotes = body.privateCoachNotes.slice(0, 1000);
        }
        if (typeof body.goal === 'string') nextProfile.goal = body.goal.slice(0, 200);
        if (typeof body.injuries === 'string') nextProfile.injuries = body.injuries.slice(0, 300);
      }

      if (isSelf) {
        if (typeof body.name === 'string' && body.name.trim().length >= 2) {
          updateData.name = body.name.trim().slice(0, 100);
        }
        if (nextProfile) {
          if (typeof body.leaderboardOptIn === 'boolean') nextProfile.leaderboardOptIn = body.leaderboardOptIn;
          if (typeof body.consentProgressPhotos === 'boolean') {
            nextProfile.consentProgressPhotos = body.consentProgressPhotos;
          }
          if (typeof body.goal === 'string') nextProfile.goal = body.goal.slice(0, 200);
          if (typeof body.injuries === 'string') nextProfile.injuries = body.injuries.slice(0, 300);
        }
      }

      if (nextProfile) {
        updateData.athleteProfile = nextProfile as unknown as Prisma.InputJsonValue;
      }

      const updatedRow = await prisma.user.update({
        where: { id: target.id },
        data: updateData,
      });

      const safeUser = sanitizeUser(mapPrismaUser(updatedRow));
      return res.json({ success: true, message: 'Perfil actualizado.', user: safeUser, data: safeUser });
    }),
  );

  app.get(
    '/api/push/status',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const endpoint = typeof req.query.endpoint === 'string' ? req.query.endpoint : '';
      if (!endpoint) {
        return res.json({ subscribed: false });
      }
      const existing = await prisma.pushSubscription.findFirst({
        where: { userId: req.currentUser!.id, endpoint },
        select: { id: true },
      });
      res.json({ subscribed: Boolean(existing) });
    }),
  );

  app.get(
    '/api/push/vapid-public-key',
    asyncHandler(async (_req: AuthedRequest, res) => {
      res.json({ publicKey: vapidPublicKey, enabled: pushConfigured });
    }),
  );

  app.post(
    '/api/push/subscribe',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        endpoint: z.string().url().max(1000),
        keys: z.object({
          p256dh: z.string().min(10).max(500),
          auth: z.string().min(6).max(500),
        }),
        userAgent: z.string().max(200).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return sendError(res, 400, parsed.error.issues[0]?.message || 'Suscripción inválida.');

      await prisma.pushSubscription.upsert({
        where: { endpoint: parsed.data.endpoint },
        create: {
          tenantId: req.currentUser!.tenantId,
          userId: req.currentUser!.id,
          endpoint: parsed.data.endpoint,
          p256dh: parsed.data.keys.p256dh,
          auth: parsed.data.keys.auth,
          userAgent: parsed.data.userAgent || null,
        },
        update: {
          tenantId: req.currentUser!.tenantId,
          userId: req.currentUser!.id,
          p256dh: parsed.data.keys.p256dh,
          auth: parsed.data.keys.auth,
          userAgent: parsed.data.userAgent || null,
        },
      });

      res.json({ ok: true });
    }),
  );

  app.delete(
    '/api/push/unsubscribe',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';
      if (endpoint) {
        await prisma.pushSubscription.deleteMany({
          where: { userId: req.currentUser!.id, endpoint },
        });
      }
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/push/test',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      if (!pushConfigured) {
        return sendError(res, 503, 'Las llaves VAPID no están configuradas en el servidor.');
      }
      await sendPushToUser(req.currentUser!.id, {
        title: 'TITAN GYM OS',
        body: 'Notificaciones push activas en este dispositivo.',
        url: req.currentUser!.role === 'athlete' ? '/athlete' : '/admin',
        tag: 'titan-push-test',
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/api/push/send',
    requireAuth,
    requireRoles('gym_admin', 'trainer'),
    asyncHandler(async (req: AuthedRequest, res) => {
      if (!pushConfigured) {
        return sendError(res, 503, 'Las llaves VAPID no están configuradas en el servidor.');
      }
      const schema = z.object({
        userId: z.string().min(1),
        title: z.string().min(1).max(100).optional(),
        body: z.string().min(1).max(300).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos inválidos.');
      }

      const tenantId = req.currentUser!.tenantId;
      const targetUser = await prisma.user.findFirst({
        where: { id: parsed.data.userId, tenantId },
        select: { id: true, name: true, role: true },
      });
      if (!targetUser) {
        return sendError(res, 404, 'Usuario no encontrado en este gimnasio.');
      }

      const subCount = await prisma.pushSubscription.count({
        where: { userId: targetUser.id, tenantId },
      });
      if (subCount === 0) {
        return sendError(res, 404, 'Este usuario aún no ha activado notificaciones push en su dispositivo.');
      }

      await sendPushToUser(targetUser.id, {
        title: parsed.data.title || 'TITAN GYM OS',
        body: parsed.data.body || 'Tienes un nuevo aviso de tu gimnasio.',
        url: targetUser.role === 'athlete' ? '/athlete' : '/admin',
        tag: 'titan-push-manual',
      });

      res.json({ ok: true, sentTo: targetUser.name, devices: subCount });
    }),
  );

  app.put(
    '/api/users/:id/program',
    requireAuth,
    requireRoles('gym_admin', 'trainer'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({ programId: z.string().nullable().optional() });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return sendError(res, 400, 'Identificador de programa inválido.');

      const me = req.currentUser!;
      const tenantId = req.auth!.tenantId;
      const target = await prisma.user.findFirst({
        where: { id: req.params.id, tenantId },
      });
      if (!target || target.role !== 'athlete') {
        return sendError(res, 404, 'Atleta no encontrado en tu gimnasio.');
      }
      if (me.role === 'trainer' && target.assignedTrainerId !== me.id) {
        return sendError(res, 403, 'Solo puedes asignar programas a tus atletas asignados.');
      }

      const nextProgramId = (parsed.data.programId || '').trim();
      const tenantPrograms = await prisma.program.findMany({ where: { tenantId } });

      if (nextProgramId && !tenantPrograms.some((p) => p.id === nextProgramId)) {
        return sendError(res, 404, 'Programa no encontrado en tu gimnasio.');
      }

      await prisma.$transaction(async (tx) => {
        for (const p of tenantPrograms) {
          const hadAthlete = p.assignedAthleteIds.includes(target.id);
          if (p.id === nextProgramId && !hadAthlete) {
            await tx.program.update({
              where: { id: p.id },
              data: { assignedAthleteIds: [...p.assignedAthleteIds, target.id] },
            });
          } else if (p.id !== nextProgramId && hadAthlete) {
            await tx.program.update({
              where: { id: p.id },
              data: { assignedAthleteIds: p.assignedAthleteIds.filter((aid) => aid !== target.id) },
            });
          }
        }
      });

      await appendAuditLog({
        tenantId,
        userId: me.id,
        userEmail: me.email,
        action: 'ATHLETE_PROGRAM_ASSIGNED',
        entity: 'User',
        entityId: target.id,
        metadata: { programId: nextProgramId || null },
        ip: getClientIp(req),
      });

      io.to(`tenant:${tenantId}`).emit('program:updated', { programId: nextProgramId });
      const updatedPrograms = (await prisma.program.findMany({ where: { tenantId } })).map(mapPrismaProgram);

      return res.json({
        success: true,
        ok: true,
        message: 'Programa asignado.',
        assignedProgramId: nextProgramId || null,
        programs: updatedPrograms,
      });
    }),
  );

  app.delete(
    '/api/users/:id',
    requireAuth,
    requireRoles('gym_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const target = await prisma.user.findFirst({ where: { id: req.params.id, tenantId } });
      if (!target) return sendError(res, 404, 'Usuario no encontrado en tu gimnasio.');
      if (target.id === req.currentUser!.id) {
        return sendError(res, 400, 'No puedes eliminar tu propia cuenta activa.');
      }

      await prisma.$transaction(async (tx) => {
        const tenantPrograms = await tx.program.findMany({
          where: { tenantId, assignedAthleteIds: { has: target.id } },
        });
        for (const p of tenantPrograms) {
          await tx.program.update({
            where: { id: p.id },
            data: { assignedAthleteIds: p.assignedAthleteIds.filter((aid) => aid !== target.id) },
          });
        }
        await tx.user.delete({ where: { id: target.id } });
      });

      await appendAuditLog({
        tenantId,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'USER_DELETED',
        entity: 'User',
        entityId: target.id,
        metadata: { deletedEmail: target.email },
        ip: getClientIp(req),
      });

      return res.json({ success: true, ok: true, message: 'Usuario eliminado.' });
    }),
  );

  // Audited Athlete Impersonation ("Ver como atleta")
  app.post(
    '/api/admin/impersonate/:athleteId',
    requireAuth,
    requireRoles('gym_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const athleteRow = await prisma.user.findFirst({
        where: { id: req.params.athleteId, tenantId: req.auth!.tenantId, role: 'athlete' },
        include: { tenant: true },
      });
      if (!athleteRow) return sendError(res, 404, 'Atleta no encontrado en este gimnasio.');

      const athlete = mapPrismaUser(athleteRow);
      const accessToken = issueAccessToken(athlete, req.currentUser!.email);

      await appendAuditLog({
        tenantId: req.auth!.tenantId,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'AUDITED_IMPERSONATION_START',
        entity: 'User',
        entityId: athlete.id,
        metadata: { targetAthleteEmail: athlete.email },
        ip: getClientIp(req),
      });

      const tenant = athleteRow.tenant ? mapPrismaTenant(athleteRow.tenant) : null;
      return res.json({
        success: true,
        message: 'Suplantación auditada iniciada.',
        accessToken,
        user: sanitizeUser(athlete),
        tenant,
        impersonatedBy: req.currentUser!.email,
      });
    }),
  );

  // --- Payments & Check-Ins (Direct Prisma, Strict Multi-Tenant Isolation) ---
  app.get(
    '/api/payments',
    requireAuth,
    requireRoles('gym_admin', 'staff'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const rows = await prisma.payment.findMany({
        where: { tenantId: req.auth!.tenantId },
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { paidAt: 'desc' },
        take: 100,
      });
      const payments = rows.map((p) => ({
        id: p.id,
        tenantId: p.tenantId,
        userId: p.userId,
        userName: p.user.name,
        userEmail: p.user.email,
        subscriptionId: p.subscriptionId,
        amount: p.amount,
        currency: p.currency,
        method: p.method,
        status: p.status,
        reference: p.reference,
        paidAt: p.paidAt.toISOString(),
        validUntil: p.validUntil ? p.validUntil.toISOString() : null,
        notes: p.notes,
      }));
      return res.json({ success: true, message: 'Pagos cargados.', payments, data: payments });
    }),
  );

  app.post(
    '/api/payments',
    requireAuth,
    requireRoles('gym_admin', 'staff'),
    requireActiveTenant,
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        userId: z.string().min(1),
        amount: z.number().positive('El monto debe ser mayor a 0.'),
        currency: z.enum(['USD', 'EUR', 'COP', 'MXN']).default('USD'),
        method: z.string().trim().min(2).max(60),
        planName: z.string().trim().max(120).optional(),
        validUntil: z.string().optional(),
        notes: z.string().trim().max(300).optional(),
        sendReceipt: z.boolean().default(true),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos de pago inválidos.');

      const tenantId = req.auth!.tenantId;
      const member = await prisma.user.findFirst({
        where: { id: parsed.data.userId, tenantId },
        include: { tenant: true },
      });
      if (!member) return sendError(res, 404, 'Miembro no encontrado en este gimnasio.');

      const reference = `PAY-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const validUntilDate = parsed.data.validUntil
        ? new Date(parsed.data.validUntil)
        : new Date(Date.now() + 30 * 86400000);

      const created = await prisma.payment.create({
        data: {
          tenantId,
          userId: member.id,
          amount: parsed.data.amount,
          currency: parsed.data.currency,
          method: parsed.data.method,
          status: 'paid',
          reference,
          validUntil: Number.isNaN(validUntilDate.getTime()) ? null : validUntilDate,
          notes: parsed.data.notes ?? null,
        },
      });

      // Mark athlete membership active if applicable
      const profile = member.athleteProfile as AthleteProfile | null;
      if (profile) {
        await prisma.user.update({
          where: { id: member.id },
          data: {
            athleteProfile: { ...profile, membershipStatus: 'active' } as unknown as Prisma.InputJsonValue,
          },
        });
      }

      await appendAuditLog({
        tenantId,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'PAYMENT_RECORDED',
        entity: 'Payment',
        entityId: created.id,
        metadata: { amount: created.amount, currency: created.currency, method: created.method, reference },
        ip: getClientIp(req),
      });

      if (parsed.data.sendReceipt) {
        void mailService.sendPaymentReceiptEmail({
          to: member.email,
          userName: member.name,
          brandName: member.tenant?.brandName || 'TITAN GYM OS',
          transactionId: reference,
          amount: created.amount,
          currency: created.currency,
          paymentMethod: created.method,
          paidAt: created.paidAt,
          validUntil: created.validUntil,
          planName: parsed.data.planName,
        });
      }

      return res.status(201).json({
        success: true,
        message: 'Pago registrado y comprobante emitido.',
        payment: {
          ...created,
          paidAt: created.paidAt.toISOString(),
          validUntil: created.validUntil ? created.validUntil.toISOString() : null,
        },
      });
    }),
  );

  app.get(
    '/api/check-ins',
    requireAuth,
    requireRoles('gym_admin', 'staff', 'trainer'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const rows = await prisma.checkIn.findMany({
        where: { tenantId: req.auth!.tenantId },
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { checkedInAt: 'desc' },
        take: 100,
      });
      const checkIns = rows.map((c) => ({
        id: c.id,
        tenantId: c.tenantId,
        userId: c.userId,
        userName: c.user.name,
        method: c.method,
        checkedInAt: c.checkedInAt.toISOString(),
        notes: c.notes,
      }));
      return res.json({ success: true, message: 'Check-ins cargados.', checkIns, data: checkIns });
    }),
  );

  app.post(
    '/api/athlete/check-in',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const userId = req.currentUser?.id || req.auth!.sub;
      const member = await prisma.user.findFirst({ where: { id: userId, tenantId, active: true } });
      if (!member) return sendError(res, 404, 'Atleta no encontrado o inactivo.');

      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const existing = await prisma.checkIn.findFirst({
        where: { tenantId, userId: member.id, checkedInAt: { gte: startOfDay } },
      });
      if (existing) {
        return res.json({
          success: true,
          alreadyCheckedIn: true,
          message: 'Ya registraste tu asistencia el día de hoy.',
          checkIn: { ...existing, checkedInAt: existing.checkedInAt.toISOString() },
        });
      }

      const created = await prisma.checkIn.create({
        data: {
          tenantId,
          userId: member.id,
          method: 'app',
          notes: 'Check-in desde app atleta',
        },
      });

      return res.status(201).json({
        success: true,
        alreadyCheckedIn: false,
        message: 'Check-in registrado.',
        checkIn: { ...created, checkedInAt: created.checkedInAt.toISOString() },
      });
    }),
  );
  app.post(
    '/api/check-ins',
    requireAuth,
    requireRoles('gym_admin', 'staff', 'trainer'),
    requireActiveTenant,
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        userId: z.string().min(1),
        method: z.enum(['manual', 'qr', 'app']).default('manual'),
        notes: z.string().max(240).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return sendError(res, 400, 'Datos de check-in inválidos.');

      const tenantId = req.auth!.tenantId;
      const member = await prisma.user.findFirst({ where: { id: parsed.data.userId, tenantId, active: true } });
      if (!member) return sendError(res, 404, 'Miembro no encontrado o inactivo.');

      const created = await prisma.checkIn.create({
        data: {
          tenantId,
          userId: member.id,
          method: parsed.data.method,
          notes: parsed.data.notes ?? null,
        },
      });

      return res.status(201).json({
        success: true,
        message: 'Check-in registrado.',
        checkIn: { ...created, checkedInAt: created.checkedInAt.toISOString() },
      });
    }),
  );

  // --- Exercise Library (with tenant-isolated overrides for global exercises) ---
  app.get(
    '/api/exercises',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const exercises = await resolveExercisesForTenant(req.auth!.tenantId);
      return res.json({ success: true, message: 'Ejercicios cargados.', exercises, data: exercises });
    }),
  );

  app.post(
    '/api/exercises',
    requireAuth,
    requireRoles('gym_admin', 'trainer', 'super_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        name: z.string().trim().min(2, 'Nombre mínimo 2 caracteres.').max(120),
        muscleGroup: z.string().trim().min(2).max(80).optional(),
        muscleGroupCode: z.enum(GRUPO_MUSCULAR_VALUES).optional(),
        equipment: z.string().trim().min(2).max(80),
        mediaUrl: z.string().max(1000).default('/src/assets/images/exercise_barbell_squat_1795133652464.jpg'),
        mediaType: z.enum(['image', 'gif', 'video']).default('image'),
        instructions: z.string().trim().min(5, 'Agrega instrucciones de al menos 5 caracteres.').max(1000),
        isGlobal: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos del ejercicio inválidos.');
      }

      const code: GrupoMuscular =
        parsed.data.muscleGroupCode || normalizeGrupoMuscular(parsed.data.muscleGroup) || 'CUERPO_COMPLETO';
      const label = parsed.data.muscleGroup || MUSCLE_GROUP_META[code].label;
      const isGlobal = Boolean(parsed.data.isGlobal) && req.currentUser!.role === 'super_admin';

      const createdRow = await prisma.exercise.create({
        data: {
          id: `ex-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          tenantId: isGlobal ? null : req.auth!.tenantId,
          name: parsed.data.name,
          muscleGroup: label,
          muscleGroupCode: code,
          equipment: parsed.data.equipment,
          mediaUrl: parsed.data.mediaUrl || '/src/assets/images/exercise_barbell_squat_1795133652464.jpg',
          mediaType: parsed.data.mediaType,
          instructions: parsed.data.instructions,
          isGlobal,
          createdById: req.currentUser!.id,
        },
      });

      const exercise = mapPrismaExercise(createdRow);
      return res.status(201).json({ success: true, message: 'Ejercicio creado.', exercise, data: exercise });
    }),
  );

  app.post(
    '/api/exercises/bulk-item',
    uploadJsonParser,
    requireAuth,
    requireRoles('gym_admin', 'trainer', 'super_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        name: z.string().trim().min(2, 'Nombre de ejercicio muy corto.').max(120),
        muscleGroupCode: z.enum(GRUPO_MUSCULAR_VALUES),
        equipment: z.string().trim().max(80).default('Peso libre / Máquina'),
        instructions: z
          .string()
          .trim()
          .max(1000)
          .default('Ejecuta con técnica controlada, rango completo y respiración constante.'),
        isGlobal: z.boolean().default(false),
        conflictStrategy: z.enum(['fail', 'overwrite', 'rename']).default('fail'),
        filename: z.string().min(1).max(200),
        dataUrl: z.string().min(20),
      });

      const tenantId = req.auth!.tenantId;
      const ip = getClientIp(req);
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        const msg = parsed.error.issues[0]?.message || 'Datos inválidos en carga masiva.';
        await appendAuditLog({
          tenantId,
          userId: req.currentUser!.id,
          userEmail: req.currentUser!.email,
          action: 'BULK_UPLOAD_EXERCISE',
          entity: 'Exercise',
          entityId: 'validation-error',
          metadata: { status: 'error', reason: msg, filename: (req.body as { filename?: string })?.filename || 'unknown' },
          ip,
        });
        return sendError(res, 400, msg);
      }

      const { name, muscleGroupCode, equipment, instructions, conflictStrategy, filename, dataUrl } = parsed.data;
      const isGlobal = Boolean(parsed.data.isGlobal) && req.currentUser!.role === 'super_admin';

      if (!filename.toLowerCase().endsWith('.gif')) {
        const msg = `Archivo "${filename}" rechazado: solo se aceptan archivos .gif.`;
        await appendAuditLog({
          tenantId,
          userId: req.currentUser!.id,
          userEmail: req.currentUser!.email,
          action: 'BULK_UPLOAD_EXERCISE',
          entity: 'Exercise',
          entityId: 'invalid-extension',
          metadata: { status: 'error', reason: msg, filename },
          ip,
        });
        return sendError(res, 400, msg);
      }

      const match = dataUrl.match(/^data:image\/gif;base64,([A-Za-z0-9+/=]+)$/i);
      if (!match) {
        const msg = `El archivo "${filename}" no corresponde a un GIF válido.`;
        await appendAuditLog({
          tenantId,
          userId: req.currentUser!.id,
          userEmail: req.currentUser!.email,
          action: 'BULK_UPLOAD_EXERCISE',
          entity: 'Exercise',
          entityId: 'invalid-mime',
          metadata: { status: 'error', reason: msg, filename },
          ip,
        });
        return sendError(res, 400, msg);
      }

      const rawBuffer = Buffer.from(match[1], 'base64');
      if (rawBuffer.length > BULK_MAX_GIF_BYTES) {
        const msg = `El GIF "${filename}" excede el límite de ${Math.round(BULK_MAX_GIF_BYTES / (1024 * 1024))} MB.`;
        await appendAuditLog({
          tenantId,
          userId: req.currentUser!.id,
          userEmail: req.currentUser!.email,
          action: 'BULK_UPLOAD_EXERCISE',
          entity: 'Exercise',
          entityId: 'size-exceeded',
          metadata: { status: 'error', reason: msg, filename, bytes: rawBuffer.length },
          ip,
        });
        return sendError(res, 413, msg);
      }

      if (!isValidGifMagicBytes(rawBuffer)) {
        const msg = `El archivo "${filename}" no contiene una firma GIF válida (GIF87a/GIF89a).`;
        await appendAuditLog({
          tenantId,
          userId: req.currentUser!.id,
          userEmail: req.currentUser!.email,
          action: 'BULK_UPLOAD_EXERCISE',
          entity: 'Exercise',
          entityId: 'invalid-magic-bytes',
          metadata: { status: 'error', reason: msg, filename },
          ip,
        });
        return sendError(res, 400, msg);
      }

      const scopeExercises = await prisma.exercise.findMany({
        where: isGlobal ? { isGlobal: true } : { tenantId, isGlobal: false, replacesGlobalId: null },
      });

      const normalizedName = name.trim().toLowerCase();
      const existingDuplicate = scopeExercises.find((e) => e.name.trim().toLowerCase() === normalizedName);

      if (existingDuplicate && conflictStrategy === 'fail') {
        const msg = `Ya existe un ejercicio llamado "${existingDuplicate.name}". Elige sobrescribir GIF o renombrar.`;
        await appendAuditLog({
          tenantId,
          userId: req.currentUser!.id,
          userEmail: req.currentUser!.email,
          action: 'BULK_UPLOAD_EXERCISE',
          entity: 'Exercise',
          entityId: existingDuplicate.id,
          metadata: { status: 'error', reason: msg, name, filename },
          ip,
        });
        return sendError(res, 409, msg, { code: 'DUPLICATE_NAME', existingId: existingDuplicate.id });
      }

      let uploadedUrl: string;
      try {
        uploadedUrl = await storeGifAsset({ rawBuffer, tenantId });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Fallo al almacenar el GIF.';
        await appendAuditLog({
          tenantId,
          userId: req.currentUser!.id,
          userEmail: req.currentUser!.email,
          action: 'BULK_UPLOAD_EXERCISE',
          entity: 'Exercise',
          entityId: 'storage-failure',
          metadata: { status: 'error', reason: msg, name, filename },
          ip,
        });
        return sendError(res, 502, msg);
      }

      const label = MUSCLE_GROUP_META[muscleGroupCode].label;
      if (existingDuplicate && conflictStrategy === 'overwrite') {
        const updatedRow = await prisma.exercise.update({
          where: { id: existingDuplicate.id },
          data: {
            mediaUrl: uploadedUrl,
            mediaType: 'gif',
            muscleGroup: label,
            muscleGroupCode,
          },
        });
        await appendAuditLog({
          tenantId,
          userId: req.currentUser!.id,
          userEmail: req.currentUser!.email,
          action: 'BULK_UPLOAD_EXERCISE',
          entity: 'Exercise',
          entityId: updatedRow.id,
          metadata: { status: 'overwritten', name: updatedRow.name, muscleGroupCode, filename },
          ip,
        });
        return res.status(200).json({
          success: true,
          message: 'Ejercicio sobrescrito.',
          exercise: mapPrismaExercise(updatedRow),
          mode: 'overwritten',
        });
      }

      let finalName = name.trim();
      let mode: 'created' | 'renamed' = 'created';
      if (existingDuplicate && conflictStrategy === 'rename') {
        let counter = 2;
        while (scopeExercises.some((e) => e.name.trim().toLowerCase() === `${finalName} (${counter})`.toLowerCase())) {
          counter += 1;
        }
        finalName = `${finalName} (${counter})`;
        mode = 'renamed';
      }

      const createdRow = await prisma.exercise.create({
        data: {
          id: `ex-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          tenantId: isGlobal ? null : tenantId,
          name: finalName,
          muscleGroup: label,
          muscleGroupCode,
          equipment: equipment || 'Peso libre / Máquina',
          mediaUrl: uploadedUrl,
          mediaType: 'gif',
          instructions: instructions || `Ejecución técnica de ${finalName} enfocada en ${label}.`,
          isGlobal,
          createdById: req.currentUser!.id,
        },
      });

      await appendAuditLog({
        tenantId,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'BULK_UPLOAD_EXERCISE',
        entity: 'Exercise',
        entityId: createdRow.id,
        metadata: { status: mode, name: createdRow.name, muscleGroupCode, isGlobal, filename },
        ip,
      });

      return res.status(201).json({
        success: true,
        message: 'Ejercicio importado.',
        exercise: mapPrismaExercise(createdRow),
        mode,
      });
    }),
  );

  app.post(
    '/api/exercises/bulk-audit',
    requireAuth,
    requireRoles('gym_admin', 'trainer', 'super_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        status: z.enum(['error', 'summary']),
        reason: z.string().max(400),
        filename: z.string().max(200).optional(),
        details: z.record(z.string(), z.unknown()).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return sendError(res, 400, 'Auditoría inválida.');

      await appendAuditLog({
        tenantId: req.auth!.tenantId,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'BULK_UPLOAD_EXERCISE',
        entity: 'Exercise',
        entityId: parsed.data.status === 'error' ? 'client-rejected' : 'batch-summary',
        metadata: {
          status: parsed.data.status,
          reason: parsed.data.reason,
          filename: parsed.data.filename,
          ...(parsed.data.details || {}),
        },
        ip: getClientIp(req),
      });

      return res.json({
        success: true,
        ok: true,
        limits: { maxFiles: BULK_MAX_FILES, maxGifBytes: BULK_MAX_GIF_BYTES },
      });
    }),
  );

  app.patch(
    '/api/exercises/:id',
    requireAuth,
    requireRoles('gym_admin', 'trainer', 'super_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        name: z.string().trim().min(2).max(120).optional(),
        muscleGroup: z.string().trim().min(2).max(80).optional(),
        muscleGroupCode: z.enum(GRUPO_MUSCULAR_VALUES).optional(),
        equipment: z.string().trim().min(2).max(80).optional(),
        mediaUrl: z.string().max(1000).optional(),
        mediaType: z.enum(['image', 'gif', 'video']).optional(),
        instructions: z.string().trim().min(5).max(1000).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos inválidos.');

      const tenantId = req.auth!.tenantId;
      const direct = await prisma.exercise.findFirst({ where: { id: req.params.id, tenantId } });

      const resolvedGroupLabel =
        parsed.data.muscleGroup ||
        (parsed.data.muscleGroupCode ? MUSCLE_GROUP_META[parsed.data.muscleGroupCode].label : undefined);
      const resolvedGroupCode =
        parsed.data.muscleGroupCode ||
        (parsed.data.muscleGroup ? normalizeGrupoMuscular(parsed.data.muscleGroup) || undefined : undefined);

      if (direct) {
        const updated = await prisma.exercise.update({
          where: { id: direct.id },
          data: {
            ...parsed.data,
            ...(resolvedGroupLabel ? { muscleGroup: resolvedGroupLabel } : {}),
            ...(resolvedGroupCode ? { muscleGroupCode: resolvedGroupCode } : {}),
          },
        });
        return res.json({ success: true, message: 'Ejercicio actualizado.', exercise: mapPrismaExercise(updated) });
      }

      const globalEx = await prisma.exercise.findFirst({ where: { id: req.params.id, isGlobal: true } });
      if (!globalEx) return sendError(res, 404, 'Ejercicio no encontrado.');

      const existingOverride = await prisma.exercise.findFirst({
        where: { tenantId, replacesGlobalId: globalEx.id },
      });

      const overrideRow = existingOverride
        ? await prisma.exercise.update({
            where: { id: existingOverride.id },
            data: {
              ...parsed.data,
              ...(resolvedGroupLabel ? { muscleGroup: resolvedGroupLabel } : {}),
              ...(resolvedGroupCode ? { muscleGroupCode: resolvedGroupCode } : {}),
            },
          })
        : await prisma.exercise.create({
            data: {
              id: `ex-ov-${tenantId}-${globalEx.id}`,
              tenantId,
              name: parsed.data.name || globalEx.name,
              muscleGroup: resolvedGroupLabel || globalEx.muscleGroup,
              muscleGroupCode: resolvedGroupCode || globalEx.muscleGroupCode,
              equipment: parsed.data.equipment || globalEx.equipment,
              mediaUrl: parsed.data.mediaUrl || globalEx.mediaUrl,
              mediaType: parsed.data.mediaType || globalEx.mediaType,
              instructions: parsed.data.instructions || globalEx.instructions,
              isGlobal: false,
              replacesGlobalId: globalEx.id,
              createdById: req.currentUser!.id,
            },
          });

      const mapped = mapPrismaExercise(overrideRow);
      return res.json({
        success: true,
        message: 'Personalización guardada.',
        exercise: { ...mapped, id: globalEx.id, replacesGlobalId: globalEx.id },
      });
    }),
  );

  app.delete(
    '/api/exercises/:id',
    requireAuth,
    requireRoles('gym_admin', 'trainer', 'super_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const custom = await prisma.exercise.findFirst({
        where: { id: req.params.id, tenantId, isGlobal: false },
      });
      if (custom) {
        await prisma.exercise.delete({ where: { id: custom.id } });
        return res.json({ success: true, ok: true, mode: 'deleted', message: 'Ejercicio eliminado.' });
      }

      const override = await prisma.exercise.findFirst({
        where: { tenantId, replacesGlobalId: req.params.id },
      });
      if (override) {
        await prisma.exercise.delete({ where: { id: override.id } });
        const original = await prisma.exercise.findFirst({ where: { id: req.params.id, isGlobal: true } });
        return res.json({
          success: true,
          ok: true,
          mode: 'restored',
          exercise: original ? mapPrismaExercise(original) : null,
        });
      }

      return sendError(res, 400, 'Los ejercicios globales base no se pueden eliminar, solo personalizar o restaurar.');
    }),
  );

  // --- Programs & Smart Week/Program Cloning ---
  const programPrescriptionSchema = z.object({
    id: z.string().min(1).max(120).optional(),
    exerciseId: z.string().min(1, 'Debes seleccionar un ejercicio válido.').max(120),
    sets: z.coerce.number().int().min(1).max(30).default(3),
    reps: z.string().trim().min(1).max(40).default('10'),
    weightKg: z.coerce.number().min(0).max(1000).default(0),
    restSec: z.coerce.number().int().min(0).max(900).default(90),
    restSeconds: z.coerce.number().int().min(0).max(900).optional(),
    tempo: z.string().trim().max(32).default('2-0-1-0'),
    rpe: z.string().trim().max(40).optional(),
    targetWeight: z.string().trim().max(60).optional(),
    notes: z.string().max(600).default(''),
    order: z.coerce.number().int().min(0).max(200).optional(),
  });

  const programDaySchema = z.object({
    id: z.string().min(1).max(120).optional(),
    dayOfWeek: z.coerce.number().int().min(1).max(7),
    sessionName: z.string().trim().min(1).max(120),
    description: z.string().max(400).optional().default(''),
    type: z.enum(['fuerza', 'wod', 'descanso', 'hipertrofia']).default('fuerza'),
    prescriptions: z.array(programPrescriptionSchema).max(40).default([]),
  });

  const programWeekSchema = z.object({
    id: z.string().min(1).max(120).optional(),
    weekNumber: z.coerce.number().int().min(1).max(52),
    days: z.array(programDaySchema).min(1).max(7),
  });

  const createProgramSchema = z.object({
    name: z.string().trim().min(2, 'Nombre del programa requerido.').max(120),
    description: z.string().max(500).default(''),
    category: z.string().trim().min(2).max(80).default('Fuerza & Hipertrofia'),
    level: z.enum(['beginner', 'intermediate', 'elite']).default('intermediate'),
    goal: z.string().trim().min(2, 'Objetivo requerido.').max(120),
    durationWeeks: z.coerce.number().int().min(1).max(24).default(4),
    active: z.boolean().default(true),
    assignedAthleteIds: z.array(z.string()).default([]),
    weeks: z.array(programWeekSchema).min(1).max(24).optional(),
  });

  const updateProgramSchema = z.object({
    name: z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres.').max(120).optional(),
    description: z.string().max(500).optional(),
    category: z.string().trim().min(2).max(80).optional(),
    level: z.enum(['beginner', 'intermediate', 'elite']).optional(),
    goal: z.string().trim().min(2, 'El objetivo debe tener al menos 2 caracteres.').max(120).optional(),
    durationWeeks: z.coerce.number().int().min(1).max(24).optional(),
    active: z.boolean().optional(),
    assignedAthleteIds: z.array(z.string()).optional(),
    weeks: z.array(programWeekSchema).min(1).max(24).optional(),
  });

  function sanitizeProgramWeeksForStorage(
    rawWeeks: z.infer<typeof programWeekSchema>[],
    seedPrefix: string,
  ): ProgramWeek[] {
    return rawWeeks.map((wk, wIdx) => ({
      id: wk.id || `wk-${seedPrefix}-${wIdx + 1}`,
      weekNumber: wk.weekNumber || wIdx + 1,
      days: [...wk.days]
        .sort((a, b) => a.dayOfWeek - b.dayOfWeek)
        .map((d, dIdx) => ({
          id: d.id || `day-${seedPrefix}-${wIdx + 1}-${d.dayOfWeek || dIdx + 1}`,
          dayOfWeek: d.dayOfWeek,
          sessionName: d.sessionName.trim(),
          description: (d.description || '').trim(),
          type: d.type,
          prescriptions: d.prescriptions.map((pr, pIdx) => ({
            id: pr.id || `pr-${seedPrefix}-${wIdx + 1}-${d.dayOfWeek}-${pIdx + 1}-${crypto.randomBytes(2).toString('hex')}`,
            exerciseId: pr.exerciseId,
            sets: pr.sets,
            reps: pr.reps.trim(),
            weightKg: pr.weightKg,
            restSec: pr.restSeconds ?? pr.restSec,
            tempo: pr.tempo.trim() || '2-0-1-0',
            ...(pr.rpe ? { rpe: pr.rpe.trim() } : {}),
            ...(pr.targetWeight ? { targetWeight: pr.targetWeight.trim() } : {}),
            notes: (pr.notes || '').trim(),
            order: pIdx + 1,
          })),
        })),
    }));
  }

  async function validateProgramReferences(
    tenantId: string,
    weeks: ProgramWeek[] | undefined,
    assignedAthleteIds: string[] | undefined,
  ): Promise<{ ok: true; exercises: Exercise[] } | { ok: false; message: string }> {
    const tenantExercises = await resolveExercisesForTenant(tenantId);
    const validExerciseIds = new Set(tenantExercises.map((e) => e.id));

    if (weeks) {
      for (const wk of weeks) {
        for (const day of wk.days) {
          for (const pr of day.prescriptions) {
            if (!validExerciseIds.has(pr.exerciseId)) {
              return {
                ok: false,
                message: `El ejercicio "${pr.exerciseId}" no existe en tu biblioteca ni en el catálogo global.`,
              };
            }
          }
        }
      }
    }

    if (assignedAthleteIds && assignedAthleteIds.length > 0) {
      const validAthletes = await prisma.user.findMany({
        where: { tenantId, id: { in: assignedAthleteIds.filter((id) => id !== '__ALL_ATHLETES__') } },
        select: { id: true },
      });
      if (validAthletes.length !== new Set(assignedAthleteIds.filter((id) => id !== '__ALL_ATHLETES__')).size) {
        return {
          ok: false,
          message: 'Uno o más atletas seleccionados no pertenecen a este gimnasio.',
        };
      }
    }

    return { ok: true, exercises: tenantExercises };
  }

  app.get(
    '/api/programs',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const me = req.currentUser!;
      if (me.role === 'staff' || me.role === 'super_admin') {
        return sendError(res, 403, 'Tu rol no tiene acceso a la programación deportiva.');
      }

      const includeInactive = req.query.includeInactive === 'true' && me.role !== 'athlete';
      const where: Prisma.ProgramWhereInput = {
        tenantId: me.tenantId,
        ...(includeInactive ? {} : { active: true }),
        ...(me.role === 'athlete' ? { assignedAthleteIds: { hasSome: [me.id, '__ALL_ATHLETES__'] } } : {}),
      };

      const [rows, tenantExercises] = await Promise.all([
        prisma.program.findMany({ where, orderBy: { updatedAt: 'desc' } }),
        resolveExercisesForTenant(me.tenantId),
      ]);

      const programs = rows.map((row) => hydrateProgramWithExercises(mapPrismaProgram(row), tenantExercises));
      return res.json({ success: true, message: 'Programas cargados.', programs, data: programs });
    }),
  );

  app.post(
    '/api/programs',
    requireAuth,
    requireRoles('gym_admin', 'trainer'),
    requireActiveTenant,
    asyncHandler(async (req: AuthedRequest, res) => {
      const parsed = createProgramSchema.safeParse(req.body);
      if (!parsed.success) return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos de programa inválidos.');

      const tenantId = req.auth!.tenantId;
      const nowMs = Date.now();
      const normalizedWeeks: ProgramWeek[] = parsed.data.weeks
        ? sanitizeProgramWeeksForStorage(parsed.data.weeks, String(nowMs))
        : [
            {
              id: `wk-${nowMs}-1`,
              weekNumber: 1,
              days: [1, 2, 3, 4, 5, 6, 7].map((d) => ({
                id: `day-${nowMs}-${d}`,
                dayOfWeek: d,
                sessionName: d === 4 || d === 7 ? 'Descanso / Movilidad' : `Sesión Día ${d}`,
                description: '',
                type: (d === 4 || d === 7 ? 'descanso' : 'fuerza') as 'fuerza' | 'descanso',
                prescriptions: [],
              })),
            },
          ];

      const uniqueAthletes = Array.from(new Set(parsed.data.assignedAthleteIds));
      const refCheck = await validateProgramReferences(tenantId, normalizedWeeks, uniqueAthletes);
      if (!refCheck.ok) {
        return sendError(res, 400, refCheck.message);
      }

      const createdRow = await prisma.program.create({
        data: {
          id: `prog-${nowMs}`,
          tenantId,
          name: parsed.data.name,
          description: parsed.data.description,
          category: parsed.data.category,
          level: parsed.data.level,
          durationWeeks: Math.max(parsed.data.durationWeeks, normalizedWeeks.length),
          goal: parsed.data.goal,
          active: parsed.data.active,
          assignedAthleteIds: uniqueAthletes,
          createdByTrainerId: req.currentUser!.id,
          weeks: normalizedWeeks as unknown as Prisma.InputJsonValue,
        },
      });

      const program = hydrateProgramWithExercises(mapPrismaProgram(createdRow), refCheck.exercises);
      await appendAuditLog({
        tenantId,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'PROGRAM_CREATED',
        entity: 'Program',
        entityId: program.id,
        metadata: { name: program.name, weeksCount: program.weeks.length },
        ip: getClientIp(req),
      });

      io.to(`tenant:${tenantId}`).emit('program:updated', { programId: program.id });
      return res.status(201).json({ success: true, message: 'Programa creado.', program, data: program });
    }),
  );

  const handleUpdateProgram = asyncHandler(async (req: AuthedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const existing = await prisma.program.findFirst({
      where: { id: req.params.id, tenantId },
    });
    if (!existing) return sendError(res, 404, 'Programa no encontrado.');

    const parsed = updateProgramSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos de actualización inválidos.');
    }

    const sanitizedWeeks = parsed.data.weeks
      ? sanitizeProgramWeeksForStorage(parsed.data.weeks, String(Date.now()))
      : undefined;
    const uniqueAthletes = parsed.data.assignedAthleteIds
      ? Array.from(new Set(parsed.data.assignedAthleteIds))
      : undefined;

    const refCheck = await validateProgramReferences(tenantId, sanitizedWeeks, uniqueAthletes);
    if (!refCheck.ok) {
      return sendError(res, 400, refCheck.message);
    }

    const updateData: Prisma.ProgramUpdateInput = {};
    if (parsed.data.name !== undefined) updateData.name = parsed.data.name;
    if (parsed.data.description !== undefined) updateData.description = parsed.data.description;
    if (parsed.data.category !== undefined) updateData.category = parsed.data.category;
    if (parsed.data.level !== undefined) updateData.level = parsed.data.level;
    if (parsed.data.goal !== undefined) updateData.goal = parsed.data.goal;
    if (parsed.data.durationWeeks !== undefined) updateData.durationWeeks = parsed.data.durationWeeks;
    if (parsed.data.active !== undefined) updateData.active = parsed.data.active;
    if (uniqueAthletes !== undefined) updateData.assignedAthleteIds = uniqueAthletes;
    if (sanitizedWeeks !== undefined) updateData.weeks = sanitizedWeeks as unknown as Prisma.InputJsonValue;

    const updatedRow = await prisma.program.update({
      where: { id: existing.id },
      data: updateData,
    });

    const program = hydrateProgramWithExercises(mapPrismaProgram(updatedRow), refCheck.exercises);
    await appendAuditLog({
      tenantId,
      userId: req.currentUser!.id,
      userEmail: req.currentUser!.email,
      action: 'PROGRAM_UPDATED',
      entity: 'Program',
      entityId: program.id,
      metadata: { name: program.name },
      ip: getClientIp(req),
    });

    io.to(`tenant:${tenantId}`).emit('program:updated', { programId: program.id });
    return res.json({ success: true, message: 'Programa actualizado.', program, data: program });
  });

  app.put('/api/programs/:id', requireAuth, requireRoles('gym_admin', 'trainer'), handleUpdateProgram);
  app.patch('/api/programs/:id', requireAuth, requireRoles('gym_admin', 'trainer'), handleUpdateProgram);

  app.post(
    '/api/programs/:id/clone',
    requireAuth,
    requireRoles('gym_admin', 'trainer'),
    requireActiveTenant,
    asyncHandler(async (req: AuthedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const existing = await prisma.program.findFirst({
        where: { id: req.params.id, tenantId },
      });
      if (!existing) return sendError(res, 404, 'Programa no encontrado.');

      const source = mapPrismaProgram(existing);
      const nowMs = Date.now();
      const clonedWeeks: ProgramWeek[] = source.weeks.map((wk, wIdx) => ({
        id: `wk-${nowMs}-${wIdx + 1}`,
        weekNumber: wk.weekNumber,
        days: wk.days.map((d, dIdx) => ({
          ...d,
          id: `day-${nowMs}-${wIdx + 1}-${d.dayOfWeek || dIdx + 1}`,
          prescriptions: d.prescriptions.map((pr, pIdx) => ({
            ...pr,
            id: `pr-${nowMs}-${wIdx + 1}-${dIdx + 1}-${pIdx + 1}`,
          })),
        })),
      }));

      const [createdRow, tenantExercises] = await Promise.all([
        prisma.program.create({
          data: {
            id: `prog-${nowMs}`,
            tenantId,
            name: `${source.name} (Copia)`,
            description: source.description,
            category: source.category || 'Fuerza & Hipertrofia',
            level: source.level || 'intermediate',
            durationWeeks: source.durationWeeks,
            goal: source.goal,
            active: true,
            assignedAthleteIds: [],
            createdByTrainerId: req.currentUser!.id,
            weeks: clonedWeeks as unknown as Prisma.InputJsonValue,
          },
        }),
        resolveExercisesForTenant(tenantId),
      ]);

      const program = hydrateProgramWithExercises(mapPrismaProgram(createdRow), tenantExercises);
      await appendAuditLog({
        tenantId,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'PROGRAM_CLONED',
        entity: 'Program',
        entityId: program.id,
        metadata: { sourceProgramId: existing.id, name: program.name },
        ip: getClientIp(req),
      });

      io.to(`tenant:${tenantId}`).emit('program:updated', { programId: program.id });
      return res.status(201).json({ success: true, message: 'Programa clonado correctamente.', program, data: program });
    }),
  );

  app.delete(
    '/api/programs/:id',
    requireAuth,
    requireRoles('gym_admin', 'trainer'),
    requireActiveTenant,
    asyncHandler(async (req: AuthedRequest, res) => {
      const existing = await prisma.program.findFirst({
        where: { id: req.params.id, tenantId: req.auth!.tenantId },
      });
      if (!existing) return sendError(res, 404, 'Programa no encontrado.');

      const isSoft = req.query.soft === 'true';
      if (isSoft) {
        await prisma.program.update({
          where: { id: existing.id },
          data: { active: false },
        });
      } else {
        await prisma.program.delete({ where: { id: existing.id } });
      }

      await appendAuditLog({
        tenantId: req.auth!.tenantId,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: isSoft ? 'PROGRAM_DEACTIVATED' : 'PROGRAM_DELETED',
        entity: 'Program',
        entityId: existing.id,
        metadata: { name: existing.name },
        ip: getClientIp(req),
      });

      io.to(`tenant:${req.auth!.tenantId}`).emit('program:updated', { programId: existing.id });
      return res.json({
        success: true,
        ok: true,
        message: isSoft ? 'Programa desactivado.' : 'Programa eliminado.',
      });
    }),
  );

  app.post(
    '/api/programs/:id/clone-week',
    requireAuth,
    requireRoles('gym_admin', 'trainer'),
    requireActiveTenant,
    asyncHandler(async (req: AuthedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const existing = await prisma.program.findFirst({
        where: { id: req.params.id, tenantId },
      });
      if (!existing) return sendError(res, 404, 'Programa no encontrado.');

      const program = mapPrismaProgram(existing);
      if (program.weeks.length === 0) return sendError(res, 404, 'Semana no encontrada.');

      const sourceWeek = program.weeks[program.weeks.length - 1];
      const nextNum = sourceWeek.weekNumber + 1;
      const nowMs = Date.now();
      const clonedWeek: ProgramWeek = {
        id: `wk-${nowMs}-${nextNum}`,
        weekNumber: nextNum,
        days: sourceWeek.days.map((d) => ({
          ...d,
          id: `day-${nowMs}-${nextNum}-${d.dayOfWeek}`,
          prescriptions: d.prescriptions.map((pr, idx) => ({
            ...pr,
            id: `pr-${nowMs}-${nextNum}-${d.dayOfWeek}-${idx}`,
          })),
        })),
      };

      const nextWeeks = [...program.weeks, clonedWeek];
      const [updatedRow, tenantExercises] = await Promise.all([
        prisma.program.update({
          where: { id: existing.id },
          data: {
            weeks: nextWeeks as unknown as Prisma.InputJsonValue,
            durationWeeks: Math.max(program.durationWeeks, nextWeeks.length),
          },
        }),
        resolveExercisesForTenant(tenantId),
      ]);

      const updated = hydrateProgramWithExercises(mapPrismaProgram(updatedRow), tenantExercises);
      io.to(`tenant:${tenantId}`).emit('program:updated', { programId: updated.id });
      return res.json({ success: true, message: 'Semana clonada.', program: updated, data: updated });
    }),
  );

  app.get(
    '/api/programs/:id/pdf',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const [programRow, tenantRow, resolvedExercises] = await Promise.all([
        prisma.program.findFirst({ where: { id: req.params.id, tenantId } }),
        prisma.tenant.findUnique({ where: { id: tenantId } }),
        resolveExercisesForTenant(tenantId),
      ]);
      if (!programRow) return sendError(res, 404, 'Programa no encontrado.');

      const program = mapPrismaProgram(programRow);
      const pdf = await PDFDocument.create();
      const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
      const fontReg = await pdf.embedFont(StandardFonts.Helvetica);
      const page = pdf.addPage([595.28, 841.89]);
      let y = 790;

      page.drawText(toWinAnsiSafe((tenantRow?.brandName || 'TITAN GYM OS').toUpperCase()), {
        x: 42,
        y,
        size: 11,
        font: fontBold,
        color: rgb(0.85, 0.55, 0.05),
      });
      y -= 24;
      page.drawText(toWinAnsiSafe(program.name), { x: 42, y, size: 18, font: fontBold, color: rgb(0.1, 0.1, 0.12) });
      y -= 18;
      page.drawText(toWinAnsiSafe(`Objetivo: ${program.goal} | ${program.durationWeeks} semanas`), {
        x: 42,
        y,
        size: 10,
        font: fontReg,
        color: rgb(0.35, 0.35, 0.4),
      });
      y -= 28;

      const week = program.weeks[0];
      if (week) {
        for (const day of week.days) {
          if (y < 90) break;
          page.drawText(toWinAnsiSafe(`Dia ${day.dayOfWeek}: ${day.sessionName} (${day.type})`), {
            x: 42,
            y,
            size: 11,
            font: fontBold,
            color: rgb(0.12, 0.12, 0.15),
          });
          y -= 16;
          if (day.prescriptions.length === 0) {
            page.drawText('  - Descanso / Recuperacion activa', {
              x: 48,
              y,
              size: 9,
              font: fontReg,
              color: rgb(0.45, 0.45, 0.5),
            });
            y -= 14;
          }
          for (const pr of day.prescriptions) {
            const ex = resolvedExercises.find((e) => e.id === pr.exerciseId);
            page.drawText(
              toWinAnsiSafe(
                `  - ${ex?.name || pr.exerciseId}: ${pr.sets}x${pr.reps} @ ${pr.weightKg}kg | Descanso ${pr.restSec}s | Tempo ${pr.tempo}`,
              ),
              { x: 48, y, size: 9, font: fontReg, color: rgb(0.2, 0.2, 0.25) },
            );
            y -= 13;
          }
          y -= 8;
        }
      }

      const bytes = await pdf.save();
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${toWinAnsiSafe(program.name).replace(/\s+/g, '_')}.pdf"`);
      return res.send(Buffer.from(bytes));
    }),
  );

  // --- Workouts & Athlete Execution ---
  app.get(
    '/api/workouts/today',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const me = req.currentUser!;
      const requestedId = typeof req.query.athleteId === 'string' ? req.query.athleteId : '';
      if (me.role === 'athlete' && requestedId && requestedId !== me.id) {
        return sendError(res, 403, 'Un atleta solo puede consultar sus propios entrenamientos.');
      }
      const targetAthleteId = me.role === 'athlete' ? me.id : requestedId || me.id;
      const todayIso = new Date().toISOString().slice(0, 10);
      const dayOfWeek = getIsoDayOfWeek();

      const [tenantRow, assignedProg, communityProg, fallbackProg, athleteLogRows, tenantExercises] = await Promise.all([
        prisma.tenant.findUnique({ where: { id: me.tenantId } }),
        prisma.program.findFirst({
          where: { tenantId: me.tenantId, active: true, assignedAthleteIds: { has: targetAthleteId } },
          orderBy: { updatedAt: 'desc' },
        }),
        prisma.program.findFirst({
          where: { tenantId: me.tenantId, active: true, assignedAthleteIds: { has: '__ALL_ATHLETES__' } },
          orderBy: { updatedAt: 'desc' },
        }),
        prisma.program.findFirst({
          where: { tenantId: me.tenantId, active: true },
          orderBy: { updatedAt: 'desc' },
        }),
        prisma.workoutLog.findMany({ where: { tenantId: me.tenantId, athleteId: targetAthleteId } }),
        resolveExercisesForTenant(me.tenantId),
      ]);

      const programRow = assignedProg || communityProg || fallbackProg;
      const program = programRow ? hydrateProgramWithExercises(mapPrismaProgram(programRow), tenantExercises) : null;
      const activeWeek = program?.weeks[0];
      const todaySession = activeWeek?.days.find((d) => d.dayOfWeek === dayOfWeek) || activeWeek?.days[0] || null;
      const myLogs = athleteLogRows.map(mapPrismaWorkoutLog);
      const todayLog = myLogs.find((l) => l.date === todayIso) || null;
      const tenant = tenantRow ? mapPrismaTenant(tenantRow) : null;
      const deloadRecommended = computeAutoDeloadAlert(myLogs, targetAthleteId, tenant);

      return res.json({
        success: true,
        date: todayIso,
        dayOfWeek,
        program,
        todaySession,
        todayLog,
        deloadRecommended,
      });
    }),
  );

  app.get(
    '/api/workouts/logs',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const me = req.currentUser!;
      if (me.role === 'super_admin' || me.role === 'staff') {
        return sendError(res, 403, 'No autorizado.');
      }

      const where: Prisma.WorkoutLogWhereInput = { tenantId: me.tenantId };
      if (me.role === 'athlete') {
        where.athleteId = me.id;
      } else if (me.role === 'trainer') {
        const assigned = await prisma.user.findMany({
          where: { tenantId: me.tenantId, assignedTrainerId: me.id },
          select: { id: true },
        });
        where.athleteId = { in: assigned.map((a) => a.id) };
      }

      const rows = await prisma.workoutLog.findMany({ where, orderBy: { date: 'desc' } });
      const logs = rows.map(mapPrismaWorkoutLog);
      return res.json({ success: true, message: 'Historial cargado.', logs, data: logs });
    }),
  );

  app.post(
    '/api/workouts/log',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        programId: z.string().min(1).optional().default('presencial-gym'),
        dayId: z.string().min(1).optional().default('day-presencial'),
        sessionName: z.string().min(1).max(140),
        date: z.string().min(8).max(20),
        completedPrescriptionIds: z.array(z.string()).max(50),
        completed: z.boolean(),
        rpe: z.number().min(1).max(10).optional(),
        notes: z.string().max(1000).optional(),
        durationMin: z.number().int().min(1).max(300).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return sendError(res, 400, 'Registro de entrenamiento inválido.');

      const me = req.currentUser!;
      const existing = await prisma.workoutLog.findFirst({
        where: { tenantId: me.tenantId, athleteId: me.id, date: parsed.data.date },
      });

      const savedRow = existing
        ? await prisma.workoutLog.update({
            where: { id: existing.id },
            data: {
              completedPrescriptionIds: parsed.data.completedPrescriptionIds,
              completed: parsed.data.completed,
              ...(parsed.data.rpe !== undefined ? { rpe: parsed.data.rpe } : {}),
              ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
              ...(parsed.data.durationMin !== undefined ? { durationMin: parsed.data.durationMin } : {}),
              synced: true,
            },
          })
        : await prisma.workoutLog.create({
            data: {
              id: `log-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
              tenantId: me.tenantId,
              athleteId: me.id,
              programId: parsed.data.programId,
              dayId: parsed.data.dayId,
              sessionName: parsed.data.sessionName,
              date: parsed.data.date,
              completedPrescriptionIds: parsed.data.completedPrescriptionIds,
              completed: parsed.data.completed,
              rpe: parsed.data.rpe ?? null,
              notes: parsed.data.notes ?? null,
              durationMin: parsed.data.durationMin ?? null,
              synced: true,
            },
          });

      if (me.athleteProfile) {
        await prisma.user.update({
          where: { id: me.id },
          data: {
            athleteProfile: {
              ...me.athleteProfile,
              lastActiveAt: new Date().toISOString(),
            } as unknown as Prisma.InputJsonValue,
          },
        });
      }

      const [tenantRow, allLogs] = await Promise.all([
        prisma.tenant.findUnique({ where: { id: me.tenantId } }),
        prisma.workoutLog.findMany({ where: { tenantId: me.tenantId, athleteId: me.id } }),
      ]);

      const log = mapPrismaWorkoutLog(savedRow);
      const deloadRecommended = computeAutoDeloadAlert(
        allLogs.map(mapPrismaWorkoutLog),
        me.id,
        tenantRow ? mapPrismaTenant(tenantRow) : null,
      );

      if (me.assignedTrainerId) {
        io.to(`user:${me.assignedTrainerId}`).emit('workout:logged', {
          athleteId: me.id,
          athleteName: me.name,
          log,
          deloadRecommended,
        });
      }

      return res.json({ success: true, message: 'Entrenamiento guardado.', log, deloadRecommended });
    }),
  );

  // --- Measurements ---
  app.get(
    '/api/measurements',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const me = req.currentUser!;
      const athleteId = me.role === 'athlete' ? me.id : (req.query.athleteId as string) || me.id;
      if (me.role === 'athlete' && athleteId !== me.id) {
        return sendError(res, 403, 'Acceso denegado.');
      }

      const rows = await prisma.measurement.findMany({
        where: { tenantId: me.tenantId, athleteId },
        orderBy: { date: 'asc' },
      });
      const measurements = rows.map(mapPrismaMeasurement);
      return res.json({ success: true, message: 'Mediciones cargadas.', measurements, data: measurements });
    }),
  );

  app.post(
    '/api/measurements',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        date: z.string().min(8).max(20),
        weightKg: z.number().min(25).max(300),
        bodyFatPct: z.number().min(2).max(65),
        waistCm: z.number().min(40).max(200).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return sendError(res, 400, 'Medición inválida.');

      const me = req.currentUser!;
      const createdRow = await prisma.measurement.create({
        data: {
          id: `ms-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          tenantId: me.tenantId,
          athleteId: me.id,
          date: parsed.data.date,
          weightKg: parsed.data.weightKg,
          bodyFatPct: parsed.data.bodyFatPct,
          waistCm: parsed.data.waistCm ?? null,
        },
      });

      if (me.athleteProfile) {
        await prisma.user.update({
          where: { id: me.id },
          data: {
            athleteProfile: { ...me.athleteProfile, weightKg: parsed.data.weightKg } as unknown as Prisma.InputJsonValue,
          },
        });
      }

      const measurement = mapPrismaMeasurement(createdRow);
      return res.status(201).json({ success: true, message: 'Medición registrada.', measurement, data: measurement });
    }),
  );

  app.patch(
    '/api/measurements/:id',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        date: z.string().min(8).max(20).optional(),
        weightKg: z.number().min(25).max(300).optional(),
        bodyFatPct: z.number().min(2).max(65).optional(),
        waistCm: z.number().min(40).max(200).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return sendError(res, 400, 'Medición inválida.');

      const me = req.currentUser!;
      const existing = await prisma.measurement.findFirst({
        where: { id: req.params.id, tenantId: me.tenantId },
      });
      if (!existing) return sendError(res, 404, 'Medición no encontrada.');
      if (me.role === 'athlete' && existing.athleteId !== me.id) {
        return sendError(res, 403, 'Solo puedes editar tus propias mediciones.');
      }
      if (me.role === 'staff' || me.role === 'super_admin') {
        return sendError(res, 403, 'No autorizado.');
      }

      const updatedRow = await prisma.measurement.update({
        where: { id: existing.id },
        data: parsed.data,
      });
      const measurement = mapPrismaMeasurement(updatedRow);
      return res.json({ success: true, message: 'Medición actualizada.', measurement, data: measurement });
    }),
  );

  app.delete(
    '/api/measurements/:id',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const me = req.currentUser!;
      const existing = await prisma.measurement.findFirst({
        where: { id: req.params.id, tenantId: me.tenantId },
      });
      if (!existing) return sendError(res, 404, 'Medición no encontrada.');
      if (me.role === 'athlete' && existing.athleteId !== me.id) {
        return sendError(res, 403, 'Solo puedes eliminar tus propias mediciones.');
      }
      if (me.role === 'staff' || me.role === 'super_admin') {
        return sendError(res, 403, 'No autorizado.');
      }

      await prisma.measurement.delete({ where: { id: existing.id } });
      return res.json({ success: true, ok: true, message: 'Medición eliminada.' });
    }),
  );

  // --- Adherence Leaderboard (Opt-In, Adherence % ONLY) ---
  app.get(
    '/api/leaderboard',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const tenantRow = await prisma.tenant.findUnique({ where: { id: req.auth!.tenantId } });
      const tenant = tenantRow ? mapPrismaTenant(tenantRow) : null;
      if (!tenant?.config.leaderboardOptIn) {
        return res.json({ success: true, enabled: false, entries: [] });
      }

      const [athleteRows, completedLogs] = await Promise.all([
        prisma.user.findMany({ where: { tenantId: tenant.id, role: 'athlete', active: true } }),
        prisma.workoutLog.findMany({ where: { tenantId: tenant.id, completed: true }, select: { athleteId: true } }),
      ]);

      const counts = new Map<string, number>();
      completedLogs.forEach((l) => counts.set(l.athleteId, (counts.get(l.athleteId) || 0) + 1));

      const entries = athleteRows
        .map(mapPrismaUser)
        .filter((u) => u.athleteProfile?.leaderboardOptIn)
        .map((a) => {
          const completedCount = counts.get(a.id) || 0;
          const adherencePct = Math.min(100, Math.round((completedCount / 5) * 100));
          return {
            athleteId: a.id,
            name: a.name,
            adherencePct,
            sessionsCompleted: completedCount,
          };
        })
        .sort((a, b) => b.adherencePct - a.adherencePct);

      return res.json({ success: true, enabled: true, entries });
    }),
  );

  // --- Messages (Strict No-Athlete-to-Athlete Guard) ---
  app.get(
    '/api/messages/contacts',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const me = req.currentUser!;
      const [tenantUserRows, convRows] = await Promise.all([
        prisma.user.findMany({ where: { tenantId: me.tenantId, active: true, id: { not: me.id } } }),
        prisma.conversation.findMany({ where: { tenantId: me.tenantId, participantIds: { has: me.id } } }),
      ]);

      const tenantUsers = tenantUserRows.map(mapPrismaUser);
      let contacts: DbUserWithCredentials[] = [];
      if (me.role === 'athlete') {
        contacts = tenantUsers.filter((u) => u.id === me.assignedTrainerId);
      } else if (me.role === 'trainer') {
        contacts = tenantUsers.filter((u) => u.role === 'athlete' && u.assignedTrainerId === me.id);
      } else if (me.role === 'gym_admin') {
        contacts = tenantUsers;
      }

      const convs = convRows.map(mapPrismaConversation);
      return res.json({
        success: true,
        contacts: contacts.map((c) => {
          const conv = convs.find((cv) => cv.participantIds.includes(c.id));
          return {
            user: sanitizeUser(c),
            conversationId: conv?.id || null,
            lastMessagePreview: conv?.lastMessagePreview || 'Sin mensajes aún',
            lastMessageAt: conv?.lastMessageAt || null,
          };
        }),
      });
    }),
  );

  app.get(
    '/api/messages/thread/:peerId',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const me = req.currentUser!;
      const peer = await prisma.user.findFirst({ where: { id: req.params.peerId, tenantId: me.tenantId } });
      if (!peer) return sendError(res, 404, 'Contacto no encontrado.');
      if (me.role === 'athlete' && peer.role === 'athlete') {
        return sendError(res, 403, 'Chat entre atletas prohibido.');
      }

      const conv = await prisma.conversation.findFirst({
        where: { tenantId: me.tenantId, participantIds: { hasEvery: [me.id, peer.id] } },
      });
      if (!conv) return res.json({ success: true, conversation: null, messages: [] });

      const msgs = await prisma.message.findMany({
        where: { conversationId: conv.id, tenantId: me.tenantId },
        orderBy: { createdAt: 'asc' },
      });

      return res.json({
        success: true,
        conversation: mapPrismaConversation(conv),
        messages: msgs.map(mapPrismaMessage),
      });
    }),
  );

  app.post(
    '/api/messages',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        receiverId: z.string().min(1),
        body: z.string().min(1).max(2000),
        mediaUrl: z.string().max(1000).optional(),
        mediaKind: z.enum(['image', 'audio', 'video']).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return sendError(res, 400, 'Mensaje inválido.');

      const sender = req.currentUser!;
      const receiver = await prisma.user.findFirst({
        where: { id: parsed.data.receiverId, tenantId: sender.tenantId, active: true },
      });
      if (!receiver) return sendError(res, 404, 'Destinatario no encontrado en tu gimnasio.');
      if (sender.role === 'athlete' && receiver.role === 'athlete') {
        return sendError(res, 403, 'Chat entre atletas prohibido por seguridad y privacidad.');
      }

      const bodyText = parsed.data.body.trim();
      const now = new Date();
      const existingConv = await prisma.conversation.findFirst({
        where: { tenantId: sender.tenantId, participantIds: { hasEvery: [sender.id, receiver.id] } },
      });

      const conv = existingConv
        ? await prisma.conversation.update({
            where: { id: existingConv.id },
            data: { lastMessageAt: now, lastMessagePreview: bodyText.slice(0, 120) },
          })
        : await prisma.conversation.create({
            data: {
              id: `conv-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
              tenantId: sender.tenantId,
              participantIds: [sender.id, receiver.id],
              lastMessageAt: now,
              lastMessagePreview: bodyText.slice(0, 120),
            },
          });

      const createdMsg = await prisma.message.create({
        data: {
          id: `msg-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          tenantId: sender.tenantId,
          conversationId: conv.id,
          senderId: sender.id,
          receiverId: receiver.id,
          body: bodyText,
          mediaUrl: parsed.data.mediaUrl ?? null,
          mediaKind: parsed.data.mediaKind ?? null,
          createdAt: now,
        },
      });

      const msg = mapPrismaMessage(createdMsg);
      io.to(`user:${sender.id}`).emit('chat:message', msg);
      io.to(`user:${receiver.id}`).emit('chat:message', msg);

      return res.status(201).json({ success: true, message: msg, data: msg });
    }),
  );

  // --- Admin Dashboard, Analytics Overview, Audit Logs, CSV & GDPR Compliance ---
  app.get(
    '/api/admin/dashboard',
    requireAuth,
    requireRoles('gym_admin', 'staff'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const [athleteRows, logs, planRows] = await Promise.all([
        prisma.user.findMany({ where: { tenantId, role: 'athlete' } }),
        prisma.workoutLog.findMany({ where: { tenantId }, select: { completed: true } }),
        prisma.membershipPlan.findMany({ where: { tenantId } }),
      ]);

      const athletes = athleteRows.map(mapPrismaUser);
      const sevenDaysAgo = Date.now() - 7 * 86400000;
      const inactiveAthletes = athletes
        .filter((a) => new Date(a.athleteProfile?.lastActiveAt || a.createdAt).getTime() < sevenDaysAgo)
        .map(sanitizeUser);
      const overdueAthletes = athletes
        .filter((a) => a.athleteProfile?.membershipStatus === 'overdue')
        .map(sanitizeUser);

      const completedSessions = logs.filter((l) => l.completed).length;
      const weeklyAdherencePct =
        athletes.length > 0 ? Math.min(100, Math.round((completedSessions / (athletes.length * 2)) * 100)) : 0;

      const tenantPlans = new Map(planRows.map((p) => [p.id, p]));
      const monthlyRevenueUsd = athletes
        .filter((a) => a.athleteProfile?.membershipStatus === 'active')
        .reduce((acc, a) => {
          const plan = a.athleteProfile?.membershipPlanId
            ? tenantPlans.get(a.athleteProfile.membershipPlanId)
            : undefined;
          if (!plan) return acc + 140;
          const monthlyEq =
            plan.billingCycle === 'anual'
              ? Math.round(plan.price / 12)
              : plan.billingCycle === 'trimestral'
                ? Math.round(plan.price / 3)
                : plan.price;
          return acc + monthlyEq;
        }, 0);

      return res.json({
        success: true,
        kpis: {
          activeAthletes: athletes.filter((a) => a.active).length,
          weeklyAdherencePct,
          completedSessions,
          monthlyRevenueUsd,
        },
        inactiveAthletes,
        overdueAthletes,
        retentionSeries: [
          { month: 'Jun', retencion: 88, adherencia: 76 },
          { month: 'Jul', retencion: 90, adherencia: 79 },
          { month: 'Ago', retencion: 91, adherencia: 81 },
          { month: 'Sep', retencion: 93, adherencia: 84 },
          { month: 'Oct', retencion: 94, adherencia: 86 },
          { month: 'Nov', retencion: 96, adherencia: weeklyAdherencePct || 88 },
        ],
      });
    }),
  );

  app.get(
    '/api/analytics/overview',
    requireAuth,
    requireRoles('super_admin', 'gym_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const me = req.currentUser!;
      const now = new Date();
      const dayMs = 24 * 60 * 60 * 1000;
      const thirtyDaysAgoStr = new Date(now.getTime() - 30 * dayMs).toISOString().slice(0, 10);
      const sixtyDaysAgoStr = new Date(now.getTime() - 60 * dayMs).toISOString().slice(0, 10);

      const calcDeltaPct = (current: number, previous: number): number => {
        if (previous === 0) return current > 0 ? 100 : 0;
        return Math.round(((current - previous) / previous) * 100);
      };

      const buildLast14DaysSeries = (completedDates: string[]) => {
        const counts = new Map<string, number>();
        completedDates.forEach((d) => {
          const key = (d || '').slice(0, 10);
          if (key) counts.set(key, (counts.get(key) || 0) + 1);
        });
        const result: Array<{ date: string; label: string; completed: number }> = [];
        for (let i = 13; i >= 0; i -= 1) {
          const dt = new Date(now.getTime() - i * dayMs);
          const iso = dt.toISOString().slice(0, 10);
          const label = `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
          result.push({ date: iso, label, completed: counts.get(iso) || 0 });
        }
        return result;
      };

      const buildWeeklyTrend = (completedDates: string[], activeAthleteCount: number) => {
        const weeks: Array<{ label: string; sessions: number; attendancePct: number }> = [];
        const targetPerAthlete = 3;
        for (let w = 3; w >= 0; w -= 1) {
          const end = new Date(now.getTime() - w * 7 * dayMs);
          const start = new Date(end.getTime() - 7 * dayMs);
          const startStr = start.toISOString().slice(0, 10);
          const endStr = end.toISOString().slice(0, 10);
          const sessions = completedDates.filter((d) => {
            const k = (d || '').slice(0, 10);
            return k > startStr && k <= endStr;
          }).length;
          const denom = Math.max(1, activeAthleteCount * targetPerAthlete);
          const attendancePct = activeAthleteCount > 0 ? Math.min(100, Math.round((sessions / denom) * 100)) : 0;
          weeks.push({
            label: w === 0 ? 'Esta sem.' : `Sem -${w}`,
            sessions,
            attendancePct,
          });
        }
        return weeks;
      };

      if (me.role === 'gym_admin') {
        const tenantId = req.auth!.tenantId;
        const [
          totalAthletes,
          activeAthletes,
          totalTrainers,
          workoutsLast30Days,
          workoutsPrev30Days,
          recentLogs,
          tenantPlans,
          athleteProfiles,
        ] = await Promise.all([
          prisma.user.count({ where: { tenantId, role: 'athlete' } }),
          prisma.user.count({ where: { tenantId, role: 'athlete', active: true } }),
          prisma.user.count({ where: { tenantId, role: 'trainer', active: true } }),
          prisma.workoutLog.count({ where: { tenantId, completed: true, date: { gte: thirtyDaysAgoStr } } }),
          prisma.workoutLog.count({
            where: { tenantId, completed: true, date: { gte: sixtyDaysAgoStr, lt: thirtyDaysAgoStr } },
          }),
          prisma.workoutLog.findMany({
            where: { tenantId, completed: true, date: { gte: thirtyDaysAgoStr } },
            select: { date: true },
          }),
          prisma.membershipPlan.findMany({
            where: { tenantId },
            select: { id: true, name: true, price: true, billingCycle: true },
          }),
          prisma.user.findMany({ where: { tenantId, role: 'athlete' }, select: { athleteProfile: true } }),
        ]);

        const completedDates = recentLogs.map((l) => l.date);
        const weeklyTrend = buildWeeklyTrend(completedDates, activeAthletes);
        const currentWeekPct = weeklyTrend[weeklyTrend.length - 1]?.attendancePct ?? 0;
        const prevWeekPct = weeklyTrend[weeklyTrend.length - 2]?.attendancePct ?? 0;

        const planMap = new Map(tenantPlans.map((p) => [p.id, p]));
        const countsByPlan = new Map<string, number>();
        athleteProfiles.forEach((u) => {
          const prof = (u.athleteProfile || {}) as { membershipPlanId?: string };
          const pid = prof.membershipPlanId && planMap.has(prof.membershipPlanId) ? prof.membershipPlanId : 'unassigned';
          countsByPlan.set(pid, (countsByPlan.get(pid) || 0) + 1);
        });

        const planDistribution = Array.from(countsByPlan.entries())
          .map(([planId, athleteCount]) => {
            const plan = planMap.get(planId);
            const monthlyEq = !plan
              ? 0
              : plan.billingCycle === 'anual'
                ? Math.round(plan.price / 12)
                : plan.billingCycle === 'trimestral'
                  ? Math.round(plan.price / 3)
                  : plan.price;
            return {
              planId,
              planName: plan ? plan.name : 'Sin plan asignado',
              athleteCount,
              sharePct: totalAthletes > 0 ? Math.round((athleteCount / totalAthletes) * 100) : 0,
              estimatedMrr: athleteCount * monthlyEq,
            };
          })
          .sort((a, b) => b.athleteCount - a.athleteCount);

        return res.json({
          success: true,
          scope: 'gym_admin',
          source: 'prisma',
          generatedAt: now.toISOString(),
          kpis: {
            activeAthletes,
            totalAthletes,
            activeAthletesPct: totalAthletes > 0 ? Math.round((activeAthletes / totalAthletes) * 100) : 0,
            totalTrainers,
            workoutsLast30Days,
            workoutsPrev30Days,
            workoutsDeltaPct: calcDeltaPct(workoutsLast30Days, workoutsPrev30Days),
            weeklyAttendanceRatePct: currentWeekPct,
            weeklyAttendanceDeltaPct: currentWeekPct - prevWeekPct,
          },
          planDistribution,
          weeklyAttendanceTrend: weeklyTrend,
          dailyActivityLast14Days: buildLast14DaysSeries(completedDates),
        });
      }

      // SUPER ADMIN: global anonymized platform metrics
      const roleLabelMap: Record<string, string> = {
        athlete: 'Atletas',
        trainer: 'Entrenadores',
        gym_admin: 'Gym Admins',
        staff: 'Recepción / Staff',
        super_admin: 'Super Admins',
      };

      const buildPlatformWeekly = (dates: string[]) => {
        const weeks: Array<{ label: string; sessions: number }> = [];
        for (let w = 3; w >= 0; w -= 1) {
          const end = new Date(now.getTime() - w * 7 * dayMs);
          const start = new Date(end.getTime() - 7 * dayMs);
          const startStr = start.toISOString().slice(0, 10);
          const endStr = end.toISOString().slice(0, 10);
          const sessions = dates.filter((d) => {
            const k = (d || '').slice(0, 10);
            return k > startStr && k <= endStr;
          }).length;
          weeks.push({ label: w === 0 ? 'Esta sem.' : `Sem -${w}`, sessions });
        }
        return weeks;
      };

      const [
        tenants,
        usersByRoleRaw,
        exercisesByTypeRaw,
        customMediaCount,
        workoutsLast30Days,
        workoutsPrev30Days,
        recentLogs,
      ] = await Promise.all([
        prisma.tenant.findMany({ select: { status: true, plan: true } }),
        prisma.user.groupBy({ by: ['role'], _count: { _all: true } }),
        prisma.exercise.groupBy({ by: ['mediaType'], _count: { _all: true } }),
        prisma.exercise.count({ where: { isGlobal: false } }),
        prisma.workoutLog.count({ where: { completed: true, date: { gte: thirtyDaysAgoStr } } }),
        prisma.workoutLog.count({
          where: { completed: true, date: { gte: sixtyDaysAgoStr, lt: thirtyDaysAgoStr } },
        }),
        prisma.workoutLog.findMany({
          where: { completed: true, date: { gte: thirtyDaysAgoStr } },
          select: { date: true },
        }),
      ]);

      const totalTenants = tenants.length;
      const activeTenants = tenants.filter((t) => t.status === 'active').length;
      const trialTenants = tenants.filter((t) => t.status === 'trial').length;
      const suspendedTenants = tenants.filter((t) => t.status === 'suspended').length;
      const totalUsers = usersByRoleRaw.reduce((acc, r) => acc + r._count._all, 0);
      const usersByRole = usersByRoleRaw
        .map((r) => ({
          role: r.role,
          label: roleLabelMap[r.role] || r.role,
          count: r._count._all,
          sharePct: totalUsers > 0 ? Math.round((r._count._all / totalUsers) * 100) : 0,
        }))
        .sort((a, b) => b.count - a.count);

      const gifCount = exercisesByTypeRaw.find((e) => e.mediaType === 'gif')?._count._all || 0;
      const imageCount = exercisesByTypeRaw.find((e) => e.mediaType === 'image')?._count._all || 0;
      const videoCount = exercisesByTypeRaw.find((e) => e.mediaType === 'video')?._count._all || 0;
      const totalExercises = gifCount + imageCount + videoCount;
      const estimatedStorageMb = Math.round((gifCount * 1.8 + imageCount * 0.35 + videoCount * 4.5) * 10) / 10;

      const planCounts = new Map<string, number>();
      tenants.forEach((t) => planCounts.set(t.plan, (planCounts.get(t.plan) || 0) + 1));
      const tenantsByPlan = Array.from(planCounts.entries())
        .map(([plan, count]) => ({
          plan,
          label: plan,
          count,
          sharePct: totalTenants > 0 ? Math.round((count / totalTenants) * 100) : 0,
        }))
        .sort((a, b) => b.count - a.count);

      return res.json({
        success: true,
        scope: 'super_admin',
        source: 'prisma',
        generatedAt: now.toISOString(),
        kpis: {
          activeTenants,
          trialTenants,
          suspendedTenants,
          totalTenants,
          activeTenantsPct: totalTenants > 0 ? Math.round((activeTenants / totalTenants) * 100) : 0,
          totalUsers,
          totalAthletes: usersByRoleRaw.find((r) => r.role === 'athlete')?._count._all || 0,
          totalTrainers: usersByRoleRaw.find((r) => r.role === 'trainer')?._count._all || 0,
          platformWorkoutsLast30Days: workoutsLast30Days,
          platformWorkoutsDeltaPct: calcDeltaPct(workoutsLast30Days, workoutsPrev30Days),
        },
        usersByRole,
        mediaVolume: {
          totalExercises,
          customMediaCount,
          gifCount,
          imageCount,
          videoCount,
          estimatedStorageMb,
        },
        tenantsByPlan,
        weeklyPlatformSessions: buildPlatformWeekly(recentLogs.map((l) => l.date)),
      });
    }),
  );

  app.get(
    '/api/admin/audit-logs',
    requireAuth,
    requireRoles('gym_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const rows = await prisma.auditLog.findMany({
        where: { tenantId: req.auth!.tenantId },
        orderBy: { timestamp: 'desc' },
        take: 60,
      });
      const auditLogs = rows.map(mapPrismaAuditLog);
      return res.json({ success: true, message: 'Auditoría cargada.', auditLogs, data: auditLogs });
    }),
  );

  app.get(
    '/api/reports/export/csv',
    requireAuth,
    requireRoles('gym_admin', 'trainer', 'athlete'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const me = req.currentUser!;
      const where: Prisma.WorkoutLogWhereInput = {
        tenantId: me.tenantId,
        ...(me.role === 'athlete' ? { athleteId: me.id } : {}),
      };
      const logs = await prisma.workoutLog.findMany({
        where,
        include: { athlete: { select: { name: true } } },
        orderBy: { date: 'desc' },
      });

      const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const header = ['Fecha', 'Atleta', 'Sesion', 'Completado', 'RPE', 'Duracion_Min', 'Notas'].map(escape).join(',');
      const rows = logs.map((l) =>
        [l.date, l.athlete.name || l.athleteId, l.sessionName, l.completed ? 'SI' : 'NO', l.rpe ?? '', l.durationMin ?? '', l.notes ?? '']
          .map(escape)
          .join(','),
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="TITAN_Historial_Entrenamientos.csv"');
      return res.send(`\uFEFF${[header, ...rows].join('\r\n')}`);
    }),
  );

  app.get(
    '/api/athlete/gdpr-export',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const me = req.currentUser!;
      const [logs, measurements] = await Promise.all([
        prisma.workoutLog.findMany({ where: { tenantId: me.tenantId, athleteId: me.id } }),
        prisma.measurement.findMany({ where: { tenantId: me.tenantId, athleteId: me.id } }),
      ]);

      await appendAuditLog({
        tenantId: me.tenantId,
        userId: me.id,
        userEmail: me.email,
        action: 'GDPR_DATA_EXPORT',
        entity: 'User',
        entityId: me.id,
        ip: getClientIp(req),
      });

      return res.json({
        success: true,
        exportedAt: new Date().toISOString(),
        profile: sanitizeUser(me),
        workoutLogs: logs.map(mapPrismaWorkoutLog),
        measurements: measurements.map(mapPrismaMeasurement),
      });
    }),
  );

  registerBackupAndReportsRoutes(app, { requireAuth, requireRoles });

  // --- Gym Motivation Audio Tracks (MP3 rotativos en Supabase + Streams externos) ---
  const MAX_MP3_TRACKS_PER_TENANT = 15;
  const MAX_MP3_FILE_BYTES = 15 * 1024 * 1024; // 15 MB por pista

  app.get(
    '/api/audio-tracks',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const requestedTenantId = typeof req.query.tenantId === 'string' ? req.query.tenantId : '';
      const targetTenantId =
        req.currentUser!.role === 'super_admin' && requestedTenantId
          ? requestedTenantId
          : req.currentUser!.tenantId;

      if (!targetTenantId) {
        return res.json({
          success: true,
          tracks: [],
          quota: { maxTracks: MAX_MP3_TRACKS_PER_TENANT, usedMp3Tracks: 0, usedBytes: 0, maxBytes: MAX_MP3_TRACKS_PER_TENANT * 10 * 1024 * 1024 },
        });
      }

      const isAdmin = req.currentUser!.role === 'gym_admin' || req.currentUser!.role === 'super_admin';
      const tracks = await prisma.gymAudioTrack.findMany({
        where: {
          tenantId: targetTenantId,
          ...(isAdmin ? {} : { isActive: true }),
        },
        orderBy: { createdAt: 'desc' },
      });

      const mp3Tracks = tracks.filter((t) => t.sourceType === 'mp3');
      const usedBytes = mp3Tracks.reduce((acc, item) => acc + (item.fileSizeBytes || 0), 0);

      return res.json({
        success: true,
        tracks,
        quota: {
          maxTracks: MAX_MP3_TRACKS_PER_TENANT,
          usedMp3Tracks: mp3Tracks.length,
          usedBytes,
          maxBytes: 150 * 1024 * 1024,
        },
      });
    }),
  );

  app.post(
    '/api/audio-tracks/upload',
    audioUploadJsonParser,
    requireAuth,
    requireRoles('gym_admin', 'super_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        title: z.string().trim().min(2, 'El título debe tener al menos 2 caracteres.').max(100),
        artist: z.string().trim().max(80).optional(),
        category: z.string().trim().max(40).default('Fuerza / PR'),
        bpm: z.number().int().min(40).max(240).optional().nullable(),
        dataUrl: z.string().min(30),
        tenantId: z.string().optional(),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos de audio inválidos.');
      }

      const targetTenantId =
        req.currentUser!.role === 'super_admin' && parsed.data.tenantId
          ? parsed.data.tenantId
          : req.currentUser!.tenantId;

      if (!targetTenantId) {
        return sendError(res, 400, 'No se pudo determinar el gimnasio destino.');
      }

      const currentMp3Count = await prisma.gymAudioTrack.count({
        where: { tenantId: targetTenantId, sourceType: 'mp3' },
      });
      if (currentMp3Count >= MAX_MP3_TRACKS_PER_TENANT) {
        return sendError(
          res,
          409,
          `Límite alcanzado: máximo ${MAX_MP3_TRACKS_PER_TENANT} pistas MP3 activas por gimnasio. Elimina una pista existente para liberar espacio y subir una nueva.`,
        );
      }

      const base64Match = parsed.data.dataUrl.match(/^data:[^;]+;base64,(.+)$/);
      if (!base64Match) {
        return sendError(res, 400, 'Formato de archivo de audio inválido.');
      }

      const rawBuffer = Buffer.from(base64Match[1], 'base64');
      if (rawBuffer.length > MAX_MP3_FILE_BYTES) {
        return sendError(res, 413, 'El archivo supera el límite máximo permitido de 15 MB por pista.');
      }

      const detectedAudio = validateAudioMagicBytes(rawBuffer);
      if (!detectedAudio) {
        return sendError(res, 400, 'Archivo no válido. Sube un archivo de audio MP3, M4A u OGG auténtico.');
      }

      try {
        const uploaded = await uploadAudioToSupabaseStorage({
          buffer: rawBuffer,
          contentType: detectedAudio.contentType,
          folder: `${targetTenantId}/music`,
          extension: detectedAudio.extension,
        });

        const track = await prisma.gymAudioTrack.create({
          data: {
            tenantId: targetTenantId,
            title: parsed.data.title,
            artist: parsed.data.artist || null,
            category: parsed.data.category || 'Fuerza / PR',
            sourceType: 'mp3',
            audioUrl: uploaded.publicUrl,
            storagePath: uploaded.storagePath,
            fileSizeBytes: rawBuffer.length,
            bpm: parsed.data.bpm ?? null,
            isActive: true,
          },
        });

        return res.status(201).json({ success: true, message: 'Pista MP3 cargada.', track });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error al subir la pista de audio.';
        return sendError(res, 502, msg);
      }
    }),
  );

  app.post(
    '/api/audio-tracks/link',
    requireAuth,
    requireRoles('gym_admin', 'super_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        title: z.string().trim().min(2, 'Ingresa un nombre para la emisora o lista.').max(100),
        artist: z.string().trim().max(80).optional(),
        category: z.string().trim().max(40).default('Fuerza / PR'),
        bpm: z.number().int().min(40).max(240).optional().nullable(),
        audioUrl: z.string().trim().url('Ingresa una URL HTTPS válida.'),
        tenantId: z.string().optional(),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 400, parsed.error.issues[0]?.message || 'URL de audio inválida.');
      }

      if (!parsed.data.audioUrl.startsWith('https://')) {
        return sendError(res, 400, 'Por seguridad del navegador, el enlace de stream debe comenzar con https://');
      }

      const targetTenantId =
        req.currentUser!.role === 'super_admin' && parsed.data.tenantId
          ? parsed.data.tenantId
          : req.currentUser!.tenantId;

      if (!targetTenantId) {
        return sendError(res, 400, 'No se pudo determinar el gimnasio destino.');
      }

      const track = await prisma.gymAudioTrack.create({
        data: {
          tenantId: targetTenantId,
          title: parsed.data.title,
          artist: parsed.data.artist || 'Stream / Enlace externo',
          category: parsed.data.category || 'Fuerza / PR',
          sourceType: 'stream',
          audioUrl: parsed.data.audioUrl,
          storagePath: null,
          fileSizeBytes: 0,
          bpm: parsed.data.bpm ?? null,
          isActive: true,
        },
      });

      return res.status(201).json({ success: true, message: 'Enlace de música agregado.', track });
    }),
  );

  app.patch(
    '/api/audio-tracks/:id',
    requireAuth,
    requireRoles('gym_admin', 'super_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const track = await prisma.gymAudioTrack.findUnique({ where: { id: req.params.id } });
      if (!track) return sendError(res, 404, 'Pista no encontrada.');
      if (req.currentUser!.role !== 'super_admin' && track.tenantId !== req.currentUser!.tenantId) {
        return sendError(res, 403, 'Sin permiso sobre esta pista.');
      }

      const schema = z.object({
        isActive: z.boolean().optional(),
        title: z.string().trim().min(2).max(100).optional(),
        artist: z.string().trim().max(80).optional().nullable(),
        category: z.string().trim().min(2).max(40).optional(),
        bpm: z.number().int().min(40).max(240).optional().nullable(),
      });
      const parsed = schema.safeParse(req.body || {});
      if (!parsed.success) {
        return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos inválidos.');
      }

      const nextIsActive =
        typeof parsed.data.isActive === 'boolean'
          ? parsed.data.isActive
          : Object.keys(parsed.data).length === 0
            ? !track.isActive
            : track.isActive;

      const updated = await prisma.gymAudioTrack.update({
        where: { id: track.id },
        data: {
          isActive: nextIsActive,
          ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
          ...(parsed.data.artist !== undefined ? { artist: parsed.data.artist } : {}),
          ...(parsed.data.category !== undefined ? { category: parsed.data.category } : {}),
          ...(parsed.data.bpm !== undefined ? { bpm: parsed.data.bpm } : {}),
        },
      });
      return res.json({ success: true, track: updated });
    }),
  );

  app.delete(
    '/api/audio-tracks/:id',
    requireAuth,
    requireRoles('gym_admin', 'super_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const track = await prisma.gymAudioTrack.findUnique({ where: { id: req.params.id } });
      if (!track) return sendError(res, 404, 'Pista no encontrada.');
      if (req.currentUser!.role !== 'super_admin' && track.tenantId !== req.currentUser!.tenantId) {
        return sendError(res, 403, 'Sin permiso sobre esta pista.');
      }

      if (track.storagePath) {
        await deleteFromSupabaseStorage(track.storagePath);
      }
      await prisma.gymAudioTrack.delete({ where: { id: track.id } });
      return res.json({ success: true, message: 'Pista eliminada y espacio liberado.' });
    }),
  );


  // --- 24/7 Rule-Based & Tenant-Aware Gym Assistant (Option A - Zero API Cost) ---
  app.post(
    '/api/assistant/ask',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        question: z.string().trim().min(1, 'Escribe tu consulta.').max(600),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 400, parsed.error.issues[0]?.message || 'Consulta inválida.');
      }

      const reply = await generateGymAssistantReply({
        userId: req.currentUser!.id,
        tenantId: req.currentUser!.tenantId,
        role: req.currentUser!.role,
        question: parsed.data.question,
      });

      return res.json({ success: true, ...reply });
    }),
  );

  app.get(
    '/api/assistant/suggestions',
    requireAuth,
    asyncHandler(async (req: AuthedRequest, res) => {
      const suggestions = await getAssistantQuickSuggestions(req.currentUser!.tenantId);
      return res.json({ suggestions });
    }),
  );

  app.get(
    '/api/assistant/knowledge',
    requireAuth,
    requireRoles('gym_admin', 'super_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const targetTenantId =
        req.currentUser!.role === 'super_admin' && typeof req.query.tenantId === 'string'
          ? req.query.tenantId
          : req.currentUser!.tenantId;

      if (!targetTenantId) {
        return res.json({ items: [] });
      }

      const items = await prisma.gymAssistantKnowledge.findMany({
        where: { tenantId: targetTenantId },
        orderBy: [{ active: 'desc' }, { createdAt: 'desc' }],
      });

      return res.json({ items });
    }),
  );

  app.post(
    '/api/assistant/knowledge',
    uploadJsonParser,
    requireAuth,
    requireRoles('gym_admin', 'super_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const schema = z.object({
        category: z.string().trim().min(2).max(40).default('Horarios'),
        title: z.string().trim().min(2, 'El título es obligatorio.').max(80),
        keywords: z.string().trim().min(2, 'Agrega al menos una palabra clave.').max(300),
        answer: z.string().trim().min(3, 'Escribe la respuesta del asistente.').max(2000),
        imageDataUrl: z.string().optional(),
        imageUrl: z.string().trim().url().optional().or(z.literal('')),
        validUntil: z.string().optional().nullable(),
        tenantId: z.string().uuid().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos inválidos.');
      }

      const targetTenantId =
        req.currentUser!.role === 'super_admin' && parsed.data.tenantId
          ? parsed.data.tenantId
          : req.currentUser!.tenantId;

      if (!targetTenantId) {
        return sendError(res, 400, 'No se pudo determinar el gimnasio destino.');
      }

      let finalImageUrl: string | null = parsed.data.imageUrl ? parsed.data.imageUrl : null;
      let storagePath: string | null = null;

      if (parsed.data.imageDataUrl) {
        const match = parsed.data.imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (!match) {
          return sendError(res, 400, 'Formato de imagen inválido. Usa PNG, JPG, WEBP o GIF.');
        }
        const buffer = Buffer.from(match[2], 'base64');
        if (buffer.length > 3 * 1024 * 1024) {
          return sendError(res, 400, 'La imagen supera el límite máximo de 3 MB.');
        }
        const sig = validateImageMagicBytes(buffer);
        if (!sig) {
          return sendError(res, 400, 'Archivo no reconocido como imagen válida (PNG, JPG, WEBP o GIF).');
        }
        finalImageUrl = await uploadToSupabaseStorage({
          buffer,
          contentType: sig.contentType,
          folder: `assistant-kb/${targetTenantId}`,
          extension: sig.extension,
        });
        const marker = '/titan-media/';
        const idx = finalImageUrl.indexOf(marker);
        if (idx >= 0) {
          storagePath = finalImageUrl.slice(idx + marker.length);
        }
      }

      const keywordsList = parsed.data.keywords
        .split(',')
        .map((k) => k.trim())
        .filter((k) => k.length >= 2);

      const validUntilDate =
        parsed.data.validUntil && parsed.data.validUntil.trim()
          ? new Date(`${parsed.data.validUntil.trim()}T23:59:59.999-05:00`)
          : null;

      const created = await prisma.gymAssistantKnowledge.create({
        data: {
          tenantId: targetTenantId,
          category: parsed.data.category,
          title: parsed.data.title,
          keywords: keywordsList.length > 0 ? keywordsList : [parsed.data.title.toLowerCase()],
          answer: parsed.data.answer,
          imageUrl: finalImageUrl,
          storagePath,
          active: true,
          validUntil: validUntilDate && !Number.isNaN(validUntilDate.getTime()) ? validUntilDate : null,
        },
      });

      return res.status(201).json({ success: true, item: created });
    }),
  );

  app.patch(
    '/api/assistant/knowledge/:id',
    uploadJsonParser,
    requireAuth,
    requireRoles('gym_admin', 'super_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const existing = await prisma.gymAssistantKnowledge.findUnique({ where: { id: req.params.id } });
      if (!existing) return sendError(res, 404, 'Ficha no encontrada.');
      if (req.currentUser!.role !== 'super_admin' && existing.tenantId !== req.currentUser!.tenantId) {
        return sendError(res, 403, 'Sin permiso sobre esta ficha.');
      }

      const schema = z.object({
        active: z.boolean().optional(),
        category: z.string().trim().min(2).max(40).optional(),
        title: z.string().trim().min(2).max(80).optional(),
        keywords: z.string().trim().min(2).max(300).optional(),
        answer: z.string().trim().min(3).max(2000).optional(),
        imageDataUrl: z.string().optional(),
        imageUrl: z.string().trim().url().optional().or(z.literal('')),
        removeImage: z.boolean().optional(),
        validUntil: z.string().optional().nullable(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos inválidos.');
      }

      const dataToUpdate: Record<string, unknown> = {};
      if (typeof parsed.data.active === 'boolean') dataToUpdate.active = parsed.data.active;
      if (parsed.data.category) dataToUpdate.category = parsed.data.category;
      if (parsed.data.title) dataToUpdate.title = parsed.data.title;
      if (parsed.data.answer) dataToUpdate.answer = parsed.data.answer;

      if (parsed.data.keywords) {
        const keywordsList = parsed.data.keywords
          .split(',')
          .map((k) => k.trim())
          .filter((k) => k.length >= 2);
        dataToUpdate.keywords = keywordsList.length > 0 ? keywordsList : [existing.title.toLowerCase()];
      }

      if (parsed.data.validUntil !== undefined) {
        if (parsed.data.validUntil && parsed.data.validUntil.trim()) {
          const parsedDate = new Date(`${parsed.data.validUntil.trim()}T23:59:59.999-05:00`);
          dataToUpdate.validUntil = !Number.isNaN(parsedDate.getTime()) ? parsedDate : null;
        } else {
          dataToUpdate.validUntil = null;
        }
      }

      if (parsed.data.removeImage) {
        if (existing.storagePath) {
          await deleteFromSupabaseStorage(existing.storagePath);
        }
        dataToUpdate.imageUrl = null;
        dataToUpdate.storagePath = null;
      } else if (parsed.data.imageDataUrl) {
        const match = parsed.data.imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (!match) {
          return sendError(res, 400, 'Formato de imagen inválido. Usa PNG, JPG, WEBP o GIF.');
        }
        const buffer = Buffer.from(match[2], 'base64');
        if (buffer.length > 3 * 1024 * 1024) {
          return sendError(res, 400, 'La imagen supera el límite máximo de 3 MB.');
        }
        const sig = validateImageMagicBytes(buffer);
        if (!sig) {
          return sendError(res, 400, 'Archivo no reconocido como imagen válida (PNG, JPG, WEBP o GIF).');
        }
        if (existing.storagePath) {
          await deleteFromSupabaseStorage(existing.storagePath);
        }
        const newUrl = await uploadToSupabaseStorage({
          buffer,
          contentType: sig.contentType,
          folder: `assistant-kb/${existing.tenantId}`,
          extension: sig.extension,
        });
        const marker = '/titan-media/';
        const idx = newUrl.indexOf(marker);
        dataToUpdate.imageUrl = newUrl;
        dataToUpdate.storagePath = idx >= 0 ? newUrl.slice(idx + marker.length) : null;
      } else if (parsed.data.imageUrl !== undefined) {
        if (parsed.data.imageUrl && existing.storagePath) {
          await deleteFromSupabaseStorage(existing.storagePath);
          dataToUpdate.storagePath = null;
        }
        dataToUpdate.imageUrl = parsed.data.imageUrl || null;
      }

      const updated = await prisma.gymAssistantKnowledge.update({
        where: { id: existing.id },
        data: dataToUpdate,
      });

      return res.json({ success: true, item: updated });
    }),
  );

  app.delete(
    '/api/assistant/knowledge/:id',
    requireAuth,
    requireRoles('gym_admin', 'super_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const existing = await prisma.gymAssistantKnowledge.findUnique({ where: { id: req.params.id } });
      if (!existing) return sendError(res, 404, 'Ficha no encontrada.');
      if (req.currentUser!.role !== 'super_admin' && existing.tenantId !== req.currentUser!.tenantId) {
        return sendError(res, 403, 'Sin permiso sobre esta ficha.');
      }

      if (existing.storagePath) {
        await deleteFromSupabaseStorage(existing.storagePath);
      }
      await prisma.gymAssistantKnowledge.delete({ where: { id: existing.id } });
      return res.json({ success: true });
    }),
  );

  // Unknown /api routes always return clean JSON 404
  app.use('/api', (_req, res) => {
    return sendError(res, 404, 'Endpoint no encontrado.');
  });

  // Global Express Error Handler (never leaks internal Prisma/SQL traces to clients)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const prismaCode =
      err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
    console.error('[TITAN API Error]', prismaCode || '', err instanceof Error ? err.message : err);

    if (err && typeof err === 'object' && 'type' in err && (err as { type?: unknown }).type === 'entity.too.large') {
      return sendError(res, 413, 'El archivo adjunto es demasiado pesado. Reduce su tamaño a menos de 3 MB.');
    }
    if (prismaCode === 'P2002') {
      return sendError(res, 409, 'Ya existe un registro con los mismos datos únicos.');
    }
    if (prismaCode === 'P2025') {
      return sendError(res, 404, 'El registro solicitado no existe.');
    }
    if (prismaCode === 'P1000' || prismaCode === '28P01' || prismaCode === 'P1010') {
      return sendError(
        res,
        503,
        'Credenciales de base de datos inválidas en DATABASE_URL. Verifica la contraseña de PostgreSQL en Supabase.',
      );
    }
    if (prismaCode === 'P1001' || prismaCode === 'P1002' || prismaCode === 'P2024') {
      return sendError(res, 503, 'Servicio de base de datos temporalmente no disponible. Intenta nuevamente.');
    }
    return sendError(res, 500, 'Error interno del servidor.');
  });

  // Mount Vite in dev or serve dist/ in production (supports both tsx server.ts and node dist/server.js)
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.get('/@vite/client', (req, res, next) => {
      delete req.headers['accept-encoding'];
      delete req.headers['if-none-match'];
      delete req.headers['if-modified-since'];
      const chunks: Buffer[] = [];
      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res);

      res.write = ((chunk: unknown, encoding?: unknown, cb?: unknown) => {
        if (chunk) {
          chunks.push(
            Buffer.isBuffer(chunk)
              ? chunk
              : Buffer.from(String(chunk), (typeof encoding === 'string' ? encoding : 'utf8') as BufferEncoding),
          );
        }
        if (typeof encoding === 'function') (encoding as () => void)();
        else if (typeof cb === 'function') (cb as () => void)();
        return true;
      }) as typeof res.write;

      res.end = ((chunk?: unknown, encoding?: unknown, cb?: unknown) => {
        if (chunk && typeof chunk !== 'function') {
          chunks.push(
            Buffer.isBuffer(chunk)
              ? chunk
              : Buffer.from(String(chunk), (typeof encoding === 'string' ? encoding : 'utf8') as BufferEncoding),
          );
        }
        res.write = origWrite;
        res.end = origEnd;
        const callback = typeof chunk === 'function' ? chunk : typeof encoding === 'function' ? encoding : cb;
        if (res.statusCode === 304 || chunks.length === 0) {
          return origEnd(callback as (() => void) | undefined);
        }
        const raw = Buffer.concat(chunks).toString('utf8');
        const patched = raw
          .replace(/transport\.connect\(createHMRHandler\(handleMessage\)\);?/g, '/* HMR disabled */')
          .replace(/setupForwardConsoleHandler\(transport,\s*forwardConsole\);?/g, '/* forwardConsole disabled */')
          .replace(/else throw new SendBeforeConnectError\([^)]*\);?/g, 'else return;');
        const out = Buffer.from(patched, 'utf8');
        res.removeHeader('Content-Length');
        res.setHeader('Content-Length', String(out.length));
        return origEnd(out, callback as (() => void) | undefined);
      }) as typeof res.end;

      return vite.middlewares(req, res, next);
    });
    app.use(vite.middlewares);
  } else {
    const distPath = fs.existsSync(path.join(__dirname, 'index.html'))
      ? __dirname
      : path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders(res, filePath) {
          if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      }),
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`TITAN GYM OS running on http://0.0.0.0:${PORT}`);
  });

  // Graceful shutdown for Render / zero-downtime redeploys
  let shuttingDown = false;
  const gracefulShutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down TITAN GYM OS gracefully...`);
    io.close();
    server.close(async () => {
      try {
        await prisma.$disconnect();
      } catch {
        // ignore disconnect errors during shutdown
      }
      try {
        await pgPool.end();
      } catch {
        // ignore pool end errors during shutdown
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => void gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => void gracefulShutdown('SIGINT'));
}

startServer();




