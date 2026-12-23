import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  DatabaseBackup,
  FileSpreadsheet,
  CreditCard,
  Download,
  Dumbbell,
  Eye,
  KeyRound,
  LayoutDashboard,
  MessageSquare,
  Music,
  Palette,
  Pencil,
  Plus,
  Search,
  Shield,
  Trash2,
  Upload,
  Users,
  X,
  Bell,
} from 'lucide-react';
import { AnalyticsOverviewPanel } from '../components/AnalyticsOverviewPanel';
import { BackupRestoreTab } from '../components/BackupRestoreTab';
import { ReportsAnalyticsTab } from '../components/ReportsAnalyticsTab';
import { BrandHeader } from '../components/BrandHeader';
import { ChatPanel } from '../components/ChatPanel';
import { AssistantKnowledgeManager } from '../components/AssistantKnowledgeManager';
import { ExerciseLibraryManager } from '../components/ExerciseLibraryManager';
import { GymMusicManager } from '../components/GymMusicManager';
import { GymMusicPlayer } from '../components/GymMusicPlayer';
import { PasswordRequirements } from '../components/PasswordRequirements';
import { PerformanceChart } from '../components/PerformanceChart';
import { ProgramMaintenancePanel } from '../components/ProgramMaintenancePanel';
import { AthleteBillingModal } from '../components/AthleteBillingModal';
import { AthleteQuickSelect } from '../components/AthleteQuickSelect';
import { sanitizePersonName, normalizeSearchText, blockInvalidNumberKeys } from '../lib/inputValidation';
import { ResetPasswordModal, type ResetPasswordTarget } from '../components/ResetPasswordModal';
import { validateStrongPassword } from '../lib/passwordPolicy';
import { uploadImageFile } from '../lib/uploadImage';
import { useTitanStore } from '../store/useTitanStore';
import { TenantInviteQrModal } from '../components/TenantInviteQrModal';
import type { AuditLog, Exercise, MembershipPlan, Program, Role, Tenant, User } from '../types/titan';

type AdminSection = 'dashboard' | 'analytics' | 'reports' | 'backup' | 'athletes' | 'plans' | 'programs' | 'exercises' | 'music' | 'messages' | 'branding' | 'audit';

interface DashboardPayload {
  kpis: {
    activeAthletes: number;
    weeklyAdherencePct: number;
    completedSessions: number;
    monthlyRevenueUsd: number;
  };
  inactiveAthletes: User[];
  overdueAthletes: User[];
  retentionSeries: Array<{ month: string; retencion: number; adherencia: number }>;
}

export const GymAdminDashboard: React.FC = () => {
  const navigate = useNavigate();
  const user = useTitanStore((s) => s.user);
  const tenant = useTitanStore((s) => s.tenant);
  const setTenant = useTitanStore((s) => s.setTenant);
  const apiFetch = useTitanStore((s) => s.apiFetch);
  const tenantNotice = useTitanStore((s) => s.tenantNotice);
  const clearTenantNotice = useTitanStore((s) => s.clearTenantNotice);
  const startImpersonation = useTitanStore((s) => s.startImpersonation);

  const isStaff = user?.role === 'staff';
  const [section, setSection] = useState<AdminSection>(isStaff ? 'athletes' : 'dashboard');
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [usersList, setUsersList] = useState<User[]>([]);
  const [membershipPlans, setMembershipPlans] = useState<MembershipPlan[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Athletes & Staff filtering / editing
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | 'athlete' | 'trainer' | 'staff'>('all');
  const [userStatusFilter, setUserStatusFilter] = useState<'all' | 'active' | 'expiring' | 'overdue' | 'paused'>('all');
  const [userCoachFilter, setUserCoachFilter] = useState<string>('all');
  const [userSearch, setUserSearch] = useState('');
  const [userPage, setUserPage] = useState(1);
  const [userPageSize, setUserPageSize] = useState(15);
  const [showCreateUserModal, setShowCreateUserModal] = useState(false);
  const [showInviteQrModal, setShowInviteQrModal] = useState(false);
  const [creatingUser, setCreatingUser] = useState(false);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(''), 4500);
    return () => window.clearTimeout(t);
  }, [notice]);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [billingAthlete, setBillingAthlete] = useState<User | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserEmail, setEditUserEmail] = useState('');
  const [editUserRole, setEditUserRole] = useState<'athlete' | 'trainer' | 'staff' | 'gym_admin'>('athlete');
  const [editUserPhone, setEditUserPhone] = useState('');
  const [editUserCoachId, setEditUserCoachId] = useState('');
  const [editUserPlanId, setEditUserPlanId] = useState('');
  const [editUserProgramId, setEditUserProgramId] = useState('');
  const [editUserStatus, setEditUserStatus] = useState<'active' | 'overdue' | 'paused'>('active');
  const [editUserGoal, setEditUserGoal] = useState('');
  const [editUserInjuries, setEditUserInjuries] = useState('');
  const [editUserWeight, setEditUserWeight] = useState(75);
  const [editUserActive, setEditUserActive] = useState(true);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);
  const [resetPasswordTarget, setResetPasswordTarget] = useState<ResetPasswordTarget | null>(null);
  const [musicRefreshKey, setMusicRefreshKey] = useState(0);

  // Create user form
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'athlete' | 'trainer' | 'staff' | 'gym_admin'>('athlete');
  const [newCoachId, setNewCoachId] = useState('');
  const [newPlanId, setNewPlanId] = useState('');
  const [newStartDate, setNewStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newMonthsPaid, setNewMonthsPaid] = useState<number>(1);
  const [newEndDate, setNewEndDate] = useState(() => new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  const [newProgramId, setNewProgramId] = useState('');

  // Membership plans CRUD state
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [mPlanName, setMPlanName] = useState('');
  const [mPlanPrice, setMPlanPrice] = useState(99);
  const isTrialStatus = tenant?.status === 'trial';
  const isSuspendedStatus = tenant?.status === 'suspended';
  const trialEndsAtMs = tenant?.trialEndsAt ? new Date(tenant.trialEndsAt).getTime() : null;
  const trialDaysLeft =
    trialEndsAtMs !== null
      ? Math.max(0, Math.ceil((trialEndsAtMs - Date.now()) / 86400000))
      : null;
  const isTrialExpired = Boolean(
    isTrialStatus && trialEndsAtMs !== null && trialEndsAtMs <= Date.now(),
  );

  const [mPlanCurrency, setMPlanCurrency] = useState<'USD' | 'EUR' | 'COP' | 'MXN'>(tenant?.currency || 'USD');
  const [mPlanCycle, setMPlanCycle] = useState<'mensual' | 'trimestral' | 'semestral' | 'anual' | 'paquete'>('mensual');
  const [mPlanDurationDays, setMPlanDurationDays] = useState(30);
  const [mPlanSessions, setMPlanSessions] = useState(4);
  const [mPlanDesc, setMPlanDesc] = useState('');
  const [mPlanBenefitsText, setMPlanBenefitsText] = useState('');
  const [mPlanActive, setMPlanActive] = useState(true);
  const [confirmDeletePlanId, setConfirmDeletePlanId] = useState<string | null>(null);

  // Branding & Settings editor state
  const [brandName, setBrandName] = useState(tenant?.brandName || '');
  const [shortName, setShortName] = useState(tenant?.shortName || '');
  const [logoUrl, setLogoUrl] = useState(tenant?.logoUrl || '');
  const [primaryColor, setPrimaryColor] = useState(tenant?.palette.primary || '#F59E0B');
  const [accentColor, setAccentColor] = useState(tenant?.palette.accent || '#FDE047');
  const [typography, setTypography] = useState<Tenant['typography']>(tenant?.typography || 'Barlow Condensed');
  const [customDomain, setCustomDomain] = useState(tenant?.customDomain || '');
  const [phone, setPhone] = useState(tenant?.phone || '');
  const [contactEmail, setContactEmail] = useState(tenant?.contactEmail || '');
  const [address, setAddress] = useState(tenant?.address || '');
  const [currency, setCurrency] = useState<Tenant['currency']>(tenant?.currency || 'USD');
  const [timezone, setTimezone] = useState(tenant?.timezone || 'America/Bogota');
  const [complianceRegion, setComplianceRegion] = useState<Tenant['config']['complianceRegion']>(
    tenant?.config.complianceRegion || 'GDPR',
  );
  const [leaderboardOptIn, setLeaderboardOptIn] = useState(tenant?.config.leaderboardOptIn ?? true);
  const [termsTitle, setTermsTitle] = useState(tenant?.config.termsTitle || 'Términos y Condiciones');
  const [termsContent, setTermsContent] = useState(tenant?.config.termsContent || '');
  const [privacyTitle, setPrivacyTitle] = useState(tenant?.config.privacyTitle || 'Política de Privacidad');
  const [privacyContent, setPrivacyContent] = useState(tenant?.config.privacyContent || '');
  const [legalVersion, setLegalVersion] = useState(tenant?.config.legalVersion || '1.0');
  const [waiverEnabled, setWaiverEnabled] = useState(tenant?.config.waiverEnabled ?? true);
  const [waiverTitle, setWaiverTitle] = useState(
    tenant?.config.waiverTitle || 'Acta de Exoneración de Responsabilidad y Riesgo Físico',
  );
  const DEFAULT_TERMS_TEMPLATE = [
    '1. Naturaleza del servicio (SaaS): Titan Gym OS provee la plataforma tecnol\u00f3gica para la gesti\u00f3n de gimnasios, boxes o centros de acondicionamiento funcional, programas, asistencia y avisos. Cada sede opera de forma independiente en cuotas, congelamientos, reembolsos, horarios y atenci\u00f3n presencial.',
    '2. Cuenta, acceso y membres\u00edas: El atleta es responsable de la veracidad de sus datos y de la custodia de su contrase\u00f1a. La activaci\u00f3n, pausa o suspensi\u00f3n de la cuenta depende de la vigencia del plan y de las pol\u00edticas internas del centro.',
    '3. Normas de uso y convivencia: Se exige respeto al personal y a los dem\u00e1s usuarios, uso correcto de m\u00e1quinas, pesas, barras y estructuras, y prohibici\u00f3n de accesos no autorizados o actividades comerciales sin autorizaci\u00f3n previa.',
    '4. Cambios y soporte: Ajustes de horarios, entrenadores o condiciones se notifican por los canales oficiales. Las solicitudes de facturaci\u00f3n o asistencia presencial se atienden ante la administraci\u00f3n.',
  ].join('\n\n');
  const DEFAULT_PRIVACY_TEMPLATE = [
    '1. Responsable y encargado (LOPDP): El gimnasio o centro deportivo act\u00faa como responsable del tratamiento de los datos de sus atletas; la plataforma tecnol\u00f3gica opera como encargado bajo las instrucciones configuradas por la sede.',
    '2. Categor\u00edas y finalidad: Se tratan datos de identificaci\u00f3n, contacto, asistencia, membres\u00edas y m\u00e9tricas deportivas para gestionar rutinas, seguimiento de progreso, soporte y avisos operativos (incluidas notificaciones si el usuario las habilita).',
    '3. Base legal, conservaci\u00f3n y seguridad: El tratamiento se sustenta en la relaci\u00f3n de servicio, el consentimiento cuando aplique y obligaciones legales. Se aplican controles de acceso y cifrado en tr\u00e1nsito, conservando los datos mientras la cuenta est\u00e9 activa o por los plazos exigidos por ley.',
    '4. Derechos del titular (ARCO+): El atleta puede solicitar acceso, rectificaci\u00f3n, actualizaci\u00f3n, eliminaci\u00f3n, oposici\u00f3n o portabilidad de sus datos contactando a la administraci\u00f3n del centro.',
  ].join('\n\n');
  const [showWaiverPrintModal, setShowWaiverPrintModal] = useState(false);
  const DEFAULT_WAIVER_TEMPLATE = [
    "1. Reconocimiento de riesgos f?sicos: Declaro conocer que el entrenamiento de fuerza, acondicionamiento metab?lico, halterofilia, gimnasia deportiva y uso de instalaciones conlleva riesgos inherentes de lesi?n muscular, articular, cardiovascular o de otra ?ndole.",
    "2. Aptitud m?dica y responsabilidad: Manifiesto encontrarme en condiciones f?sicas adecuadas para entrenar (o haber consultado previamente con un profesional de salud) y asumo responsabilidad por el uso seguro de equipos y cargas.",
    "3. Emergencias y constancia: Autorizo primeros auxilios o traslado de emergencia si fuera necesario y acepto que la constancia de esta versi?n quede registrada junto con la fecha de aceptaci?n (o representante legal en menores de edad).",
  ].join('\n\n');
  const [waiverContent, setWaiverContent] = useState(tenant?.config.waiverContent || DEFAULT_WAIVER_TEMPLATE);
  const [waiverVersion, setWaiverVersion] = useState(tenant?.config.waiverVersion || '1.0');
  const [legalPrintMode, setLegalPrintMode] = useState<'terms' | 'privacy' | 'waiver' | null>(null);
  const [autoDeloadRpe, setAutoDeloadRpe] = useState(tenant?.config.autoDeloadRpe ?? true);
  const [logoUploading, setLogoUploading] = useState(false);
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);

  const loadAll = useCallback(async () => {
    const [dashRes, uRes, mpRes] = await Promise.all([
      apiFetch<DashboardPayload>('/api/admin/dashboard'),
      apiFetch<{ users: User[] }>('/api/users'),
      apiFetch<{ plans: MembershipPlan[] }>('/api/membership-plans'),
    ]);
    setDashboard(dashRes);
    setUsersList(uRes.users);
    setMembershipPlans(mpRes.plans);

    if (!isStaff) {
      const [pRes, eRes, aRes] = await Promise.all([
        apiFetch<{ programs: Program[] }>('/api/programs'),
        apiFetch<{ exercises: Exercise[] }>('/api/exercises'),
        apiFetch<{ auditLogs: AuditLog[] }>('/api/admin/audit-logs'),
      ]);
      setPrograms(pRes.programs);
      setExercises(eRes.exercises);
      setAuditLogs(aRes.auditLogs);
    }
  }, [apiFetch, isStaff]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const trainers = useMemo(() => usersList.filter((u) => u.role === 'trainer'), [usersList]);
  const athletes = useMemo(() => usersList.filter((u) => u.role === 'athlete'), [usersList]);

  const filteredUsers = useMemo(() => {
    const q = normalizeSearchText(userSearch);
    return usersList.filter((u) => {
      if (u.role === 'gym_admin' && userRoleFilter !== 'all') return false;
      const roleOk = userRoleFilter === 'all' || u.role === userRoleFilter;
      const qOk = !q || normalizeSearchText(u.name).includes(q) || normalizeSearchText(u.email).includes(q) || normalizeSearchText(u.athleteProfile?.phone || '').includes(q);
      return roleOk && qOk;
    });
  }, [usersList, userRoleFilter, userSearch]);

  const getAssignedProgramId = useCallback(
    (athleteId: string) => programs.find((p) => p.assignedAthleteIds.includes(athleteId) && p.assignedAthleteIds.some((id) => id !== '__ALL_ATHLETES__'))?.id || programs.find((p) => p.assignedAthleteIds.includes(athleteId))?.id || '',
    [programs],
  );

  const computeEndDateDays = (startStr: string, days: number) => {
    if (!startStr) return '';
    const base = new Date(`${startStr}T12:00:00`);
    if (Number.isNaN(base.getTime())) return '';
    const end = new Date(base.getTime() + Math.max(1, days) * 86400000);
    return `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
  };

  const getSelectedPlanDays = (planId: string) => {
    const selected = membershipPlans.find((p) => p.id === planId);
    if (selected?.durationDays && selected.durationDays > 0) return selected.durationDays;
    const cycle = (selected?.billingCycle || '').toLowerCase();
    return cycle.includes('anual') ? 360 : cycle.includes('semestral') ? 180 : cycle.includes('trimestral') ? 90 : 30;
  };

  const handlePlanSelection = (planId: string) => {
    setNewPlanId(planId);
    const days = getSelectedPlanDays(planId);
    setNewMonthsPaid(Math.max(1, Math.round(days / 30)));
    setNewEndDate(computeEndDateDays(newStartDate, days));
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingUser) return;
    setError('');
    const pwError = validateStrongPassword(newPassword);
    if (pwError) {
      setError(pwError);
      return;
    }
    setCreatingUser(true);
    try {
      const targetRole = isStaff ? 'athlete' : newRole;
      const res = await apiFetch<{ user: User }>('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          name: newName,
          email: newEmail,
          phone: newPhone.trim() || undefined,
          password: newPassword,
          role: targetRole,
          assignedTrainerId: newCoachId || trainers[0]?.id,
          membershipPlanId: newPlanId || undefined,
          startDate: newStartDate || undefined,
          endDate: newEndDate || undefined,
          monthsPaid: newMonthsPaid,
          assignedProgramId: !isStaff && newRole === 'athlete' && newProgramId ? newProgramId : undefined,
        }),
      });
      const roleLabels: Record<string, string> = {
        athlete: 'Atleta',
        trainer: 'Coach',
        staff: 'Recepción',
        gym_admin: 'Administrador',
      };
      const createdRoleLabel = roleLabels[res.user.role || targetRole] || 'Usuario';
      setUsersList((prev) => [...prev, res.user]);
      setNewName('');
      setNewEmail('');
      setNewPhone('');
      setNewPassword('');
      setNewPlanId('');
      setNewStartDate(new Date().toISOString().slice(0, 10));
      setNewMonthsPaid(1);
      setNewEndDate(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
      setNewProgramId('');
      setShowCreateUserModal(false);
      setNotice(`${createdRoleLabel} "${res.user.name}" creado exitosamente.`);
      void loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el usuario.');
    } finally {
      setCreatingUser(false);
    }
  };

  const openEditUser = (u: User) => {
    setEditingUser(u);
    setEditUserName(u.name);
    setEditUserEmail(u.email);
    setEditUserRole(
      u.role === 'trainer' || u.role === 'staff' || u.role === 'gym_admin' ? u.role : 'athlete',
    );
    setEditUserCoachId(u.assignedTrainerId || '');
    setEditUserPlanId(u.athleteProfile?.membershipPlanId || '');
    setEditUserProgramId(u.role === 'athlete' ? getAssignedProgramId(u.id) : '');
    setEditUserStatus(u.athleteProfile?.membershipStatus || 'active');
    setEditUserGoal(u.athleteProfile?.goal || '');
    setEditUserInjuries(u.athleteProfile?.injuries || 'Ninguna');
    setEditUserWeight(u.athleteProfile?.weightKg || 75);
    setEditUserPhone(u.athleteProfile?.phone || '');
    setEditUserActive(u.active);
    setError('');
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setError('');
    try {
      const payload: Record<string, unknown> = {
        name: editUserName.trim(),
        email: editUserEmail.trim(),
        phone: editUserPhone.trim(),
        assignedTrainerId: editUserCoachId,
        active: editUserActive,
      };
      if (!isStaff && editingUser.id !== user?.id) {
        payload.role = editUserRole;
      }
      if (editingUser.athleteProfile) {
        payload.membershipPlanId = editUserPlanId;
        payload.phone = editUserPhone.trim();
        payload.membershipStatus = editUserStatus;
        payload.goal = editUserGoal;
        payload.injuries = editUserInjuries;
        payload.weightKg = Number(editUserWeight);
      }
      const res = await apiFetch<{ user: User }>(`/api/users/${editingUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      if (!isStaff && res.user.role === 'athlete' && editUserProgramId !== getAssignedProgramId(editingUser.id)) {
        const progRes = await apiFetch<{ programs: Program[] }>(`/api/users/${editingUser.id}/program`, {
          method: 'PUT',
          body: JSON.stringify({ programId: editUserProgramId || null }),
        });
        setPrograms(progRes.programs);
      }
      setUsersList((prev) => prev.map((item) => (item.id === res.user.id ? res.user : item)));
      setEditingUser(null);
      setNotice(`Perfil de ${res.user.name} actualizado.`);
      void loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el usuario.');
    }
  };

  const handleDeleteUser = async (target: User) => {
    setError('');
    try {
      await apiFetch(`/api/users/${target.id}`, { method: 'DELETE' });
      setUsersList((prev) => prev.filter((u) => u.id !== target.id));
      setConfirmDeleteUserId(null);
      if (editingUser?.id === target.id) setEditingUser(null);
      setNotice(`Usuario ${target.name} eliminado.`);
      void loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el usuario.');
    }
  };

  const handleAssignCoach = async (athleteId: string, trainerId: string) => {
    const res = await apiFetch<{ user: User }>(`/api/users/${athleteId}`, {
      method: 'PATCH',
      body: JSON.stringify({ assignedTrainerId: trainerId }),
    });
    setUsersList((prev) => prev.map((u) => (u.id === res.user.id ? res.user : u)));
    setNotice('Coach reasignado.');
  };

  const handleAssignMembershipPlan = async (athleteId: string, membershipPlanId: string) => {
    const res = await apiFetch<{ user: User }>(`/api/users/${athleteId}`, {
      method: 'PATCH',
      body: JSON.stringify({ membershipPlanId }),
    });
    setUsersList((prev) => prev.map((u) => (u.id === res.user.id ? res.user : u)));
    setNotice('Plan de membresía actualizado.');
    void loadAll();
  };

  const handleAssignProgram = async (athleteId: string, programId: string) => {
    setError('');
    try {
      const res = await apiFetch<{ programs: Program[] }>(`/api/users/${athleteId}/program`, {
        method: 'PUT',
        body: JSON.stringify({ programId: programId || null }),
      });
      setPrograms(res.programs);
      const selectedProg = res.programs.find((p) => p.id === programId);
      const athleteName = usersList.find((u) => u.id === athleteId)?.name || 'atleta';
      setNotice(
        selectedProg
          ? `Programa "${selectedProg.name}" asignado a ${athleteName}.`
          : `Programa específico removido para ${athleteName}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo asignar el programa.');
    }
  };

  const handleMembershipChange = async (athleteId: string, status: 'active' | 'overdue' | 'paused') => {
    const res = await apiFetch<{ user: User }>(`/api/users/${athleteId}`, {
      method: 'PATCH',
      body: JSON.stringify({ membershipStatus: status }),
    });
    setUsersList((prev) => prev.map((u) => (u.id === res.user.id ? res.user : u)));
    void loadAll();
  };

  const handleImpersonate = async (athleteId: string) => {
    const res = await apiFetch<{ accessToken: string; user: User; tenant: Tenant | null; impersonatedBy: string }>(
      `/api/admin/impersonate/${athleteId}`,
      { method: 'POST' },
    );
    startImpersonation(res);
    navigate('/athlete');
  };

  // --- Membership Plans CRUD handlers ---
  const resetPlanForm = () => {
    setEditingPlanId(null);
    setMPlanName('');
    setMPlanPrice(99);
    setMPlanCurrency(tenant?.currency || 'USD');
    setMPlanCycle('mensual');
    setMPlanDurationDays(30);
    setMPlanSessions(4);
    setMPlanDesc('');
    setMPlanBenefitsText('');
    setMPlanActive(true);
  };

  const startEditPlan = (p: MembershipPlan) => {
    setEditingPlanId(p.id);
    setMPlanName(p.name);
    setMPlanPrice(p.price);
    setMPlanCurrency(p.currency);
    setMPlanCycle(p.billingCycle);
    setMPlanDurationDays(p.durationDays || 30);
    setMPlanSessions(p.sessionsPerWeek);
    setMPlanDesc(p.description);
    setMPlanBenefitsText(p.benefits.join('\n'));
    setMPlanActive(p.active);
    setError('');
  };

  const handleSaveMembershipPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const benefits = mPlanBenefitsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      if (editingPlanId) {
        const res = await apiFetch<{ plan: MembershipPlan }>(`/api/membership-plans/${editingPlanId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: mPlanName.trim(),
            description: mPlanDesc.trim(),
            price: Number(mPlanPrice),
            currency: mPlanCurrency,
            billingCycle: mPlanCycle,
            durationDays: Number(mPlanDurationDays),
            sessionsPerWeek: Number(mPlanSessions),
            benefits,
            active: mPlanActive,
          }),
        });
        setMembershipPlans((prev) => prev.map((item) => (item.id === res.plan.id ? res.plan : item)));
        setNotice(`Plan "${res.plan.name}" actualizado.`);
      } else {
        const res = await apiFetch<{ plan: MembershipPlan }>('/api/membership-plans', {
          method: 'POST',
          body: JSON.stringify({
            name: mPlanName.trim(),
            description: mPlanDesc.trim(),
            price: Number(mPlanPrice),
            currency: mPlanCurrency,
            billingCycle: mPlanCycle,
            durationDays: Number(mPlanDurationDays),
            sessionsPerWeek: Number(mPlanSessions),
            benefits,
            active: mPlanActive,
          }),
        });
        setMembershipPlans((prev) => [...prev, res.plan]);
        setNotice(`Plan "${res.plan.name}" creado.`);
      }
      resetPlanForm();
      void loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el plan.');
    }
  };

  const handleDeleteMembershipPlan = async (plan: MembershipPlan) => {
    setError('');
    try {
      await apiFetch(`/api/membership-plans/${plan.id}`, { method: 'DELETE' });
      setMembershipPlans((prev) => prev.filter((p) => p.id !== plan.id));
      setConfirmDeletePlanId(null);
      if (editingPlanId === plan.id) resetPlanForm();
      setNotice(`Plan "${plan.name}" eliminado.`);
      void loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el plan.');
    }
  };

  const handleLogoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setLogoUploading(true);
    try {
      const url = await uploadImageFile(file, apiFetch);
      setLogoUrl(url);
      setNotice('Logotipo subido desde tu PC. Pulsa "Aplicar marca en vivo" para guardarlo.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo subir el logotipo.');
    } finally {
      setLogoUploading(false);
    }
  };

  const handleSaveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant) return;
    setError('');
    try {
      const res = await apiFetch<{ tenant: Tenant }>('/api/tenant/branding', {
        method: 'PATCH',
        body: JSON.stringify({
          brandName,
          shortName,
          logoUrl,
          customDomain,
          phone,
          contactEmail,
          address,
          currency,
          timezone,
          typography,
          palette: {
            ...tenant.palette,
            primary: primaryColor,
            accent: accentColor,
          },
          config: {
            ...tenant.config,
            complianceRegion,
            leaderboardOptIn,
            termsTitle: termsTitle.trim() || undefined,
            termsContent: termsContent.trim() || undefined,
            privacyTitle: privacyTitle.trim() || undefined,
            privacyContent: privacyContent.trim() || undefined,
            legalVersion: legalVersion.trim() || '1.0',
            legalUpdatedAt: new Date().toISOString(),
            waiverEnabled,
            waiverTitle: waiverTitle.trim() || undefined,
            waiverContent: waiverContent.trim() || undefined,
            waiverVersion: waiverVersion.trim() || '1.0',
            autoDeloadRpe,
          },
        }),
      });
      setTenant(res.tenant);
      setNotice('Personalización y configuración aplicada en vivo en toda la interfaz.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la personalización.');
    }
  };

  const handleExportCsv = async () => {
    setError('');
    const token = useTitanStore.getState().accessToken;
    const res = await fetch('/api/reports/export/csv', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    if (!res.ok) {
      const contentType = res.headers.get('content-type') || '';
      const errBody = contentType.includes('application/json') ? await res.json() : { error: res.statusText };
      const parsedErr = errBody as {
        message?: string;
        error?: string;
        code?: string;
        trialEndsAt?: string | null;
        maxAthletes?: number;
        currentAthletes?: number;
      };
      const message = parsedErr.message || parsedErr.error || 'No se pudo exportar el reporte CSV.';
      if (
        parsedErr.code === 'TRIAL_EXPIRED' ||
        parsedErr.code === 'TENANT_SUSPENDED' ||
        parsedErr.code === 'PLAN_LIMIT_REACHED'
      ) {
        useTitanStore.setState({
          tenantNotice: {
            code: parsedErr.code,
            message,
            trialEndsAt: parsedErr.trialEndsAt ?? null,
            maxAthletes: parsedErr.maxAthletes,
            currentAthletes: parsedErr.currentAthletes,
          },
        });
      } else {
        setError(message);
      }
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Reporte_${tenant?.slug || 'gym'}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const navItems: Array<{ id: AdminSection; label: string; icon: React.ComponentType<{ className?: string }>; hideForStaff?: boolean }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'analytics', label: 'Métricas & Rendimiento', icon: BarChart3, hideForStaff: true },
    { id: 'reports', label: 'Reportes & Cartera', icon: FileSpreadsheet },
    { id: 'athletes', label: 'Atletas y Staff', icon: Users },
    { id: 'plans', label: 'Planes', icon: CreditCard, hideForStaff: true },
    { id: 'programs', label: 'Programas', icon: Dumbbell, hideForStaff: true },
    { id: 'exercises', label: 'Biblioteca de Ejercicios', icon: Dumbbell, hideForStaff: true },
    { id: 'music', label: 'Música', icon: Music, hideForStaff: true },
    { id: 'messages', label: 'Mensajes', icon: MessageSquare, hideForStaff: true },
    { id: 'branding', label: 'Personalización', icon: Palette, hideForStaff: true },
    { id: 'audit', label: 'Auditoría', icon: Shield, hideForStaff: true },
    { id: 'backup', label: 'Respaldos', icon: DatabaseBackup, hideForStaff: true },
  ];

  const roleLabels: Record<Role, string> = {
    super_admin: 'Super Admin',
    gym_admin: 'Admin',
    trainer: 'Coach',
    athlete: 'Atleta',
    staff: 'Recepción',
  };

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: 'var(--titan-bg)' }}>
      <BrandHeader
        subtitle={`${isStaff ? 'Recepción' : 'Gym Admin'} · Plan ${tenant?.plan.toUpperCase() || ''}`}
        rightSlot={
          !isStaff ? (
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 min-h-[40px] text-xs font-medium text-zinc-200 hover:bg-white/10"
            >
              <Download className="w-3.5 h-3.5" />
      {(isSuspendedStatus || isTrialExpired || (isTrialStatus && trialDaysLeft !== null)) && (
        <div className="px-4 md:px-6 pt-3">
          {isSuspendedStatus ? (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200 flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Cuenta suspendida:</strong> las operaciones de edición están deshabilitadas. Contacta a soporte para reactivar tu gimnasio.
              </span>
            </div>
          ) : isTrialExpired ? (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200 flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Periodo de prueba finalizado:</strong> tus 14 días gratis han vencido. Activa un plan para volver a crear o editar planes, programas y atletas.
              </span>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200 flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Prueba gratuita activa:</strong> te {trialDaysLeft === 1 ? 'queda 1 día' : `quedan ${trialDaysLeft} días`} de prueba ({tenant?.plan.toUpperCase()}).
              </span>
            </div>
          )}
        </div>
      )}
              <span>Exportar CSV</span>
            </button>
          ) : undefined
        }
      />

      <div className="max-w-7xl w-full mx-auto flex-1 flex flex-col lg:flex-row gap-6 px-4 md:px-6 py-6">
        {/* Sidebar */}
        <aside className="lg:w-60 shrink-0 flex lg:flex-col gap-1.5 overflow-x-auto pb-2 lg:pb-0">
          {navItems
            .filter((n) => !(isStaff && n.hideForStaff))
            .map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex items-center gap-2.5 px-3.5 min-h-[44px] rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active ? 'text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white hover:bg-white/5'
                  }`}
                  style={active ? { backgroundColor: 'var(--titan-primary)' } : undefined}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
        </aside>

        <main className="flex-1 min-w-0 space-y-6">
          {notice && (
            <div className="fixed top-4 right-4 z-[100] max-w-sm rounded-xl border border-emerald-500/50 bg-zinc-950/95 px-4 py-3 text-xs font-medium text-emerald-200 shadow-2xl backdrop-blur-md flex items-center justify-between gap-3">
              <span>{notice}</span>
              <button type="button" onClick={() => setNotice('')} className="text-emerald-300 underline shrink-0">Cerrar</button>
            </div>
          )}
          {tenantNotice && (
            <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200 flex items-center justify-between gap-3">
              <span>
                <strong>
                  {tenantNotice.code === 'TENANT_SUSPENDED'
                    ? 'Cuenta suspendida: '
                    : tenantNotice.code === 'TRIAL_EXPIRED'
                      ? 'Prueba finalizada: '
                      : 'L?mite del plan: '}
                </strong>
                {tenantNotice.message}
              </span>
              <button type="button" onClick={clearTenantNotice} className="text-amber-300 underline shrink-0">
                Cerrar
              </button>
            </div>
          )}
          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200 flex items-center justify-between">
              <span>{error}</span>
              <button type="button" onClick={() => setError('')} className="underline">Cerrar</button>
            </div>
          )}

          {/* MÉTRICAS & RENDIMIENTO */}
          {section === 'analytics' && !isStaff && (
            <AnalyticsOverviewPanel expectedScope="gym_admin" />
          )}

                    {/* REPORTES OPERATIVOS Y FINANCIEROS */}
          {section === 'reports' && (
            <ReportsAnalyticsTab isStaff={isStaff} onNotice={setNotice} />
          )}

          {/* RESPALDO Y RECUPERACIÓN */}
          {section === 'backup' && !isStaff && (
            <BackupRestoreTab onNotice={setNotice} />
          )}
{/* DASHBOARD */}
          {section === 'dashboard' && dashboard && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Atletas activos', val: String(dashboard.kpis.activeAthletes) },
                  { label: 'Adherencia semanal', val: `${dashboard.kpis.weeklyAdherencePct}%` },
                  { label: 'Sesiones completadas', val: String(dashboard.kpis.completedSessions) },
                  { label: 'Ingresos del mes', val: `$${dashboard.kpis.monthlyRevenueUsd.toLocaleString()}` },
                ].map((k) => (
                  <div
                    key={k.label}
                    className="rounded-2xl border border-white/10 p-5 space-y-1"
                    style={{ backgroundColor: 'var(--titan-surface)' }}
                  >
                    <p className="text-xs text-zinc-400">{k.label}</p>
                    <p className="font-mono-tabular text-2xl font-bold text-white">{k.val}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7">
                  <PerformanceChart
                    title="Retención y Adherencia del Gimnasio"
                    subtitle="Tendencia de los últimos 6 meses"
                    unit="%"
                    primaryLabel="Retención"
                    secondaryLabel="Adherencia (%)"
                    data={dashboard.retentionSeries.map((r) => ({
                      label: r.month,
                      value: r.retencion,
                      secondary: r.adherencia,
                    }))}
                  />
                </div>

                <div
                  className="lg:col-span-5 rounded-2xl border border-white/10 p-5 space-y-4"
                  style={{ backgroundColor: 'var(--titan-surface)' }}
                >
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                    <h3 className="text-sm font-bold text-white">Alertas operativas</h3>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div>
                      <p className="text-zinc-400 font-medium mb-1">
                        Inactivos &gt; 7 días ({dashboard.inactiveAthletes.length})
                      </p>
                      {dashboard.inactiveAthletes.length === 0 ? (
                        <p className="text-zinc-500">Todos los atletas activos recientemente.</p>
                      ) : (
                        dashboard.inactiveAthletes.map((a) => (
                          <p key={a.id} className="text-amber-200 py-1 border-b border-white/5">
                            {a.name} · {a.email}
                          </p>
                        ))
                      )}
                    </div>

                    <div>
                      <p className="text-zinc-400 font-medium mb-1">
                        Pagos vencidos ({dashboard.overdueAthletes.length})
                      </p>
                      {dashboard.overdueAthletes.length === 0 ? (
                        <p className="text-zinc-500">Sin membresías vencidas.</p>
                      ) : (
                        dashboard.overdueAthletes.map((a) => (
                          <p key={a.id} className="text-rose-300 py-1 border-b border-white/5">
                            {a.name} · Pago vencido
                          </p>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ATHLETES & STAFF MAINTENANCE */}
          {section === 'athletes' && (
            <div className="space-y-5">
              {editingUser && (
                <form
                  onSubmit={handleSaveUserEdit}
                  className="rounded-2xl border border-amber-500/35 p-5 space-y-4"
                  style={{ backgroundColor: 'var(--titan-surface)' }}
                >
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <h3 className="text-sm font-bold text-white">Editar usuario: {editingUser.name}</h3>
                    <button type="button" onClick={() => setEditingUser(null)} className="text-zinc-400 hover:text-white">
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Nombre completo</label>
                      <input
                        required
                        value={editUserName}
                        onChange={(e) => setEditUserName(sanitizePersonName(e.target.value))}
                        className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Correo electrónico</label>
                      <input
                        required
                        type="email"
                        value={editUserEmail}
                        onChange={(e) => setEditUserEmail(e.target.value)}
                        className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                      />
                    </div>
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">Celular / WhatsApp</label>
                        <input
                          type="tel"
                          placeholder="Ej. +593991234567"
                          value={editUserPhone}
                          onChange={(e) => setEditUserPhone(e.target.value)}
                          className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                        />
                      </div>
                    {!isStaff && editingUser.id !== user?.id && (
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">Rol</label>
                        <select
                          value={editUserRole}
                          onChange={(e) =>
                            setEditUserRole(e.target.value as 'athlete' | 'trainer' | 'staff' | 'gym_admin')
                          }
                          className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                        >
                          <option value="athlete">Atleta</option>
                          <option value="trainer">Trainer / Coach</option>
                          <option value="staff">Recepción / Staff</option>
                          <option value="gym_admin">Administrador (Gym Admin)</option>
                        </select>
                      </div>
                    )}
                  </div>

                  {editingUser.athleteProfile && (
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">Coach asignado</label>
                        <select
                          value={editUserCoachId}
                          onChange={(e) => setEditUserCoachId(e.target.value)}
                          className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                        >
                          <option value="">Sin coach</option>
                          {trainers.map((tr) => (
                            <option key={tr.id} value={tr.id}>{tr.name}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">Plan de membresía</label>
                        <select
                          value={editUserPlanId}
                          onChange={(e) => setEditUserPlanId(e.target.value)}
                          className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                        >
                          <option value="">Sin plan asignado</option>
                          {membershipPlans.map((mp) => (
                            <option key={mp.id} value={mp.id}>
                              {mp.name} ({mp.currency} {mp.price})
                            </option>
                          ))}
                        </select>
                      </div>
                      {!isStaff && (
                        <div>
                          <label className="block text-xs text-zinc-400 mb-1">Programa asignado</label>
                          <select
                            value={editUserProgramId}
                            onChange={(e) => setEditUserProgramId(e.target.value)}
                            className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                          >
                            <option value="">Sin programa específico</option>
                            {programs.map((prog) => (
                              <option key={prog.id} value={prog.id}>
                                {prog.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">Estado de pago</label>
                        <select
                          value={editUserStatus}
                          onChange={(e) => setEditUserStatus(e.target.value as 'active' | 'overdue' | 'paused')}
                          className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                        >
                          <option value="active">Pago al día</option>
                          <option value="overdue">Pago vencido</option>
                          <option value="paused">Pausado</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">Peso (kg)</label>
                        <input
                          type="number" onKeyDown={(e) => blockInvalidNumberKeys(e, true)}
                          min={30}
                          max={300}
                          step="0.5"
                          value={editUserWeight}
                          onChange={(e) => setEditUserWeight(Number(e.target.value))}
                          className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 font-mono-tabular text-sm text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">Objetivo</label>
                        <input
                          value={editUserGoal}
                          onChange={(e) => setEditUserGoal(e.target.value)}
                          className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs text-zinc-400 mb-1">Lesiones / Consideraciones</label>
                        <input
                          value={editUserInjuries}
                          onChange={(e) => setEditUserInjuries(e.target.value)}
                          className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    {!isStaff && editingUser.id !== user?.id ? (
                      <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editUserActive}
                          onChange={(e) => setEditUserActive(e.target.checked)}
                          className="accent-amber-500"
                        />
                        <span>Cuenta activa (permite iniciar sesión)</span>
                      </label>
                    ) : (
                      <span />
                    )}

                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setEditingUser(null)} className="min-h-[40px] px-4 rounded-xl border border-white/10 text-xs text-zinc-300">
                        Cancelar
                      </button>
                      <button type="submit" className="min-h-[40px] px-5 rounded-xl font-semibold text-xs text-zinc-950" style={{ backgroundColor: 'var(--titan-primary)' }}>
                        Guardar cambios
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {(() => {
                const activeAthletesCount = athletes.filter((a) => (a.athleteProfile?.membershipStatus || 'active') === 'active').length;
                const overdueAthletesCount = athletes.filter((a) => a.athleteProfile?.membershipStatus === 'overdue').length;
                const staffAndCoachesCount = usersList.filter((u) => u.role === 'trainer' || u.role === 'staff' || u.role === 'gym_admin').length;

                const directoryUsers = filteredUsers.filter((u) => {
                  if (userStatusFilter !== 'all') {
                    if (u.role !== 'athlete') return false;
                    const st = u.athleteProfile?.membershipStatus || 'active';
                    if (userStatusFilter === 'expiring') {
                      const exp = u.subscription?.expiresAt || u.endDate;
                      if (!exp || st !== 'active') return false;
                      const daysLeft = Math.ceil((new Date(exp).getTime() - Date.now()) / 86400000);
                      if (daysLeft < 0 || daysLeft > 5) return false;
                    } else if (st !== userStatusFilter) {
                      return false;
                    }
                  }
                  if (userCoachFilter !== 'all') {
                    if (u.assignedTrainerId !== userCoachFilter) return false;
                  }
                  return true;
                });

                const totalPages = Math.max(1, Math.ceil(directoryUsers.length / userPageSize));
                const safePage = Math.min(userPage, totalPages);
                const pageStart = (safePage - 1) * userPageSize;
                const paginatedUsers = directoryUsers.slice(pageStart, pageStart + userPageSize);

                return (
                  <div className="space-y-4">
                    {/* KPI Strip */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                      <button
                        type="button"
                        onClick={() => { setUserRoleFilter('all'); setUserStatusFilter('all'); setUserPage(1); }}
                        className="rounded-xl border border-white/10 p-3.5 text-left hover:border-white/25 transition-colors"
                        style={{ backgroundColor: 'var(--titan-surface)' }}
                      >
                        <p className="text-[11px] uppercase tracking-wider text-zinc-400">Directorio Total</p>
                        <p className="mt-1 font-mono-tabular text-2xl font-extrabold text-white">{usersList.length}</p>
                        <p className="text-[11px] text-zinc-500 mt-0.5">{athletes.length} atletas · {staffAndCoachesCount} equipo</p>
                      </button>

                      <button
                        type="button"
                        onClick={() => { setUserRoleFilter('athlete'); setUserStatusFilter('active'); setUserPage(1); }}
                        className="rounded-xl border border-white/10 p-3.5 text-left hover:border-emerald-500/40 transition-colors"
                        style={{ backgroundColor: 'var(--titan-surface)' }}
                      >
                        <p className="text-[11px] uppercase tracking-wider text-zinc-400">Atletas al día</p>
                        <p className="mt-1 font-mono-tabular text-2xl font-extrabold text-emerald-400">{activeAthletesCount}</p>
                        <p className="text-[11px] text-zinc-500 mt-0.5">Membresía activa vigente</p>
                      </button>

                      <button
                        type="button"
                        onClick={() => { setUserRoleFilter('athlete'); setUserStatusFilter('overdue'); setUserPage(1); }}
                        className="rounded-xl border border-white/10 p-3.5 text-left hover:border-rose-500/40 transition-colors"
                        style={{ backgroundColor: 'var(--titan-surface)' }}
                      >
                        <p className="text-[11px] uppercase tracking-wider text-zinc-400">Pagos Vencidos</p>
                        <p className="mt-1 font-mono-tabular text-2xl font-extrabold text-rose-400">{overdueAthletesCount}</p>
                        <p className="text-[11px] text-zinc-500 mt-0.5">Requieren gestión de cobro</p>
                      </button>

                      <div
                        className="rounded-xl border border-white/10 p-3.5 flex flex-col justify-between"
                        style={{ backgroundColor: 'var(--titan-surface)' }}
                      >
                        <div>
                          <p className="text-[11px] uppercase tracking-wider text-zinc-400">Alta Rápida</p>
                          <p className="text-xs text-zinc-300 mt-1">Atletas, coaches o recepción</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowCreateUserModal(true)}
                          className="mt-2 w-full min-h-[38px] rounded-lg font-semibold text-xs text-zinc-950 flex items-center justify-center gap-1.5 shadow-sm hover:opacity-95"
                          style={{ backgroundColor: 'var(--titan-primary)' }}
                        >
                          <Plus className="w-4 h-4" />
                          <span>Registrar miembro</span>
                        </button>
                        {tenant?.slug && (
                          <>
<button
                            type="button"
                            onClick={() => {
                              const inviteUrl = window.location.origin + '/register/' + tenant.slug;
                              void navigator.clipboard?.writeText(inviteUrl);
                              setNotice('Enlace de auto-registro copiado: ' + inviteUrl);
                            }}
                            className="mt-1.5 w-full min-h-[34px] rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-[11px] font-medium text-zinc-200 flex items-center justify-center gap-1.5"
                          >
                            <span>Copiar enlace de registro</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowInviteQrModal(true)}
                            className="mt-1.5 w-full min-h-[34px] rounded-lg border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-[11px] font-semibold text-amber-300 flex items-center justify-center gap-1.5"
                          >
                            <span>Generar QR con logo</span>
                          </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Main Directory Card */}
                    <div
                      className="rounded-2xl border border-white/10 overflow-hidden"
                      style={{ backgroundColor: 'var(--titan-surface)' }}
                    >
                      {/* Filter Toolbar */}
                      <div className="p-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-black/30">
                          {(
                            [
                              { id: 'all', label: `Todos (${usersList.length})` },
                              { id: 'athlete', label: `Atletas (${athletes.length})` },
                              { id: 'trainer', label: `Coaches (${trainers.length})` },
                              { id: 'staff', label: 'Recepción' },
                            ] as const
                          ).map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => { setUserRoleFilter(f.id); setUserPage(1); }}
                              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                                userRoleFilter === f.id ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-white'
                              }`}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
                          <select
                            aria-label="Filtrar por estado"
                            value={userStatusFilter}
                            onChange={(e) => { setUserStatusFilter(e.target.value as typeof userStatusFilter); setUserPage(1); }}
                            className="min-h-[38px] rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-zinc-200"
                          >
                            <option value="all">Estado: Todos</option>
                            <option value="active">Pago al día</option>
                            <option value="expiring">Por vencer (≤5 días)</option>
                            <option value="overdue">Pago vencido</option>
                            <option value="paused">Pausado</option>
                          </select>

                          <select
                            aria-label="Filtrar por coach"
                            value={userCoachFilter}
                            onChange={(e) => { setUserCoachFilter(e.target.value); setUserPage(1); }}
                            className="min-h-[38px] rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-zinc-200"
                          >
                            <option value="all">Coach: Todos</option>
                            {trainers.map((tr) => (
                              <option key={tr.id} value={tr.id}>{tr.name}</option>
                            ))}
                          </select>

                          <div className="min-w-[240px] flex-1 sm:flex-initial">
                            <AthleteQuickSelect
                              athletes={athletes}
                              placeholder="Salto rápido a atleta (300+)..."
                              actionLabel="Abrir ficha"
                              onSelect={(ath) => openEditUser(ath)}
                            />
                          </div>
                          <div className="relative min-w-[210px] flex-1 sm:flex-initial">
                            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              value={userSearch}
                              onChange={(e) => { setUserSearch(e.target.value); setUserPage(1); }}
                              placeholder="Buscar nombre o correo..."
                              className="w-full min-h-[38px] rounded-xl border border-white/10 bg-black/40 pl-9 pr-3 text-xs text-white"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Responsive Data Table */}
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-white/10 bg-black/25 text-[11px] uppercase tracking-wider text-zinc-400">
                              <th className="py-3 px-4 font-semibold">Miembro</th>
                              <th className="py-3 px-4 font-semibold">Plan & Vencimiento</th>
                              <th className="py-3 px-4 font-semibold">Coach & Programa</th>
                              <th className="py-3 px-4 font-semibold">Estado</th>
                              <th className="py-3 px-4 font-semibold text-right">Acciones</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/10 text-xs">
                            {paginatedUsers.length === 0 ? (
                              <tr>
                                <td colSpan={5} className="py-10 px-4 text-center text-zinc-400">
                                  No hay miembros que coincidan con los filtros seleccionados.
                                </td>
                              </tr>
                            ) : (
                              paginatedUsers.map((u) => {
                                const userPlan = membershipPlans.find((mp) => mp.id === u.athleteProfile?.membershipPlanId);
                                const userCoach = trainers.find((tr) => tr.id === u.assignedTrainerId);
                                const assignedProgId = u.role === 'athlete' ? getAssignedProgramId(u.id) : '';
                                const assignedProg = programs.find((pr) => pr.id === assignedProgId);
                                const mStatus = u.athleteProfile?.membershipStatus || 'active';
                                const expiresRaw = u.subscription?.expiresAt || u.endDate;
                                const initials = (u.name || 'U')
                                  .split(' ')
                                  .slice(0, 2)
                                  .map((w) => w[0]?.toUpperCase() || '')
                                  .join('');

                                return (
                                  <tr key={u.id} className="hover:bg-white/[0.03] transition-colors">
                                    {/* Miembro */}
                                    <td className="py-3 px-4">
                                      <div className="flex items-center gap-3">
                                        <div className="w-9 h-9 rounded-full bg-white/10 border border-white/10 flex items-center justify-center font-bold text-xs text-white shrink-0">
                                          {initials}
                                        </div>
                                        <div className="min-w-0">
                                          <div className="flex items-center gap-2">
                                            <span className="font-semibold text-sm text-white truncate">{u.name}</span>
                                            <span
                                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                                                u.role === 'athlete'
                                                  ? 'bg-sky-500/15 text-sky-300'
                                                  : u.role === 'trainer'
                                                    ? 'bg-amber-500/15 text-amber-300'
                                                    : 'bg-zinc-500/20 text-zinc-300'
                                              }`}
                                            >
                                              {roleLabels[u.role]}
                                            </span>
                                            {!u.active && (
                                              <span className="rounded-md bg-rose-500/20 px-1.5 py-0.5 text-[10px] text-rose-300">
                                                Inactivo
                                              </span>
                                            )}
                                          </div>
                                          <p className="text-zinc-400 truncate">{u.email}</p>
                                          {u.athleteProfile?.phone && (
                                            <div className="flex items-center gap-2 mt-0.5 text-[11px] text-zinc-300">
                                              <span>📱 {u.athleteProfile.phone}</span>
                                              <a
                                                href={`https://wa.me/${u.athleteProfile.phone.replace(/\D/g, '')}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 font-medium"
                                              >
                                                WhatsApp
                                              </a>
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    </td>

                                    {/* Plan & Vencimiento */}
                                    <td className="py-3 px-4">
                                      {u.role === 'athlete' ? (
                                        <div>
                                          <p className="font-medium text-zinc-200">
                                            {userPlan ? `${userPlan.name} (${userPlan.currency} ${userPlan.price})` : 'Sin plan asignado'}
                                          </p>
                                          <div className="mt-1">
                                            {u.acceptedTermsAt ? (
                                              <span className="inline-flex items-center rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                                                Términos v{u.termsVersion || '1.0'} · {new Date(u.acceptedTermsAt).toLocaleDateString('es-EC')}
                                              </span>
                                            ) : (
                                              <span className="inline-flex items-center rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                                                Términos pendientes
                                              </span>
                                            )}
                                          </div>
                                          {(() => {
                                            const daysLeft = expiresRaw
                                              ? Math.ceil((new Date(expiresRaw).getTime() - Date.now()) / 86400000)
                                              : null;
                                            const expColor =
                                              daysLeft === null
                                                ? 'text-zinc-400'
                                                : daysLeft < 0
                                                  ? 'text-rose-400 font-semibold'
                                                  : daysLeft <= 5
                                                    ? 'text-amber-400 font-semibold'
                                                    : 'text-zinc-400';
                                            return (
                                              <p className={`text-[11px] font-mono-tabular mt-0.5 ${expColor}`}>
                                                {userPlan ? `${userPlan.durationDays || 30} días` : '—'}
                                                {expiresRaw
                                                  ? ` · Vence: ${new Date(expiresRaw).toLocaleDateString()}${
                                                      daysLeft !== null && daysLeft >= 0 && daysLeft <= 5
                                                        ? ` (${daysLeft}d)`
                                                        : ''
                                                    }`
                                                  : ''}
                                              </p>
                                            );
                                          })()}
                                        </div>
                                      ) : (
                                        <span className="text-zinc-500">Equipo interno</span>
                                      )}
                                    </td>

                                    {/* Coach & Programa */}
                                    <td className="py-3 px-4">
                                      {u.role === 'athlete' ? (
                                        <div>
                                          <p className="text-zinc-200">{userCoach ? userCoach.name : 'Sin coach'}</p>
                                          <p className="text-[11px] text-zinc-400 truncate max-w-[200px]">
                                            {assignedProg ? assignedProg.name : 'Sin programa'}
                                          </p>
                                        </div>
                                      ) : (
                                        <span className="text-zinc-500">—</span>
                                      )}
                                    </td>

                                    {/* Estado */}
                                    <td className="py-3 px-4">
                                      {u.role === 'athlete' ? (
                                        <select
                                          aria-label={`Estado de pago de ${u.name}`}
                                          value={mStatus}
                                          onChange={(e) =>
                                            void handleMembershipChange(u.id, e.target.value as 'active' | 'overdue' | 'paused')
                                          }
                                          className={`min-h-[32px] rounded-full border px-3 text-[11px] font-semibold cursor-pointer ${
                                            mStatus === 'active'
                                              ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                                              : mStatus === 'overdue'
                                                ? 'border-rose-500/30 bg-rose-500/15 text-rose-300'
                                                : 'border-amber-500/30 bg-amber-500/15 text-amber-300'
                                          }`}
                                        >
                                          <option value="active" className="bg-zinc-900 text-white">Pago al día</option>
                                          <option value="overdue" className="bg-zinc-900 text-white">Pago vencido</option>
                                          <option value="paused" className="bg-zinc-900 text-white">Pausado</option>
                                        </select>
                                      ) : (
                                        <span className="inline-flex items-center rounded-full bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300">
                                          {u.active ? 'Activo' : 'Inactivo'}
                                        </span>
                                      )}
                                    </td>

                                    {/* Acciones */}
                                    <td className="py-3 px-4 text-right">
                                      <div className="inline-flex items-center justify-end gap-1.5">
                                        {u.role === 'athlete' && !isStaff && (
                                          <button
                                            type="button"
                                            onClick={() => void handleImpersonate(u.id)}
                                            title="Ver app como atleta"
                                            className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border border-white/10 bg-white/5 text-zinc-200 hover:bg-white/10"
                                          >
                                            <Eye className="w-3.5 h-3.5" />
                                            <span className="hidden xl:inline">Vista atleta</span>
                                          </button>
                                        )}

                                        {u.role === 'athlete' && (
                                          <button
                                            type="button"
                                            onClick={() => setBillingAthlete(u)}
                                            title="Cobros, historial de pagos y recibos"
                                            className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                                          >
                                            <CreditCard className="w-3.5 h-3.5" />
                                            <span>Cobros</span>
                                          </button>
                                        )}

                                        {u.role === 'athlete' && (
                                          <button
                                            type="button"
                                            onClick={async () => {
                                              const msg = window.prompt(`Mensaje push para ${u.name}:`, '¡Recuerda tu entrenamiento de hoy! Te esperamos en el gym.');
                                              if (!msg) return;
                                              try {
                                                const token = localStorage.getItem('titan_access_token') || '';
                                                const res = await fetch('/api/push/send', {
                                                  method: 'POST',
                                                  headers: {
                                                    'Content-Type': 'application/json',
                                                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                                                  },
                                                  credentials: 'include',
                                                  body: JSON.stringify({ userId: u.id, title: 'TITAN GYM OS', body: msg }),
                                                });
                                                const data = await res.json();
                                                if (!res.ok) {
                                                  alert(data?.message || data?.error || 'No se pudo enviar la notificación.');
                                                } else {
                                                  alert(`Push enviado a ${data.sentTo} (${data.devices} dispositivo/s).`);
                                                }
                                              } catch {
                                                alert('Error de red al enviar notificación push.');
                                              }
                                            }}
                                            title="Enviar notificación push al dispositivo del atleta"
                                            className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
                                          >
                                            <Bell className="w-3.5 h-3.5" />
                                            <span>Push</span>
                                          </button>
                                        )}

                                        <button
                                          type="button"
                                          onClick={() => openEditUser(u)}
                                          title="Editar miembro, plan, coach o programa"
                                          className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border border-white/10 bg-white/5 text-zinc-200 hover:bg-white/10"
                                        >
                                          <Pencil className="w-3.5 h-3.5" />
                                          <span>Editar</span>
                                        </button>

                                        {!isStaff && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setResetPasswordTarget({
                                                id: u.id,
                                                name: u.name,
                                                email: u.email,
                                                role: u.role,
                                              })
                                            }
                                            title="Restablecer contraseña"
                                            className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
                                          >
                                            <KeyRound className="w-3.5 h-3.5" />
                                            <span className="hidden 2xl:inline">Clave</span>
                                          </button>
                                        )}

                                        {!isStaff && u.id !== user?.id && (
                                          confirmDeleteUserId === u.id ? (
                                            <div className="inline-flex items-center gap-1">
                                              <button
                                                type="button"
                                                onClick={() => void handleDeleteUser(u)}
                                                className="min-h-[30px] px-2 rounded-lg bg-rose-500 font-semibold text-white"
                                              >
                                                Sí
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => setConfirmDeleteUserId(null)}
                                                className="min-h-[30px] px-2 rounded-lg border border-white/10 text-zinc-300"
                                              >
                                                No
                                              </button>
                                            </div>
                                          ) : (
                                            <button
                                              type="button"
                                              onClick={() => setConfirmDeleteUserId(u.id)}
                                              aria-label={`Eliminar a ${u.name}`}
                                              title="Eliminar usuario"
                                              className="min-h-[32px] px-2 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-white/5"
                                            >
                                              <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                          )
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>

                      {/* Pagination Footer */}
                      <div className="px-4 py-3 border-t border-white/10 bg-black/20 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-400">
                        <div className="flex items-center gap-2">
                          <span>
                            Mostrando{' '}
                            <strong className="text-white font-mono-tabular">
                              {directoryUsers.length === 0 ? 0 : pageStart + 1}
                            </strong>
                            –
                            <strong className="text-white font-mono-tabular">
                              {Math.min(pageStart + userPageSize, directoryUsers.length)}
                            </strong>{' '}
                            de <strong className="text-white font-mono-tabular">{directoryUsers.length}</strong>
                          </span>
                          <select
                            aria-label="Filas por página"
                            value={userPageSize}
                            onChange={(e) => { setUserPageSize(Number(e.target.value)); setUserPage(1); }}
                            className="rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-xs text-zinc-200"
                          >
                            <option value={15}>15 / pág.</option>
                            <option value={25}>25 / pág.</option>
                            <option value={50}>50 / pág.</option>
                          </select>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={safePage <= 1}
                            onClick={() => setUserPage((p) => Math.max(1, p - 1))}
                            className="min-h-[32px] px-3 rounded-lg border border-white/10 bg-white/5 text-zinc-200 disabled:opacity-40 hover:bg-white/10"
                          >
                            Anterior
                          </button>
                          <span className="px-2 font-mono-tabular text-zinc-300">
                            Página {safePage} de {totalPages}
                          </span>
                          <button
                            type="button"
                            disabled={safePage >= totalPages}
                            onClick={() => setUserPage((p) => Math.min(totalPages, p + 1))}
                            className="min-h-[32px] px-3 rounded-lg border border-white/10 bg-white/5 text-zinc-200 disabled:opacity-40 hover:bg-white/10"
                          >
                            Siguiente
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Modal Registrar Miembro */}
                    {showCreateUserModal && (
                      <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
                        <form
                          onSubmit={handleCreateUser}
                          className="w-full max-w-md rounded-2xl border border-white/15 p-6 space-y-3.5 shadow-2xl max-h-[90vh] overflow-y-auto"
                          style={{ backgroundColor: 'var(--titan-surface)' }}
                        >
                          <div className="flex items-center justify-between border-b border-white/10 pb-3">
                            <div>
                              <h3 className="text-base font-bold text-white">Registrar nuevo miembro</h3>
                              <p className="text-xs text-zinc-400">Crea acceso para atleta, coach o recepción</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setShowCreateUserModal(false)}
                              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>

                          <input required placeholder="Nombre completo" value={newName} onChange={(e) => setNewName(sanitizePersonName(e.target.value))} className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white" />
                          <input required type="email" placeholder="Correo electrónico" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white" />
                          <input type="tel" placeholder="Teléfono / WhatsApp (ej. +593991234567)" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white" />
                          <input required type="password" minLength={10} placeholder="Contraseña segura (10+ chars, Aa1!)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white" />
                          {newPassword.length > 0 && <PasswordRequirements password={newPassword} />}
                          {!isStaff && (
                            <select value={newRole} onChange={(e) => setNewRole(e.target.value as typeof newRole)} className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white">
                              <option value="athlete">Atleta</option>
                              <option value="trainer">Trainer / Coach</option>
                              <option value="staff">Recepción / Staff</option>
                              <option value="gym_admin">Administrador (Gym Admin)</option>
                            </select>
                          )}
                          {(isStaff || newRole === 'athlete') && (
                            <>
                              <select value={newCoachId} onChange={(e) => setNewCoachId(e.target.value)} className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white">
                                <option value="">Asignar coach (opcional)</option>
                                {trainers.map((tr) => (
                                  <option key={tr.id} value={tr.id}>{tr.name}</option>
                                ))}
                              </select>
                              <select value={newPlanId} onChange={(e) => handlePlanSelection(e.target.value)} className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white">
                                <option value="">Asignar plan de membresía (opcional)</option>
                                {membershipPlans.filter((p) => p.active).map((mp) => (
                                  <option key={mp.id} value={mp.id}>
                                    {mp.name} ({mp.currency} {mp.price} · {mp.durationDays || 30} días)
                                  </option>
                                ))}
                              </select>
                              {!isStaff && (
                                <select value={newProgramId} onChange={(e) => setNewProgramId(e.target.value)} className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white">
                                  <option value="">Asignar programa de entrenamiento (opcional)</option>
                                  {programs.map((prog) => (
                                    <option key={prog.id} value={prog.id}>
                                      {prog.name}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </>
                          )}

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] text-zinc-400 mb-1">Fecha de inicio</label>
                              <input
                                type="date"
                                value={newStartDate}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setNewStartDate(val);
                                  if (isStaff || newRole === 'athlete') {
                                    setNewEndDate(computeEndDateDays(val, getSelectedPlanDays(newPlanId)));
                                  }
                                }}
                                className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/40 px-2.5 text-xs text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-zinc-400 mb-1">
                                {isStaff || newRole === 'athlete' ? `Vencimiento (${getSelectedPlanDays(newPlanId)}d)` : 'Fecha fin contrato (opc.)'}
                              </label>
                              <input
                                type="date"
                                value={newEndDate}
                                onChange={(e) => setNewEndDate(e.target.value)}
                                className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/40 px-2.5 text-xs text-white"
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-end gap-2 pt-2">
                            <button
                              type="button"
                              onClick={() => setShowCreateUserModal(false)}
                              className="min-h-[42px] px-4 rounded-xl border border-white/10 text-xs font-medium text-zinc-300 hover:bg-white/5"
                            >
                              Cancelar
                            </button>
                            <button
                              type="submit"
                              disabled={creatingUser}
                              className="min-h-[42px] px-5 rounded-xl font-semibold text-sm text-zinc-950 flex items-center justify-center gap-1.5 disabled:opacity-60 disabled:cursor-not-allowed"
                              style={{ backgroundColor: 'var(--titan-primary)' }}
                            >
                              <Plus className="w-4 h-4" />
                              <span>{creatingUser ? 'Creando...' : 'Crear usuario'}</span>
                            </button>
                          </div>
                        </form>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {/* GYM MEMBERSHIP PLANS MAINTENANCE */}
          {section === 'plans' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold text-white">Planes de Membresía del Gimnasio</h2>
                    <p className="text-xs text-zinc-400">
                      Crea nuevos planes con sus precios, ciclos y beneficios, o edita los planes vigentes.
                    </p>
                  </div>
                  <span className="font-mono-tabular text-xs text-zinc-400">{membershipPlans.length} plan(es)</span>
                </div>

                {membershipPlans.length === 0 ? (
                  <div
                    className="rounded-2xl border border-white/10 p-8 text-center space-y-2"
                    style={{ backgroundColor: 'var(--titan-surface)' }}
                  >
                    <CreditCard className="w-8 h-8 text-zinc-500 mx-auto" />
                    <p className="text-sm font-semibold text-white">Sin planes creados</p>
                    <p className="text-xs text-zinc-400">Registra tu primer plan de membresía en el formulario lateral.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {membershipPlans.map((p) => (
                      <div
                        key={p.id}
                        className={`rounded-2xl border border-white/10 p-5 flex flex-col justify-between space-y-4 ${
                          !p.active ? 'opacity-65' : ''
                        }`}
                        style={{ backgroundColor: 'var(--titan-surface)' }}
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-base font-bold text-white">{p.name}</h3>
                            <span className="font-mono-tabular text-xs text-zinc-400">
                              {p.active ? 'Activo' : 'Inactivo'}
                            </span>
                          </div>
                          <div className="flex items-baseline gap-1.5">
                            <span className="font-mono-tabular text-2xl font-bold text-white">
                              {p.currency} {p.price.toLocaleString()}
                            </span>
                            <span className="text-xs text-zinc-400">
                              / {p.billingCycle} ({p.durationDays || 30}d) · {p.sessionsPerWeek} ses./sem
                            </span>
                          </div>
                          {p.description && <p className="text-xs text-zinc-300">{p.description}</p>}
                          {p.benefits.length > 0 && (
                            <ul className="space-y-1 text-xs text-zinc-400 pt-1">
                              {p.benefits.map((b) => (
                                <li key={b}>· {b}</li>
                              ))}
                            </ul>
                          )}
                        </div>

                        <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => startEditPlan(p)}
                            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-white/10 bg-white/5 text-xs text-zinc-200 hover:bg-white/10"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Editar</span>
                          </button>

                          {confirmDeletePlanId === p.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleDeleteMembershipPlan(p)}
                                className="min-h-[34px] px-2.5 rounded-lg bg-rose-500 text-xs font-semibold text-white"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeletePlanId(null)}
                                className="min-h-[34px] px-2 rounded-lg border border-white/10 text-xs text-zinc-300"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePlanId(p.id)}
                              className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg text-xs text-zinc-400 hover:text-rose-300 hover:bg-white/5"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Borrar</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <form
                onSubmit={handleSaveMembershipPlan}
                className="lg:col-span-5 rounded-2xl border border-white/10 p-5 space-y-3.5 sticky top-20"
                style={{ backgroundColor: 'var(--titan-surface)' }}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">
                    {editingPlanId ? `Editar plan: ${mPlanName}` : 'Ingresar nuevo plan'}
                  </h3>
                  {editingPlanId && (
                    <button
                      type="button"
                      onClick={resetPlanForm}
                      className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Cancelar</span>
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Nombre del plan</label>
                  <input
                    required
                    value={mPlanName}
                    onChange={(e) => setMPlanName(e.target.value)}
                    placeholder="Ej. Plan Black Ilimitado"
                    className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                  />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Precio</label>
                    <input
                      type="number" onKeyDown={(e) => blockInvalidNumberKeys(e, true)}
                      required
                      min={0}
                      step="1"
                      value={mPlanPrice}
                      onChange={(e) => setMPlanPrice(Number(e.target.value))}
                      className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 font-mono-tabular text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Moneda</label>
                    <select
                      value={mPlanCurrency}
                      onChange={(e) => setMPlanCurrency(e.target.value as MembershipPlan['currency'])}
                      className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-2.5 text-sm text-white"
                    >
                      <option value="USD">USD</option>
                      <option value="EUR">EUR</option>
                      <option value="COP">COP</option>
                      <option value="MXN">MXN</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Ciclo</label>
                    <select
                      value={mPlanCycle}
                      onChange={(e) => {
                        const nextCycle = e.target.value as MembershipPlan['billingCycle'];
                        setMPlanCycle(nextCycle);
                        const suggestedDays =
                          nextCycle === 'anual' ? 360 :
                          nextCycle === 'semestral' ? 180 :
                          nextCycle === 'trimestral' ? 90 :
                          nextCycle === 'paquete' ? 15 : 30;
                        setMPlanDurationDays(suggestedDays);
                      }}
                      className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-2.5 text-sm text-white"
                    >
                      <option value="mensual">Mensual (30d)</option>
                      <option value="trimestral">Trimestral (90d)</option>
                      <option value="semestral">Semestral (180d)</option>
                      <option value="anual">Anual (360d)</option>
                      <option value="paquete">Paquete / Personalizado</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Duración (días)</label>
                    <input
                      type="number" onKeyDown={(e) => blockInvalidNumberKeys(e, true)}
                      min={1}
                      max={3650}
                      value={mPlanDurationDays}
                      onChange={(e) => setMPlanDurationDays(Number(e.target.value))}
                      className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 font-mono-tabular text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Sesiones / semana</label>
                    <input
                      type="number" onKeyDown={(e) => blockInvalidNumberKeys(e, true)}
                      min={1}
                      max={14}
                      value={mPlanSessions}
                      onChange={(e) => setMPlanSessions(Number(e.target.value))}
                      className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 font-mono-tabular text-sm text-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3">
                  <div className="flex items-end pb-2">
                    <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={mPlanActive}
                        onChange={(e) => setMPlanActive(e.target.checked)}
                        className="accent-amber-500"
                      />
                      <span>Plan activo para venta</span>
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Descripción</label>
                  <input
                    value={mPlanDesc}
                    onChange={(e) => setMPlanDesc(e.target.value)}
                    placeholder="Detalle del alcance del plan..."
                    className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Beneficios incluidos (uno por línea)</label>
                  <textarea
                    rows={3}
                    value={mPlanBenefitsText}
                    onChange={(e) => setMPlanBenefitsText(e.target.value)}
                    placeholder={'Acceso libre 6 días\nEvaluación física mensual\nChat 1-a-1 con coach'}
                    className="w-full rounded-xl border border-white/10 bg-black/40 p-3 text-sm text-white"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full min-h-[46px] rounded-xl font-semibold text-sm text-zinc-950 flex items-center justify-center gap-2"
                  style={{ backgroundColor: 'var(--titan-primary)' }}
                >
                  <Plus className="w-4 h-4" />
                  <span>{editingPlanId ? 'Guardar cambios del plan' : 'Crear nuevo plan'}</span>
                </button>
              </form>
            </div>
          )}

          {/* PROGRAMS MAINTENANCE */}
          {section === 'programs' && (
            <ProgramMaintenancePanel
              programs={programs}
              exercises={exercises}
              athletes={athletes}
              onProgramsChange={setPrograms}
              onNotice={setNotice}
            />
          )}

          {/* EXERCISES LIBRARY WITH BULK GIF UPLOAD & CLICK-ON-IMAGE PC UPLOAD */}
          {section === 'exercises' && (
            <ExerciseLibraryManager
              exercises={exercises}
              onExercisesChange={setExercises}
              onNotice={setNotice}
              onRefresh={loadAll}
            />
          )}

          {/* MESSAGES */}
          {section === 'messages' && (
            <div>
              <AssistantKnowledgeManager onNotice={setNotice} />
              <ChatPanel />
            </div>
          )}

          {/* WHITE-LABEL BRANDING & GYM SETTINGS */}
          {section === 'branding' && (
            <form
              onSubmit={handleSaveBranding}
              className="rounded-2xl border border-white/10 p-6 space-y-5 max-w-3xl"
              style={{ backgroundColor: 'var(--titan-surface)' }}
            >
              <input
                ref={logoFileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(e) => void handleLogoFileSelected(e)}
                className="hidden"
              />

              <div>
                <h2 className="text-lg font-bold text-white">Personalización White-Label y Configuración del Gimnasio</h2>
                <p className="text-xs text-zinc-400">
                  Los cambios de logotipo, colores, tipografía y datos operativos se aplican de inmediato sin recargar la app.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Nombre comercial</label>
                  <input value={brandName} onChange={(e) => setBrandName(e.target.value)} className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Nombre corto</label>
                  <input value={shortName} onChange={(e) => setShortName(e.target.value)} className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Color primario (HEX)</label>
                  <div className="flex items-center gap-2">
                    <input type="color" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="h-11 w-12 rounded bg-transparent border-0" />
                    <input value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="flex-1 min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3 font-mono-tabular text-sm text-white" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Color acento (HEX)</label>
                  <div className="flex items-center gap-2">
                    <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} className="h-11 w-12 rounded bg-transparent border-0" />
                    <input value={accentColor} onChange={(e) => setAccentColor(e.target.value)} className="flex-1 min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3 font-mono-tabular text-sm text-white" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Tipografía</label>
                  <select value={typography} onChange={(e) => setTypography(e.target.value as Tenant['typography'])} className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white">
                    <option value="Barlow Condensed">Barlow Condensed</option>
                    <option value="Oswald">Oswald</option>
                    <option value="Outfit">Outfit</option>
                    <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Dominio propio</label>
                  <input value={customDomain} onChange={(e) => setCustomDomain(e.target.value)} placeholder="app.tugimnasio.com" className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Teléfono del gimnasio</label>
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Email de contacto</label>
                  <input type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Dirección de sede</label>
                  <input value={address} onChange={(e) => setAddress(e.target.value)} className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Moneda</label>
                    <select value={currency} onChange={(e) => setCurrency(e.target.value as Tenant['currency'])} className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white">
                      <option value="USD">USD</option>
                      <option value="EUR">EUR</option>
                      <option value="COP">COP</option>
                      <option value="MXN">MXN</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Normativa</label>
                    <select value={complianceRegion} onChange={(e) => setComplianceRegion(e.target.value as Tenant['config']['complianceRegion'])} className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white">
                      <option value="GDPR">GDPR</option>
                      <option value="COL_1581">Ley 1581</option>
                      <option value="MX_LFPDPPP">LFPDPPP</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs text-zinc-400">Logotipo (URL o subir desde PC)</label>
                  <button
                    type="button"
                    disabled={logoUploading}
                    onClick={() => {
                      if (logoFileInputRef.current) {
                        logoFileInputRef.current.value = '';
                        logoFileInputRef.current.click();
                      }
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 hover:text-amber-300"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{logoUploading ? 'Subiendo...' : 'Subir logo desde PC'}</span>
                  </button>
                </div>
                <div className="flex items-center gap-3">
                  <img
                    src={logoUrl || '/icon.svg'}
                    alt="Vista previa logo"
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-xl object-cover border border-white/10 bg-black/40 shrink-0"
                  />
                  <input
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    className="flex-1 min-h-[44px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-white/10 text-sm">
                <label className="flex items-center gap-2.5 text-zinc-200 cursor-pointer">
                  <input type="checkbox" checked={leaderboardOptIn} onChange={(e) => setLeaderboardOptIn(e.target.checked)} className="w-4 h-4 accent-amber-500" />
                  <span>Habilitar ranking de adherencia del gimnasio (opt-in)</span>
                </label>
                <label className="flex items-center gap-2.5 text-zinc-200 cursor-pointer">
                  <input type="checkbox" checked={autoDeloadRpe} onChange={(e) => setAutoDeloadRpe(e.target.checked)} className="w-4 h-4 accent-amber-500" />
                  <span>Activar sugerencia automática de descarga tras 3 sesiones con RPE ≥ 9</span>
                </label>
              </div>

              <button
                type="submit"
                className="min-h-[48px] px-6 rounded-xl font-semibold text-sm text-zinc-950"
                style={{ backgroundColor: 'var(--titan-primary)' }}
              >
                Aplicar marca en vivo
              </button>

              {/* Documentos Legales y Acta de Exoneración de Riesgos */}
              <div className="pt-4 border-t border-white/10 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-white">Documentos Legales (LOPDP) y Acta de Riesgos</h3>
                  <p className="text-xs text-neutral-400">
                    Si dejas Términos o Privacidad en blanco, se mostrarán los textos base de la plataforma.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="md:col-span-2">
                    <label className="block text-xs text-neutral-300 mb-1">Título Términos y Condiciones</label>
                    <input
                      value={termsTitle}
                      onChange={(e) => setTermsTitle(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-neutral-300 mb-1">Versión legal</label>
                    <input
                      value={legalVersion}
                      onChange={(e) => setLegalVersion(e.target.value)}
                      placeholder="1.0"
                      className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs text-neutral-300">Contenido de Términos y Condiciones</label>
                      <button
                        type="button"
                        onClick={() => {
                          setTermsContent(DEFAULT_TERMS_TEMPLATE);
                          setNotice('Plantilla base de Términos cargada. Recuerda guardar cambios.');
                        }}
                        className="text-[11px] text-amber-300 hover:text-amber-200 underline"
                      >
                        Cargar plantilla base
                      </button>
                      <button
                        type="button"
                        onClick={() => setLegalPrintMode('terms')}
                        className="text-[11px] px-2.5 py-1 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                      >
                        Imprimir / Vista previa
                      </button>
                    </div>
                  <textarea
                    rows={4}

                    value={termsContent}
                    onChange={(e) => setTermsContent(e.target.value)}
                    placeholder="Opcional: agrega cláusulas propias del gimnasio (reembolsos, conducta, horarios, etc.)..."
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs text-neutral-300 mb-1">Título Política de Privacidad</label>
                  <input
                    value={privacyTitle}
                    onChange={(e) => setPrivacyTitle(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs text-neutral-300">Contenido de Política de Privacidad</label>
                      <button
                        type="button"
                        onClick={() => {
                          setPrivacyContent(DEFAULT_PRIVACY_TEMPLATE);
                          setNotice('Plantilla base de Privacidad cargada. Recuerda guardar cambios.');
                        }}
                        className="text-[11px] text-amber-300 hover:text-amber-200 underline"
                      >
                        Cargar plantilla base
                      </button>
                      <button
                        type="button"
                        onClick={() => setLegalPrintMode('privacy')}
                        className="text-[11px] px-2.5 py-1 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                      >
                        Imprimir / Vista previa
                      </button>
                    </div>
                  <textarea
                    rows={4}

                    value={privacyContent}
                    onChange={(e) => setPrivacyContent(e.target.value)}
                    placeholder="Opcional: detalla el tratamiento de datos personales del gimnasio..."
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
                  />
                </div>

                <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-3">
                  <label className="flex items-center gap-2 text-sm font-semibold text-amber-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={waiverEnabled}
                      onChange={(e) => setWaiverEnabled(e.target.checked)}
                      className="h-4 w-4 accent-amber-500"
                    />
                    Activar Acta de Exoneración de Responsabilidad y Riesgo Físico (documento separado)
                  </label>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="md:col-span-2">
                      <label className="block text-xs text-neutral-300 mb-1">Título del Acta</label>
                      <input
                        value={waiverTitle}
                        onChange={(e) => setWaiverTitle(e.target.value)}
                        className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-neutral-300 mb-1">Versión del Acta</label>
                      <input
                        value={waiverVersion}
                        onChange={(e) => setWaiverVersion(e.target.value)}
                        placeholder="1.0"
                        className="w-full min-h-[40px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white"
                      />
                    </div>
                  </div>

                  <div>
                                        <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs text-neutral-300">Texto del Acta de Exoneración</label>
                      <button
                        type="button"
                        onClick={() => {
                          setWaiverContent(DEFAULT_WAIVER_TEMPLATE);
                          setNotice('Plantilla base del Acta cargada. Recuerda guardar cambios.');
                        }}
                        className="text-[11px] text-amber-300 hover:text-amber-200 underline"
                      >
                        Cargar plantilla base
                      </button>
                      <button
                        type="button"
                        onClick={() => setLegalPrintMode('waiver')}
                        className="text-[11px] px-2.5 py-1 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                      >
                        Imprimir / Vista previa
                      </button>
                    </div>
                    <textarea
                      rows={7}
                      value={waiverContent}
                      onChange={(e) => setWaiverContent(e.target.value)}
                      placeholder="Declaro que conozco los riesgos inherentes a la práctica de ejercicio físico y asumo total responsabilidad al ingresar a las instalaciones..."
                      className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white"
                    />
                  </div>
                </div>
              </div>
            </form>
          )}

          {section === 'music' && (
            <GymMusicManager
              onNotice={setNotice}
              onTracksUpdated={() => setMusicRefreshKey((k) => k + 1)}
            />
          )}

          {/* AUDIT LOGS */}
          {section === 'audit' && (
            <div
              className="rounded-2xl border border-white/10 overflow-hidden"
              style={{ backgroundColor: 'var(--titan-surface)' }}
            >
              <div className="p-4 border-b border-white/10">
                <h2 className="text-sm font-bold text-white">Registro de Auditoría y Seguridad</h2>
              </div>
              <div className="divide-y divide-white/10">
                {auditLogs.map((log) => (
                  <div key={log.id} className="p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-mono-tabular font-semibold text-white">{log.action}</span>
                      <span className="text-zinc-400 ml-2">· {log.userEmail}</span>
                    </div>
                    <span className="font-mono-tabular text-zinc-500">
                      {new Date(log.timestamp).toLocaleString('es-ES')} · {log.ip}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>

      {showInviteQrModal && tenant && (
        <TenantInviteQrModal
          tenant={tenant}
          onClose={() => setShowInviteQrModal(false)}
        />
      )}

      <AthleteBillingModal
        athlete={billingAthlete}
        plan={membershipPlans.find((mp) => mp.id === billingAthlete?.athleteProfile?.membershipPlanId)}
        gymName={tenant?.name || 'Titan Gym'}
        onClose={() => setBillingAthlete(null)}
        onPaymentSaved={(msg) => {
          setNotice(msg);
          void loadAll();
        }}
      />

      {section === 'music' && (<div className="print:hidden"><GymMusicPlayer refreshTrigger={musicRefreshKey} /></div>)}

      {legalPrintMode && tenant && typeof document !== 'undefined' && createPortal(
        <div id="legal-print-modal" className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/80 p-4 print:static print:bg-white print:p-0">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/15 bg-zinc-950 p-6 text-zinc-100 space-y-5 print:max-h-none print:overflow-visible print:border-0 print:bg-white print:text-black">
            <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4 print:border-black/20">
              <div className="flex items-center gap-3">
                {tenant?.logoUrl && <img src={tenant?.logoUrl} alt={tenant?.brandName || ''} className="h-12 w-12 rounded-lg object-contain bg-white/5 p-1" />}
                <div>
                  <h3 className="text-lg font-bold text-white print:text-black">{tenant?.brandName}</h3>
                  <p className="text-xs text-zinc-400 print:text-zinc-600">{[tenant?.address, tenant?.phone, tenant?.contactEmail].filter(Boolean).join(' · ')}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 print:hidden">
                <button type="button" onClick={() => window.print()} className="px-3 py-1.5 rounded-lg bg-amber-500 text-zinc-950 text-xs font-semibold">Imprimir</button>
                <button type="button" onClick={() => setLegalPrintMode(null)} className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-zinc-300">Cerrar</button>
              </div>
            </div>
            <div className="space-y-2">
              <h4 className="text-base font-bold text-amber-300 print:text-black">{legalPrintMode === 'terms' ? termsTitle : legalPrintMode === 'privacy' ? privacyTitle : waiverTitle}</h4>
              <p className="text-xs text-zinc-400 print:text-zinc-600">Versión {legalPrintMode === 'waiver' ? waiverVersion || '1.0' : ((tenant?.config as { legalVersion?: string } | undefined)?.legalVersion || '1.0')} · Fecha: {new Date().toLocaleDateString('es-EC')}</p>
              <div className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-200 print:text-black pt-2 break-words">{legalPrintMode === 'terms' ? termsContent || DEFAULT_TERMS_TEMPLATE : legalPrintMode === 'privacy' ? privacyContent || DEFAULT_PRIVACY_TEMPLATE : waiverContent || DEFAULT_WAIVER_TEMPLATE}</div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 pt-10 border-t border-white/10 print:border-black/20 text-xs">
              <div className="space-y-2"><div className="h-14 border-b border-zinc-500 print:border-black" /><p className="font-semibold text-white print:text-black">Firma del atleta / cliente</p><p className="text-zinc-400 print:text-zinc-600">Nombre y cédula / ID</p></div>
              <div className="space-y-2"><div className="h-14 border-b border-zinc-500 print:border-black" /><p className="font-semibold text-white print:text-black">Representante legal (si aplica)</p><p className="text-zinc-400 print:text-zinc-600">Fecha y hora de recepción</p></div>
            </div>
          </div>
        </div>,
        document.body
      )}

      <ResetPasswordModal
        targetUser={resetPasswordTarget}
        onClose={() => setResetPasswordTarget(null)}
        onSuccess={(msg) => {
          setNotice(msg);
          void loadAll();
        }}
      />
    </div>
  );

};
