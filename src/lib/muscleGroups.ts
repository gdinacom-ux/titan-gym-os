export const GRUPO_MUSCULAR_VALUES = [
  'PECHO',
  'ESPALDA',
  'HOMBROS',
  'BICEPS',
  'TRICEPS',
  'PIERNAS',
  'GLUTEOS',
  'CORE',
  'CARDIO',
  'CUERPO_COMPLETO',
  'MOVILIDAD',
] as const;

export type GrupoMuscular = (typeof GRUPO_MUSCULAR_VALUES)[number];

export interface MuscleGroupInfo {
  code: GrupoMuscular;
  label: string;
  badgeStyle: string;
  hex: string;
}

export const MUSCLE_GROUP_META: Record<GrupoMuscular, MuscleGroupInfo> = {
  PECHO: {
    code: 'PECHO',
    label: 'Pecho',
    badgeStyle: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    hex: '#FB7185',
  },
  ESPALDA: {
    code: 'ESPALDA',
    label: 'Espalda',
    badgeStyle: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    hex: '#38BDF8',
  },
  HOMBROS: {
    code: 'HOMBROS',
    label: 'Hombros',
    badgeStyle: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    hex: '#FBBF24',
  },
  BICEPS: {
    code: 'BICEPS',
    label: 'Bíceps',
    badgeStyle: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
    hex: '#818CF8',
  },
  TRICEPS: {
    code: 'TRICEPS',
    label: 'Tríceps',
    badgeStyle: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    hex: '#A78BFA',
  },
  PIERNAS: {
    code: 'PIERNAS',
    label: 'Piernas',
    badgeStyle: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    hex: '#34D399',
  },
  GLUTEOS: {
    code: 'GLUTEOS',
    label: 'Glúteos',
    badgeStyle: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30',
    hex: '#E879F9',
  },
  CORE: {
    code: 'CORE',
    label: 'Core',
    badgeStyle: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    hex: '#22D3EE',
  },
  CARDIO: {
    code: 'CARDIO',
    label: 'Cardio',
    badgeStyle: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
    hex: '#FB923C',
  },
  CUERPO_COMPLETO: {
    code: 'CUERPO_COMPLETO',
    label: 'Cuerpo Completo',
    badgeStyle: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
    hex: '#2DD4BF',
  },
  MOVILIDAD: {
    code: 'MOVILIDAD',
    label: 'Movilidad',
    badgeStyle: 'bg-lime-500/15 text-lime-300 border-lime-500/30',
    hex: '#A3E635',
  },
};

function stripAccents(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const KEYWORD_DICTIONARY: Array<{ group: GrupoMuscular; strong: string[]; ambiguous?: string[] }> = [
  {
    group: 'PECHO',
    strong: [
      'pecho',
      'pectoral',
      'pectorales',
      'chest',
      'bench',
      'bench press',
      'incline bench',
      'decline bench',
      'press banca',
      'press de banca',
      'banca plana',
      'banca inclinada',
      'banca declinada',
      'incline press',
      'decline press',
      'pec deck',
      'apertura',
      'aperturas',
      'chest fly',
      'cable fly',
      'cruce poleas',
      'crossover',
      'pushup',
      'push up',
      'flexiones',
      'lagartijas',
    ],
    ambiguous: ['press', 'fly', 'flies', 'pullover', 'fondos'],
  },
  {
    group: 'ESPALDA',
    strong: [
      'espalda',
      'back',
      'dorsal',
      'dorsales',
      'lat pulldown',
      'pulldown',
      'jalon',
      'remo',
      'barbell row',
      'dumbbell row',
      'cable row',
      'pendlay',
      'dominada',
      'dominadas',
      'pullup',
      'pull up',
      'chin up',
      'chinup',
      'trapecio',
      'shrug',
      'encogimiento',
      'face pull',
      'facepull',
      'hiperextension',
      'lumbar',
    ],
    ambiguous: ['row', 'deadlift', 'peso muerto', 'pull'],
  },
  {
    group: 'HOMBROS',
    strong: [
      'hombro',
      'hombros',
      'shoulder',
      'shoulders',
      'deltoid',
      'deltoides',
      'delts',
      'press militar',
      'military press',
      'overhead press',
      'ohp',
      'arnold',
      'elevacion lateral',
      'elevaciones laterales',
      'lateral raise',
      'front raise',
      'elevacion frontal',
      'pajaros',
      'rear delt',
      'upright row',
      'remo al menton',
    ],
    ambiguous: ['raise', 'press'],
  },
  {
    group: 'BICEPS',
    strong: [
      'bicep',
      'biceps',
      'curl biceps',
      'curl de biceps',
      'curl barra',
      'curl mancuerna',
      'curl martillo',
      'hammer curl',
      'preacher curl',
      'predicador',
      'banco scott',
      'concentrado',
      'concentration curl',
      'zottman',
      'spider curl',
    ],
    ambiguous: ['curl'],
  },
  {
    group: 'TRICEPS',
    strong: [
      'tricep',
      'triceps',
      'pushdown',
      'extension tricep',
      'extensiones triceps',
      'press frances',
      'rompecraneos',
      'skullcrusher',
      'skull crusher',
      'patada tricep',
      'kickback tricep',
      'fondos triceps',
      'close grip bench',
      'agarre cerrado',
      'cuerda triceps',
    ],
    ambiguous: ['fondos', 'dip', 'dips', 'extension'],
  },
  {
    group: 'PIERNAS',
    strong: [
      'pierna',
      'piernas',
      'leg',
      'legs',
      'cuadriceps',
      'quad',
      'quads',
      'sentadilla',
      'squat',
      'front squat',
      'back squat',
      'hack squat',
      'prensa piernas',
      'leg press',
      'zancada',
      'zancadas',
      'lunge',
      'lunges',
      'bulgara',
      'bulgarian',
      'isquio',
      'isquios',
      'isquiosural',
      'hamstring',
      'curl femoral',
      'leg curl',
      'leg extension',
      'extension cuadriceps',
      'gemelo',
      'gemelos',
      'pantorrilla',
      'calf',
      'calves',
      'aductor',
      'abductor',
      'peso muerto rumano',
      'rdl',
    ],
    ambiguous: ['peso muerto', 'deadlift', 'step up'],
  },
  {
    group: 'GLUTEOS',
    strong: [
      'gluteo',
      'gluteos',
      'glute',
      'glutes',
      'hip thrust',
      'puente gluteo',
      'glute bridge',
      'patada gluteo',
      'glute kickback',
      'frog pump',
      'clamshell',
      'abduccion cadera',
      'good morning',
      'buenos dias',
    ],
    ambiguous: ['kickback', 'step up', 'rdl'],
  },
  {
    group: 'CORE',
    strong: [
      'core',
      'abdomen',
      'abdominal',
      'abdominales',
      'abs',
      'crunch',
      'plancha',
      'plank',
      'side plank',
      'rueda abdominal',
      'ab wheel',
      'russian twist',
      'twist ruso',
      'leg raise',
      'elevacion piernas',
      'toes to bar',
      'pallof',
      'dragon flag',
      'hollow',
      'v up',
      'sit up',
      'situp',
      'oblicuo',
      'oblicuos',
      'dead bug',
      'bird dog',
    ],
  },
  {
    group: 'CARDIO',
    strong: [
      'cardio',
      'hiit',
      'sprint',
      'correr',
      'running',
      'treadmill',
      'cinta',
      'bici',
      'bike',
      'spinning',
      'assault',
      'airbike',
      'remo ergometro',
      'rower',
      'cuerda',
      'saltar cuerda',
      'jump rope',
      'double under',
      'burpee',
      'burpees',
      'jumping jack',
      'mountain climber',
      'trineo',
      'sled',
      'prowler',
      'battle rope',
      'box jump',
      'salto cajon',
      'skierg',
    ],
  },
  {
    group: 'CUERPO_COMPLETO',
    strong: [
      'cuerpo completo',
      'full body',
      'fullbody',
      'thruster',
      'thrusters',
      'clean and jerk',
      'power clean',
      'snatch',
      'arranque',
      'envion',
      'devil press',
      'turkish get up',
      'tgu',
      'wall ball',
      'farmer walk',
      'paseo granjero',
      'man maker',
      'kettlebell swing',
      'kb swing',
      'swing ruso',
    ],
  },
  {
    group: 'MOVILIDAD',
    strong: [
      'movilidad',
      'mobility',
      'estiramiento',
      'stretch',
      'stretching',
      'foam roller',
      'yoga',
      'rotacion toracica',
      'thoracic',
      'world greatest',
      'dislocacion',
      'calentamiento',
      'warmup',
      'warm up',
      'cat cow',
      'gato camello',
      '90 90',
      'pigeon',
      'flexibilidad',
      'tobillo movilidad',
    ],
  },
];

export function normalizeGrupoMuscular(raw?: string | null): GrupoMuscular | null {
  if (!raw) return null;
  const upper = raw.trim().toUpperCase().replace(/\s+/g, '_');
  if ((GRUPO_MUSCULAR_VALUES as readonly string[]).includes(upper)) {
    return upper as GrupoMuscular;
  }
  const clean = stripAccents(raw);
  if (clean.includes('cuerpo completo') || clean.includes('full body')) return 'CUERPO_COMPLETO';
  if (clean.includes('movilidad') || clean.includes('estiramiento') || clean.includes('mobility')) return 'MOVILIDAD';
  if (clean.includes('cardio') || clean.includes('metabolic') || clean.includes('potencia') || clean.includes('trineo')) return 'CARDIO';
  if (clean.includes('gluteo') && !clean.includes('cuadriceps') && !clean.includes('isquio')) return 'GLUTEOS';
  if (clean.includes('pierna') || clean.includes('cuadriceps') || clean.includes('isquio') || clean.includes('femoral') || clean.includes('gemelo')) return 'PIERNAS';
  if (clean.includes('pecho') || clean.includes('pectoral')) return 'PECHO';
  if (clean.includes('espalda') || clean.includes('dorsal')) return 'ESPALDA';
  if (clean.includes('hombro') || clean.includes('deltoid')) return 'HOMBROS';
  if (clean.includes('bicep')) return 'BICEPS';
  if (clean.includes('tricep')) return 'TRICEPS';
  if (clean.includes('core') || clean.includes('abdom') || clean.includes('cadena posterior')) return 'CORE';
  return null;
}

export type DetectionStatus = 'detected' | 'review' | 'unclassified';

export interface MuscleDetectionResult {
  muscleGroup: GrupoMuscular | '';
  status: DetectionStatus;
  reason: string;
  suggestedName: string;
}

const PREFIX_STRIP_WORDS = new Set([
  'pecho',
  'pectoral',
  'chest',
  'espalda',
  'back',
  'dorsal',
  'hombro',
  'hombros',
  'shoulder',
  'shoulders',
  'bicep',
  'biceps',
  'tricep',
  'triceps',
  'pierna',
  'piernas',
  'leg',
  'legs',
  'gluteo',
  'gluteos',
  'glute',
  'glutes',
  'core',
  'abs',
  'abdomen',
  'cardio',
  'movilidad',
  'mobility',
  'fullbody',
  'cuerpo_completo',
]);

export function buildSuggestedExerciseName(filename: string): string {
  const base = filename.replace(/\.[^/.]+$/, '');
  const parts = base
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

  if (parts.length > 1 && PREFIX_STRIP_WORDS.has(stripAccents(parts[0]))) {
    parts.shift();
  }

  return parts
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ')
    .trim() || 'Ejercicio Nuevo';
}

export function detectMuscleGroupFromFile(filename: string, relativePath?: string): MuscleDetectionResult {
  const suggestedName = buildSuggestedExerciseName(filename);

  // 1. Check folder path segments first (excluding filename itself)
  if (relativePath && relativePath.includes('/')) {
    const folders = relativePath.split('/').slice(0, -1).map(stripAccents);
    for (const folder of folders) {
      const folderNorm = normalizeGrupoMuscular(folder);
      if (folderNorm) {
        return {
          muscleGroup: folderNorm,
          status: 'detected',
          reason: `Carpeta "/${folder}"`,
          suggestedName,
        };
      }
      for (const entry of KEYWORD_DICTIONARY) {
        if (entry.strong.some((kw) => folder.includes(kw))) {
          return {
            muscleGroup: entry.group,
            status: 'detected',
            reason: `Carpeta "/${folder}"`,
            suggestedName,
          };
        }
      }
    }
  }

  // 2. Analyze filename tokens and phrase hits
  const normalizedFilename = stripAccents(filename.replace(/\.[^/.]+$/, '').replace(/[_.-]+/g, ' '));
  const padded = ` ${normalizedFilename} `;

  const strongMatches: Array<{ group: GrupoMuscular; keyword: string }> = [];
  const ambiguousMatches: Array<{ group: GrupoMuscular; keyword: string }> = [];

  for (const entry of KEYWORD_DICTIONARY) {
    // Check explicit enum token match first
    const enumAsWord = stripAccents(entry.group.replace('_', ' '));
    if (padded.includes(` ${enumAsWord} `)) {
      strongMatches.push({ group: entry.group, keyword: entry.group });
      continue;
    }

    for (const kw of entry.strong) {
      if (padded.includes(` ${kw} `) || (kw.length >= 5 && normalizedFilename.includes(kw))) {
        strongMatches.push({ group: entry.group, keyword: kw });
        break;
      }
    }

    if (entry.ambiguous) {
      for (const kw of entry.ambiguous) {
        if (padded.includes(` ${kw} `)) {
          ambiguousMatches.push({ group: entry.group, keyword: kw });
          break;
        }
      }
    }
  }

  const uniqueStrongGroups = Array.from(new Set(strongMatches.map((m) => m.group)));
  if (uniqueStrongGroups.length === 1) {
    return {
      muscleGroup: uniqueStrongGroups[0],
      status: 'detected',
      reason: `Coincidencia: "${strongMatches[0].keyword}"`,
      suggestedName,
    };
  }

  if (uniqueStrongGroups.length > 1) {
    return {
      muscleGroup: uniqueStrongGroups[0],
      status: 'review',
      reason: `Múltiples coincidencias (${uniqueStrongGroups.map((g) => MUSCLE_GROUP_META[g].label).join(' / ')})`,
      suggestedName,
    };
  }

  const uniqueAmbGroups = Array.from(new Set(ambiguousMatches.map((m) => m.group)));
  if (uniqueAmbGroups.length >= 1) {
    return {
      muscleGroup: uniqueAmbGroups[0],
      status: 'review',
      reason: `Término genérico "${ambiguousMatches[0].keyword}" — confirmar grupo`,
      suggestedName,
    };
  }

  return {
    muscleGroup: '',
    status: 'unclassified',
    reason: 'Sin coincidencia automática',
    suggestedName,
  };
}
