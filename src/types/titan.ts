import type { GrupoMuscular } from '../lib/muscleGroups';

export type { GrupoMuscular };

export type Role = 'super_admin' | 'gym_admin' | 'trainer' | 'athlete' | 'staff';

export type PlanTier = string;

export type TenantStatus = 'trial' | 'active' | 'suspended';

export interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  audience: string;
  priceUsd: number;
  durationDays?: number;
  billingCycle: 'monthly' | 'annual';
  maxAthletes: number;
  features: string[];
  highlight: boolean;
  active: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface MembershipPlan {
  id: string;
  tenantId: string;
  name: string;
  description: string;
  price: number;
  currency: 'USD' | 'EUR' | 'COP' | 'MXN';
  billingCycle: 'mensual' | 'trimestral' | 'semestral' | 'anual' | 'paquete';
  durationDays?: number;
  sessionsPerWeek: number;
  benefits: string[];
  features?: string[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TenantPalette {
  primary: string;
  accent: string;
  background: string;
  surface: string;
  text: string;
}

export interface TenantConfig {
  leaderboardOptIn: boolean;
  autoDeloadRpe: boolean;
  allowGoogleAuth: boolean;
  maxAthletes: number;
  complianceRegion: 'GDPR' | 'COL_1581' | 'MX_LFPDPPP';
  termsTitle?: string;
  termsContent?: string;
  privacyTitle?: string;
  privacyContent?: string;
  legalVersion?: string;
  legalUpdatedAt?: string;
  waiverEnabled?: boolean;
  waiverTitle?: string;
  waiverContent?: string;
  waiverVersion?: string;
}

export interface Tenant {
  id: string;
  slug: string;
  name?: string;
  brandName: string;
  shortName: string;
  primaryColor?: string;
  logoUrl: string;
  faviconUrl: string;
  palette: TenantPalette;
  typography: 'Barlow Condensed' | 'Oswald' | 'Outfit' | 'Plus Jakarta Sans';
  customDomain?: string;
  phone: string;
  contactEmail: string;
  address: string;
  timezone: string;
  currency: 'USD' | 'EUR' | 'COP' | 'MXN';
  language: 'es' | 'en' | 'pt';
  plan: PlanTier;
  status: TenantStatus;
  trialEndsAt: string;
  createdAt: string;
  config: TenantConfig;
}

export interface AthleteProfile {
  phone?: string;
  age: number;
  weightKg: number;
  heightCm: number;
  goal: string;
  injuries: string;
  level: 'beginner' | 'intermediate' | 'elite';
  privateCoachNotes: string;
  leaderboardOptIn: boolean;
  consentProgressPhotos: boolean;
  membershipStatus: 'active' | 'overdue' | 'paused';
  membershipPlanId?: string;
  waiverAcceptedAt?: string;
  waiverVersion?: string;
  lastActiveAt: string;
}

export interface TrainerProfile {
  specialty: string;
  bio: string;
  certifications: string[];
}

export interface User {
  id: string;
  tenantId: string;
  email: string;
  role: Role;
  name: string;
  avatarUrl: string;
  active: boolean;
  mustChangePassword?: boolean;
  acceptedTermsAt?: string | null;
  termsVersion?: string | null;
  assignedTrainerId?: string;
  endDate?: string;
  subscription?: { expiresAt?: string; planId?: string; status?: string };
  athleteProfile?: AthleteProfile;
  trainerProfile?: TrainerProfile;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  tenantId: string;
  userId: string;
  subscriptionId?: string | null;
  amount: number;
  currency: string;
  method: string;
  status: string;
  reference?: string | null;
  paidAt: string;
  validUntil?: string | null;
  notes?: string | null;
}

export interface CheckInRecord {
  id: string;
  tenantId: string;
  userId: string;
  method: string;
  checkedInAt: string;
  notes?: string | null;
}

export interface SuperAdminUserItem {
  id: string;
  tenantId: string | null;
  tenantName: string;
  tenantSlug: string | null;
  email: string;
  name: string;
  role: Role;
  active: boolean;
  mustChangePassword: boolean;
  createdAt: string;
}

export interface Exercise {
  id: string;
  tenantId: string | null;
  name: string;
  muscleGroup: string;
  muscleGroupCode?: GrupoMuscular;
  equipment: string;
  mediaUrl: string;
  gifUrl?: string;
  mediaType: 'image' | 'gif' | 'video';
  instructions: string;
  isGlobal: boolean;
  replacesGlobalId?: string;
  createdById?: string;
  createdAt?: string;
}

export interface Prescription {
  id: string;
  exerciseId: string;
  sets: number;
  reps: string;
  weightKg: number;
  restSec: number;
  restSeconds?: number;
  tempo: string;
  rpe?: string;
  targetWeight?: string;
  notes: string;
  order: number;
  exercise?: Exercise;
}

export interface ProgramDay {
  id: string;
  dayOfWeek: number; // 1 = Mon .. 7 = Sun
  sessionName: string;
  description?: string;
  type: 'fuerza' | 'wod' | 'descanso' | 'hipertrofia';
  prescriptions: Prescription[];
}

export interface ProgramWeek {
  id: string;
  weekNumber: number;
  days: ProgramDay[];
}

export interface Program {
  id: string;
  tenantId: string;
  name: string;
  description: string;
  category?: string;
  level?: 'beginner' | 'intermediate' | 'elite';
  durationWeeks: number;
  goal: string;
  active?: boolean;
  assignedAthleteIds: string[];
  createdByTrainerId: string;
  weeks: ProgramWeek[];
  createdAt?: string;
  updatedAt: string;
}

export interface WorkoutLog {
  id: string;
  tenantId: string;
  athleteId: string;
  programId: string;
  dayId: string;
  sessionName: string;
  date: string; // YYYY-MM-DD
  completedPrescriptionIds: string[];
  completed: boolean;
  rpe?: number;
  notes?: string;
  durationMin?: number;
  synced?: boolean;
  createdAt: string;
}

export interface Measurement {
  id: string;
  tenantId: string;
  athleteId: string;
  date: string;
  weightKg: number;
  bodyFatPct: number;
  waistCm?: number;
  chestCm?: number;
  armCm?: number;
  photoUrl?: string;
}

export interface Message {
  id: string;
  tenantId: string;
  conversationId: string;
  senderId: string;
  receiverId: string;
  body: string;
  mediaUrl?: string;
  mediaKind?: 'image' | 'audio' | 'video';
  readAt?: string;
  createdAt: string;
}

export interface Conversation {
  id: string;
  tenantId: string;
  participantIds: string[];
  lastMessageAt: string;
  lastMessagePreview: string;
}

export interface AuditLog {
  id: string;
  tenantId: string;
  userId: string;
  userEmail: string;
  action: string;
  entity: string;
  entityId: string;
  metadata?: Record<string, unknown>;
  ip: string;
  timestamp: string;
}

export interface SuperAdminMetrics {
  totalTenants: number;
  activeTenants: number;
  trialTenants: number;
  totalAthletesCount: number;
  totalTrainersCount: number;
  estimatedMrrUsd: number;
  planDistribution: Array<{ plan: PlanTier; count: number }>;
  tenants: Array<{
    id: string;
    slug: string;
    brandName: string;
    plan: PlanTier;
    status: TenantStatus;
    athletesCount: number;
    trainersCount: number;
    createdAt: string;
    trialEndsAt: string;
  }>;
}

export interface GymAudioTrack {
  id: string;
  tenantId: string;
  title: string;
  artist?: string | null;
  category: string;
  sourceType: 'mp3' | 'stream' | string;
  audioUrl: string;
  storagePath?: string | null;
  fileSizeBytes: number;
  bpm?: number | null;
  isActive: boolean;
  createdAt: string;
}
