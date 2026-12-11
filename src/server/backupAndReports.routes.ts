import type { Express, NextFunction, Request, Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { createClient } from '@supabase/supabase-js';
import type { Prisma } from '@prisma/client';
import { appendAuditLog, prisma, type DbUserWithCredentials } from './prisma.ts';
import type { JwtPayload } from './services/auth.service.ts';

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

const backupPayloadSchema = z.object({
  app: z.literal('TITAN_GYM_OS'),
  version: z.string().min(1),
  tenantId: z.string().min(1),
  exportedAt: z.string().min(1),
  data: z.object({
    membershipPlans: z.array(z.record(z.string(), z.unknown())).optional().default([]),
    exercises: z.array(z.record(z.string(), z.unknown())).optional().default([]),
    programs: z.array(z.record(z.string(), z.unknown())).optional().default([]),
    subscriptions: z.array(z.record(z.string(), z.unknown())).optional().default([]),
    payments: z.array(z.record(z.string(), z.unknown())).optional().default([]),
  }),
});

const registerPaymentSchema = z.object({
  userId: z.string().min(1),
  amount: z.coerce.number().positive(),
  currency: z.string().default('USD'),
  method: z.enum(['efectivo', 'transferencia', 'tarjeta', 'otro']).default('efectivo'),
  reference: z.string().optional(),
  notes: z.string().optional(),
  monthsCovered: z.coerce.number().int().min(1).max(24).default(1),
});

async function buildTenantSnapshot(tenantId: string) {
  const [
    tenant,
    users,
    membershipPlans,
    subscriptions,
    payments,
    exercises,
    programs,
    workoutLogs,
    measurements,
    checkIns,
  ] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId } }),
    prisma.user.findMany({
      where: { tenantId },
      select: {
        id: true,
        tenantId: true,
        email: true,
        role: true,
        name: true,
        avatarUrl: true,
        active: true,
        assignedTrainerId: true,
        athleteProfile: true,
        trainerProfile: true,
        createdAt: true,
      },
    }),
    prisma.membershipPlan.findMany({ where: { tenantId } }),
    prisma.subscription.findMany({ where: { tenantId } }),
    prisma.payment.findMany({ where: { tenantId } }),
    prisma.exercise.findMany({ where: { tenantId, isGlobal: false } }),
    prisma.program.findMany({ where: { tenantId } }),
    prisma.workoutLog.findMany({ where: { tenantId }, orderBy: { createdAt: 'desc' }, take: 2000 }),
    prisma.measurement.findMany({ where: { tenantId }, orderBy: { createdAt: 'desc' }, take: 2000 }),
    prisma.checkIn.findMany({ where: { tenantId }, orderBy: { checkedInAt: 'desc' }, take: 2000 }),
  ]);

  return {
    app: 'TITAN_GYM_OS' as const,
    version: '1.0',
    tenantId,
    tenantSlug: tenant?.slug || tenantId,
    tenantName: tenant?.brandName || 'Titan Gym',
    exportedAt: new Date().toISOString(),
    counts: {
      users: users.length,
      membershipPlans: membershipPlans.length,
      subscriptions: subscriptions.length,
      payments: payments.length,
      exercises: exercises.length,
      programs: programs.length,
      workoutLogs: workoutLogs.length,
      measurements: measurements.length,
      checkIns: checkIns.length,
    },
    data: {
      tenant,
      users,
      membershipPlans,
      subscriptions,
      payments,
      exercises,
      programs,
      workoutLogs,
      measurements,
      checkIns,
    },
  };
}

export function registerBackupAndReportsRoutes(
  app: Express,
  deps: {
    requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
    requireRoles: (...roles: string[]) => (req: AuthedRequest, res: Response, next: NextFunction) => void;
  },
) {
  const { requireAuth, requireRoles } = deps;

  // ============================================================================
  // 1. MÓDULO DE RESPALDO Y RECUPERACIÓN MULTI-TENANT
  // ============================================================================

  app.get(
    '/api/gym/backup/export',
    requireAuth,
    requireRoles('gym_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const snapshot = await buildTenantSnapshot(tenantId);

      await appendAuditLog({
        tenantId,
        userId: req.currentUser?.id,
        userEmail: req.currentUser?.email,
        action: 'BACKUP_EXPORT_LOCAL',
        entity: 'TenantBackup',
        entityId: tenantId,
        metadata: { counts: snapshot.counts },
      });

      return res.json({ success: true, snapshot });
    }),
  );

  app.post(
    '/api/gym/backup/cloud',
    requireAuth,
    requireRoles('gym_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const url = process.env.SUPABASE_URL;
      const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!url || !key) {
        return res.status(400).json({
          success: false,
          message: 'SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY no están configurados en el servidor.',
        });
      }

      const snapshot = await buildTenantSnapshot(tenantId);
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const bucket = process.env.SUPABASE_BACKUP_BUCKET || 'tenant-backups';
      const storagePath = `${tenantId}/backup-${stamp}.json`;

      const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
      await supabase.storage.createBucket(bucket, { public: false }).catch(() => null);

      const jsonBuffer = Buffer.from(JSON.stringify(snapshot, null, 2), 'utf-8');
      const { error: uploadError } = await supabase.storage
        .from(bucket)
        .upload(storagePath, jsonBuffer, { contentType: 'application/json', upsert: true });

      if (uploadError) {
        return res.status(502).json({
          success: false,
          message: `Error subiendo respaldo a Supabase Storage: ${uploadError.message}`,
        });
      }

      const { data: signed } = await supabase.storage.from(bucket).createSignedUrl(storagePath, 3600);

      await appendAuditLog({
        tenantId,
        userId: req.currentUser?.id,
        userEmail: req.currentUser?.email,
        action: 'BACKUP_CLOUD_SAVED',
        entity: 'TenantBackup',
        entityId: storagePath,
        metadata: {
          bucket,
          storagePath,
          sizeKb: Math.round(jsonBuffer.byteLength / 1024),
          counts: snapshot.counts,
        },
      });

      return res.json({
        success: true,
        message: 'Respaldo guardado en Supabase Storage.',
        storagePath,
        downloadUrl: signed?.signedUrl || null,
        counts: snapshot.counts,
      });
    }),
  );

  app.get(
    '/api/gym/backup/history',
    requireAuth,
    requireRoles('gym_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const logs = await prisma.auditLog.findMany({
        where: {
          tenantId,
          action: { in: ['BACKUP_EXPORT_LOCAL', 'BACKUP_CLOUD_SAVED', 'BACKUP_RESTORED'] },
        },
        orderBy: { timestamp: 'desc' },
        take: 25,
      });

      return res.json({ success: true, history: logs });
    }),
  );

  app.post(
    '/api/gym/backup/restore',
    requireAuth,
    requireRoles('gym_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const parsed = backupPayloadSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: 'El archivo JSON no tiene una estructura válida de respaldo TITAN GYM OS.',
        });
      }

      const backup = parsed.data;
      if (backup.tenantId !== tenantId) {
        return res.status(403).json({
          success: false,
          message: 'Bloqueado por seguridad multi-tenant: este respaldo pertenece a otro gimnasio.',
        });
      }

      const existingUserIds = new Set(
        (await prisma.user.findMany({ where: { tenantId }, select: { id: true } })).map((u) => u.id),
      );

      let restoredPlans = 0;
      let restoredExercises = 0;
      let restoredPrograms = 0;
      let restoredSubscriptions = 0;
      let restoredPayments = 0;

      await prisma.$transaction(async (tx) => {
        for (const raw of backup.data.membershipPlans) {
          const id = String(raw.id || '');
          if (!id || !raw.name) continue;
          await tx.membershipPlan.upsert({
            where: { id },
            create: {
              id,
              tenantId,
              name: String(raw.name),
              description: raw.description ? String(raw.description) : null,
              price: Number(raw.price || 0),
              currency: String(raw.currency || 'USD'),
              billingCycle: String(raw.billingCycle || 'mensual'),
              sessionsPerWeek: Number(raw.sessionsPerWeek || 3),
              benefits: Array.isArray(raw.benefits) ? raw.benefits.map(String) : [],
              active: raw.active !== false,
            },
            update: {
              name: String(raw.name),
              description: raw.description ? String(raw.description) : null,
              price: Number(raw.price || 0),
              currency: String(raw.currency || 'USD'),
              billingCycle: String(raw.billingCycle || 'mensual'),
              sessionsPerWeek: Number(raw.sessionsPerWeek || 3),
              benefits: Array.isArray(raw.benefits) ? raw.benefits.map(String) : [],
              active: raw.active !== false,
            },
          });
          restoredPlans += 1;
        }

        for (const raw of backup.data.exercises) {
          const id = String(raw.id || '');
          if (!id || !raw.name || raw.isGlobal === true) continue;
          await tx.exercise.upsert({
            where: { id },
            create: {
              id,
              tenantId,
              name: String(raw.name),
              muscleGroup: String(raw.muscleGroup || 'General'),
              muscleGroupCode: String(raw.muscleGroupCode || 'full_body'),
              equipment: String(raw.equipment || 'Peso corporal'),
              mediaUrl: String(raw.mediaUrl || ''),
              mediaType: String(raw.mediaType || 'image'),
              instructions: String(raw.instructions || ''),
              isGlobal: false,
            },
            update: {
              name: String(raw.name),
              muscleGroup: String(raw.muscleGroup || 'General'),
              muscleGroupCode: String(raw.muscleGroupCode || 'full_body'),
              equipment: String(raw.equipment || 'Peso corporal'),
              mediaUrl: String(raw.mediaUrl || ''),
              mediaType: String(raw.mediaType || 'image'),
              instructions: String(raw.instructions || ''),
            },
          });
          restoredExercises += 1;
        }

        for (const raw of backup.data.programs) {
          const id = String(raw.id || '');
          if (!id || !raw.name) continue;
          await tx.program.upsert({
            where: { id },
            create: {
              id,
              tenantId,
              name: String(raw.name),
              description: raw.description ? String(raw.description) : null,
              category: String(raw.category || 'Fuerza & Hipertrofia'),
              level: String(raw.level || 'intermediate'),
              durationWeeks: Number(raw.durationWeeks || 4),
              goal: String(raw.goal || 'Acondicionamiento'),
              assignedAthleteIds: Array.isArray(raw.assignedAthleteIds)
                ? raw.assignedAthleteIds.map(String).filter((uid) => existingUserIds.has(uid))
                : [],
              createdByTrainerId: String(raw.createdByTrainerId || req.currentUser!.id),
              active: raw.active !== false,
              weeks: (raw.weeks ?? []) as Prisma.InputJsonValue,
            },
            update: {
              name: String(raw.name),
              description: raw.description ? String(raw.description) : null,
              category: String(raw.category || 'Fuerza & Hipertrofia'),
              level: String(raw.level || 'intermediate'),
              durationWeeks: Number(raw.durationWeeks || 4),
              goal: String(raw.goal || 'Acondicionamiento'),
              active: raw.active !== false,
              weeks: (raw.weeks ?? []) as Prisma.InputJsonValue,
            },
          });
          restoredPrograms += 1;
        }

        for (const raw of backup.data.subscriptions) {
          const id = String(raw.id || '');
          const userId = String(raw.userId || '');
          if (!id || !existingUserIds.has(userId)) continue;
          await tx.subscription.upsert({
            where: { id },
            create: {
              id,
              tenantId,
              userId,
              membershipPlanId: raw.membershipPlanId ? String(raw.membershipPlanId) : null,
              status: String(raw.status || 'active'),
              startsAt: raw.startsAt ? new Date(String(raw.startsAt)) : new Date(),
              expiresAt: raw.expiresAt ? new Date(String(raw.expiresAt)) : null,
              autoRenew: raw.autoRenew !== false,
            },
            update: {
              membershipPlanId: raw.membershipPlanId ? String(raw.membershipPlanId) : null,
              status: String(raw.status || 'active'),
              expiresAt: raw.expiresAt ? new Date(String(raw.expiresAt)) : null,
              autoRenew: raw.autoRenew !== false,
            },
          });
          restoredSubscriptions += 1;
        }

        for (const raw of backup.data.payments) {
          const id = String(raw.id || '');
          const userId = String(raw.userId || '');
          if (!id || !existingUserIds.has(userId)) continue;
          await tx.payment.upsert({
            where: { id },
            create: {
              id,
              tenantId,
              userId,
              subscriptionId: raw.subscriptionId ? String(raw.subscriptionId) : null,
              amount: Number(raw.amount || 0),
              currency: String(raw.currency || 'USD'),
              method: String(raw.method || 'efectivo'),
              status: String(raw.status || 'paid'),
              reference: raw.reference ? String(raw.reference) : null,
              paidAt: raw.paidAt ? new Date(String(raw.paidAt)) : new Date(),
              validUntil: raw.validUntil ? new Date(String(raw.validUntil)) : null,
              notes: raw.notes ? String(raw.notes) : null,
            },
            update: {
              amount: Number(raw.amount || 0),
              status: String(raw.status || 'paid'),
              method: String(raw.method || 'efectivo'),
              reference: raw.reference ? String(raw.reference) : null,
              validUntil: raw.validUntil ? new Date(String(raw.validUntil)) : null,
              notes: raw.notes ? String(raw.notes) : null,
            },
          });
          restoredPayments += 1;
        }
      });

      const summary = {
        restoredPlans,
        restoredExercises,
        restoredPrograms,
        restoredSubscriptions,
        restoredPayments,
      };

      await appendAuditLog({
        tenantId,
        userId: req.currentUser?.id,
        userEmail: req.currentUser?.email,
        action: 'BACKUP_RESTORED',
        entity: 'TenantBackup',
        entityId: tenantId,
        metadata: { sourceExportedAt: backup.exportedAt, ...summary },
      });

      return res.json({
        success: true,
        message: 'Restauración completada correctamente.',
        summary,
      });
    }),
  );

  // ============================================================================
  // 2. MÓDULO DE REPORTES OPERATIVOS Y FINANCIEROS
  // ============================================================================

  // A. Cartera de Atletas: Vigentes, Por Vencer e Impagos + Registro de Pago Rápido
  app.get(
    '/api/gym/reports/athletes-payments',
    requireAuth,
    requireRoles('gym_admin', 'staff'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const now = Date.now();
      const fiveDaysMs = 5 * 86400000;

      const [athletes, coaches, plans, subscriptions, payments] = await Promise.all([
        prisma.user.findMany({
          where: { tenantId, role: 'athlete' },
          select: {
            id: true,
            name: true,
            email: true,
            active: true,
            assignedTrainerId: true,
            athleteProfile: true,
            createdAt: true,
          },
          orderBy: { name: 'asc' },
        }),
        prisma.user.findMany({ where: { tenantId, role: { in: ['trainer', 'gym_admin'] } }, select: { id: true, name: true } }),
        prisma.membershipPlan.findMany({ where: { tenantId } }),
        prisma.subscription.findMany({ where: { tenantId }, orderBy: { createdAt: 'desc' } }),
        prisma.payment.findMany({ where: { tenantId }, orderBy: { paidAt: 'desc' } }),
      ]);

      const coachMap = new Map(coaches.map((c) => [c.id, c.name]));
      const planMap = new Map(plans.map((p) => [p.id, p]));
      const latestSubByUser = new Map<string, (typeof subscriptions)[number]>();
      for (const s of subscriptions) {
        if (!latestSubByUser.has(s.userId)) latestSubByUser.set(s.userId, s);
      }
      const latestPaymentByUser = new Map<string, (typeof payments)[number]>();
      for (const p of payments) {
        if (p.status === 'paid' && !latestPaymentByUser.has(p.userId)) latestPaymentByUser.set(p.userId, p);
      }

      const items = athletes.map((a) => {
        const prof = (a.athleteProfile || {}) as {
          membershipPlanId?: string;
          membershipStatus?: string;
          lastActiveAt?: string;
        };
        const sub = latestSubByUser.get(a.id);
        const lastPay = latestPaymentByUser.get(a.id);
        const planId = sub?.membershipPlanId || prof.membershipPlanId || '';
        const plan = planId ? planMap.get(planId) : undefined;

        const validUntilDate = sub?.expiresAt || lastPay?.validUntil || null;
        const validUntilMs = validUntilDate ? new Date(validUntilDate).getTime() : null;

        let billingStatus: 'vigente' | 'por_vencer' | 'impago' = 'vigente';
        let daysOverdue = 0;

        if (prof.membershipStatus === 'overdue' || sub?.status === 'overdue' || sub?.status === 'expired') {
          billingStatus = 'impago';
          daysOverdue = validUntilMs && validUntilMs < now ? Math.max(1, Math.ceil((now - validUntilMs) / 86400000)) : 1;
        } else if (validUntilMs !== null) {
          if (validUntilMs < now) {
            billingStatus = 'impago';
            daysOverdue = Math.max(1, Math.ceil((now - validUntilMs) / 86400000));
          } else if (validUntilMs - now <= fiveDaysMs) {
            billingStatus = 'por_vencer';
          }
        } else if (!lastPay && prof.membershipStatus !== 'active') {
          billingStatus = 'impago';
          daysOverdue = Math.max(1, Math.ceil((now - new Date(a.createdAt).getTime()) / 86400000));
        }

        const planPrice = plan?.price ?? 0;
        const pendingBalance = billingStatus === 'impago' ? planPrice : 0;

        return {
          athleteId: a.id,
          name: a.name,
          email: a.email,
          active: a.active,
          planId: plan?.id || null,
          planName: plan?.name || 'Sin plan asignado',
          planDescription: plan?.description || '',
          billingCycle: plan?.billingCycle || 'mensual',
          sessionsPerWeek: plan?.sessionsPerWeek ?? null,
          joinedAt: a.createdAt,
          coachName: a.assignedTrainerId ? (coachMap.get(a.assignedTrainerId) || 'Sin asignar') : 'Sin asignar',
          planPrice,
          currency: plan?.currency || 'USD',
          billingStatus,
          daysOverdue,
          pendingBalance,
          lastPaymentDate: lastPay?.paidAt || null,
          lastPaymentAmount: lastPay?.amount || 0,
          lastPaymentMethod: lastPay?.method || null,
          validUntil: validUntilDate,
        };
      });

      const summary = {
        totalAthletes: items.length,
        vigentes: items.filter((i) => i.billingStatus === 'vigente').length,
        porVencer: items.filter((i) => i.billingStatus === 'por_vencer').length,
        impagos: items.filter((i) => i.billingStatus === 'impago').length,
        totalPendingAmount: items.reduce((acc, i) => acc + i.pendingBalance, 0),
      };

      return res.json({ success: true, summary, items });
    }),
  );

  app.get(
    '/api/athlete/payments',
    requireAuth,
    requireRoles('athlete', 'gym_admin', 'staff', 'super_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const headerAthleteId = typeof req.headers['x-preview-athlete-id'] === 'string' ? req.headers['x-preview-athlete-id'].trim() : '';
      const headerAthleteNameRaw = typeof req.headers['x-preview-athlete-name'] === 'string' ? req.headers['x-preview-athlete-name'].trim() : '';
      const headerAthleteName = headerAthleteNameRaw ? decodeURIComponent(headerAthleteNameRaw) : '';
      const requestedUserId =
        (typeof req.query.userId === 'string' && req.query.userId.trim() ? req.query.userId.trim() : null) ||
        (headerAthleteId || null);
      const requestedName = (typeof req.query.athleteName === 'string' && req.query.athleteName.trim() ? req.query.athleteName.trim() : null) || (headerAthleteName || null);
      const canPreviewOther = ['gym_admin', 'staff', 'super_admin'].includes(req.auth!.role);

      let userId = requestedUserId && canPreviewOther ? requestedUserId : (req.currentUser?.id || req.auth!.sub);
      if (canPreviewOther && requestedName && userId === (req.currentUser?.id || req.auth!.sub)) {
        const previewTarget = await prisma.user.findFirst({
          where: {
            role: 'athlete',
            name: { equals: requestedName, mode: 'insensitive' as const },
          },
          select: { id: true },
        });
        if (previewTarget) {
          userId = previewTarget.id;
        }
      }
      const tenantId = req.auth!.tenantId;
      const athlete = await prisma.user.findFirst({
        where: { id: userId },
        select: { id: true, name: true, email: true, tenantId: true, athleteProfile: true },
      });
      if (!athlete) {
        return res.status(404).json({ success: false, message: 'Usuario no encontrado.' });
      }
      const matchedUsers = await prisma.user.findMany({
        where: {
          OR: [
            { id: athlete.id },
            { email: { equals: athlete.email.trim(), mode: 'insensitive' as const } },
            ...(athlete.name
              ? [{ name: { equals: athlete.name.trim(), mode: 'insensitive' as const }, tenantId: athlete.tenantId }]
              : []),
          ],
        },
        select: { id: true },
      });
      const candidateUserIds = Array.from(new Set([athlete.id, ...matchedUsers.map((u) => u.id)]));

      const payments = await prisma.payment.findMany({
        where: { userId: { in: candidateUserIds } },
        include: {
          subscription: {
            include: { membershipPlan: { select: { id: true, name: true, durationDays: true } } },
          },
        },
        orderBy: { paidAt: 'desc' },
      });
      return res.json({ success: true, athlete, payments });
    }),
  );

  app.get(
    '/api/gym/payments/athlete/:userId',
    requireAuth,
    requireRoles('gym_admin', 'staff', 'athlete'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const userId = String(req.params.userId || '');
      if (req.auth!.role === 'athlete' && (req.currentUser?.id || req.auth!.sub) !== userId) {
        return res.status(403).json({ success: false, message: 'No autorizado para ver pagos de otro atleta.' });
      }
      const athlete = await prisma.user.findFirst({
        where: { id: userId, tenantId, role: 'athlete' },
        select: { id: true, name: true, email: true, athleteProfile: true },
      });
      if (!athlete) {
        return res.status(404).json({ success: false, message: 'Atleta no encontrado.' });
      }
      const payments = await prisma.payment.findMany({
        where: { tenantId, userId },
        include: {
          subscription: {
            include: { membershipPlan: { select: { id: true, name: true, durationDays: true } } },
          },
        },
        orderBy: { paidAt: 'desc' },
      });
      return res.json({ success: true, athlete, payments });
    }),
  );

  app.delete(
    '/api/gym/payments/:paymentId',
    requireAuth,
    requireRoles('gym_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const rawId = req.params.paymentId;
      const paymentId = Array.isArray(rawId) ? String(rawId[0] || '').trim() : String(rawId || '').trim();
      const tenantId = req.auth!.tenantId;

      const payment = await prisma.payment.findFirst({
        where: req.auth!.role === 'super_admin' ? { id: paymentId } : { id: paymentId, tenantId },
      });
      if (!payment) {
        return res.status(404).json({ success: false, message: 'Pago no encontrado en este gimnasio.' });
      }

      await prisma.payment.delete({ where: { id: payment.id } });

      // Recalcular vigencia según el último pago válido restante del atleta
      const latestRemaining = await prisma.payment.findFirst({
        where: { tenantId, userId: payment.userId, status: 'paid' },
        orderBy: [{ validUntil: 'desc' }, { paidAt: 'desc' }],
      });

      const athlete = await prisma.user.findFirst({
        where: { id: payment.userId, tenantId },
      });

      if (athlete) {
        const prof = (athlete.athleteProfile || {}) as Record<string, unknown>;
        const nextValidUntil = latestRemaining?.validUntil ? new Date(latestRemaining.validUntil) : null;
        const isStillActive = Boolean(nextValidUntil && nextValidUntil.getTime() > Date.now());

        const sub = await prisma.subscription.findFirst({
          where: { tenantId, userId: athlete.id },
          orderBy: { createdAt: 'desc' },
        });
        if (sub) {
          await prisma.subscription.update({
            where: { id: sub.id },
            data: {
              status: isStillActive ? 'active' : 'expired',
              expiresAt: nextValidUntil,
            },
          });
        }

        await prisma.user.update({
          where: { id: athlete.id },
          data: {
            athleteProfile: {
              ...prof,
              status: isStillActive ? 'active' : 'inactive',
              endDate: nextValidUntil ? nextValidUntil.toISOString().slice(0, 10) : null,
            },
          },
        });
      }

      try {
        const actor = await prisma.user.findUnique({
          where: { id: (req.currentUser?.id || req.auth!.sub) },
          select: { email: true },
        });
        await prisma.auditLog.create({
          data: {
            id: `aud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            tenantId,
            userId: (req.currentUser?.id || req.auth!.sub),
            userEmail: actor?.email || 'admin@gym.local',
            action: 'payment.deleted',
            entity: 'payment',
            entityId: payment.id,
            metadata: {
              athleteId: payment.userId,
              amount: payment.amount,
              currency: payment.currency,
            },
          },
        });
      } catch (auditErr) {
        console.error('[payment.deleted] auditLog warning:', auditErr);
      }

      return res.json({ success: true, message: 'Pago eliminado y vigencia recalculada.' });
    }),
  );

  app.post(
    '/api/gym/payments',
    requireAuth,
    requireRoles('gym_admin', 'staff'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const parsed = registerPaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ success: false, message: 'Datos de pago inválidos.' });
      }

      const input = parsed.data;
      const athlete = await prisma.user.findFirst({ where: { id: input.userId, tenantId, role: 'athlete' } });
      if (!athlete) {
        return res.status(404).json({ success: false, message: 'Atleta no encontrado en este gimnasio.' });
      }

      const prof = (athlete.athleteProfile || {}) as Record<string, unknown>;
      const assignedPlanId = typeof prof.membershipPlanId === 'string' ? prof.membershipPlanId : null;
      const assignedPlan = assignedPlanId
        ? await prisma.membershipPlan.findFirst({ where: { id: assignedPlanId, tenantId } })
        : null;
      const cycleDays = assignedPlan?.durationDays || 30;

      let sub = await prisma.subscription.findFirst({
        where: { tenantId, userId: athlete.id },
        orderBy: { createdAt: 'desc' },
      });

      const now = Date.now();
      const profileEnd = typeof prof.endDate === 'string' ? Date.parse(prof.endDate) : NaN;
      const subEnd = sub?.expiresAt ? new Date(sub.expiresAt).getTime() : NaN;
      const currentExpiry = Math.max(
        now,
        Number.isFinite(profileEnd) ? profileEnd : 0,
        Number.isFinite(subEnd) ? subEnd : 0,
      );
      const validUntil = new Date(currentExpiry + input.monthsCovered * cycleDays * 86400000);

      if (sub) {
        sub = await prisma.subscription.update({
          where: { id: sub.id },
          data: { status: 'active', expiresAt: validUntil },
        });
      } else {
        sub = await prisma.subscription.create({
          data: {
            id: `sub-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            tenantId,
            userId: athlete.id,
            membershipPlanId: typeof prof.membershipPlanId === 'string' ? prof.membershipPlanId : null,
            status: 'active',
            startsAt: new Date(),
            expiresAt: validUntil,
          },
        });
      }

      const payment = await prisma.payment.create({
        data: {
          id: `pay-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          tenantId,
          userId: athlete.id,
          subscriptionId: sub.id,
          amount: input.amount,
          currency: input.currency,
          method: input.method,
          status: 'paid',
          reference: input.reference || null,
          paidAt: new Date(),
          validUntil,
          notes: input.notes || null,
        },
      });

      await prisma.user.update({
        where: { id: athlete.id },
        data: {
          active: true,
          athleteProfile: {
            ...prof,
            status: 'active',
            membershipStatus: 'active',
            endDate: validUntil.toISOString().slice(0, 10),
          } as Prisma.InputJsonValue,
        },
      });

      try {
        const actor = await prisma.user.findUnique({
          where: { id: (req.currentUser?.id || req.auth!.sub) },
          select: { email: true },
        });
        await prisma.auditLog.create({
          data: {
            id: `aud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            tenantId,
            userId: (req.currentUser?.id || req.auth!.sub),
            userEmail: actor?.email || 'admin@gym.local',
            action: 'PAYMENT_REGISTERED',
            entity: 'Payment',
            entityId: payment.id,
            metadata: { athleteId: athlete.id, athleteName: athlete.name, amount: input.amount, method: input.method },
          },
        });
      } catch (auditErr) {
        console.error('[PAYMENT_REGISTERED] auditLog warning:', auditErr);
      }

      return res.status(201).json({ success: true, message: 'Pago registrado y membresía activada.', payment });
    }),
  );

  // B. Rendimiento y Carga de Trabajo de Coaches
  app.get(
    '/api/gym/reports/coaches',
    requireAuth,
    requireRoles('gym_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const thirtyDaysAgoStr = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
      const sevenDaysAgo = Date.now() - 7 * 86400000;

      const [coaches, athletes, programs, recentLogs] = await Promise.all([
        prisma.user.findMany({
          where: { tenantId, role: 'trainer' },
          select: { id: true, name: true, email: true, active: true, trainerProfile: true },
          orderBy: { name: 'asc' },
        }),
        prisma.user.findMany({
          where: { tenantId, role: 'athlete' },
          select: { id: true, name: true, active: true, assignedTrainerId: true, athleteProfile: true, createdAt: true },
        }),
        prisma.program.findMany({
          where: { tenantId, active: true },
          select: { id: true, createdByTrainerId: true, assignedAthleteIds: true },
        }),
        prisma.workoutLog.findMany({
          where: { tenantId, completed: true, date: { gte: thirtyDaysAgoStr } },
          select: { athleteId: true, rpe: true, durationMin: true },
        }),
      ]);

      const report = coaches.map((c) => {
        const assigned = athletes.filter((a) => a.assignedTrainerId === c.id);
        const assignedIds = new Set(assigned.map((a) => a.id));
        const coachPrograms = programs.filter((p) => p.createdByTrainerId === c.id);
        const coachLogs = recentLogs.filter((l) => assignedIds.has(l.athleteId));

        const targetSessions = Math.max(1, assigned.length * 12);
        const adherencePct = assigned.length > 0 ? Math.min(100, Math.round((coachLogs.length / targetSessions) * 100)) : 0;

        const inactiveAssignedCount = assigned.filter((a) => {
          const prof = (a.athleteProfile || {}) as { lastActiveAt?: string };
          const lastTs = new Date(prof.lastActiveAt || a.createdAt).getTime();
          return lastTs < sevenDaysAgo;
        }).length;

        const rpeValues = coachLogs.map((l) => l.rpe).filter((v): v is number => typeof v === 'number');
        const avgRpe = rpeValues.length > 0 ? Math.round((rpeValues.reduce((a, b) => a + b, 0) / rpeValues.length) * 10) / 10 : null;

        return {
          coachId: c.id,
          name: c.name,
          email: c.email,
          active: c.active,
          assignedAthletesCount: assigned.length,
          activeProgramsCount: coachPrograms.length,
          completedSessions30d: coachLogs.length,
          adherencePct,
          inactiveAssignedCount,
          avgRpe,
        };
      });

      return res.json({ success: true, coaches: report });
    }),
  );

  // C. Ingresos y Caja por Período
  app.get(
    '/api/gym/reports/revenue',
    requireAuth,
    requireRoles('gym_admin'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const fromParam = typeof req.query.from === 'string' ? req.query.from : '';
      const toParam = typeof req.query.to === 'string' ? req.query.to : '';

      const fromDate = fromParam ? new Date(`${fromParam}T00:00:00.000Z`) : new Date(Date.now() - 30 * 86400000);
      const toDate = toParam ? new Date(`${toParam}T23:59:59.999Z`) : new Date();

      const payments = await prisma.payment.findMany({
        where: {
          tenantId,
          status: 'paid',
          paidAt: { gte: fromDate, lte: toDate },
        },
        include: {
          user: { select: { name: true, email: true } },
          subscription: { include: { membershipPlan: { select: { name: true } } } },
        },
        orderBy: { paidAt: 'desc' },
      });

      const totalCollected = payments.reduce((acc, p) => acc + p.amount, 0);
      const byMethodMap = new Map<string, { method: string; count: number; total: number }>();
      for (const p of payments) {
        const cur = byMethodMap.get(p.method) || { method: p.method, count: 0, total: 0 };
        cur.count += 1;
        cur.total += p.amount;
        byMethodMap.set(p.method, cur);
      }

      return res.json({
        success: true,
        range: { from: fromDate.toISOString().slice(0, 10), to: toDate.toISOString().slice(0, 10) },
        totalCollected,
        transactionsCount: payments.length,
        byMethod: Array.from(byMethodMap.values()),
        transactions: payments.map((p) => ({
          id: p.id,
          paidAt: p.paidAt,
          athleteName: p.user.name,
          athleteEmail: p.user.email,
          planName: p.subscription?.membershipPlan?.name || 'Membresía',
          method: p.method,
          reference: p.reference || '',
          amount: p.amount,
          currency: p.currency,
        })),
      });
    }),
  );

  // D. Asistencia, Retención y Progreso Físico
  app.get(
    '/api/gym/reports/attendance',
    requireAuth,
    requireRoles('gym_admin', 'staff'),
    asyncHandler(async (req: AuthedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const now = Date.now();
      const thirtyDaysAgo = new Date(now - 30 * 86400000);

      const [athletes, logs, checkIns, measurements] = await Promise.all([
        prisma.user.findMany({
          where: { tenantId, role: 'athlete' },
          select: { id: true, name: true, email: true, active: true, athleteProfile: true, createdAt: true },
          orderBy: { name: 'asc' },
        }),
        prisma.workoutLog.findMany({
          where: { tenantId, completed: true, createdAt: { gte: thirtyDaysAgo } },
          select: { athleteId: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
        }),
        prisma.checkIn.findMany({
          where: { tenantId, checkedInAt: { gte: thirtyDaysAgo } },
          select: { userId: true, checkedInAt: true },
          orderBy: { checkedInAt: 'desc' },
        }),
        prisma.measurement.findMany({
          where: { tenantId },
          select: { athleteId: true, weightKg: true, date: true },
          orderBy: { date: 'asc' },
        }),
      ]);

      const rows = athletes.map((a) => {
        const userLogs = logs.filter((l) => l.athleteId === a.id);
        const userChecks = checkIns.filter((c) => c.userId === a.id);
        const userMeas = measurements.filter((m) => m.athleteId === a.id);

        const lastActivityTs = Math.max(
          userLogs[0]?.createdAt ? new Date(userLogs[0].createdAt).getTime() : 0,
          userChecks[0]?.checkedInAt ? new Date(userChecks[0].checkedInAt).getTime() : 0,
        );

        const daysAbsent = lastActivityTs > 0
          ? Math.floor((now - lastActivityTs) / 86400000)
          : Math.floor((now - new Date(a.createdAt).getTime()) / 86400000);

        const weightDeltaKg =
          userMeas.length >= 2
            ? Math.round((userMeas[userMeas.length - 1].weightKg - userMeas[0].weightKg) * 10) / 10
            : null;

        return {
          athleteId: a.id,
          name: a.name,
          email: a.email,
          active: a.active,
          sessions30d: userLogs.length,
          checkIns30d: userChecks.length,
          lastActivityAt: lastActivityTs > 0 ? new Date(lastActivityTs).toISOString() : null,
          daysAbsent,
          riskLevel: daysAbsent >= 14 ? 'alto' : daysAbsent >= 7 ? 'medio' : 'optimo',
          latestWeightKg: userMeas.length > 0 ? userMeas[userMeas.length - 1].weightKg : null,
          weightDeltaKg,
        };
      });

      return res.json({ success: true, rows });
    }),
  );
}


