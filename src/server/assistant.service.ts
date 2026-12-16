import { prisma } from './prisma.ts';

export interface AssistantReply {
  answer: string;
  imageUrl?: string | null;
  suggestions: string[];
  escalateRecommended: boolean;
  isAfterHours: boolean;
}

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function checkAfterHours(now: Date = new Date()): boolean {
  const hour = now.getHours();
  return hour >= 21 || hour < 6;
}

export async function getActiveTenantKnowledge(tenantId: string | null) {
  if (!tenantId) return [];
  const now = new Date();
  return prisma.gymAssistantKnowledge.findMany({
    where: {
      tenantId,
      active: true,
      OR: [{ validUntil: null }, { validUntil: { gt: now } }],
    },
    orderBy: [{ category: 'asc' }, { createdAt: 'desc' }],
  });
}

export async function getAssistantQuickSuggestions(tenantId: string | null): Promise<string[]> {
  const knowledge = await getActiveTenantKnowledge(tenantId);
  const customTitles = knowledge.slice(0, 3).map((k) => k.title);
  const base = ['Mi membresía', 'Alternativa de ejercicio', 'Calcular 1RM', 'Planes disponibles'];
  return Array.from(new Set([...customTitles, ...base])).slice(0, 6);
}

export async function generateGymAssistantReply(params: {
  userId: string;
  tenantId: string | null;
  role: string;
  question: string;
}): Promise<AssistantReply> {
  const q = normalizeText(params.question);
  const isAfterHours = checkAfterHours();
  const afterHoursBanner = isAfterHours
    ? '\n\n🌙 *Nota nocturna (21:00 – 06:00):* Tu coach humano descansará hasta primera hora, pero si necesitas ajuste personalizado puedes presionar **"Enviar al Coach"** para dejárselo listo en su bandeja.'
    : '';

  const [tenant, activeKnowledge] = await Promise.all([
    params.tenantId
      ? prisma.tenant.findUnique({
          where: { id: params.tenantId },
          select: { brandName: true },
        })
      : Promise.resolve(null),
    getActiveTenantKnowledge(params.tenantId),
  ]);

  const gymName = tenant?.brandName || 'tu gimnasio';
  const defaultSuggestions = await getAssistantQuickSuggestions(params.tenantId);

  // 0. Prioridad 1: Fichas personalizadas del gimnasio (Horarios, Promociones, Flyers, FAQ)
  if (activeKnowledge.length > 0 && q.length >= 2) {
    let bestItem: (typeof activeKnowledge)[number] | null = null;
    let bestScore = 0;

    const qTokens = q.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
    const stem = (w: string) => w.replace(/(es|s)$/, '');

    for (const item of activeKnowledge) {
      let score = 0;
      const normTitle = normalizeText(item.title);
      const normCat = normalizeText(item.category);

      if (q === normTitle) score += 10;
      else if (normTitle.length >= 4 && (q.includes(normTitle) || normTitle.includes(q))) score += 6;

      if (normCat.length >= 4 && (q.includes(normCat) || qTokens.some((t) => stem(t) === stem(normCat)))) {
        score += 4;
      }

      for (const kw of item.keywords) {
        const normKw = normalizeText(kw);
        if (normKw.length >= 3) {
          if (q.includes(normKw) || qTokens.some((t) => stem(t) === stem(normKw))) {
            score += 5;
          }
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestItem = item;
      }
    }

    if (bestItem && bestScore >= 3) {
      const validNote = bestItem.validUntil
        ? `\n\n⏳ *Vigente hasta:* ${new Date(bestItem.validUntil).toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          })}`
        : '';

      return {
        answer:
          `📌 **${bestItem.title}** (${bestItem.category})\n\n` +
          `${bestItem.answer}` +
          validNote +
          afterHoursBanner,
        imageUrl: bestItem.imageUrl || null,
        suggestions: defaultSuggestions,
        escalateRecommended: false,
        isAfterHours,
      };
    }
  }

  // 1. Cálculo de 1RM y zonas de carga
  const rmMatch =
    q.match(/(\d+(?:[.,]\d+)?)\s*(?:kg|kilos|lb|libras)?\s*(?:x|a|por|en|con)?\s*(\d{1,2})\s*(?:rep|reps|repeticiones)/i) ||
    q.match(/(\d+(?:[.,]\d+)?)\s*x\s*(\d{1,2})/i);

  if (rmMatch || q.includes('1rm') || q.includes('repeticion maxima') || q.includes('porcentaje')) {
    if (rmMatch) {
      const weight = parseFloat(rmMatch[1].replace(',', '.'));
      const reps = Math.min(30, Math.max(1, parseInt(rmMatch[2], 10)));
      const oneRm = reps === 1 ? weight : Math.round(weight * (1 + reps / 30) * 10) / 10;
      const strength85 = Math.round(oneRm * 0.85 * 10) / 10;
      const hypertrophy75 = Math.round(oneRm * 0.75 * 10) / 10;
      const endurance65 = Math.round(oneRm * 0.65 * 10) / 10;

      return {
        answer:
          `📊 **Estimación de 1RM (Fórmula Epley):**\n` +
          `Con **${weight} kg × ${reps} reps**, tu repetición máxima teórica es **${oneRm} kg**.\n\n` +
          `• **Fuerza (85% · 3–5 reps):** ~${strength85} kg\n` +
          `• **Hipertrofia (75% · 8–12 reps):** ~${hypertrophy75} kg\n` +
          `• **Resistencia / Técnica (65% · 12–15 reps):** ~${endurance65} kg` +
          afterHoursBanner,
        suggestions: defaultSuggestions,
        escalateRecommended: false,
        isAfterHours,
      };
    }

    return {
      answer:
        `🧮 Escríbeme el peso y las repeticiones que hiciste (por ejemplo: **"80 kg a 8 reps"** o **"100x5"**) y te calculo al instante tu 1RM estimado y tus cargas de trabajo.` +
        afterHoursBanner,
      suggestions: ['80 kg a 8 reps', '60 kg a 10 reps', ...defaultSuggestions.slice(0, 2)],
      escalateRecommended: false,
      isAfterHours,
    };
  }

  // 2. Estado de membresía / vencimiento / pagos del usuario
  if (
    q.includes('membresia') ||
    q.includes('vence') ||
    q.includes('vencimiento') ||
    q.includes('estado') ||
    q.includes('pago') ||
    q.includes('cuota') ||
    q.includes('plan actual')
  ) {
    const [userRecord, latestSub] = await Promise.all([
      prisma.user.findUnique({
        where: { id: params.userId },
        select: { role: true, athleteProfile: true },
      }),
      prisma.subscription.findFirst({
        where: { userId: params.userId },
        orderBy: { createdAt: 'desc' },
        include: { membershipPlan: true },
      }),
    ]);

    const profileJson =
      userRecord?.athleteProfile && typeof userRecord.athleteProfile === 'object'
        ? (userRecord.athleteProfile as Record<string, unknown>)
        : {};

    if (!latestSub && params.role !== 'athlete') {
      return {
        answer:
          `Estás conectado con rol **${params.role}** en **${gymName}**. Las consultas de vencimiento de membresía aplican a cuentas de atletas.` +
          afterHoursBanner,
        suggestions: defaultSuggestions,
        escalateRecommended: false,
        isAfterHours,
      };
    }

    const planName =
      latestSub?.membershipPlan?.name ||
      (typeof profileJson.membershipPlanName === 'string' ? profileJson.membershipPlanName : 'Plan activo del gimnasio');
    const rawStatus =
      latestSub?.status ||
      (typeof profileJson.membershipStatus === 'string' ? profileJson.membershipStatus : 'active');
    const statusLabel = rawStatus === 'active' ? 'Activa' : rawStatus === 'expired' ? 'Vencida' : rawStatus;

    const rawEnd =
      latestSub?.expiresAt ||
      (typeof profileJson.membershipEndDate === 'string' ? profileJson.membershipEndDate : null);
    const endDateStr = rawEnd
      ? new Date(rawEnd).toLocaleDateString('es-ES', {
          day: '2-digit',
          month: 'long',
          year: 'numeric',
        })
      : 'Consultar en recepción';

    return {
      answer:
        `🪪 **Estado de tu Membresía en ${gymName}:**\n` +
        `• **Plan:** ${planName}\n` +
        `• **Estado:** ${statusLabel}\n` +
        `• **Vencimiento:** ${endDateStr}\n\n` +
        `Si necesitas renovar o reportar un comprobante, puedes enviárselo directamente al administrador o coach.` +
        afterHoursBanner,
      suggestions: defaultSuggestions,
      escalateRecommended: false,
      isAfterHours,
    };
  }

  // 3. Planes y tarifas disponibles del gimnasio
  if (q.includes('planes') || q.includes('precio') || q.includes('tarifa') || q.includes('costo') || q.includes('mensualidad')) {
    if (!params.tenantId) {
      return {
        answer: 'No tienes un gimnasio asociado para consultar planes.',
        suggestions: defaultSuggestions,
        escalateRecommended: false,
        isAfterHours,
      };
    }

    const plans = await prisma.membershipPlan.findMany({
      where: { tenantId: params.tenantId, active: true },
      orderBy: { price: 'asc' },
    });

    if (plans.length === 0) {
      return {
        answer: `Actualmente **${gymName}** no tiene planes públicos listados. Escribe al administrador para solicitar información personalizada.` + afterHoursBanner,
        suggestions: defaultSuggestions,
        escalateRecommended: true,
        isAfterHours,
      };
    }

    const list = plans
      .map(
        (p) =>
          `• **${p.name}** (${p.durationDays || 30} días): **$${p.price.toFixed(2)} ${p.currency || 'USD'}**${
            p.description ? ` — ${p.description}` : ''
          }`,
      )
      .join('\n');

    return {
      answer: `💳 **Planes Activos en ${gymName}:**\n${list}` + afterHoursBanner,
      suggestions: defaultSuggestions,
      escalateRecommended: false,
      isAfterHours,
    };
  }

  // 4. Alternativas de ejercicios por grupo muscular desde Exercise
  if (
    q.includes('alternativa') ||
    q.includes('reemplazo') ||
    q.includes('sustituir') ||
    q.includes('ocupada') ||
    q.includes('maquina') ||
    q.includes('ejercicio') ||
    q.includes('pecho') ||
    q.includes('espalda') ||
    q.includes('pierna') ||
    q.includes('hombro') ||
    q.includes('bicep') ||
    q.includes('tricep') ||
    q.includes('gluteo') ||
    q.includes('abdomen') ||
    q.includes('cardio')
  ) {
    const muscleMap: Array<{ keywords: string[]; label: string }> = [
      { keywords: ['pecho', 'pectoral', 'press banca'], label: 'Pecho' },
      { keywords: ['espalda', 'dorsal', 'remo', 'jalon', 'dominada'], label: 'Espalda' },
      { keywords: ['pierna', 'cuadricep', 'sentadilla', 'prensa', 'femoral', 'gluteo'], label: 'Pierna' },
      { keywords: ['hombro', 'deltoide', 'militar', 'lateral'], label: 'Hombro' },
      { keywords: ['bicep', 'curl'], label: 'Bíceps' },
      { keywords: ['tricep', 'copa', 'polea'], label: 'Tríceps' },
      { keywords: ['abdomen', 'core', 'plancha'], label: 'Abdomen' },
      { keywords: ['cardio', 'hiit', 'cinta', 'bici'], label: 'Cardio' },
    ];

    const matchedGroup = muscleMap.find((m) => m.keywords.some((kw) => q.includes(kw)));

    if (!matchedGroup) {
      return {
        answer:
          `🏋️ ¿Para qué grupo muscular necesitas una alternativa mientras se desocupa la máquina?\n` +
          `Elige uno abajo o dime por ejemplo: *"Alternativa para pecho"* o *"Pierna sin prensa"*.` +
          afterHoursBanner,
        suggestions: ['Alternativa pecho', 'Alternativa espalda', 'Alternativa pierna', 'Alternativa hombro'],
        escalateRecommended: false,
        isAfterHours,
      };
    }

    const exercises = await prisma.exercise.findMany({
      where: {
        OR: [{ tenantId: params.tenantId }, { isGlobal: true }],
        muscleGroup: { contains: matchedGroup.label, mode: 'insensitive' },
      },
      take: 5,
      orderBy: { name: 'asc' },
    });

    if (exercises.length === 0) {
      return {
        answer:
          `Para **${matchedGroup.label}**, puedes sustituir con variantes libres (mancuernas, barra o peso corporal) manteniendo el mismo rango de repeticiones y esfuerzo (RPE 7–8).` +
          afterHoursBanner,
        suggestions: defaultSuggestions,
        escalateRecommended: false,
        isAfterHours,
      };
    }

    const formatted = exercises
      .map((ex) => `• **${ex.name}** (${ex.equipment || 'Libre'})`)
      .join('\n');

    return {
      answer:
        `🔄 **Opciones disponibles para ${matchedGroup.label} en ${gymName}:**\n${formatted}\n\n` +
        `💡 *Tip:* Usa el temporizador de descanso en tu rutina para mantener la intensidad.` +
        afterHoursBanner,
      suggestions: defaultSuggestions,
      escalateRecommended: false,
      isAfterHours,
    };
  }

  // 5. Descansos entre series, RPE, dolor o dudas generales
  if (q.includes('descanso') || q.includes('cuanto tiempo') || q.includes('segundos') || q.includes('rpe')) {
    return {
      answer:
        `⏱️ **Guía Rápida de Descanso y Esfuerzo (RPE):**\n` +
        `• **Fuerza pesada (1–5 reps):** 2:30 a 4:00 min de descanso.\n` +
        `• **Hipertrofia (6–12 reps):** 90 a 120 seg de descanso.\n` +
        `• **Accesorios / Metabólico (12–20 reps):** 45 a 60 seg de descanso.\n` +
        `• **RPE 8:** Significa terminar la serie sintiendo que podías hacer **2 repeticiones más** con buena técnica.` +
        afterHoursBanner,
      suggestions: defaultSuggestions,
      escalateRecommended: false,
      isAfterHours,
    };
  }

  if (
    q.includes('horario') ||
    q.includes('abren') ||
    q.includes('cierran') ||
    q.includes('apertura') ||
    q.includes('cierre') ||
    q.includes('hora de atencion')
  ) {
    return {
      answer:
        `🕒 **Horarios de ${gymName}:**\n` +
        `Aún no hay una ficha de horarios publicada en el panel de este gimnasio. Puedes escribirle directamente al coach o administración para confirmar el horario vigente de apertura y clases.` +
        afterHoursBanner,
      suggestions: defaultSuggestions,
      escalateRecommended: true,
      isAfterHours,
    };
  }

  if (q.includes('dolor') || q.includes('lesion') || q.includes('molestia') || q.includes('cambiar rutina')) {
    return {
      answer:
        `🩺 **Seguridad ante todo:** Si sientes dolor agudo o articular (no fatiga muscular normal), **detén ese ejercicio de inmediato** y baja la carga.\n` +
        `Te recomiendo dejarle un mensaje directo a tu coach para que adapte ese movimiento en tu programa.` +
        afterHoursBanner,
      suggestions: defaultSuggestions,
      escalateRecommended: true,
      isAfterHours,
    };
  }

  // 6. Respuesta por defecto orientativa
  return {
    answer:
      `👋 ¡Hola! Soy el **Asistente 24/7 de ${gymName}**.\n` +
      `Puedo ayudarte al instante con:\n` +
      (activeKnowledge.length > 0
        ? `• **Información oficial del gym:** ${activeKnowledge.map((k) => k.title).join(', ')}.\n`
        : '') +
      `• **Tu membresía:** estado y fecha de vencimiento.\n` +
      `• **Alternativas de ejercicios:** si una máquina está ocupada.\n` +
      `• **Cálculo de 1RM y cargas:** dime peso y repeticiones (ej. *"80 kg a 8 reps"*).` +
      afterHoursBanner,
    suggestions: defaultSuggestions,
    escalateRecommended: isAfterHours,
    isAfterHours,
  };
}