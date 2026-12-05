import 'dotenv/config';
import type { Prisma } from '@prisma/client';
import { ensureDatabaseConnection, pgPool, prisma } from '../src/server/prisma.ts';
import { buildSeedDatabase } from '../src/server/seedData.ts';

async function main() {
  await ensureDatabaseConnection();
  const seed = buildSeedDatabase();
  console.log('Iniciando seed de TITAN GYM OS en PostgreSQL/Supabase...');

  for (const plan of seed.subscriptionPlans) {
    await prisma.subscriptionPlan.upsert({
      where: { code: plan.code },
      create: {
        id: plan.id,
        code: plan.code,
        name: plan.name,
        audience: plan.audience,
        priceUsd: plan.priceUsd,
        billingCycle: plan.billingCycle,
        maxAthletes: plan.maxAthletes,
        features: plan.features,
        highlight: plan.highlight,
        active: plan.active,
        sortOrder: plan.sortOrder,
      },
      update: {},
    });
  }

  for (const t of seed.tenants) {
    await prisma.tenant.upsert({
      where: { slug: t.slug },
      create: {
        id: t.id,
        slug: t.slug,
        brandName: t.brandName,
        shortName: t.shortName,
        logoUrl: t.logoUrl,
        faviconUrl: t.faviconUrl,
        palette: t.palette as unknown as Prisma.InputJsonValue,
        typography: t.typography,
        customDomain: t.customDomain ?? null,
        phone: t.phone,
        contactEmail: t.contactEmail,
        address: t.address,
        timezone: t.timezone,
        currency: t.currency,
        language: t.language,
        plan: t.plan,
        status: t.status,
        trialEndsAt: t.trialEndsAt ? new Date(t.trialEndsAt) : null,
        config: t.config as unknown as Prisma.InputJsonValue,
        createdAt: new Date(t.createdAt),
      },
      update: {},
    });
  }

  for (const mp of seed.membershipPlans) {
    await prisma.membershipPlan.upsert({
      where: { id: mp.id },
      create: {
        id: mp.id,
        tenantId: mp.tenantId,
        name: mp.name,
        description: mp.description,
        price: mp.price,
        currency: mp.currency,
        billingCycle: mp.billingCycle,
        sessionsPerWeek: mp.sessionsPerWeek,
        benefits: mp.benefits,
        active: mp.active,
        createdAt: new Date(mp.createdAt),
      },
      update: {},
    });
  }

  for (const u of seed.users) {
    const normalizedEmail = u.email.trim().toLowerCase();
    const existing = await prisma.user.findFirst({
      where: {
        OR: [
          { email: { equals: normalizedEmail, mode: 'insensitive' } },
          { id: u.id },
        ],
      },
      select: { id: true },
    });

    const targetId = existing?.id ?? u.id;
    const isSuperAdmin = u.role === 'super_admin';

    await prisma.user.upsert({
      where: { id: targetId },
      create: {
        id: targetId,
        tenantId: isSuperAdmin ? null : u.tenantId,
        email: normalizedEmail,
        passwordHash: u.passwordHash,
        salt: u.salt,
        mustChangePassword: false,
        role: u.role,
        name: u.name,
        avatarUrl: u.avatarUrl,
        active: u.active,
        assignedTrainerId: u.assignedTrainerId ?? null,
        athleteProfile: u.athleteProfile
          ? (u.athleteProfile as unknown as Prisma.InputJsonValue)
          : undefined,
        trainerProfile: u.trainerProfile
          ? (u.trainerProfile as unknown as Prisma.InputJsonValue)
          : undefined,
        createdAt: new Date(u.createdAt),
      },
      update: isSuperAdmin
        ? {
            email: normalizedEmail,
            tenantId: null,
            role: 'super_admin',
            active: true,
            name: u.name,
            salt: u.salt,
            passwordHash: u.passwordHash,
            mustChangePassword: false,
          }
        : {},
    });
  }

  for (const ex of seed.exercises) {
    await prisma.exercise.upsert({
      where: { id: ex.id },
      create: {
        id: ex.id,
        tenantId: ex.tenantId,
        name: ex.name,
        muscleGroup: ex.muscleGroup,
        muscleGroupCode: ex.muscleGroupCode || 'CUERPO_COMPLETO',
        equipment: ex.equipment,
        mediaUrl: ex.mediaUrl,
        mediaType: ex.mediaType,
        instructions: ex.instructions,
        isGlobal: ex.isGlobal,
        replacesGlobalId: ex.replacesGlobalId ?? null,
        createdById: ex.createdById ?? null,
      },
      update: {},
    });
  }

  for (const p of seed.programs) {
    await prisma.program.upsert({
      where: { id: p.id },
      create: {
        id: p.id,
        tenantId: p.tenantId,
        name: p.name,
        description: p.description,
        durationWeeks: p.durationWeeks,
        goal: p.goal,
        assignedAthleteIds: p.assignedAthleteIds,
        createdByTrainerId: p.createdByTrainerId,
        weeks: p.weeks as unknown as Prisma.InputJsonValue,
      },
      update: {},
    });
  }

  for (const l of seed.workoutLogs) {
    await prisma.workoutLog.upsert({
      where: { id: l.id },
      create: {
        id: l.id,
        tenantId: l.tenantId,
        athleteId: l.athleteId,
        programId: l.programId,
        dayId: l.dayId,
        sessionName: l.sessionName,
        date: l.date,
        completedPrescriptionIds: l.completedPrescriptionIds,
        completed: l.completed,
        rpe: l.rpe ?? null,
        notes: l.notes ?? null,
        durationMin: l.durationMin ?? null,
        synced: l.synced ?? true,
        createdAt: new Date(l.createdAt),
      },
      update: {},
    });
  }

  for (const m of seed.measurements) {
    await prisma.measurement.upsert({
      where: { id: m.id },
      create: {
        id: m.id,
        tenantId: m.tenantId,
        athleteId: m.athleteId,
        date: m.date,
        weightKg: m.weightKg,
        bodyFatPct: m.bodyFatPct ?? null,
        waistCm: m.waistCm ?? null,
      },
      update: {},
    });
  }

  for (const c of seed.conversations) {
    await prisma.conversation.upsert({
      where: { id: c.id },
      create: {
        id: c.id,
        tenantId: c.tenantId,
        participantIds: c.participantIds,
        lastMessageAt: new Date(c.lastMessageAt),
        lastMessagePreview: c.lastMessagePreview,
      },
      update: {},
    });
  }

  for (const msg of seed.messages) {
    await prisma.message.upsert({
      where: { id: msg.id },
      create: {
        id: msg.id,
        tenantId: msg.tenantId,
        conversationId: msg.conversationId,
        senderId: msg.senderId,
        receiverId: msg.receiverId,
        body: msg.body,
        mediaUrl: msg.mediaUrl ?? null,
        mediaKind: msg.mediaKind ?? null,
        readAt: msg.readAt ? new Date(msg.readAt) : null,
        createdAt: new Date(msg.createdAt),
      },
      update: {},
    });
  }

  for (const aud of seed.auditLogs) {
    await prisma.auditLog.upsert({
      where: { id: aud.id },
      create: {
        id: aud.id,
        tenantId: aud.tenantId,
        userId: aud.userId,
        userEmail: aud.userEmail,
        action: aud.action,
        entity: aud.entity,
        entityId: aud.entityId,
        metadata: (aud.metadata ?? {}) as Prisma.InputJsonValue,
        ip: aud.ip,
        timestamp: new Date(aud.timestamp),
      },
      update: {},
    });
  }

  console.log('Seed completado con éxito.');
}

main()
  .catch((err) => {
    console.error('Error ejecutando seed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pgPool.end();
  });
