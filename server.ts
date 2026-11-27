import express, { NextFunction, Request, Response } from 'express';
import http from 'http';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import cookieParser from 'cookie-parser';
import { Server as SocketIOServer } from 'socket.io';
import sharp from 'sharp';
import { z } from 'zod';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const strongPasswordSchema = z
  .string()
  .min(10, 'La contraseña debe tener al menos 10 caracteres.')
  .regex(/[A-Z]/, 'La contraseña debe incluir al menos una letra mayúscula.')
  .regex(/[a-z]/, 'La contraseña debe incluir al menos una letra minúscula.')
  .regex(/[0-9]/, 'La contraseña debe incluir al menos un número.')
  .regex(/[^A-Za-z0-9]/, 'La contraseña debe incluir al menos un carácter especial (ej. !@#$%).');
import {
  appendAuditLog,
  checkLoginRateLimit,
  clearLoginFailures,
  issueAccessToken,
  issueRefreshToken,
  loadDb,
  pgPool,
  prisma,
  recordLoginFailure,
  sanitizeUser,
  saveDb,
  verifyAccessToken,
  verifyRefreshToken,
  type JwtPayload,
} from './src/server/dbStore.ts';
import { uploadToSupabaseStorage, validateImageMagicBytes } from './src/server/storage.ts';
import { sendPasswordResetEmail } from './src/server/mailer.ts';
import { hashPassword, verifyPassword, type StoredUserRecord } from './src/server/seedData.ts';
import type {
  Exercise,
  GrupoMuscular,
  Measurement,
  MembershipPlan,
  Message,
  Program,
  Role,
  SubscriptionPlan,
  Tenant,
  WorkoutLog,
} from './src/types/titan.ts';
import {
  GRUPO_MUSCULAR_VALUES,
  MUSCLE_GROUP_META,
  normalizeGrupoMuscular,
} from './src/lib/muscleGroups.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const REFRESH_COOKIE = 'titan_refresh_token';

interface AuthedRequest extends Request {
  auth?: JwtPayload;
  currentUser?: StoredUserRecord;
}

function toWinAnsiSafe(text: string): string {
  return (text || '').replace(/[^\x20-\x7E\xA0-\xFF]/g, '-');
}

function getClientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || '127.0.0.1';
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  const payload = bearer ? verifyAccessToken(bearer) : null;
  if (!payload) {
    return res.status(401).json({ error: 'Sesión expirada o no autenticada.' });
  }
  const db = loadDb();
  const user = db.users.find((u) => u.id === payload.sub && u.active);
  if (!user) {
    return res.status(401).json({ error: 'Usuario no encontrado o desactivado.' });
  }
  if (user.role !== 'super_admin') {
    const tenant = db.tenants.find((t) => t.id === user.tenantId);
    if (!tenant || tenant.status === 'suspended') {
      return res.status(403).json({ error: 'Este gimnasio se encuentra suspendido.' });
    }
  }
  req.auth = payload;
  req.currentUser = user;
  return next();
}

function requireRoles(...roles: Role[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.currentUser || !roles.includes(req.currentUser.role)) {
      return res.status(403).json({ error: 'No tienes permisos suficientes para esta operación.' });
    }
    return next();
  };
}

function computeAutoDeloadAlert(logs: WorkoutLog[], athleteId: string, tenant: Tenant | undefined): boolean {
  if (!tenant?.config.autoDeloadRpe) return false;
  const completed = logs
    .filter((l) => l.athleteId === athleteId && l.completed && typeof l.rpe === 'number')
    .sort((a, b) => b.date.localeCompare(a.date));
  if (completed.length < 3) return false;
  return completed.slice(0, 3).every((l) => (l.rpe ?? 0) >= 9);
}

function getIsoDayOfWeek(): number {
  const jsDay = new Date().getDay(); // 0 = Sun .. 6 = Sat
  return jsDay === 0 ? 7 : jsDay;
}

async function startServer() {
  loadDb();

  const isProd = process.env.NODE_ENV === 'production';
  const app = express();
  app.set('trust proxy', 1);

  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    cors: {
      origin: isProd && process.env.APP_URL ? [process.env.APP_URL] : true,
      credentials: true,
    },
  });

  // Security headers (Helmet-style OWASP hardening)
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

  // DoS payload protection: 2 MB global default; 15 MB reserved exclusively for media uploads
  const defaultJsonParser = express.json({ limit: '2mb' });
  const uploadJsonParser = express.json({ limit: '15mb' });
  const LARGE_UPLOAD_PATHS = new Set(['/api/uploads/image', '/api/exercises/bulk-item']);
  app.use((req, res, next) => {
    if (LARGE_UPLOAD_PATHS.has(req.path)) {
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

  async function storeGifAsset(params: {
    rawBuffer: Buffer;
    filename: string;
    tenantId: string;
  }): Promise<string> {
    return uploadToSupabaseStorage({
      buffer: params.rawBuffer,
      contentType: 'image/gif',
      folder: `${params.tenantId}/exercises`,
      extension: 'gif',
    });
  }

  app.post(
    '/api/uploads/image',
    uploadJsonParser,
    requireAuth,
    requireRoles('super_admin', 'gym_admin', 'trainer'),
    async (req: AuthedRequest, res) => {
      const schema = z.object({
        dataUrl: z.string().min(20),
        filename: z.string().max(180).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Archivo de imagen inválido.' });
      }

      const match = parsed.data.dataUrl.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/i);
      if (!match) {
        return res.status(400).json({ error: 'Formato no soportado. Usa PNG, JPG, WEBP o GIF.' });
      }

      const declaredExt = match[1].toLowerCase();
      const rawBuffer = Buffer.from(match[2], 'base64');
      if (rawBuffer.length > 10 * 1024 * 1024) {
        return res.status(413).json({ error: 'La imagen supera el límite permitido de 10 MB.' });
      }

      // Binary Magic Bytes verification (prevents spoofed/corrupt payloads)
      const detectedSig = validateImageMagicBytes(rawBuffer, ['png', 'jpeg', 'webp', 'gif']);
      if (!detectedSig) {
        return res.status(400).json({
          error: 'Firma binaria inválida: el archivo no corresponde a una imagen PNG, JPEG, WEBP o GIF auténtica.',
        });
      }
      const normalizedDeclared = declaredExt === 'jpg' ? 'jpeg' : declaredExt;
      if (detectedSig.format !== normalizedDeclared) {
        return res.status(400).json({
          error: `El contenido binario (${detectedSig.format.toUpperCase()}) no coincide con el formato declarado (${normalizedDeclared.toUpperCase()}).`,
        });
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
          return res.status(201).json({ url });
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
          return res.status(201).json({ url });
        } catch {
          const url = await uploadToSupabaseStorage({
            buffer: rawBuffer,
            contentType: detectedSig.contentType,
            folder,
            extension: detectedSig.extension,
          });
          return res.status(201).json({ url });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error al subir la imagen a Supabase Storage.';
        return res.status(502).json({ error: msg });
      }
    },
  );

  // --- Socket.IO Real-Time Hub ---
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

    socket.on('chat:send', (rawPayload: unknown, ack?: (res: { ok: boolean; error?: string; message?: Message }) => void) => {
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
        const db = loadDb();
        const sender = db.users.find((u) => u.id === auth.sub && u.active);
        const receiver = db.users.find((u) => u.id === parsed.data.receiverId && u.tenantId === auth.tenantId && u.active);
        if (!sender || !receiver) {
          ack?.({ ok: false, error: 'Destinatario no pertenece a tu gimnasio.' });
          return;
        }
        // HARD RULE: Athletes can NEVER chat with other athletes
        if (sender.role === 'athlete' && receiver.role === 'athlete') {
          ack?.({ ok: false, error: 'El chat entre atletas está deshabilitado por privacidad.' });
          return;
        }
        let conv = db.conversations.find(
          (c) =>
            c.tenantId === auth.tenantId &&
            c.participantIds.includes(sender.id) &&
            c.participantIds.includes(receiver.id),
        );
        if (!conv) {
          conv = {
            id: `conv-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            tenantId: auth.tenantId,
            participantIds: [sender.id, receiver.id],
            lastMessageAt: new Date().toISOString(),
            lastMessagePreview: parsed.data.body.slice(0, 120),
          };
          db.conversations.push(conv);
        }
        const msg: Message = {
          id: `msg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          tenantId: auth.tenantId,
          conversationId: conv.id,
          senderId: sender.id,
          receiverId: receiver.id,
          body: parsed.data.body.trim(),
          mediaUrl: parsed.data.mediaUrl,
          mediaKind: parsed.data.mediaKind,
          createdAt: new Date().toISOString(),
        };
        conv.lastMessageAt = msg.createdAt;
        conv.lastMessagePreview = msg.body.slice(0, 120);
        db.messages.push(msg);
        saveDb(db);

        io.to(`user:${sender.id}`).emit('chat:message', msg);
        io.to(`user:${receiver.id}`).emit('chat:message', msg);
        ack?.({ ok: true, message: msg });
      } catch {
        ack?.({ ok: false, error: 'Error enviando mensaje.' });
      }
    });
  });

  // --- Health & Public Directory ---
  app.get('/api/health', async (_req, res) => {
    try {
      if (process.env.DATABASE_URL) {
        await prisma.$queryRaw`SELECT 1`;
        return res.json({ ok: true, db: 'connected', service: 'TITAN GYM OS', timestamp: new Date().toISOString() });
      }
      return res.json({ ok: true, db: 'local', service: 'TITAN GYM OS', timestamp: new Date().toISOString() });
    } catch (err) {
      return res.status(503).json({
        ok: false,
        db: 'disconnected',
        service: 'TITAN GYM OS',
        error: err instanceof Error ? err.message : 'Database healthcheck failed',
        timestamp: new Date().toISOString(),
      });
    }
  });

  app.get('/api/public/tenants', (_req, res) => {
    const db = loadDb();
    const list = db.tenants
      .filter((t) => t.status !== 'suspended')
      .map((t) => ({
        id: t.id,
        slug: t.slug,
        brandName: t.brandName,
        shortName: t.shortName,
        logoUrl: t.logoUrl,
        palette: t.palette,
        typography: t.typography,
        plan: t.plan,
      }));
    res.json({ tenants: list });
  });

  app.get('/api/public/tenant/:slug', (req, res) => {
    const db = loadDb();
    const tenant = db.tenants.find((t) => t.slug === req.params.slug.toLowerCase());
    if (!tenant) return res.status(404).json({ error: 'Gimnasio no encontrado.' });
    return res.json({ tenant });
  });

  app.get('/api/public/plans', (_req, res) => {
    const db = loadDb();
    const plans = db.subscriptionPlans
      .filter((p) => p.active)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    return res.json({ plans });
  });

  // --- Authentication & Onboarding ---
  app.post('/api/auth/login', (req, res) => {
    const schema = z.object({
      email: z.string().email(),
      password: z.string().min(1),
      tenantSlug: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Ingresa un correo y contraseña válidos.' });
    }

    const email = parsed.data.email.trim().toLowerCase();
    const rateKey = `${getClientIp(req)}:${email}`;
    const rate = checkLoginRateLimit(rateKey);
    if (!rate.allowed) {
      return res.status(429).json({
        error: `Demasiados intentos fallidos. Cuenta bloqueada temporalmente por ${rate.retryAfterSec}s.`,
        retryAfterSec: rate.retryAfterSec,
      });
    }

    const db = loadDb();
    const user = db.users.find((u) => u.email.toLowerCase() === email);
    if (!user || !verifyPassword(parsed.data.password, user.salt, user.passwordHash)) {
      const failState = recordLoginFailure(rateKey);
      appendAuditLog(db, {
        tenantId: user?.tenantId || 'platform',
        userId: user?.id || 'anonymous',
        userEmail: email,
        action: failState.locked ? 'LOGIN_LOCKED_OUT' : 'LOGIN_FAILED',
        entity: 'Auth',
        entityId: email,
        ip: getClientIp(req),
      });
      saveDb(db);
      if (failState.locked) {
        return res.status(429).json({
          error: `Cuenta bloqueada tras 5 intentos fallidos. Espera ${failState.retryAfterSec}s.`,
          retryAfterSec: failState.retryAfterSec,
        });
      }
      return res.status(401).json({
        error: `Credenciales inválidas. Te quedan ${failState.remaining} intentos antes del bloqueo.`,
        remainingAttempts: failState.remaining,
      });
    }

    if (!user.active) {
      return res.status(403).json({ error: 'Tu usuario está desactivado. Contacta al administrador del gym.' });
    }

    if (parsed.data.tenantSlug && user.role !== 'super_admin') {
      const requestedTenant = db.tenants.find((t) => t.slug === parsed.data.tenantSlug?.toLowerCase());
      if (requestedTenant && requestedTenant.id !== user.tenantId) {
        return res.status(403).json({ error: 'Esta cuenta no pertenece al gimnasio seleccionado.' });
      }
    }

    const tenant = db.tenants.find((t) => t.id === user.tenantId) || db.tenants[0];
    if (user.role !== 'super_admin' && tenant?.status === 'suspended') {
      return res.status(403).json({ error: 'El gimnasio está suspendido actualmente.' });
    }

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

    appendAuditLog(db, {
      tenantId: user.tenantId,
      userId: user.id,
      userEmail: user.email,
      action: 'LOGIN_SUCCESS',
      entity: 'Auth',
      entityId: user.id,
      ip: getClientIp(req),
    });
    saveDb(db);

    return res.json({
      accessToken,
      user: sanitizeUser(user),
      tenant: user.role === 'super_admin' ? null : tenant,
    });
  });

  app.post('/api/auth/refresh', (req, res) => {
    const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    if (!token) return res.status(401).json({ error: 'Sin refresh token.' });
    const payload = verifyRefreshToken(token);
    if (!payload) return res.status(401).json({ error: 'Refresh token inválido o expirado.' });

    const db = loadDb();
    if (db.revokedRefreshTokens.includes(payload.jti)) {
      return res.status(401).json({ error: 'Sesión revocada.' });
    }
    const user = db.users.find((u) => u.id === payload.sub && u.active);
    if (!user) return res.status(401).json({ error: 'Usuario no válido.' });
    const accessToken = issueAccessToken(user);
    const tenant = db.tenants.find((t) => t.id === user.tenantId) || null;
    return res.json({ accessToken, user: sanitizeUser(user), tenant: user.role === 'super_admin' ? null : tenant });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    if (token) {
      const payload = verifyRefreshToken(token);
      if (payload) {
        const db = loadDb();
        db.revokedRefreshTokens.push(payload.jti);
        if (db.revokedRefreshTokens.length > 500) db.revokedRefreshTokens.shift();
        saveDb(db);
      }
    }
    res.clearCookie(REFRESH_COOKIE, { path: '/' });
    return res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = req.currentUser!;
    const tenant = user.role === 'super_admin' ? null : db.tenants.find((t) => t.id === user.tenantId) || null;
    return res.json({
      user: sanitizeUser(user),
      tenant,
      impersonatedBy: req.auth?.impersonatedBy || null,
    });
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    const schema = z.object({ email: z.string().email() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Correo inválido.' });

    const db = loadDb();
    const user = db.users.find((u) => u.email.toLowerCase() === parsed.data.email.toLowerCase());
    if (!user) {
      return res.json({ message: 'Si el correo existe, enviamos un enlace de recuperación de un solo uso.' });
    }
    const rawToken = crypto.randomBytes(16).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    db.passwordResetTokens.push({
      tokenHash,
      userId: user.id,
      expiresAt: Date.now() + 15 * 60 * 1000,
      used: false,
    });
    saveDb(db);

    const tenant = db.tenants.find((t) => t.id === user.tenantId);
    const configuredBase = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
    const fallbackOrigin = `${req.protocol}://${req.get('host') || `localhost:${PORT}`}`;
    const baseUrl = configuredBase || fallbackOrigin;
    const resetUrl = `${baseUrl}/login?resetToken=${encodeURIComponent(rawToken)}`;

    try {
      await sendPasswordResetEmail({
        to: user.email,
        userName: user.name,
        brandName: tenant?.brandName || 'TITAN GYM OS',
        resetUrl,
        expiresMinutes: 15,
      });
    } catch (mailErr) {
      console.error('[MAILER] Password reset email failed:', mailErr instanceof Error ? mailErr.message : mailErr);
    }

    return res.json({
      message: 'Si el correo existe, enviamos un enlace de recuperación de un solo uso (expira en 15 minutos).',
      ...(isProd ? {} : { demoResetToken: rawToken }),
    });
  });

  app.post('/api/auth/reset-password', (req, res) => {
    const schema = z.object({
      token: z.string().min(10),
      newPassword: strongPasswordSchema,
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos.' });
    }
    const db = loadDb();
    const tokenHash = crypto.createHash('sha256').update(parsed.data.token).digest('hex');
    const rec = db.passwordResetTokens.find((t) => t.tokenHash === tokenHash && !t.used && t.expiresAt > Date.now());
    if (!rec) {
      return res.status(400).json({ error: 'Token inválido, ya usado o expirado.' });
    }
    const user = db.users.find((u) => u.id === rec.userId);
    if (!user) return res.status(404).json({ error: 'Usuario no encontrado.' });

    const salt = crypto.randomBytes(16).toString('hex');
    user.salt = salt;
    user.passwordHash = hashPassword(parsed.data.newPassword, salt);
    rec.used = true;
    appendAuditLog(db, {
      tenantId: user.tenantId,
      userId: user.id,
      userEmail: user.email,
      action: 'PASSWORD_RESET_COMPLETED',
      entity: 'Auth',
      entityId: user.id,
      ip: getClientIp(req),
    });
    saveDb(db);
    return res.json({ ok: true, message: 'Contraseña actualizada correctamente.' });
  });

  // Self-service multi-tenant gym onboarding wizard (14-day trial)
  app.post('/api/auth/onboarding', (req, res) => {
    const schema = z.object({
      brandName: z.string().trim().min(2, 'El nombre del gimnasio debe tener al menos 2 caracteres.').max(120),
      shortName: z.string().trim().max(20).optional(),
      slug: z
        .string()
        .trim()
        .min(2, 'El identificador URL (slug) debe tener al menos 2 caracteres.')
        .max(48)
        .regex(/^[a-z0-9-]+$/, 'El identificador (slug) solo permite letras minúsculas, números y guiones.'),
      logoUrl: z.string().max(500).optional(),
      primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color primario inválido.'),
      accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color acento inválido.'),
      typography: z.enum(['Barlow Condensed', 'Oswald', 'Outfit', 'Plus Jakarta Sans']),
      adminName: z.string().trim().min(2, 'El nombre del administrador debe tener al menos 2 caracteres.').max(100),
      adminEmail: z.string().trim().email('Ingresa un correo electrónico válido.'),
      adminPassword: strongPasswordSchema,
      plan: z.string().trim().min(2).max(40).default('pro'),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos de registro inválidos.' });
    }

    const db = loadDb();
    const slug = parsed.data.slug.toLowerCase();
    const email = parsed.data.adminEmail.toLowerCase();
    if (db.tenants.some((t) => t.slug === slug)) {
      return res.status(409).json({ error: 'Ese identificador (slug) de gimnasio ya está en uso.' });
    }
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      return res.status(409).json({ error: 'Ese correo electrónico ya está registrado.' });
    }

    const selectedSubPlan = db.subscriptionPlans.find((p) => p.code === parsed.data.plan && p.active)
      || db.subscriptionPlans.find((p) => p.code === 'pro')
      || db.subscriptionPlans[0];

    const resolvedShortName =
      parsed.data.shortName && parsed.data.shortName.length >= 2
        ? parsed.data.shortName.toUpperCase()
        : parsed.data.brandName.slice(0, 14).toUpperCase();

    const tenantId = `tenant-${slug}-${crypto.randomBytes(2).toString('hex')}`;
    const newTenant: Tenant = {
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
      },
      typography: parsed.data.typography,
      phone: '+57 300 000 0000',
      contactEmail: email,
      address: 'Sede Principal',
      timezone: 'America/Bogota',
      currency: 'USD',
      language: 'es',
      plan: selectedSubPlan?.code || parsed.data.plan,
      status: 'trial',
      trialEndsAt: new Date(Date.now() + 14 * 86400000).toISOString(),
      createdAt: new Date().toISOString(),
      config: {
        leaderboardOptIn: true,
        autoDeloadRpe: true,
        allowGoogleAuth: true,
        maxAthletes: selectedSubPlan?.maxAthletes || 200,
        complianceRegion: 'GDPR',
      },
    };

    const salt = crypto.randomBytes(16).toString('hex');
    const adminUser: StoredUserRecord = {
      id: `usr-${Date.now()}`,
      tenantId,
      email,
      role: 'gym_admin',
      name: parsed.data.adminName.trim(),
      avatarUrl: '/src/assets/images/avatar_coach_titan_1795133653182.jpg',
      active: true,
      createdAt: new Date().toISOString(),
      salt,
      passwordHash: hashPassword(parsed.data.adminPassword, salt),
    };

    db.tenants.push(newTenant);
    db.users.push(adminUser);
    appendAuditLog(db, {
      tenantId,
      userId: adminUser.id,
      userEmail: email,
      action: 'TENANT_ONBOARDED_TRIAL',
      entity: 'Tenant',
      entityId: tenantId,
      ip: getClientIp(req),
    });
    saveDb(db);

    const accessToken = issueAccessToken(adminUser);
    const refreshToken = issueRefreshToken(adminUser);
    res.cookie(REFRESH_COOKIE, refreshToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.status(201).json({
      accessToken,
      user: sanitizeUser(adminUser),
      tenant: newTenant,
    });
  });

  // --- Tenant Branding & Settings ---
  app.patch('/api/tenant/branding', requireAuth, requireRoles('gym_admin'), (req: AuthedRequest, res) => {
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
        })
        .optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Configuración inválida.' });
    }

    const db = loadDb();
    const tenant = db.tenants.find((t) => t.id === req.auth!.tenantId);
    if (!tenant) return res.status(404).json({ error: 'Tenant no encontrado.' });

    Object.assign(tenant, {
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
      ...(parsed.data.palette ? { palette: parsed.data.palette } : {}),
      ...(parsed.data.config ? { config: parsed.data.config } : {}),
    });

    appendAuditLog(db, {
      tenantId: tenant.id,
      userId: req.currentUser!.id,
      userEmail: req.currentUser!.email,
      action: 'TENANT_BRANDING_UPDATED',
      entity: 'Tenant',
      entityId: tenant.id,
      ip: getClientIp(req),
    });
    saveDb(db);
    io.to(`tenant:${tenant.id}`).emit('tenant:updated', tenant);
    return res.json({ tenant });
  });

  // --- Super Admin (Aggregate Metrics + Platform Plans Maintenance) ---
  app.get('/api/super-admin/metrics', requireAuth, requireRoles('super_admin'), (_req, res) => {
    const db = loadDb();
    const planPrices: Record<string, number> = {};
    db.subscriptionPlans.forEach((p) => {
      planPrices[p.code] = p.billingCycle === 'annual' ? Math.round(p.priceUsd / 12) : p.priceUsd;
    });
    const tenants = db.tenants.map((t) => {
      const tUsers = db.users.filter((u) => u.tenantId === t.id);
      return {
        id: t.id,
        slug: t.slug,
        brandName: t.brandName,
        customDomain: t.customDomain || '',
        maxAthletes: t.config.maxAthletes,
        plan: t.plan,
        status: t.status,
        athletesCount: tUsers.filter((u) => u.role === 'athlete').length,
        trainersCount: tUsers.filter((u) => u.role === 'trainer').length,
        createdAt: t.createdAt,
        trialEndsAt: t.trialEndsAt,
      };
    });
    const estimatedMrrUsd = tenants.reduce((acc, t) => (t.status === 'active' ? acc + (planPrices[t.plan] || 0) : acc), 0);
    return res.json({
      totalTenants: tenants.length,
      activeTenants: tenants.filter((t) => t.status === 'active').length,
      trialTenants: tenants.filter((t) => t.status === 'trial').length,
      totalAthletesCount: tenants.reduce((s, t) => s + t.athletesCount, 0),
      totalTrainersCount: tenants.reduce((s, t) => s + t.trainersCount, 0),
      estimatedMrrUsd,
      planDistribution: db.subscriptionPlans.map((p) => ({
        plan: p.code,
        count: tenants.filter((t) => t.plan === p.code).length,
      })),
      tenants,
    });
  });

  app.patch('/api/super-admin/tenants/:id', requireAuth, requireRoles('super_admin'), (req: AuthedRequest, res) => {
    const schema = z.object({
      status: z.enum(['trial', 'active', 'suspended']).optional(),
      plan: z.string().min(2).max(40).optional(),
      brandName: z.string().trim().min(2).max(120).optional(),
      customDomain: z.string().max(120).optional(),
      maxAthletes: z.number().int().min(10).max(10000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos.' });

    const db = loadDb();
    const tenant = db.tenants.find((t) => t.id === req.params.id);
    if (!tenant) return res.status(404).json({ error: 'Gimnasio no encontrado.' });
    if (parsed.data.status) tenant.status = parsed.data.status;
    if (parsed.data.plan) {
      const subPlan = db.subscriptionPlans.find((p) => p.code === parsed.data.plan);
      tenant.plan = parsed.data.plan;
      if (subPlan && parsed.data.maxAthletes === undefined) {
        tenant.config.maxAthletes = subPlan.maxAthletes;
      }
    }
    if (parsed.data.brandName) tenant.brandName = parsed.data.brandName;
    if (parsed.data.customDomain !== undefined) tenant.customDomain = parsed.data.customDomain;
    if (parsed.data.maxAthletes !== undefined) tenant.config.maxAthletes = parsed.data.maxAthletes;

    appendAuditLog(db, {
      tenantId: tenant.id,
      userId: req.currentUser!.id,
      userEmail: req.currentUser!.email,
      action: 'SUPER_ADMIN_TENANT_UPDATED',
      entity: 'Tenant',
      entityId: tenant.id,
      metadata: parsed.data,
      ip: getClientIp(req),
    });
    saveDb(db);
    return res.json({ tenant });
  });

  app.delete('/api/super-admin/tenants/:id', requireAuth, requireRoles('super_admin'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const idx = db.tenants.findIndex((t) => t.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Gimnasio no encontrado.' });
    const removed = db.tenants[idx];
    db.tenants.splice(idx, 1);
    db.users = db.users.filter((u) => u.tenantId !== removed.id);
    db.programs = db.programs.filter((p) => p.tenantId !== removed.id);
    db.membershipPlans = db.membershipPlans.filter((m) => m.tenantId !== removed.id);
    saveDb(db);
    return res.json({ ok: true });
  });

  // --- Super Admin Subscription Plans Maintenance ---
  app.get('/api/super-admin/plans', requireAuth, requireRoles('super_admin'), (_req, res) => {
    const db = loadDb();
    const plans = [...db.subscriptionPlans].sort((a, b) => a.sortOrder - b.sortOrder);
    return res.json({ plans });
  });

  app.post('/api/super-admin/plans', requireAuth, requireRoles('super_admin'), (req: AuthedRequest, res) => {
    const schema = z.object({
      code: z.string().trim().min(2).max(40).regex(/^[a-z0-9-]+$/, 'El código solo acepta minúsculas, números y guiones.'),
      name: z.string().trim().min(2).max(80),
      audience: z.string().trim().min(2).max(160),
      priceUsd: z.number().min(0).max(50000),
      billingCycle: z.enum(['monthly', 'annual']).default('monthly'),
      maxAthletes: z.number().int().min(10).max(10000).default(200),
      features: z.array(z.string().trim().min(1)).min(1),
      highlight: z.boolean().default(false),
      active: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos de plan inválidos.' });

    const db = loadDb();
    if (db.subscriptionPlans.some((p) => p.code.toLowerCase() === parsed.data.code.toLowerCase())) {
      return res.status(409).json({ error: 'Ya existe un plan con ese código.' });
    }
    const created: SubscriptionPlan = {
      id: `splan-${Date.now()}`,
      code: parsed.data.code.toLowerCase(),
      name: parsed.data.name,
      audience: parsed.data.audience,
      priceUsd: parsed.data.priceUsd,
      billingCycle: parsed.data.billingCycle,
      maxAthletes: parsed.data.maxAthletes,
      features: parsed.data.features,
      highlight: parsed.data.highlight,
      active: parsed.data.active,
      sortOrder: db.subscriptionPlans.length + 1,
      updatedAt: new Date().toISOString(),
    };
    db.subscriptionPlans.push(created);
    saveDb(db);
    return res.status(201).json({ plan: created });
  });

  app.patch('/api/super-admin/plans/:id', requireAuth, requireRoles('super_admin'), (req: AuthedRequest, res) => {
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
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos.' });

    const db = loadDb();
    const plan = db.subscriptionPlans.find((p) => p.id === req.params.id);
    if (!plan) return res.status(404).json({ error: 'Plan no encontrado.' });
    Object.assign(plan, parsed.data, { updatedAt: new Date().toISOString() });
    saveDb(db);
    return res.json({ plan });
  });

  app.delete('/api/super-admin/plans/:id', requireAuth, requireRoles('super_admin'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const idx = db.subscriptionPlans.findIndex((p) => p.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Plan no encontrado.' });
    const plan = db.subscriptionPlans[idx];
    if (db.tenants.some((t) => t.plan === plan.code)) {
      return res.status(409).json({ error: 'Hay gimnasios activos usando este plan. Cambia su plan o desactívalo primero.' });
    }
    db.subscriptionPlans.splice(idx, 1);
    saveDb(db);
    return res.json({ ok: true });
  });

  // --- Gym Membership Plans Maintenance (Gym Admin / Staff) ---
  app.get('/api/membership-plans', requireAuth, requireRoles('gym_admin', 'staff', 'trainer'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const plans = db.membershipPlans.filter((p) => p.tenantId === req.auth!.tenantId);
    return res.json({ plans });
  });

  app.post('/api/membership-plans', requireAuth, requireRoles('gym_admin'), (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2, 'El nombre del plan debe tener mínimo 2 caracteres.').max(100),
      description: z.string().trim().max(300).default(''),
      price: z.number().min(0, 'El precio no puede ser negativo.').max(1000000),
      currency: z.enum(['USD', 'EUR', 'COP', 'MXN']).default('USD'),
      billingCycle: z.enum(['mensual', 'trimestral', 'anual', 'paquete']).default('mensual'),
      sessionsPerWeek: z.number().int().min(1).max(14).default(4),
      benefits: z.array(z.string().trim().min(1)).default([]),
      active: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos de plan inválidos.' });

    const db = loadDb();
    const now = new Date().toISOString();
    const created: MembershipPlan = {
      id: `mplan-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      tenantId: req.auth!.tenantId,
      name: parsed.data.name,
      description: parsed.data.description,
      price: parsed.data.price,
      currency: parsed.data.currency,
      billingCycle: parsed.data.billingCycle,
      sessionsPerWeek: parsed.data.sessionsPerWeek,
      benefits: parsed.data.benefits,
      active: parsed.data.active,
      createdAt: now,
      updatedAt: now,
    };
    db.membershipPlans.push(created);
    appendAuditLog(db, {
      tenantId: req.auth!.tenantId,
      userId: req.currentUser!.id,
      userEmail: req.currentUser!.email,
      action: 'MEMBERSHIP_PLAN_CREATED',
      entity: 'MembershipPlan',
      entityId: created.id,
      metadata: { name: created.name, price: created.price },
      ip: getClientIp(req),
    });
    saveDb(db);
    return res.status(201).json({ plan: created });
  });

  app.patch('/api/membership-plans/:id', requireAuth, requireRoles('gym_admin'), (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(100).optional(),
      description: z.string().trim().max(300).optional(),
      price: z.number().min(0).max(1000000).optional(),
      currency: z.enum(['USD', 'EUR', 'COP', 'MXN']).optional(),
      billingCycle: z.enum(['mensual', 'trimestral', 'anual', 'paquete']).optional(),
      sessionsPerWeek: z.number().int().min(1).max(14).optional(),
      benefits: z.array(z.string().trim().min(1)).optional(),
      active: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos.' });

    const db = loadDb();
    const plan = db.membershipPlans.find((p) => p.id === req.params.id && p.tenantId === req.auth!.tenantId);
    if (!plan) return res.status(404).json({ error: 'Plan no encontrado.' });
    Object.assign(plan, parsed.data, { updatedAt: new Date().toISOString() });
    appendAuditLog(db, {
      tenantId: req.auth!.tenantId,
      userId: req.currentUser!.id,
      userEmail: req.currentUser!.email,
      action: 'MEMBERSHIP_PLAN_UPDATED',
      entity: 'MembershipPlan',
      entityId: plan.id,
      ip: getClientIp(req),
    });
    saveDb(db);
    return res.json({ plan });
  });

  app.delete('/api/membership-plans/:id', requireAuth, requireRoles('gym_admin'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const idx = db.membershipPlans.findIndex((p) => p.id === req.params.id && p.tenantId === req.auth!.tenantId);
    if (idx === -1) return res.status(404).json({ error: 'Plan no encontrado.' });
    const removed = db.membershipPlans[idx];
    db.membershipPlans.splice(idx, 1);
    db.users.forEach((u) => {
      if (u.tenantId === req.auth!.tenantId && u.athleteProfile?.membershipPlanId === removed.id) {
        u.athleteProfile.membershipPlanId = undefined;
      }
    });
    appendAuditLog(db, {
      tenantId: req.auth!.tenantId,
      userId: req.currentUser!.id,
      userEmail: req.currentUser!.email,
      action: 'MEMBERSHIP_PLAN_DELETED',
      entity: 'MembershipPlan',
      entityId: removed.id,
      ip: getClientIp(req),
    });
    saveDb(db);
    return res.json({ ok: true });
  });

  // --- Users & Athletes Management (Row-Level Tenant + Role Isolation) ---
  app.get('/api/users', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const me = req.currentUser!;
    if (me.role === 'super_admin') {
      return res.status(403).json({ error: 'Super Admin no puede acceder a datos personales de atletas.' });
    }
    const tenantUsers = db.users.filter((u) => u.tenantId === me.tenantId);

    if (me.role === 'athlete') {
      // Athlete ONLY sees themselves + their assigned trainer basic card (never other athletes' private info!)
      const visible = tenantUsers.filter((u) => u.id === me.id || u.id === me.assignedTrainerId);
      return res.json({ users: visible.map(sanitizeUser) });
    }
    if (me.role === 'trainer') {
      // Trainer ONLY sees assigned athletes + themselves
      const visible = tenantUsers.filter(
        (u) => u.id === me.id || (u.role === 'athlete' && u.assignedTrainerId === me.id),
      );
      return res.json({ users: visible.map(sanitizeUser) });
    }
    if (me.role === 'staff') {
      // Staff/Reception sees athletes and trainers to register & manage payments, WITHOUT private coach notes
      const sanitized = tenantUsers
        .filter((u) => u.role === 'athlete' || u.role === 'trainer' || u.id === me.id)
        .map((u) => {
          const s = sanitizeUser(u);
          if (s.athleteProfile) {
            s.athleteProfile = { ...s.athleteProfile, privateCoachNotes: '' };
          }
          return s;
        });
      return res.json({ users: sanitized });
    }
    // gym_admin sees all users in their tenant
    return res.json({ users: tenantUsers.map(sanitizeUser) });
  });

  app.post('/api/users', requireAuth, requireRoles('gym_admin', 'staff'), (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().min(2).max(100),
      email: z.string().email(),
      password: strongPasswordSchema,
      role: z.enum(['athlete', 'trainer', 'staff']),
      assignedTrainerId: z.string().optional(),
      membershipPlanId: z.string().optional(),
      assignedProgramId: z.string().optional(),
      goal: z.string().max(200).optional(),
      weightKg: z.number().min(30).max(300).optional(),
      age: z.number().int().min(12).max(100).optional(),
      level: z.enum(['beginner', 'intermediate', 'elite']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos.' });

    if (req.currentUser!.role === 'staff' && parsed.data.role !== 'athlete') {
      return res.status(403).json({ error: 'Recepción solo puede registrar atletas.' });
    }

    const db = loadDb();
    const email = parsed.data.email.toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      return res.status(409).json({ error: 'Ya existe un usuario con ese correo.' });
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const newUser: StoredUserRecord = {
      id: `usr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      tenantId: req.auth!.tenantId,
      email,
      role: parsed.data.role,
      name: parsed.data.name.trim(),
      avatarUrl:
        parsed.data.role === 'trainer'
          ? '/src/assets/images/avatar_coach_titan_1795133653182.jpg'
          : '/src/assets/images/exercise_barbell_squat_1795133652464.jpg',
      active: true,
      assignedTrainerId: parsed.data.assignedTrainerId,
      athleteProfile:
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
              lastActiveAt: new Date().toISOString(),
            }
          : undefined,
      trainerProfile:
        parsed.data.role === 'trainer'
          ? { specialty: 'Entrenamiento Funcional & Fuerza', bio: 'Coach certificado', certifications: ['NSCA'] }
          : undefined,
      createdAt: new Date().toISOString(),
      salt,
      passwordHash: hashPassword(parsed.data.password, salt),
    };

    db.users.push(newUser);
    if (
      newUser.role === 'athlete' &&
      req.currentUser!.role === 'gym_admin' &&
      parsed.data.assignedProgramId
    ) {
      const targetProgram = db.programs.find(
        (p) => p.id === parsed.data.assignedProgramId && p.tenantId === req.auth!.tenantId,
      );
      if (targetProgram && !targetProgram.assignedAthleteIds.includes(newUser.id)) {
        targetProgram.assignedAthleteIds.push(newUser.id);
        targetProgram.updatedAt = new Date().toISOString();
      }
    }
    appendAuditLog(db, {
      tenantId: req.auth!.tenantId,
      userId: req.currentUser!.id,
      userEmail: req.currentUser!.email,
      action: 'USER_CREATED',
      entity: 'User',
      entityId: newUser.id,
      metadata: { role: newUser.role },
      ip: getClientIp(req),
    });
    saveDb(db);
    return res.status(201).json({ user: sanitizeUser(newUser) });
  });

  app.patch('/api/users/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const target = db.users.find((u) => u.id === req.params.id && u.tenantId === req.auth!.tenantId);
    if (!target) return res.status(404).json({ error: 'Usuario no encontrado en tu gimnasio.' });

    const me = req.currentUser!;
    const isSelf = me.id === target.id;
    const isAdminOrStaff = me.role === 'gym_admin' || me.role === 'staff';
    const isAssignedTrainer = me.role === 'trainer' && target.assignedTrainerId === me.id;

    if (!isSelf && !isAdminOrStaff && !isAssignedTrainer) {
      return res.status(403).json({ error: 'No autorizado para editar este perfil.' });
    }

    const body = req.body as Record<string, unknown>;
    if (isAdminOrStaff) {
      if (typeof body.name === 'string' && body.name.trim().length >= 2) target.name = body.name.trim().slice(0, 100);
      if (typeof body.email === 'string' && body.email.includes('@')) {
        const nextEmail = body.email.trim().toLowerCase();
        if (nextEmail !== target.email.toLowerCase() && db.users.some((u) => u.email.toLowerCase() === nextEmail)) {
          return res.status(409).json({ error: 'Ya existe otro usuario con ese correo.' });
        }
        target.email = nextEmail;
      }
      if (me.role === 'gym_admin' && typeof body.role === 'string' && ['athlete', 'trainer', 'staff'].includes(body.role) && target.id !== me.id) {
        target.role = body.role as Role;
      }
      if (typeof body.assignedTrainerId === 'string') target.assignedTrainerId = body.assignedTrainerId || undefined;
      if (typeof body.active === 'boolean' && me.role === 'gym_admin' && target.id !== me.id) target.active = body.active;
      if (target.athleteProfile) {
        if (typeof body.membershipStatus === 'string') {
          target.athleteProfile.membershipStatus = body.membershipStatus as 'active' | 'overdue' | 'paused';
        }
        if (typeof body.membershipPlanId === 'string') {
          target.athleteProfile.membershipPlanId = body.membershipPlanId || undefined;
        }
        if (typeof body.goal === 'string') target.athleteProfile.goal = body.goal.slice(0, 200);
        if (typeof body.injuries === 'string') target.athleteProfile.injuries = body.injuries.slice(0, 300);
        if (typeof body.level === 'string' && ['beginner', 'intermediate', 'elite'].includes(body.level)) {
          target.athleteProfile.level = body.level as 'beginner' | 'intermediate' | 'elite';
        }
        if (typeof body.weightKg === 'number' && body.weightKg >= 30 && body.weightKg <= 300) {
          target.athleteProfile.weightKg = body.weightKg;
        }
        if (typeof body.heightCm === 'number' && body.heightCm >= 100 && body.heightCm <= 250) {
          target.athleteProfile.heightCm = body.heightCm;
        }
        if (typeof body.age === 'number' && body.age >= 12 && body.age <= 100) {
          target.athleteProfile.age = body.age;
        }
      }
    }
    if ((isAssignedTrainer || me.role === 'gym_admin') && target.athleteProfile) {
      if (typeof body.privateCoachNotes === 'string') {
        target.athleteProfile.privateCoachNotes = body.privateCoachNotes.slice(0, 1000);
      }
      if (typeof body.goal === 'string') target.athleteProfile.goal = body.goal.slice(0, 200);
      if (typeof body.injuries === 'string') target.athleteProfile.injuries = body.injuries.slice(0, 300);
    }
    if (isSelf) {
      if (typeof body.name === 'string' && body.name.trim().length >= 2) target.name = body.name.trim().slice(0, 100);
      if (target.athleteProfile) {
        if (typeof body.leaderboardOptIn === 'boolean') target.athleteProfile.leaderboardOptIn = body.leaderboardOptIn;
        if (typeof body.consentProgressPhotos === 'boolean') target.athleteProfile.consentProgressPhotos = body.consentProgressPhotos;
        if (typeof body.goal === 'string') target.athleteProfile.goal = body.goal.slice(0, 200);
        if (typeof body.injuries === 'string') target.athleteProfile.injuries = body.injuries.slice(0, 300);
      }
    }
    saveDb(db);
    return res.json({ user: sanitizeUser(target) });
  });

  app.put('/api/users/:id/program', requireAuth, requireRoles('gym_admin', 'trainer'), (req: AuthedRequest, res) => {
    const schema = z.object({
      programId: z.string().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Identificador de programa inválido.' });
    }

    const db = loadDb();
    const me = req.currentUser!;
    const target = db.users.find((u) => u.id === req.params.id && u.tenantId === req.auth!.tenantId);
    if (!target || target.role !== 'athlete') {
      return res.status(404).json({ error: 'Atleta no encontrado en tu gimnasio.' });
    }
    if (me.role === 'trainer' && target.assignedTrainerId !== me.id) {
      return res.status(403).json({ error: 'Solo puedes asignar programas a tus atletas asignados.' });
    }

    const nextProgramId = (parsed.data.programId || '').trim();
    if (nextProgramId) {
      const targetProgram = db.programs.find((p) => p.id === nextProgramId && p.tenantId === req.auth!.tenantId);
      if (!targetProgram) {
        return res.status(404).json({ error: 'Programa no encontrado en tu gimnasio.' });
      }
    }

    const nowIso = new Date().toISOString();
    db.programs.forEach((p) => {
      if (p.tenantId !== req.auth!.tenantId) return;
      const hadAthlete = p.assignedAthleteIds.includes(target.id);
      if (p.id === nextProgramId) {
        if (!hadAthlete) {
          p.assignedAthleteIds.push(target.id);
          p.updatedAt = nowIso;
        }
      } else if (hadAthlete) {
        p.assignedAthleteIds = p.assignedAthleteIds.filter((aid) => aid !== target.id);
        p.updatedAt = nowIso;
      }
    });

    appendAuditLog(db, {
      tenantId: req.auth!.tenantId,
      userId: me.id,
      userEmail: me.email,
      action: 'ATHLETE_PROGRAM_ASSIGNED',
      entity: 'User',
      entityId: target.id,
      metadata: { programId: nextProgramId || null },
      ip: getClientIp(req),
    });
    saveDb(db);
    io.to(`tenant:${req.auth!.tenantId}`).emit('program:updated', { programId: nextProgramId });

    const visiblePrograms = db.programs.filter((p) => p.tenantId === req.auth!.tenantId);

    return res.json({
      ok: true,
      assignedProgramId: nextProgramId || null,
      programs: visiblePrograms,
    });
  });

  app.delete('/api/users/:id', requireAuth, requireRoles('gym_admin'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const targetIdx = db.users.findIndex((u) => u.id === req.params.id && u.tenantId === req.auth!.tenantId);
    if (targetIdx === -1) return res.status(404).json({ error: 'Usuario no encontrado en tu gimnasio.' });
    const target = db.users[targetIdx];
    if (target.id === req.currentUser!.id) {
      return res.status(400).json({ error: 'No puedes eliminar tu propia cuenta activa.' });
    }
    db.users.splice(targetIdx, 1);
    db.programs.forEach((p) => {
      if (p.tenantId === req.auth!.tenantId) {
        p.assignedAthleteIds = p.assignedAthleteIds.filter((aid) => aid !== target.id);
      }
    });
    appendAuditLog(db, {
      tenantId: req.auth!.tenantId,
      userId: req.currentUser!.id,
      userEmail: req.currentUser!.email,
      action: 'USER_DELETED',
      entity: 'User',
      entityId: target.id,
      metadata: { deletedEmail: target.email },
      ip: getClientIp(req),
    });
    saveDb(db);
    return res.json({ ok: true });
  });

  // Audited Athlete Impersonation ("Ver como atleta")
  app.post('/api/admin/impersonate/:athleteId', requireAuth, requireRoles('gym_admin'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const athlete = db.users.find(
      (u) => u.id === req.params.athleteId && u.tenantId === req.auth!.tenantId && u.role === 'athlete',
    );
    if (!athlete) return res.status(404).json({ error: 'Atleta no encontrado en este gimnasio.' });

    const accessToken = issueAccessToken(athlete, req.currentUser!.email);
    appendAuditLog(db, {
      tenantId: req.auth!.tenantId,
      userId: req.currentUser!.id,
      userEmail: req.currentUser!.email,
      action: 'AUDITED_IMPERSONATION_START',
      entity: 'User',
      entityId: athlete.id,
      metadata: { targetAthleteEmail: athlete.email },
      ip: getClientIp(req),
    });
    saveDb(db);
    const tenant = db.tenants.find((t) => t.id === athlete.tenantId) || null;
    return res.json({ accessToken, user: sanitizeUser(athlete), tenant, impersonatedBy: req.currentUser!.email });
  });

  // --- Exercise Library (with tenant-isolated overrides for global exercises) ---
  function resolveExercisesForTenant(db: ReturnType<typeof loadDb>, tenantId: string): Exercise[] {
    const overrides = db.exercises.filter((e) => e.tenantId === tenantId && e.replacesGlobalId);
    const overrideByGlobalId = new Map(overrides.map((o) => [o.replacesGlobalId!, o]));
    const globalsResolved = db.exercises
      .filter((e) => e.isGlobal)
      .map((g) => {
        const ov = overrideByGlobalId.get(g.id);
        return ov ? { ...ov, id: g.id, replacesGlobalId: g.id } : g;
      });
    const customOnly = db.exercises.filter((e) => !e.isGlobal && e.tenantId === tenantId && !e.replacesGlobalId);
    return [...globalsResolved, ...customOnly];
  }

  app.get('/api/exercises', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    return res.json({ exercises: resolveExercisesForTenant(db, req.auth!.tenantId) });
  });

  app.post('/api/exercises', requireAuth, requireRoles('gym_admin', 'trainer', 'super_admin'), (req: AuthedRequest, res) => {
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
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos del ejercicio inválidos.' });

    const db = loadDb();
    const code: GrupoMuscular =
      parsed.data.muscleGroupCode ||
      normalizeGrupoMuscular(parsed.data.muscleGroup) ||
      'CUERPO_COMPLETO';
    const label = parsed.data.muscleGroup || MUSCLE_GROUP_META[code].label;
    const isGlobal = Boolean(parsed.data.isGlobal);

    const created: Exercise = {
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
      createdAt: new Date().toISOString(),
    };
    db.exercises.push(created);
    saveDb(db);
    return res.status(201).json({ exercise: created });
  });

  app.post('/api/exercises/bulk-item', uploadJsonParser, requireAuth, requireRoles('gym_admin', 'trainer', 'super_admin'), async (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2, 'Nombre de ejercicio muy corto.').max(120),
      muscleGroupCode: z.enum(GRUPO_MUSCULAR_VALUES),
      equipment: z.string().trim().max(80).default('Peso libre / Máquina'),
      instructions: z.string().trim().max(1000).default('Ejecuta con técnica controlada, rango completo y respiración constante.'),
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
      const db = loadDb();
      appendAuditLog(db, {
        tenantId,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'BULK_UPLOAD_EXERCISE',
        entity: 'Exercise',
        entityId: 'validation-error',
        metadata: { status: 'error', reason: msg, filename: (req.body as { filename?: string })?.filename || 'unknown' },
        ip,
      });
      saveDb(db);
      return res.status(400).json({ error: msg });
    }

    const { name, muscleGroupCode, equipment, instructions, isGlobal, conflictStrategy, filename, dataUrl } = parsed.data;
    const db = loadDb();

    if (!filename.toLowerCase().endsWith('.gif')) {
      const msg = `Archivo "${filename}" rechazado: solo se aceptan archivos .gif.`;
      appendAuditLog(db, {
        tenantId,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'BULK_UPLOAD_EXERCISE',
        entity: 'Exercise',
        entityId: 'invalid-extension',
        metadata: { status: 'error', reason: msg, filename },
        ip,
      });
      saveDb(db);
      return res.status(400).json({ error: msg });
    }

    const match = dataUrl.match(/^data:image\/gif;base64,([A-Za-z0-9+/=]+)$/i);
    if (!match) {
      const msg = `El archivo "${filename}" no corresponde a un GIF válido.`;
      appendAuditLog(db, {
        tenantId,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'BULK_UPLOAD_EXERCISE',
        entity: 'Exercise',
        entityId: 'invalid-mime',
        metadata: { status: 'error', reason: msg, filename },
        ip,
      });
      saveDb(db);
      return res.status(400).json({ error: msg });
    }

    const rawBuffer = Buffer.from(match[1], 'base64');
    if (rawBuffer.length > BULK_MAX_GIF_BYTES) {
      const msg = `El GIF "${filename}" excede el límite de ${Math.round(BULK_MAX_GIF_BYTES / (1024 * 1024))} MB.`;
      appendAuditLog(db, {
        tenantId,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'BULK_UPLOAD_EXERCISE',
        entity: 'Exercise',
        entityId: 'size-exceeded',
        metadata: { status: 'error', reason: msg, filename, bytes: rawBuffer.length },
        ip,
      });
      saveDb(db);
      return res.status(413).json({ error: msg });
    }

    if (!isValidGifMagicBytes(rawBuffer)) {
      const msg = `El archivo "${filename}" no contiene una firma GIF válida (GIF87a/GIF89a).`;
      appendAuditLog(db, {
        tenantId,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'BULK_UPLOAD_EXERCISE',
        entity: 'Exercise',
        entityId: 'invalid-magic-bytes',
        metadata: { status: 'error', reason: msg, filename },
        ip,
      });
      saveDb(db);
      return res.status(400).json({ error: msg });
    }

    // Check duplicate exercise name in target tenant (or global scope)
    const normalizedName = name.trim().toLowerCase();
    const existingDuplicate = db.exercises.find((e) => {
      if (!e || typeof e.name !== 'string') return false;
      const sameScope = isGlobal ? e.isGlobal : e.tenantId === tenantId && !e.isGlobal && !e.replacesGlobalId;
      return sameScope && e.name.trim().toLowerCase() === normalizedName;
    });

    if (existingDuplicate && conflictStrategy === 'fail') {
      const msg = `Ya existe un ejercicio llamado "${existingDuplicate.name}". Elige sobrescribir GIF o renombrar.`;
      appendAuditLog(db, {
        tenantId,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'BULK_UPLOAD_EXERCISE',
        entity: 'Exercise',
        entityId: existingDuplicate.id,
        metadata: { status: 'error', reason: msg, name, filename },
        ip,
      });
      saveDb(db);
      return res.status(409).json({ error: msg, code: 'DUPLICATE_NAME', existingId: existingDuplicate.id });
    }

    // Upload media BEFORE writing DB record (guarantees no orphan DB row if storage fails)
    let uploadedUrl: string;
    try {
      uploadedUrl = await storeGifAsset({ rawBuffer, filename, tenantId });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Fallo al almacenar el GIF.';
      appendAuditLog(db, {
        tenantId,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'BULK_UPLOAD_EXERCISE',
        entity: 'Exercise',
        entityId: 'storage-failure',
        metadata: { status: 'error', reason: msg, name, filename },
        ip,
      });
      saveDb(db);
      return res.status(502).json({ error: msg });
    }

    const label = MUSCLE_GROUP_META[muscleGroupCode].label;
    if (existingDuplicate && conflictStrategy === 'overwrite') {
      existingDuplicate.mediaUrl = uploadedUrl;
      existingDuplicate.mediaType = 'gif';
      existingDuplicate.muscleGroup = label;
      existingDuplicate.muscleGroupCode = muscleGroupCode;
      appendAuditLog(db, {
        tenantId,
        userId: req.currentUser!.id,
        userEmail: req.currentUser!.email,
        action: 'BULK_UPLOAD_EXERCISE',
        entity: 'Exercise',
        entityId: existingDuplicate.id,
        metadata: { status: 'overwritten', name: existingDuplicate.name, muscleGroupCode, filename },
        ip,
      });
      saveDb(db);
      return res.status(200).json({ exercise: existingDuplicate, mode: 'overwritten' });
    }

    let finalName = name.trim();
    let mode: 'created' | 'renamed' = 'created';
    if (existingDuplicate && conflictStrategy === 'rename') {
      let counter = 2;
      while (
        db.exercises.some(
          (e) =>
            Boolean(e && typeof e.name === 'string') &&
            (isGlobal ? e.isGlobal : e.tenantId === tenantId) &&
            e.name.trim().toLowerCase() === `${finalName} (${counter})`.toLowerCase(),
        )
      ) {
        counter += 1;
      }
      finalName = `${finalName} (${counter})`;
      mode = 'renamed';
    }

    const created: Exercise = {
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
      createdAt: new Date().toISOString(),
    };
    db.exercises.push(created);
    appendAuditLog(db, {
      tenantId,
      userId: req.currentUser!.id,
      userEmail: req.currentUser!.email,
      action: 'BULK_UPLOAD_EXERCISE',
      entity: 'Exercise',
      entityId: created.id,
      metadata: { status: mode, name: created.name, muscleGroupCode, isGlobal, filename },
      ip,
    });
    saveDb(db);
    return res.status(201).json({ exercise: created, mode });
  });

  app.post('/api/exercises/bulk-audit', requireAuth, requireRoles('gym_admin', 'trainer', 'super_admin'), (req: AuthedRequest, res) => {
    const schema = z.object({
      status: z.enum(['error', 'summary']),
      reason: z.string().max(400),
      filename: z.string().max(200).optional(),
      details: z.record(z.string(), z.unknown()).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Auditoría inválida.' });

    const db = loadDb();
    appendAuditLog(db, {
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
    saveDb(db);
    return res.json({ ok: true, limits: { maxFiles: BULK_MAX_FILES, maxGifBytes: BULK_MAX_GIF_BYTES } });
  });

  app.patch('/api/exercises/:id', requireAuth, requireRoles('gym_admin', 'trainer', 'super_admin'), (req: AuthedRequest, res) => {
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
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos.' });

    const db = loadDb();
    const tenantId = req.auth!.tenantId;
    const direct = db.exercises.find((e) => e.id === req.params.id && e.tenantId === tenantId);
    if (direct) {
      Object.assign(direct, parsed.data);
      if (parsed.data.muscleGroupCode && !parsed.data.muscleGroup) {
        direct.muscleGroup = MUSCLE_GROUP_META[parsed.data.muscleGroupCode].label;
      } else if (parsed.data.muscleGroup && !parsed.data.muscleGroupCode) {
        direct.muscleGroupCode = normalizeGrupoMuscular(parsed.data.muscleGroup) || direct.muscleGroupCode;
      }
      saveDb(db);
      return res.json({ exercise: direct });
    }

    const globalEx = db.exercises.find((e) => e.id === req.params.id && e.isGlobal);
    if (!globalEx) {
      return res.status(404).json({ error: 'Ejercicio no encontrado.' });
    }

    let override = db.exercises.find((e) => e.tenantId === tenantId && e.replacesGlobalId === globalEx.id);
    if (!override) {
      override = {
        ...globalEx,
        id: `ex-ov-${tenantId}-${globalEx.id}`,
        tenantId,
        isGlobal: false,
        replacesGlobalId: globalEx.id,
      };
      db.exercises.push(override);
    }
    Object.assign(override, parsed.data);
    if (parsed.data.muscleGroupCode && !parsed.data.muscleGroup) {
      override.muscleGroup = MUSCLE_GROUP_META[parsed.data.muscleGroupCode].label;
    } else if (parsed.data.muscleGroup && !parsed.data.muscleGroupCode) {
      override.muscleGroupCode = normalizeGrupoMuscular(parsed.data.muscleGroup) || override.muscleGroupCode;
    }
    saveDb(db);
    return res.json({ exercise: { ...override, id: globalEx.id, replacesGlobalId: globalEx.id } });
  });

  app.delete('/api/exercises/:id', requireAuth, requireRoles('gym_admin', 'trainer', 'super_admin'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const tenantId = req.auth!.tenantId;
    const customIdx = db.exercises.findIndex((e) => e.id === req.params.id && e.tenantId === tenantId && !e.isGlobal);
    if (customIdx !== -1) {
      db.exercises.splice(customIdx, 1);
      saveDb(db);
      return res.json({ ok: true, mode: 'deleted' });
    }
    const overrideIdx = db.exercises.findIndex((e) => e.tenantId === tenantId && e.replacesGlobalId === req.params.id);
    if (overrideIdx !== -1) {
      db.exercises.splice(overrideIdx, 1);
      saveDb(db);
      const original = db.exercises.find((e) => e.id === req.params.id && e.isGlobal);
      return res.json({ ok: true, mode: 'restored', exercise: original || null });
    }
    return res.status(400).json({ error: 'Los ejercicios globales base no se pueden eliminar, solo personalizar o restaurar.' });
  });

  // --- Programs & Smart Week Cloning ---
  app.get('/api/programs', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const me = req.currentUser!;
    if (me.role === 'staff' || me.role === 'super_admin') {
      return res.status(403).json({ error: 'Tu rol no tiene acceso a la programación deportiva.' });
    }
    let list = db.programs.filter((p) => p.tenantId === me.tenantId);
    if (me.role === 'athlete') {
      list = list.filter((p) => p.assignedAthleteIds.includes(me.id));
    }
    return res.json({ programs: list });
  });

  app.post('/api/programs', requireAuth, requireRoles('gym_admin', 'trainer'), (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2, 'Nombre del programa requerido.').max(120),
      description: z.string().max(500).default(''),
      goal: z.string().trim().min(2, 'Objetivo requerido.').max(120),
      durationWeeks: z.number().int().min(1).max(24).default(4),
      assignedAthleteIds: z.array(z.string()).default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos de programa inválidos.' });

    const db = loadDb();
    const days = [1, 2, 3, 4, 5, 6, 7].map((d) => ({
      id: `day-${Date.now()}-${d}`,
      dayOfWeek: d,
      sessionName: d === 4 || d === 7 ? 'Descanso / Movilidad' : `Sesión Día ${d}`,
      type: (d === 4 || d === 7 ? 'descanso' : 'fuerza') as 'fuerza' | 'descanso',
      prescriptions: [],
    }));
    const newProgram: Program = {
      id: `prog-${Date.now()}`,
      tenantId: req.auth!.tenantId,
      name: parsed.data.name,
      description: parsed.data.description,
      durationWeeks: parsed.data.durationWeeks,
      goal: parsed.data.goal,
      assignedAthleteIds: parsed.data.assignedAthleteIds,
      createdByTrainerId: req.currentUser!.id,
      weeks: [{ id: `wk-${Date.now()}-1`, weekNumber: 1, days }],
      updatedAt: new Date().toISOString(),
    };
    db.programs.push(newProgram);
    appendAuditLog(db, {
      tenantId: req.auth!.tenantId,
      userId: req.currentUser!.id,
      userEmail: req.currentUser!.email,
      action: 'PROGRAM_CREATED',
      entity: 'Program',
      entityId: newProgram.id,
      metadata: { name: newProgram.name },
      ip: getClientIp(req),
    });
    saveDb(db);
    io.to(`tenant:${req.auth!.tenantId}`).emit('program:updated', { programId: newProgram.id });
    return res.status(201).json({ program: newProgram });
  });

  app.put('/api/programs/:id', requireAuth, requireRoles('gym_admin', 'trainer'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const program = db.programs.find((p) => p.id === req.params.id && p.tenantId === req.auth!.tenantId);
    if (!program) return res.status(404).json({ error: 'Programa no encontrado.' });

    const body = req.body as Partial<Program>;
    if (typeof body.name === 'string' && body.name.trim().length >= 2) program.name = body.name.trim();
    if (body.description !== undefined) program.description = body.description;
    if (typeof body.goal === 'string' && body.goal.trim().length >= 2) program.goal = body.goal.trim();
    if (typeof body.durationWeeks === 'number' && body.durationWeeks >= 1 && body.durationWeeks <= 24) {
      program.durationWeeks = body.durationWeeks;
    }
    if (Array.isArray(body.assignedAthleteIds)) program.assignedAthleteIds = body.assignedAthleteIds;
    if (Array.isArray(body.weeks)) program.weeks = body.weeks;
    program.updatedAt = new Date().toISOString();

    saveDb(db);
    io.to(`tenant:${req.auth!.tenantId}`).emit('program:updated', { programId: program.id });
    return res.json({ program });
  });

  app.delete('/api/programs/:id', requireAuth, requireRoles('gym_admin', 'trainer'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const idx = db.programs.findIndex((p) => p.id === req.params.id && p.tenantId === req.auth!.tenantId);
    if (idx === -1) return res.status(404).json({ error: 'Programa no encontrado.' });
    const removed = db.programs[idx];
    db.programs.splice(idx, 1);
    appendAuditLog(db, {
      tenantId: req.auth!.tenantId,
      userId: req.currentUser!.id,
      userEmail: req.currentUser!.email,
      action: 'PROGRAM_DELETED',
      entity: 'Program',
      entityId: removed.id,
      metadata: { name: removed.name },
      ip: getClientIp(req),
    });
    saveDb(db);
    io.to(`tenant:${req.auth!.tenantId}`).emit('program:updated', { programId: removed.id });
    return res.json({ ok: true });
  });

  app.post('/api/programs/:id/clone-week', requireAuth, requireRoles('gym_admin', 'trainer'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const program = db.programs.find((p) => p.id === req.params.id && p.tenantId === req.auth!.tenantId);
    if (!program || program.weeks.length === 0) return res.status(404).json({ error: 'Programa o semana no encontrada.' });

    const sourceWeek = program.weeks[program.weeks.length - 1];
    const nextNum = sourceWeek.weekNumber + 1;
    const clonedWeek = {
      id: `wk-${Date.now()}-${nextNum}`,
      weekNumber: nextNum,
      days: sourceWeek.days.map((d) => ({
        ...d,
        id: `day-${Date.now()}-${nextNum}-${d.dayOfWeek}`,
        prescriptions: d.prescriptions.map((pr, idx) => ({
          ...pr,
          id: `pr-${Date.now()}-${nextNum}-${d.dayOfWeek}-${idx}`,
        })),
      })),
    };
    program.weeks.push(clonedWeek);
    program.durationWeeks = Math.max(program.durationWeeks, program.weeks.length);
    program.updatedAt = new Date().toISOString();
    saveDb(db);
    io.to(`tenant:${req.auth!.tenantId}`).emit('program:updated', { programId: program.id });
    return res.json({ program });
  });

  app.get('/api/programs/:id/pdf', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    const program = db.programs.find((p) => p.id === req.params.id && p.tenantId === req.auth!.tenantId);
    if (!program) return res.status(404).json({ error: 'Programa no encontrado.' });
    const tenant = db.tenants.find((t) => t.id === req.auth!.tenantId);
    const resolvedExercises = resolveExercisesForTenant(db, req.auth!.tenantId);

    const pdf = await PDFDocument.create();
    const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const fontReg = await pdf.embedFont(StandardFonts.Helvetica);
    const page = pdf.addPage([595.28, 841.89]);
    let y = 790;

    page.drawText(toWinAnsiSafe((tenant?.brandName || 'TITAN GYM OS').toUpperCase()), {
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
          page.drawText('  - Descanso / Recuperacion activa', { x: 48, y, size: 9, font: fontReg, color: rgb(0.45, 0.45, 0.5) });
          y -= 14;
        }
        for (const pr of day.prescriptions) {
          const ex = resolvedExercises.find((e) => e.id === pr.exerciseId);
          page.drawText(
            toWinAnsiSafe(`  - ${ex?.name || pr.exerciseId}: ${pr.sets}x${pr.reps} @ ${pr.weightKg}kg | Descanso ${pr.restSec}s | Tempo ${pr.tempo}`),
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
  });

  // --- Workouts & Athlete Execution ---
  app.get('/api/workouts/today', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const me = req.currentUser!;
    const requestedId = typeof req.query.athleteId === 'string' ? req.query.athleteId : '';
    if (me.role === 'athlete' && requestedId && requestedId !== me.id) {
      return res.status(403).json({ error: 'Un atleta solo puede consultar sus propios entrenamientos.' });
    }
    const targetAthleteId = me.role === 'athlete' ? me.id : requestedId || me.id;
    const tenant = db.tenants.find((t) => t.id === me.tenantId);
    const program = db.programs.find(
      (p) => p.tenantId === me.tenantId && p.assignedAthleteIds.includes(targetAthleteId),
    ) || db.programs.find((p) => p.tenantId === me.tenantId);

    const todayIso = new Date().toISOString().slice(0, 10);
    const dayOfWeek = getIsoDayOfWeek();
    const activeWeek = program?.weeks[0];
    const todaySession = activeWeek?.days.find((d) => d.dayOfWeek === dayOfWeek) || activeWeek?.days[0] || null;
    const todayLog = db.workoutLogs.find(
      (l) => l.tenantId === me.tenantId && l.athleteId === targetAthleteId && l.date === todayIso,
    ) || null;
    const myLogs = db.workoutLogs.filter((l) => l.tenantId === me.tenantId && l.athleteId === targetAthleteId);
    const deloadRecommended = computeAutoDeloadAlert(myLogs, targetAthleteId, tenant);

    return res.json({
      date: todayIso,
      dayOfWeek,
      program,
      todaySession,
      todayLog,
      deloadRecommended,
    });
  });

  app.get('/api/workouts/logs', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const me = req.currentUser!;
    if (me.role === 'super_admin' || me.role === 'staff') {
      return res.status(403).json({ error: 'No autorizado.' });
    }
    let logs = db.workoutLogs.filter((l) => l.tenantId === me.tenantId);
    if (me.role === 'athlete') {
      logs = logs.filter((l) => l.athleteId === me.id);
    } else if (me.role === 'trainer') {
      const assignedIds = new Set(
        db.users.filter((u) => u.tenantId === me.tenantId && u.assignedTrainerId === me.id).map((u) => u.id),
      );
      logs = logs.filter((l) => assignedIds.has(l.athleteId));
    }
    return res.json({ logs: logs.sort((a, b) => b.date.localeCompare(a.date)) });
  });

  app.post('/api/workouts/log', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      programId: z.string().min(1),
      dayId: z.string().min(1),
      sessionName: z.string().min(1).max(140),
      date: z.string().min(8).max(20),
      completedPrescriptionIds: z.array(z.string()).max(50),
      completed: z.boolean(),
      rpe: z.number().min(1).max(10).optional(),
      notes: z.string().max(1000).optional(),
      durationMin: z.number().int().min(1).max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Registro de entrenamiento inválido.' });

    const db = loadDb();
    const me = req.currentUser!;
    const tenant = db.tenants.find((t) => t.id === me.tenantId);

    let log = db.workoutLogs.find(
      (l) => l.tenantId === me.tenantId && l.athleteId === me.id && l.date === parsed.data.date,
    );
    if (log) {
      log.completedPrescriptionIds = parsed.data.completedPrescriptionIds;
      log.completed = parsed.data.completed;
      if (parsed.data.rpe !== undefined) log.rpe = parsed.data.rpe;
      if (parsed.data.notes !== undefined) log.notes = parsed.data.notes;
      if (parsed.data.durationMin !== undefined) log.durationMin = parsed.data.durationMin;
      log.synced = true;
    } else {
      log = {
        id: `log-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        tenantId: me.tenantId,
        athleteId: me.id,
        programId: parsed.data.programId,
        dayId: parsed.data.dayId,
        sessionName: parsed.data.sessionName,
        date: parsed.data.date,
        completedPrescriptionIds: parsed.data.completedPrescriptionIds,
        completed: parsed.data.completed,
        rpe: parsed.data.rpe,
        notes: parsed.data.notes,
        durationMin: parsed.data.durationMin,
        synced: true,
        createdAt: new Date().toISOString(),
      };
      db.workoutLogs.push(log);
    }

    if (me.athleteProfile) {
      me.athleteProfile.lastActiveAt = new Date().toISOString();
    }

    saveDb(db);
    const athleteLogs = db.workoutLogs.filter((l) => l.tenantId === me.tenantId && l.athleteId === me.id);
    const deloadRecommended = computeAutoDeloadAlert(athleteLogs, me.id, tenant);

    if (me.assignedTrainerId) {
      io.to(`user:${me.assignedTrainerId}`).emit('workout:logged', {
        athleteId: me.id,
        athleteName: me.name,
        log,
        deloadRecommended,
      });
    }

    return res.json({ log, deloadRecommended });
  });

  // --- Measurements ---
  app.get('/api/measurements', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const me = req.currentUser!;
    const athleteId = me.role === 'athlete' ? me.id : (req.query.athleteId as string) || me.id;
    if (me.role === 'athlete' && athleteId !== me.id) {
      return res.status(403).json({ error: 'Acceso denegado.' });
    }
    const items = db.measurements
      .filter((m) => m.tenantId === me.tenantId && m.athleteId === athleteId)
      .sort((a, b) => a.date.localeCompare(b.date));
    return res.json({ measurements: items });
  });

  app.post('/api/measurements', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      date: z.string().min(8).max(20),
      weightKg: z.number().min(25).max(300),
      bodyFatPct: z.number().min(2).max(65),
      waistCm: z.number().min(40).max(200).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Medición inválida.' });

    const db = loadDb();
    const me = req.currentUser!;
    const item: Measurement = {
      id: `ms-${Date.now()}`,
      tenantId: me.tenantId,
      athleteId: me.id,
      date: parsed.data.date,
      weightKg: parsed.data.weightKg,
      bodyFatPct: parsed.data.bodyFatPct,
      waistCm: parsed.data.waistCm,
    };
    db.measurements.push(item);
    if (me.athleteProfile) me.athleteProfile.weightKg = parsed.data.weightKg;
    saveDb(db);
    return res.status(201).json({ measurement: item });
  });

  app.patch('/api/measurements/:id', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      date: z.string().min(8).max(20).optional(),
      weightKg: z.number().min(25).max(300).optional(),
      bodyFatPct: z.number().min(2).max(65).optional(),
      waistCm: z.number().min(40).max(200).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Medición inválida.' });

    const db = loadDb();
    const me = req.currentUser!;
    const item = db.measurements.find((m) => m.id === req.params.id && m.tenantId === me.tenantId);
    if (!item) return res.status(404).json({ error: 'Medición no encontrada.' });
    if (me.role === 'athlete' && item.athleteId !== me.id) {
      return res.status(403).json({ error: 'Solo puedes editar tus propias mediciones.' });
    }
    if (me.role === 'staff' || me.role === 'super_admin') {
      return res.status(403).json({ error: 'No autorizado.' });
    }
    Object.assign(item, parsed.data);
    saveDb(db);
    return res.json({ measurement: item });
  });

  app.delete('/api/measurements/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const me = req.currentUser!;
    const idx = db.measurements.findIndex((m) => m.id === req.params.id && m.tenantId === me.tenantId);
    if (idx === -1) return res.status(404).json({ error: 'Medición no encontrada.' });
    const item = db.measurements[idx];
    if (me.role === 'athlete' && item.athleteId !== me.id) {
      return res.status(403).json({ error: 'Solo puedes eliminar tus propias mediciones.' });
    }
    if (me.role === 'staff' || me.role === 'super_admin') {
      return res.status(403).json({ error: 'No autorizado.' });
    }
    db.measurements.splice(idx, 1);
    saveDb(db);
    return res.json({ ok: true });
  });

  // --- Adherence Leaderboard (Opt-In, Adherence % ONLY — Never Weight Lifted) ---
  app.get('/api/leaderboard', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const tenant = db.tenants.find((t) => t.id === req.auth!.tenantId);
    if (!tenant?.config.leaderboardOptIn) {
      return res.json({ enabled: false, entries: [] });
    }
    const optedInAthletes = db.users.filter(
      (u) => u.tenantId === tenant.id && u.role === 'athlete' && u.athleteProfile?.leaderboardOptIn,
    );
    const entries = optedInAthletes
      .map((a) => {
        const completedCount = db.workoutLogs.filter((l) => l.athleteId === a.id && l.completed).length;
        const adherencePct = Math.min(100, Math.round((completedCount / 5) * 100));
        return {
          athleteId: a.id,
          name: a.name,
          adherencePct,
          sessionsCompleted: completedCount,
        };
      })
      .sort((a, b) => b.adherencePct - a.adherencePct);

    return res.json({ enabled: true, entries });
  });

  // --- Messages (Strict No-Athlete-to-Athlete Guard) ---
  app.get('/api/messages/contacts', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const me = req.currentUser!;
    const tenantUsers = db.users.filter((u) => u.tenantId === me.tenantId && u.active && u.id !== me.id);

    let contacts: StoredUserRecord[] = [];
    if (me.role === 'athlete') {
      // Athlete ONLY talks to their assigned trainer
      contacts = tenantUsers.filter((u) => u.id === me.assignedTrainerId);
    } else if (me.role === 'trainer') {
      contacts = tenantUsers.filter((u) => u.role === 'athlete' && u.assignedTrainerId === me.id);
    } else if (me.role === 'gym_admin') {
      contacts = tenantUsers;
    }

    return res.json({
      contacts: contacts.map((c) => {
        const conv = db.conversations.find(
          (cv) => cv.tenantId === me.tenantId && cv.participantIds.includes(me.id) && cv.participantIds.includes(c.id),
        );
        return {
          user: sanitizeUser(c),
          conversationId: conv?.id || null,
          lastMessagePreview: conv?.lastMessagePreview || 'Sin mensajes aún',
          lastMessageAt: conv?.lastMessageAt || null,
        };
      }),
    });
  });

  app.get('/api/messages/thread/:peerId', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const me = req.currentUser!;
    const peer = db.users.find((u) => u.id === req.params.peerId && u.tenantId === me.tenantId);
    if (!peer) return res.status(404).json({ error: 'Contacto no encontrado.' });
    if (me.role === 'athlete' && peer.role === 'athlete') {
      return res.status(403).json({ error: 'Chat entre atletas prohibido.' });
    }

    const conv = db.conversations.find(
      (c) => c.tenantId === me.tenantId && c.participantIds.includes(me.id) && c.participantIds.includes(peer.id),
    );
    if (!conv) return res.json({ conversation: null, messages: [] });

    const msgs = db.messages
      .filter((m) => m.conversationId === conv.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return res.json({ conversation: conv, messages: msgs });
  });

  app.post('/api/messages', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      receiverId: z.string().min(1),
      body: z.string().min(1).max(2000),
      mediaUrl: z.string().max(1000).optional(),
      mediaKind: z.enum(['image', 'audio', 'video']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Mensaje inválido.' });

    const db = loadDb();
    const sender = req.currentUser!;
    const receiver = db.users.find((u) => u.id === parsed.data.receiverId && u.tenantId === sender.tenantId && u.active);
    if (!receiver) return res.status(404).json({ error: 'Destinatario no encontrado en tu gimnasio.' });
    if (sender.role === 'athlete' && receiver.role === 'athlete') {
      return res.status(403).json({ error: 'Chat entre atletas prohibido por seguridad y privacidad.' });
    }

    let conv = db.conversations.find(
      (c) => c.tenantId === sender.tenantId && c.participantIds.includes(sender.id) && c.participantIds.includes(receiver.id),
    );
    if (!conv) {
      conv = {
        id: `conv-${Date.now()}`,
        tenantId: sender.tenantId,
        participantIds: [sender.id, receiver.id],
        lastMessageAt: new Date().toISOString(),
        lastMessagePreview: parsed.data.body.slice(0, 120),
      };
      db.conversations.push(conv);
    }

    const msg: Message = {
      id: `msg-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      tenantId: sender.tenantId,
      conversationId: conv.id,
      senderId: sender.id,
      receiverId: receiver.id,
      body: parsed.data.body.trim(),
      mediaUrl: parsed.data.mediaUrl,
      mediaKind: parsed.data.mediaKind,
      createdAt: new Date().toISOString(),
    };
    conv.lastMessageAt = msg.createdAt;
    conv.lastMessagePreview = msg.body.slice(0, 120);
    db.messages.push(msg);
    saveDb(db);

    io.to(`user:${sender.id}`).emit('chat:message', msg);
    io.to(`user:${receiver.id}`).emit('chat:message', msg);

    return res.status(201).json({ message: msg });
  });

  // --- Admin Analytics, Audit Logs, CSV & GDPR Compliance ---
  app.get('/api/admin/dashboard', requireAuth, requireRoles('gym_admin', 'staff'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const tenantId = req.auth!.tenantId;
    const athletes = db.users.filter((u) => u.tenantId === tenantId && u.role === 'athlete');
    const logs = db.workoutLogs.filter((l) => l.tenantId === tenantId);
    const sevenDaysAgo = Date.now() - 7 * 86400000;

    const inactiveAthletes = athletes
      .filter((a) => new Date(a.athleteProfile?.lastActiveAt || a.createdAt).getTime() < sevenDaysAgo)
      .map(sanitizeUser);
    const overdueAthletes = athletes
      .filter((a) => a.athleteProfile?.membershipStatus === 'overdue')
      .map(sanitizeUser);

    const completedSessions = logs.filter((l) => l.completed).length;
    const weeklyAdherencePct = athletes.length > 0 ? Math.min(100, Math.round((completedSessions / (athletes.length * 2)) * 100)) : 0;
    const tenantPlans = new Map(db.membershipPlans.filter((p) => p.tenantId === tenantId).map((p) => [p.id, p]));
    const monthlyRevenueUsd = athletes
      .filter((a) => a.athleteProfile?.membershipStatus === 'active')
      .reduce((acc, a) => {
        const plan = a.athleteProfile?.membershipPlanId ? tenantPlans.get(a.athleteProfile.membershipPlanId) : undefined;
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
  });

  app.get('/api/analytics/overview', requireAuth, requireRoles('super_admin', 'gym_admin'), async (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const now = new Date();
    const dayMs = 24 * 60 * 60 * 1000;
    const thirtyDaysAgo = new Date(now.getTime() - 30 * dayMs);
    const sixtyDaysAgo = new Date(now.getTime() - 60 * dayMs);
    const thirtyDaysAgoStr = thirtyDaysAgo.toISOString().slice(0, 10);
    const sixtyDaysAgoStr = sixtyDaysAgo.toISOString().slice(0, 10);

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
      const targetPerAthlete = 3; // 3 sessions/week benchmark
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

      // Primary path: Prisma aggregated queries scoped strictly by tenantId
      if (process.env.DATABASE_URL) {
        try {
          const [totalAthletes, activeAthletes, totalTrainers, workoutsLast30Days, workoutsPrev30Days, recentLogs, tenantPlans, athleteProfiles] =
            await Promise.all([
              prisma.user.count({ where: { tenantId, role: 'athlete' } }),
              prisma.user.count({ where: { tenantId, role: 'athlete', active: true } }),
              prisma.user.count({ where: { tenantId, role: 'trainer', active: true } }),
              prisma.workoutLog.count({
                where: { tenantId, completed: true, date: { gte: thirtyDaysAgoStr } },
              }),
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
              prisma.user.findMany({
                where: { tenantId, role: 'athlete' },
                select: { athleteProfile: true },
              }),
            ]);

          if (totalAthletes > 0 || totalTrainers > 0 || tenantPlans.length > 0) {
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
        } catch {
          // Fall through cleanly to local store if Postgres tables are not yet seeded
        }
      }

      // Fallback: local JSON store strictly filtered by tenantId
      const db = loadDb();
      const athletes = db.users.filter((u) => u.tenantId === tenantId && u.role === 'athlete');
      const activeAthletes = athletes.filter((a) => a.active).length;
      const totalAthletes = athletes.length;
      const totalTrainers = db.users.filter((u) => u.tenantId === tenantId && u.role === 'trainer' && u.active).length;
      const tenantLogs = db.workoutLogs.filter((l) => l.tenantId === tenantId && l.completed);
      const recentCompleted = tenantLogs.filter((l) => (l.date || '').slice(0, 10) >= thirtyDaysAgoStr);
      const prevCompleted = tenantLogs.filter((l) => {
        const d = (l.date || '').slice(0, 10);
        return d >= sixtyDaysAgoStr && d < thirtyDaysAgoStr;
      });
      const completedDates = recentCompleted.map((l) => l.date);
      const weeklyTrend = buildWeeklyTrend(completedDates, activeAthletes);
      const currentWeekPct = weeklyTrend[weeklyTrend.length - 1]?.attendancePct ?? 0;
      const prevWeekPct = weeklyTrend[weeklyTrend.length - 2]?.attendancePct ?? 0;

      const tenantPlans = db.membershipPlans.filter((p) => p.tenantId === tenantId);
      const planMap = new Map(tenantPlans.map((p) => [p.id, p]));
      const countsByPlan = new Map<string, number>();
      athletes.forEach((a) => {
        const pid = a.athleteProfile?.membershipPlanId && planMap.has(a.athleteProfile.membershipPlanId)
          ? a.athleteProfile.membershipPlanId
          : 'unassigned';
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
        scope: 'gym_admin',
        source: 'local',
        generatedAt: now.toISOString(),
        kpis: {
          activeAthletes,
          totalAthletes,
          activeAthletesPct: totalAthletes > 0 ? Math.round((activeAthletes / totalAthletes) * 100) : 0,
          totalTrainers,
          workoutsLast30Days: recentCompleted.length,
          workoutsPrev30Days: prevCompleted.length,
          workoutsDeltaPct: calcDeltaPct(recentCompleted.length, prevCompleted.length),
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

    if (process.env.DATABASE_URL) {
      try {
        const [tenants, usersByRoleRaw, exercisesByTypeRaw, customMediaCount, workoutsLast30Days, workoutsPrev30Days, recentLogs] =
          await Promise.all([
            prisma.tenant.findMany({ select: { status: true, plan: true } }),
            prisma.user.groupBy({ by: ['role'], _count: { _all: true } }),
            prisma.exercise.groupBy({ by: ['mediaType'], _count: { _all: true } }),
            prisma.exercise.count({ where: { isGlobal: false } }),
            prisma.workoutLog.count({ where: { completed: true, date: { gte: thirtyDaysAgoStr } } }),
            prisma.workoutLog.count({ where: { completed: true, date: { gte: sixtyDaysAgoStr, lt: thirtyDaysAgoStr } } }),
            prisma.workoutLog.findMany({
              where: { completed: true, date: { gte: thirtyDaysAgoStr } },
              select: { date: true },
            }),
          ]);

        if (tenants.length > 0) {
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
        }
      } catch {
        // Fall through cleanly to local store if Postgres tables are not yet seeded
      }
    }

    const db = loadDb();
    const totalTenants = db.tenants.length;
    const activeTenants = db.tenants.filter((t) => t.status === 'active').length;
    const trialTenants = db.tenants.filter((t) => t.status === 'trial').length;
    const suspendedTenants = db.tenants.filter((t) => t.status === 'suspended').length;
    const totalUsers = db.users.length;
    const roleCounts = new Map<string, number>();
    db.users.forEach((u) => roleCounts.set(u.role, (roleCounts.get(u.role) || 0) + 1));
    const usersByRole = Array.from(roleCounts.entries())
      .map(([role, count]) => ({
        role,
        label: roleLabelMap[role] || role,
        count,
        sharePct: totalUsers > 0 ? Math.round((count / totalUsers) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    const gifCount = db.exercises.filter((e) => e.mediaType === 'gif').length;
    const imageCount = db.exercises.filter((e) => e.mediaType === 'image').length;
    const videoCount = db.exercises.filter((e) => e.mediaType === 'video').length;
    const customMediaCount = db.exercises.filter((e) => !e.isGlobal).length;
    const estimatedStorageMb = Math.round((gifCount * 1.8 + imageCount * 0.35 + videoCount * 4.5) * 10) / 10;

    const planCounts = new Map<string, number>();
    db.tenants.forEach((t) => planCounts.set(t.plan, (planCounts.get(t.plan) || 0) + 1));
    const tenantsByPlan = Array.from(planCounts.entries())
      .map(([plan, count]) => ({
        plan,
        label: plan,
        count,
        sharePct: totalTenants > 0 ? Math.round((count / totalTenants) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    const completedLogs = db.workoutLogs.filter((l) => l.completed);
    const recentLogs = completedLogs.filter((l) => (l.date || '').slice(0, 10) >= thirtyDaysAgoStr);
    const prevLogs = completedLogs.filter((l) => {
      const d = (l.date || '').slice(0, 10);
      return d >= sixtyDaysAgoStr && d < thirtyDaysAgoStr;
    });

    return res.json({
      scope: 'super_admin',
      source: 'local',
      generatedAt: now.toISOString(),
      kpis: {
        activeTenants,
        trialTenants,
        suspendedTenants,
        totalTenants,
        activeTenantsPct: totalTenants > 0 ? Math.round((activeTenants / totalTenants) * 100) : 0,
        totalUsers,
        totalAthletes: roleCounts.get('athlete') || 0,
        totalTrainers: roleCounts.get('trainer') || 0,
        platformWorkoutsLast30Days: recentLogs.length,
        platformWorkoutsDeltaPct: calcDeltaPct(recentLogs.length, prevLogs.length),
      },
      usersByRole,
      mediaVolume: {
        totalExercises: db.exercises.length,
        customMediaCount,
        gifCount,
        imageCount,
        videoCount,
        estimatedStorageMb,
      },
      tenantsByPlan,
      weeklyPlatformSessions: buildPlatformWeekly(recentLogs.map((l) => l.date)),
    });
  });

  app.get('/api/admin/audit-logs', requireAuth, requireRoles('gym_admin'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const logs = db.auditLogs.filter((l) => l.tenantId === req.auth!.tenantId).slice(0, 60);
    return res.json({ auditLogs: logs });
  });

  app.get('/api/reports/export/csv', requireAuth, requireRoles('gym_admin', 'trainer', 'athlete'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const me = req.currentUser!;
    let logs = db.workoutLogs.filter((l) => l.tenantId === me.tenantId);
    if (me.role === 'athlete') logs = logs.filter((l) => l.athleteId === me.id);

    const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['Fecha', 'Atleta', 'Sesion', 'Completado', 'RPE', 'Duracion_Min', 'Notas'].map(escape).join(',');
    const rows = logs.map((l) => {
      const ath = db.users.find((u) => u.id === l.athleteId);
      return [l.date, ath?.name || l.athleteId, l.sessionName, l.completed ? 'SI' : 'NO', l.rpe ?? '', l.durationMin ?? '', l.notes ?? '']
        .map(escape)
        .join(',');
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="TITAN_Historial_Entrenamientos.csv"');
    return res.send(`\uFEFF${[header, ...rows].join('\r\n')}`);
  });

  app.get('/api/athlete/gdpr-export', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const me = req.currentUser!;
    appendAuditLog(db, {
      tenantId: me.tenantId,
      userId: me.id,
      userEmail: me.email,
      action: 'GDPR_DATA_EXPORT',
      entity: 'User',
      entityId: me.id,
      ip: getClientIp(req),
    });
    saveDb(db);
    return res.json({
      exportedAt: new Date().toISOString(),
      profile: sanitizeUser(me),
      workoutLogs: db.workoutLogs.filter((l) => l.athleteId === me.id),
      measurements: db.measurements.filter((m) => m.athleteId === me.id),
    });
  });

  // Any unknown /api route returns JSON 404 instead of SPA index.html
  app.use('/api', (_req, res) => {
    return res.status(404).json({ error: 'Endpoint no encontrado.' });
  });

  // Mount Vite in dev or serve dist/ in production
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
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), (typeof encoding === 'string' ? encoding : 'utf8') as BufferEncoding));
        }
        if (typeof encoding === 'function') (encoding as () => void)();
        else if (typeof cb === 'function') (cb as () => void)();
        return true;
      }) as typeof res.write;

      res.end = ((chunk?: unknown, encoding?: unknown, cb?: unknown) => {
        if (chunk && typeof chunk !== 'function') {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), (typeof encoding === 'string' ? encoding : 'utf8') as BufferEncoding));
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
    const distPath = path.resolve(__dirname, 'dist');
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

  // Graceful shutdown for Render / Railway zero-downtime redeploys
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
        // ignore disconnect error on shutdown
      }
      try {
        await pgPool.end();
      } catch {
        // ignore pool end error on shutdown
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => void gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => void gracefulShutdown('SIGINT'));
}

startServer();
