import { InstallAppButton } from '../components/InstallAppButton';
import { isPushSupported, subscribeDeviceToPush, unsubscribeDeviceFromPush } from '../lib/pushNotifications';
import { BellRing } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  CalendarDays,
  CheckCircle2,
  Download,
  Dumbbell,
  Lock,
  MessageSquare,
  Pencil,
  Printer,
  QrCode,
  Receipt,
  Save,
  Trash2,
  Trophy,
  User as UserIcon,
  X,
} from 'lucide-react';
import { BrandHeader } from '../components/BrandHeader';
import { AcceptTermsModal } from '../components/AcceptTermsModal';
import { ChatPanel } from '../components/ChatPanel';
import { ExerciseCard } from '../components/ExerciseCard';
import { PerformanceChart } from '../components/PerformanceChart';
import { ProgressRing } from '../components/ProgressRing';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { AthleteConsistencyCard } from '../components/AthleteConsistencyCard';
import { AthleteDigitalPassModal } from '../components/AthleteDigitalPassModal';
import { WorkoutShareCardModal } from '../components/WorkoutShareCardModal';
import { WorkoutTimer } from '../components/WorkoutTimer';
import { GymMusicPlayer } from '../components/GymMusicPlayer';
import { ExerciseMediaPreview } from '../components/programs/ExerciseMediaPreview';
import { ExerciseTechniqueModal } from '../components/programs/ExerciseTechniqueModal';
import { useTitanStore } from '../store/useTitanStore';
import type { Exercise, Measurement, Prescription, Program, ProgramDay, User, WorkoutLog , MembershipPlan } from '../types/titan';

type AthleteTab = 'hoy' | 'semana' | 'progreso' | 'coach' | 'perfil';

interface TodayWorkoutResponse {
  date: string;
  dayOfWeek: number;
  program: Program | null;
  todaySession: ProgramDay | null;
  todayLog: WorkoutLog | null;
  deloadRecommended: boolean;
}

const DAY_LABELS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export const AthleteApp: React.FC = () => {
  const user = useTitanStore((s) => s.user);
  const tenant = useTitanStore((s) => s.tenant);
  const apiFetch = useTitanStore((s) => s.apiFetch);
  const setUser = useTitanStore((s) => s.setUser);
  const logout = useTitanStore((s) => s.logout);
  const lastProgramUpdateAt = useTitanStore((s) => s.lastProgramUpdateAt);
  const lastOfflineSyncAt = useTitanStore((s) => s.lastOfflineSyncAt);
  const queueOfflineWorkout = useTitanStore((s) => s.queueOfflineWorkout);
  const enqueueOfflineAction = useTitanStore((s) => s.enqueueOfflineAction);
  const cacheTodayWorkout = useTitanStore((s) => s.cacheTodayWorkout);
  const getCachedTodayWorkout = useTitanStore((s) => s.getCachedTodayWorkout);
  const cacheAthleteSnapshot = useTitanStore((s) => s.cacheAthleteSnapshot);
  const getCachedAthleteSnapshot = useTitanStore((s) => s.getCachedAthleteSnapshot);

  const [tab, setTab] = useState<AthleteTab>('hoy');
  const [focusedMode, setFocusedMode] = useState(false);
  const [todayData, setTodayData] = useState<TodayWorkoutResponse | null>(() =>
    getCachedTodayWorkout<TodayWorkoutResponse>(),
  );
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [logs, setLogs] = useState<WorkoutLog[]>([]);
  const [checkedInToday, setCheckedInToday] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [enablingPush, setEnablingPush] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);

  const [measurements, setMeasurements] = useState<Measurement[]>([]);
  const [gymPlans, setGymPlans] = useState<MembershipPlan[]>([]);
  const [myPayments, setMyPayments] = useState<
    Array<{
      id: string;
      amount: number;
      currency: string;
      method: string;
      status: string;
      reference: string | null;
      paidAt: string;
      validUntil: string | null;
      notes: string | null;
      subscription?: { membershipPlan?: { id: string; name: string; durationDays: number } | null } | null;
    }>
  >([]);
  const [leaderboard, setLeaderboard] = useState<{ enabled: boolean; entries: Array<{ athleteId: string; name: string; adherencePct: number; sessionsCompleted: number }> }>({
    enabled: false,
    entries: [],
  });

  // Active execution state
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [rpe, setRpe] = useState<number>(8);
  const [sessionNotes, setSessionNotes] = useState('');
  const [sessionDoneFeedback, setSessionDoneFeedback] = useState(false);
  const [activeTimer, setActiveTimer] = useState<{ seconds: number; name: string; startedAt?: number } | null>(null);
  const [timerLiveStatus, setTimerLiveStatus] = useState<{ remaining: number; running: boolean }>({ remaining: 0, running: false });
  const [pendingRestSkipPrescriptionId, setPendingRestSkipPrescriptionId] = useState<string | null>(null);
  const [shareCardOpen, setShareCardOpen] = useState(false);
  const [digitalPassOpen, setDigitalPassOpen] = useState(false);
  const [selectedWeekIdx, setSelectedWeekIdx] = useState<number>(0);
  const [selectedDayNum, setSelectedDayNum] = useState<number>(() => {
    const d = new Date().getDay();
    return d === 0 ? 7 : d;
  });
  const [inspectedPrescription, setInspectedPrescription] = useState<{
    exercise?: Exercise;
    prescription: Prescription;
  } | null>(null);

  // Measurement maintenance state
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newWeight, setNewWeight] = useState('79.0');
  const [newFat, setNewFat] = useState('12.0');
  const [editingMeasurementId, setEditingMeasurementId] = useState<string | null>(null);
  const [confirmDeleteMeasurementId, setConfirmDeleteMeasurementId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState('');
  const [pushHistory, setPushHistory] = useState<Array<{ id: string; title: string; body: string; receivedAt: string; read: boolean }>>([]);
  const [showPushHistory, setShowPushHistory] = useState(false);
  const pushHistoryKeyRef = useRef('titan_push_history_guest');

  useEffect(() => {
    const userKey = `titan_push_history_${user?.id || 'guest'}`;
    pushHistoryKeyRef.current = userKey;
    try {
      const rawHistory = localStorage.getItem(userKey);
      if (rawHistory) {
        const parsedHistory = JSON.parse(rawHistory);
        if (Array.isArray(parsedHistory)) {
          setPushHistory(parsedHistory.slice(0, 10));
        }
      } else {
        const legacy = localStorage.getItem('titan_last_push_notice');
        if (legacy) {
          const p = JSON.parse(legacy) as { title?: string; body?: string; receivedAt?: string };
          if (p?.body) {
            const item = {
              id: `push-${Date.now()}`,
              title: p.title || 'TITAN GYM OS',
              body: p.body,
              receivedAt: p.receivedAt || new Date().toISOString(),
              read: false,
            };
            setPushHistory([item]);
            localStorage.setItem(userKey, JSON.stringify([item]));
            setStatusNotice(`${item.title}: ${item.body}`);
          }
        }
      }
    } catch {}
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (data && data.type === 'PUSH_NOTIFICATION') {
        const title = String(data.title || 'TITAN GYM OS');
        const body = String(data.body || 'Nueva notificación push.');
        const receivedAt = String(data.receivedAt || new Date().toISOString());
        const item = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, title, body, receivedAt, read: false };
        setStatusNotice(`${title}: ${body}`.trim());
        setPushHistory((prev) => {
          const next = [item, ...prev].slice(0, 10);
          try { localStorage.setItem(pushHistoryKeyRef.current, JSON.stringify(next)); } catch {}
          return next;
        });
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [user?.id]);

  // Profile maintenance state
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profileGoal, setProfileGoal] = useState('');
  const [profileInjuries, setProfileInjuries] = useState('');
  const [profileLeaderboardOptIn, setProfileLeaderboardOptIn] = useState(true);
  const [profileConsentPhotos, setProfileConsentPhotos] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (user) {
      setProfileName(user.name || '');
      setProfileGoal(user.athleteProfile?.goal || '');
      setProfileInjuries(user.athleteProfile?.injuries || '');
      setProfileLeaderboardOptIn(Boolean(user.athleteProfile?.leaderboardOptIn));
      setProfileConsentPhotos(Boolean(user.athleteProfile?.consentProgressPhotos));
    }
  }, [user]);

  const loadAll = useCallback(async () => {
    try {
      const [todayRes, exRes, logsRes, msRes, lbRes, plansRes] = await Promise.all([
        apiFetch<TodayWorkoutResponse>('/api/workouts/today'),
        apiFetch<{ exercises: Exercise[] }>('/api/exercises'),
        apiFetch<{ logs: WorkoutLog[] }>('/api/workouts/logs'),
        apiFetch<{ measurements: Measurement[] }>('/api/measurements'),
        apiFetch<{ enabled: boolean; entries: Array<{ athleteId: string; name: string; adherencePct: number; sessionsCompleted: number }> }>('/api/leaderboard'),
        apiFetch<{ plans?: MembershipPlan[]; membershipPlans?: MembershipPlan[] }>('/api/membership-plans').catch(() => ({ plans: [] })),
      ]);
      setTodayData(todayRes);
      cacheTodayWorkout(todayRes);
      void Promise.all([
        cacheAthleteSnapshot('exercises_catalog', exRes.exercises),
        cacheAthleteSnapshot('workout_logs', logsRes.logs),
        cacheAthleteSnapshot('measurements', msRes.measurements),
      ]);
      if (todayRes.todayLog) {
        setCompletedIds(todayRes.todayLog.completedPrescriptionIds || []);
        if (todayRes.todayLog.rpe) setRpe(todayRes.todayLog.rpe);
        if (todayRes.todayLog.notes) setSessionNotes(todayRes.todayLog.notes);
      }
      setExercises(exRes.exercises);
      setLogs(logsRes.logs);
      setMeasurements(msRes.measurements);
      setLeaderboard(lbRes);
      setGymPlans((plansRes as { plans?: MembershipPlan[]; membershipPlans?: MembershipPlan[] }).plans || (plansRes as { membershipPlans?: MembershipPlan[] }).membershipPlans || []);
    } catch {
      const [cachedToday, cachedEx, cachedLogs, cachedMs] = await Promise.all([
        getCachedAthleteSnapshot<TodayWorkoutResponse>('today_workout'),
        getCachedAthleteSnapshot<Exercise[]>('exercises_catalog'),
        getCachedAthleteSnapshot<WorkoutLog[]>('workout_logs'),
        getCachedAthleteSnapshot<Measurement[]>('measurements'),
      ]);
      if (cachedToday) setTodayData(cachedToday);
      if (cachedEx) setExercises(cachedEx);
      if (cachedLogs) setLogs(cachedLogs);
      if (cachedMs) setMeasurements(cachedMs);
    }
  }, [apiFetch, user?.id, cacheTodayWorkout, cacheAthleteSnapshot, getCachedAthleteSnapshot]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, lastProgramUpdateAt, lastOfflineSyncAt]);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    (async () => {
      try {
        let payRes = await apiFetch<{
          athlete?: { athleteProfile?: Record<string, unknown> };
          payments?: typeof myPayments;
        }>(`/api/athlete/payments?userId=${encodeURIComponent(user?.id || '')}&athleteName=${encodeURIComponent(user?.name || '')}`).catch(() => null);

        if ((!payRes || !payRes.payments || payRes.payments.length === 0) && user.id) {
          const fallbackRes = await apiFetch<{
            athlete?: { athleteProfile?: Record<string, unknown> };
            payments?: typeof myPayments;
          }>(`/api/gym/payments/athlete/${encodeURIComponent(user.id)}`).catch(() => null);
          if (fallbackRes && Array.isArray(fallbackRes.payments)) {
            payRes = fallbackRes;
          }
        }

        if (!active || !payRes) return;
        setMyPayments(payRes.payments || []);
      } catch (err) {
        console.error('[AthleteApp] Error cargando pagos:', err);
      }
    })();
    return () => {
      active = false;
    };
  }, [apiFetch, user?.id]);

  const handlePrintMyReceipt = (p: (typeof myPayments)[number]) => {
    if (!user) return;
    const win = window.open('', '_blank', 'width=520,height=700');
    if (!win) return;
    const methodLabels: Record<string, string> = {
      efectivo: 'Efectivo',
      transferencia: 'Transferencia',
      tarjeta: 'Tarjeta',
      otro: 'Otro',
    };
    const planName = p.subscription?.membershipPlan?.name || 'Membresía';
    const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Recibo ${p.id}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #111; padding: 28px; max-width: 440px; margin: 0 auto; }
    .header { border-bottom: 2px solid #111; padding-bottom: 12px; margin-bottom: 18px; }
    .title { font-size: 18px; font-weight: 700; margin: 0; }
    .sub { font-size: 12px; color: #555; margin-top: 4px; }
    .row { display: flex; justify-content: space-between; padding: 7px 0; border-bottom: 1px dashed #ddd; font-size: 13px; }
    .total { font-size: 18px; font-weight: 700; margin-top: 16px; padding: 12px; background: #f4f4f5; border-radius: 8px; display: flex; justify-content: space-between; }
    .footer { margin-top: 24px; font-size: 11px; color: #666; text-align: center; }
    @media print { button { display: none; } }
  </style>
</head>
<body>
  <div class="header">
    <p class="title">${tenant?.brandName || 'Titan Gym'}</p>
    <p class="sub">Comprobante de Pago · #${p.id.slice(-10).toUpperCase()}</p>
  </div>
  <div class="row"><span>Atleta:</span><strong>${user.name}</strong></div>
  <div class="row"><span>Correo:</span><span>${user.email}</span></div>
  <div class="row"><span>Plan:</span><strong>${planName}</strong></div>
  <div class="row"><span>Fecha de pago:</span><span>${new Date(p.paidAt).toLocaleString('es-ES')}</span></div>
  <div class="row"><span>Método de pago:</span><span>${methodLabels[p.method] || p.method}</span></div>
  ${p.reference ? `<div class="row"><span>Referencia:</span><span>${p.reference}</span></div>` : ''}
  ${p.validUntil ? `<div class="row"><span>Vigencia hasta:</span><strong>${new Date(p.validUntil).toLocaleDateString('es-ES')}</strong></div>` : ''}
  <div class="total"><span>TOTAL PAGADO</span><span>${p.currency} ${p.amount.toFixed(2)}</span></div>
  <p class="footer">Comprobante emitido digitalmente por ${tenant?.brandName || 'Titan Gym'}.</p>
  <div style="text-align:center;margin-top:16px;">
    <button onclick="window.print()" style="padding:10px 18px;font-weight:bold;cursor:pointer;">Imprimir / Guardar PDF</button>
  </div>
</body>
</html>`;
    win.document.write(html);
    win.document.close();
  };

  const exerciseMap = useMemo(() => {
    const m = new Map<string, Exercise>();
    exercises.forEach((e) => m.set(e.id, e));
    return m;
  }, [exercises]);

  const [completingPresencial, setCompletingPresencial] = useState(false);

  const handleAthleteCheckIn = async () => {
    if (checkingIn || checkedInToday) return;
    setCheckingIn(true);
    try {
      await apiFetch('/api/athlete/check-in', { method: 'POST', body: JSON.stringify({}) });
      setCheckedInToday(true);
      setStatusNotice('¡Asistencia registrada! Tu check-in de hoy quedó guardado.');
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : 'No se pudo registrar el check-in.');
    } finally {
      setCheckingIn(false);
    }
  };

  const handleCompletePresencialSession = async () => {
    if (completingPresencial) return;
    setCompletingPresencial(true);
    try {
      if (!checkedInToday) {
        await apiFetch('/api/athlete/check-in', { method: 'POST', body: JSON.stringify({}) });
        setCheckedInToday(true);
      }
      const allPrescriptionIds =
        todayData?.todaySession?.prescriptions?.map((p) => p.id) || completedIds;
      const todayIsoDate = todayData?.date || new Date().toISOString().slice(0, 10);
      const res = await apiFetch<{ log: WorkoutLog; deloadRecommended: boolean }>('/api/workouts/log', {
        method: 'POST',
        body: JSON.stringify({
          programId: todayData?.program?.id || 'presencial-gym',
          dayId: todayData?.todaySession?.id || `day-${todayWeekDay}`,
          sessionName: todayData?.todaySession?.sessionName || 'Entrenamiento Presencial en Sala',
          date: todayIsoDate,
          completedPrescriptionIds: allPrescriptionIds,
          completed: true,
          rpe,
          notes: sessionNotes.trim() || 'Entrenamiento presencial completado en gimnasio',
          durationMin: 60,
        }),
      });
      setCompletedIds(allPrescriptionIds);
      setTodayData((prev) =>
        prev ? { ...prev, todayLog: res.log, deloadRecommended: res.deloadRecommended } : prev,
      );
      setLogs((prev) => [res.log, ...prev.filter((l) => l.id !== res.log.id)]);
      setSessionDoneFeedback(true);
      setTimeout(() => setSessionDoneFeedback(false), 3500);
      setStatusNotice('¡Asistencia y rutina presencial registradas correctamente!');
    } catch (err) {
      setStatusNotice(
        err instanceof Error ? err.message : 'No se pudo registrar la sesión presencial.',
      );
    } finally {
      setCompletingPresencial(false);
    }
  };

  const personalRecords = useMemo(() => {
    const prog = todayData?.program;
    if (!prog || !logs.length) return [];
    const prescriptionById = new Map<string, { exerciseId: string; weightKg: number; reps: string; sets: number }>();
    for (const wk of prog.weeks || []) {
      for (const day of wk.days || []) {
        for (const pr of day.prescriptions || []) {
          prescriptionById.set(pr.id, {
            exerciseId: pr.exerciseId,
            weightKg: Number(pr.weightKg) || 0,
            reps: String(pr.reps || ''),
            sets: Number(pr.sets) || 0,
          });
        }
      }
    }
    const bestByExercise = new Map<
      string,
      { exerciseId: string; exerciseName: string; weightKg: number; reps: string; sets: number; date: string }
    >();
    for (const log of logs) {
      for (const pid of log.completedPrescriptionIds || []) {
        const meta = prescriptionById.get(pid);
        if (!meta || meta.weightKg <= 0) continue;
        const current = bestByExercise.get(meta.exerciseId);
        if (!current || meta.weightKg > current.weightKg) {
          const exObj = exerciseMap.get(meta.exerciseId);
          bestByExercise.set(meta.exerciseId, {
            exerciseId: meta.exerciseId,
            exerciseName: exObj?.name || meta.exerciseId,
            weightKg: meta.weightKg,
            reps: meta.reps,
            sets: meta.sets,
            date: log.date,
          });
        }
      }
    }
    return Array.from(bestByExercise.values()).sort((a, b) => b.weightKg - a.weightKg);
  }, [todayData?.program, logs, exerciseMap]);

  const prescriptions = todayData?.todaySession?.prescriptions || [];
  const totalEx = prescriptions.length;
  const doneCount = prescriptions.filter((p) => completedIds.includes(p.id)).length;
  const progressPct = totalEx > 0 ? Math.round((doneCount / totalEx) * 100) : 100;

  const persistWorkout = async (nextCompletedIds: string[], markCompleted: boolean) => {
    if (!todayData?.program || !todayData.todaySession) return;
    const payload = {
      programId: todayData.program.id,
      dayId: todayData.todaySession.id,
      sessionName: todayData.todaySession.sessionName,
      date: todayData.date,
      completedPrescriptionIds: nextCompletedIds,
      completed: markCompleted,
      rpe,
      notes: sessionNotes,
      durationMin: 48,
    };

    if (!navigator.onLine) {
      queueOfflineWorkout({ ...payload, id: `offline-${Date.now()}`, queuedAt: new Date().toISOString() });
      setStatusNotice('Guardado en modo sin conexión. Se sincronizará automáticamente al recuperar señal.');
      return;
    }

    try {
      const res = await apiFetch<{ log: WorkoutLog; deloadRecommended: boolean }>('/api/workouts/log', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setTodayData((prev) =>
        prev ? { ...prev, todayLog: res.log, deloadRecommended: res.deloadRecommended } : prev,
      );
      setLogs((prev) => [res.log, ...prev.filter((l) => l.id !== res.log.id)]);
      if (markCompleted) {
        setSessionDoneFeedback(true);
        setTimeout(() => setSessionDoneFeedback(false), 3500);
      }
    } catch {
      queueOfflineWorkout({ ...payload, id: `offline-${Date.now()}`, queuedAt: new Date().toISOString() });
      setStatusNotice('Sin respuesta del servidor: guardado localmente para sincronizar luego.');
    }
  };

  const previousBestByExercise = useMemo(() => {
    const map = new Map<string, { weightKg: number; reps: string; sets: number; date: string }>();
    for (const pr of personalRecords) {
      map.set(pr.exerciseId, {
        weightKg: pr.weightKg,
        reps: pr.reps,
        sets: pr.sets,
        date: pr.date,
      });
    }
    return map;
  }, [personalRecords]);

  const commitToggleExercise = (prescriptionId: string) => {
    const exists = completedIds.includes(prescriptionId);
    const next = exists ? completedIds.filter((id) => id !== prescriptionId) : [...completedIds, prescriptionId];
    setCompletedIds(next);
    setPendingRestSkipPrescriptionId(null);
    void persistWorkout(next, Boolean(todayData?.todayLog?.completed));

    if (!exists) {
      const targetPr = prescriptions.find((p) => p.id === prescriptionId);
      if (targetPr) {
        const exObj = exerciseMap.get(targetPr.exerciseId) || targetPr.exercise;
        const exName = exObj?.name || targetPr.exerciseId;
        const prevBest = previousBestByExercise.get(targetPr.exerciseId);
        const currentW = Number(targetPr.weightKg) || 0;

        if (currentW > 0 && (!prevBest || currentW > prevBest.weightKg)) {
          setStatusNotice(`🏆 ¡Nuevo Récord Personal (PR) en ${exName}: ${currentW} kg!`);
        }

        // Iniciar o reiniciar automáticamente el temporizador de descanso para este ejercicio
        setActiveTimer({
          seconds: targetPr.restSec || targetPr.restSeconds || 90,
          name: exName,
          startedAt: Date.now(),
        });
      }
    }
  };

  const handleToggleExercise = (prescriptionId: string) => {
    const exists = completedIds.includes(prescriptionId);
    if (!exists && activeTimer && timerLiveStatus.running && timerLiveStatus.remaining > 0) {
      setPendingRestSkipPrescriptionId(prescriptionId);
      return;
    }
    commitToggleExercise(prescriptionId);
  };

  const handleCompleteSession = async () => {
    const allIds = prescriptions.map((p) => p.id);
    setCompletedIds(allIds);
    await persistWorkout(allIds, true);
    setFocusedMode(false);
  };

  const handleSaveMeasurement = async (e: React.FormEvent) => {
    e.preventDefault();
    const w = parseFloat(newWeight);
    const f = parseFloat(newFat);
    if (Number.isNaN(w) || Number.isNaN(f)) return;
    const measurementDate = newDate || new Date().toISOString().slice(0, 10);
    const body = { date: measurementDate, weightKg: w, bodyFatPct: f };

    if (!navigator.onLine) {
      await enqueueOfflineAction({
        endpoint: editingMeasurementId ? `/api/measurements/${editingMeasurementId}` : '/api/measurements',
        method: editingMeasurementId ? 'PATCH' : 'POST',
        kind: 'measurement',
        dedupeKey: editingMeasurementId ? `measurement:${editingMeasurementId}` : `measurement:${measurementDate}`,
        payload: body,
      });
      setStatusNotice('Medición guardada en IndexedDB. Se sincronizará al recuperar conexión.');
      setEditingMeasurementId(null);
      return;
    }

    if (editingMeasurementId) {
      const res = await apiFetch<{ measurement: Measurement }>(`/api/measurements/${editingMeasurementId}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      setMeasurements((prev) =>
        prev
          .map((m) => (m.id === editingMeasurementId ? res.measurement : m))
          .sort((a, b) => a.date.localeCompare(b.date)),
      );
      setEditingMeasurementId(null);
      setStatusNotice('Medición actualizada correctamente.');
    } else {
      const res = await apiFetch<{ measurement: Measurement }>('/api/measurements', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setMeasurements((prev) => [...prev, res.measurement].sort((a, b) => a.date.localeCompare(b.date)));
      setStatusNotice('Medición registrada.');
    }
  };

  const handleStartEditMeasurement = (m: Measurement) => {
    setEditingMeasurementId(m.id);
    setNewDate(m.date);
    setNewWeight(String(m.weightKg));
    setNewFat(String(m.bodyFatPct));
  };

  const handleDeleteMeasurement = async (id: string) => {
    await apiFetch(`/api/measurements/${id}`, { method: 'DELETE' });
    setMeasurements((prev) => prev.filter((m) => m.id !== id));
    if (editingMeasurementId === id) setEditingMeasurementId(null);
    setConfirmDeleteMeasurementId(null);
    setStatusNotice('Medición eliminada.');
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingProfile(true);
    try {
      const res = await apiFetch<{ user: User }>(`/api/users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: profileName,
          goal: profileGoal,
          injuries: profileInjuries,
          leaderboardOptIn: profileLeaderboardOptIn,
          consentProgressPhotos: profileConsentPhotos,
        }),
      });
      setUser(res.user);
      setEditingProfile(false);
      setStatusNotice('Perfil actualizado correctamente.');
      void loadAll();
    } finally {
      setSavingProfile(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const syncExistingPush = async () => {
      if (!user?.id || !isPushSupported()) return;
      if (Notification.permission !== 'granted') {
        if (!cancelled) setPushEnabled(false);
        return;
      }
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (!sub) {
          if (!cancelled) setPushEnabled(false);
          return;
        }
        const status = await apiFetch<{ subscribed?: boolean }>('/api/push/status?endpoint=' + encodeURIComponent(sub.endpoint));
        if (!cancelled) setPushEnabled(Boolean(status?.subscribed));
      } catch {
        // Silencioso al montar: no interrumpir la sesión si falla el sync
      }
    };
    void syncExistingPush();
    return () => {
      cancelled = true;
    };
  }, [apiFetch, user?.id]);

  const handleEnablePush = async () => {
    if (!('Notification' in window)) {
      setStatusNotice('Este navegador no soporta notificaciones Web Push.');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      setStatusNotice('Permiso de notificaciones denegado en el navegador.');
      return;
    }
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        setStatusNotice('Tu navegador no soporta notificaciones push en segundo plano.');
        return;
      }
      const vapidRes = await fetch('/api/push/vapid-public-key');
      if (!vapidRes.ok) throw new Error('No se pudo obtener la llave pública VAPID.');
      const { publicKey } = (await vapidRes.json()) as { publicKey: string };
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const padding = '='.repeat((4 - (publicKey.length % 4)) % 4);
        const base64 = (publicKey + padding).replace(/-/g, '+').replace(/_/g, '/');
        const rawData = window.atob(base64);
        const applicationServerKey = Uint8Array.from([...rawData].map((ch) => ch.charCodeAt(0)));
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      }
      await apiFetch('/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify(sub.toJSON()),
      });
      setPushEnabled(true);
      setStatusNotice('Notificaciones push habilitadas y dispositivo registrado.');
    } catch (err: any) {
      setStatusNotice(err?.message || 'No se pudo registrar el dispositivo para notificaciones push.');
    }
  };

  const handleGdprExport = async () => {
    const data = await apiFetch<Record<string, unknown>>('/api/athlete/gdpr-export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TITAN_Datos_Personales_${(user?.name || 'Atleta').replace(/\s+/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadProgramPdf = async () => {
    if (!todayData?.program) return;
    const token = useTitanStore.getState().accessToken;
    const res = await fetch(`/api/programs/${todayData.program.id}/pdf`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${todayData.program.name.replace(/\s+/g, '_')}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const todayWeekDay = todayData?.dayOfWeek || 1;
  const programWeeks = todayData?.program?.weeks || [];
  const safeWeekIdx = selectedWeekIdx < programWeeks.length ? selectedWeekIdx : 0;
  const weekDays = programWeeks[safeWeekIdx]?.days || [];
  const inspectedDay = weekDays.find((d) => d.dayOfWeek === selectedDayNum) || null;
  const isFutureDay = safeWeekIdx > 0 || selectedDayNum > todayWeekDay;

  const [termsAcceptedLocal, setTermsAcceptedLocal] = useState<boolean>(() => {
    try {
      return Boolean(user?.id && localStorage.getItem('titan_terms_accepted_' + user.id) === '1');
    } catch {
      return false;
    }
  });
  const needsTermsAcceptance = Boolean(
    user &&
      user.role === 'athlete' &&
      !(user as any).acceptedTermsAt &&
      !termsAcceptedLocal
  );

  return (
    <div className="min-h-screen pb-24 md:pb-12" style={{ backgroundColor: 'var(--titan-bg)' }}>
      {needsTermsAcceptance && (
        <AcceptTermsModal
          onAccepted={() => {
            try {
              if (user?.id) localStorage.setItem('titan_terms_accepted_' + user.id, '1');
            } catch {}
            setTermsAcceptedLocal(true);
          }}
        />
      )}
      <BrandHeader subtitle={`Atleta · ${user?.name || ''}`} />

      <main className="max-w-6xl mx-auto px-4 md:px-6 pt-5 space-y-6">
        {/* Desktop top tab switcher */}
        <div className="hidden md:flex items-center justify-between gap-4 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            {(
              [
                { id: 'hoy', label: 'Hoy' },
                { id: 'semana', label: 'Mi semana' },
                { id: 'progreso', label: 'Progreso' },
                { id: 'coach', label: 'Chat Coach' },
                { id: 'perfil', label: 'Perfil' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-4 min-h-[40px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  tab === item.id ? 'text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
                style={tab === item.id ? { backgroundColor: 'var(--titan-primary)' } : undefined}
              >
                {item.label}
              </button>
            ))}
          </div>
          <span className="text-xs font-mono-tabular text-zinc-400">
            {todayData?.program?.name || 'Sin programa asignado'}
          </span>
        </div>

        {statusNotice && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200 flex items-center justify-between gap-2">
            <span>{statusNotice}</span>
            <button type="button" onClick={() => setStatusNotice('')} className="text-amber-300 underline">
              Cerrar
            </button>
          </div>
        )}
        {pushHistory.length > 0 && (
          <div className="rounded-xl border border-slate-700/70 bg-slate-900/70 px-4 py-2.5 text-xs text-slate-200">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  const nextOpen = !showPushHistory;
                  setShowPushHistory(nextOpen);
                  if (nextOpen) {
                    const userKey = `titan_push_history_${user?.id || 'guest'}`;
                    setPushHistory((prev) => {
                      const updated = prev.map((n) => ({ ...n, read: true }));
                      try { localStorage.setItem(userKey, JSON.stringify(updated)); } catch {}
                      return updated;
                    });
                  }
                }}
                className="flex items-center gap-2 font-medium text-amber-300 hover:underline"
              >
                <span>Historial de avisos ({pushHistory.length})</span>
                {pushHistory.some((n) => !n.read) && (
                  <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    {pushHistory.filter((n) => !n.read).length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  const userKey = `titan_push_history_${user?.id || 'guest'}`;
                  setPushHistory([]);
                  try { localStorage.removeItem(userKey); localStorage.removeItem('titan_last_push_notice'); } catch {}
                }}
                className="text-[11px] text-slate-400 hover:text-slate-200 underline"
              >
                Limpiar
              </button>
            </div>
            {showPushHistory && (
              <ul className="mt-2 space-y-1.5 border-t border-slate-800 pt-2">
                {pushHistory.map((n) => (
                  <li key={n.id} className="rounded-lg bg-slate-950/60 px-3 py-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-100">{n.title}</span>
                      <span className="text-[10px] text-slate-400">{new Date(n.receivedAt).toLocaleTimeString()}</span>
                    </div>
                    <p className="text-slate-300">{n.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* TAB: HOY */}
        {tab === 'hoy' && (
          <div className="space-y-6">

            <div
              className="rounded-2xl border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3"
              style={{ backgroundColor: 'var(--titan-surface)' }}
            >
              <div>
                <p className="text-sm font-bold text-white">Asistencia al Gimnasio</p>
                <p className="text-xs text-zinc-400">
                  {checkedInToday
                    ? 'Tu asistencia de hoy ya fue registrada correctamente.'
                    : 'Marca tu llegada de hoy para mantener tu historial de asistencia al día.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDigitalPassOpen(true)}
                  className="min-h-[40px] px-3.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
                >
                  <QrCode className="w-4 h-4" style={{ color: 'var(--titan-primary)' }} />
                  <span>Mi Carnet QR</span>
                </button>
                <button
                  type="button"
                  onClick={handleAthleteCheckIn}
                  disabled={checkedInToday || checkingIn}
                  className="min-h-[40px] px-4 rounded-xl text-xs font-bold transition disabled:opacity-60 disabled:cursor-not-allowed"
                  style={{
                    backgroundColor: checkedInToday ? 'rgba(16, 185, 129, 0.2)' : 'var(--titan-primary)',
                    color: checkedInToday ? '#6ee7b7' : '#09090b',
                  }}
                >
                  {checkedInToday ? '✓ Asistencia registrada hoy' : checkingIn ? 'Registrando...' : 'Registrar asistencia hoy'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCompletePresencialSession()}
                  disabled={completingPresencial || Boolean(todayData?.todayLog?.completed)}
                  className="min-h-[40px] px-4 rounded-xl border border-emerald-400/40 bg-emerald-500/15 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 transition disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {todayData?.todayLog?.completed
                    ? '✓ Rutina presencial completada'
                    : completingPresencial
                      ? 'Guardando sesión...'
                      : '✓ Completar rutina presencial'}
                </button>
              </div>
            </div>
            
            {(() => {
              const expiresAt = user?.subscription?.expiresAt || user?.endDate;
              const status = user?.athleteProfile?.membershipStatus || 'active';
              const daysLeft = expiresAt
                ? Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86400000)
                : null;
              const isOverdue = status === 'overdue' || (daysLeft !== null && daysLeft < 0);
              const isExpiringSoon = !isOverdue && daysLeft !== null && daysLeft <= 5;
              if (!isOverdue && !isExpiringSoon) return null;
              return (
                <div
                  className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
                    isOverdue
                      ? 'border-rose-500/40 bg-rose-950/30 text-rose-200'
                      : 'border-amber-500/40 bg-amber-950/30 text-amber-200'
                  }`}
                >
                  <div className="flex items-center gap-3 text-xs sm:text-sm">
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    <div>
                      <p className="font-bold">
                        {isOverdue
                          ? 'Tu membresía se encuentra vencida'
                          : `Tu membresía vence ${daysLeft === 0 ? 'hoy' : `en ${daysLeft} día(s)`}`}
                      </p>
                      <p className="text-xs opacity-85">
                        {expiresAt
                          ? `Fecha de vencimiento: ${new Date(expiresAt).toLocaleDateString()}. Acércate a recepción para renovar sin interrumpir tu plan.`
                          : 'Acércate a recepción para renovar tu membresía.'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('perfil')}
                    className="min-h-[36px] px-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white shrink-0"
                  >
                    Ver mi plan
                  </button>
                </div>
              );
            })()}
            {!focusedMode && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                <div
                  className="lg:col-span-7 rounded-2xl border border-white/10 p-5 sm:p-6 flex flex-col justify-between space-y-5"
                  style={{ backgroundColor: 'var(--titan-surface)' }}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-xs font-mono-tabular text-zinc-400">
                        Entrenamiento de hoy · {DAY_LABELS[todayWeekDay - 1]} {todayData?.date}
                      </p>
                      <h1 className="font-display text-3xl font-bold text-white">
                        Hola, {user?.name ? user.name.split(' ')[0] : 'Atleta'}
                      </h1>
                      <p className="text-sm text-zinc-300">
                        {todayData?.todaySession?.sessionName || 'Sesión libre / Recuperación'}
                      </p>
                    </div>
                    <ProgressRing
                      value={progressPct}
                      label={`${doneCount}/${totalEx}`}
                      sublabel="ejercicios"
                    />
                  </div>

                  {todayData?.deloadRecommended && (
                    <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex items-start gap-3">
                      <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                      <div className="text-xs text-amber-100 space-y-0.5">
                        <p className="font-semibold">Autorregulación RPE: Descarga sugerida</p>
                        <p className="text-amber-200/80">
                          Registraste RPE ≥ 9 en tus últimas 3 sesiones. Considera reducir 10–15% la carga hoy y comentarlo con tu coach.
                        </p>
                      </div>
                    </div>
                  )}

                  {(sessionDoneFeedback || todayData?.todayLog?.completed) && (
                    <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-3.5 flex flex-wrap items-center justify-between gap-3 text-emerald-200 text-xs sm:text-sm font-medium">
                      <div className="flex items-center gap-2.5">
                        <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                        <span>¡Sesión completada! Gran trabajo hoy.</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShareCardOpen(true)}
                        className="min-h-[36px] px-3 rounded-lg bg-emerald-400 text-zinc-950 font-bold text-xs hover:bg-emerald-300 transition-colors"
                      >
                        Compartir logro (PNG)
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setFocusedMode(true)}
                      className="flex-1 min-h-[52px] rounded-xl font-semibold text-sm text-zinc-950 flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
                      style={{ backgroundColor: 'var(--titan-primary)' }}
                    >
                      <Dumbbell className="w-5 h-5" />
                      <span>
                        {todayData?.todayLog?.completed
                          ? 'Revisar sesión completada'
                          : doneCount > 0
                            ? 'Continuar entrenamiento'
                            : 'Empezar entrenamiento'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Quick Summary Card on Desktop */}
                <div
                  className="lg:col-span-5 rounded-2xl border border-white/10 p-5 sm:p-6 flex flex-col justify-between space-y-4"
                  style={{ backgroundColor: 'var(--titan-surface)' }}
                >
                  <div className="space-y-1">
                    <h2 className="text-sm font-semibold text-white">Estado del bloque actual</h2>
                      <p className="text-xs text-zinc-400">{todayData?.program?.description || 'Sin programa asignado'}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-4 pt-2 border-t border-white/10">
                    <div>
                      <p className="text-xs text-zinc-400">Sesiones completadas</p>
                      <p className="font-mono-tabular text-2xl font-bold text-white mt-0.5">
                        {(logs || []).filter((l) => l.completed).length}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-zinc-400">Peso actual</p>
                      <p className="font-mono-tabular text-2xl font-bold text-white mt-0.5">
                        {(measurements?.length ? measurements[measurements.length - 1]?.weightKg : user?.athleteProfile?.weightKg) ?? '--'} kg
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDownloadProgramPdf()}
                    className="w-full min-h-[44px] rounded-xl border border-white/10 bg-white/5 text-xs font-medium text-zinc-200 hover:bg-white/10 flex items-center justify-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    <span>Descargar programa en PDF</span>
                  </button>
                </div>
              </div>
            )}

            {!focusedMode && <AthleteConsistencyCard logs={logs} checkedInToday={checkedInToday} startDateIso={user?.createdAt} compact />}

            {/* Focused Execution View */}
            {(focusedMode || prescriptions.length > 0) && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      {todayData?.todaySession?.sessionName || 'Sesión de hoy'}
                    </h2>
                    <p className="text-xs text-zinc-400 font-mono-tabular">
                      {doneCount} de {totalEx} ejercicios completados
                    </p>
                  </div>
                  {focusedMode && (
                    <button
                      type="button"
                      onClick={() => setFocusedMode(false)}
                      className="min-h-[40px] px-3 rounded-lg border border-white/10 text-xs text-zinc-300 hover:text-white"
                    >
                      Vista resumen
                    </button>
                  )}
                </div>

                {pendingRestSkipPrescriptionId && activeTimer && (
                  <div
                    role="alertdialog"
                    aria-label="Descanso activo en curso"
                    className="fixed inset-x-4 bottom-28 sm:inset-x-auto sm:right-6 sm:w-96 z-50 rounded-2xl border border-amber-400/50 bg-zinc-950/95 backdrop-blur-md p-4 shadow-2xl space-y-3"
                  >
                    <p className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                      Descanso en curso ({timerLiveStatus.remaining}s restantes)
                    </p>
                    <p className="text-xs text-zinc-200 leading-relaxed">
                      Aún estás descansando de <span className="font-semibold text-white">{activeTimer.name}</span>. ¿Deseas saltarte el tiempo restante y registrar el siguiente ejercicio ahora?
                    </p>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setPendingRestSkipPrescriptionId(null)}
                        className="min-h-[36px] px-3 rounded-xl border border-white/15 bg-white/5 text-xs font-medium text-zinc-200 hover:bg-white/10"
                      >
                        Seguir descansando
                      </button>
                      <button
                        type="button"
                        onClick={() => commitToggleExercise(pendingRestSkipPrescriptionId)}
                        className="min-h-[36px] px-3 rounded-xl text-xs font-bold text-zinc-950"
                        style={{ backgroundColor: 'var(--titan-primary)' }}
                      >
                        Sí, registrar y reiniciar
                      </button>
                    </div>
                  </div>
                )}

                {activeTimer && (
                  <WorkoutTimer
                    key={`${activeTimer.name}-${activeTimer.startedAt || 0}`}
                    initialSeconds={activeTimer.seconds}
                    exerciseName={activeTimer.name}
                    onRemainingChange={(remaining, running) => setTimerLiveStatus({ remaining, running })}
                    onClose={() => {
                      setActiveTimer(null);
                      setTimerLiveStatus({ remaining: 0, running: false });
                    }}
                  />
                )}

                {prescriptions.length === 0 ? (
                  <div
                    className="rounded-2xl border border-white/10 p-6 text-center space-y-2"
                    style={{ backgroundColor: 'var(--titan-surface)' }}
                  >
                    <p className="text-sm font-semibold text-white">Hoy es día de recuperación activa</p>
                    <p className="text-xs text-zinc-400">
                      Realiza movilidad articular suave de 15 minutos y caminata ligera.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {prescriptions.map((pr) => (
                      <ExerciseCard
                        key={pr.id}
                        prescription={pr}
                        exercise={exerciseMap.get(pr.exerciseId) || pr.exercise}
                        completed={completedIds.includes(pr.id)}
                        previousBest={previousBestByExercise.get(pr.exerciseId) || null}
                        onToggleComplete={() => handleToggleExercise(pr.id)}
                        onStartRest={(sec, name) => setActiveTimer({ seconds: sec, name })}
                      />
                    ))}
                  </div>
                )}

                {prescriptions.length > 0 && (
                  <div
                    className="rounded-2xl border border-white/10 p-5 space-y-4"
                    style={{ backgroundColor: 'var(--titan-surface)' }}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label htmlFor="rpe-range" className="text-xs font-semibold text-white">
                          Esfuerzo percibido (RPE 1–10)
                        </label>
                        <span className="font-mono-tabular text-sm font-bold" style={{ color: 'var(--titan-primary)' }}>
                          RPE {rpe}
                        </span>
                      </div>
                      <input
                        id="rpe-range"
                        type="range"
                        min={1}
                        max={10}
                        step={0.5}
                        value={rpe}
                        onChange={(e) => setRpe(parseFloat(e.target.value))}
                        className="w-full accent-amber-500 h-2"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="session-notes" className="text-xs font-medium text-zinc-300">
                        Notas para tu entrenador
                      </label>
                      <textarea
                        id="session-notes"
                        rows={2}
                        value={sessionNotes}
                        onChange={(e) => setSessionNotes(e.target.value)}
                        placeholder="¿Cómo sentiste las cargas, técnica o energía hoy?"
                        className="w-full rounded-xl border border-white/10 bg-black/30 p-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleCompleteSession()}
                      className="w-full min-h-[52px] rounded-xl font-semibold text-sm text-zinc-950 flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
                      style={{ backgroundColor: 'var(--titan-primary)' }}
                    >
                      <CheckCircle2 className="w-5 h-5" />
                      <span>Marcar sesión completa</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB: MI SEMANA */}
        {tab === 'semana' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">Mi semana de entrenamiento</h2>
                <p className="text-xs text-zinc-400">
                  Toca cualquier ejercicio para ver su GIF técnico · Días futuros en solo lectura
                </p>
              </div>
              <div className="flex items-center gap-2">
                {programWeeks.length > 1 && (
                  <select
                    aria-label="Seleccionar semana del programa"
                    value={safeWeekIdx}
                    onChange={(e) => setSelectedWeekIdx(Number(e.target.value))}
                    className="min-h-[40px] rounded-xl border border-white/10 bg-[#12141A] px-3 text-xs font-mono-tabular text-white"
                  >
                    {programWeeks.map((wk, idx) => (
                      <option key={wk.id} value={idx}>
                        Semana {wk.weekNumber}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => void handleDownloadProgramPdf()}
                  className="min-h-[40px] px-3.5 rounded-xl border border-white/10 bg-white/5 text-xs font-medium text-white flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
              {DAY_LABELS.map((lbl, idx) => {
                const dayNum = idx + 1;
                const selected = selectedDayNum === dayNum;
                const dayObj = weekDays.find((d) => d.dayOfWeek === dayNum);
                const isToday = safeWeekIdx === 0 && dayNum === todayWeekDay;
                const future = safeWeekIdx > 0 || dayNum > todayWeekDay;
                const completedDay = logs.some((l) => l.dayId === dayObj?.id && l.completed);

                return (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => setSelectedDayNum(dayNum)}
                    className={`min-h-[64px] rounded-xl border p-2 flex flex-col items-center justify-center gap-1 transition-colors ${
                      selected
                        ? 'border-white/40 bg-white/10 text-white'
                        : 'border-white/10 bg-[#12141A] text-zinc-400 hover:text-white'
                    }`}
                  >
                    <span className="text-[11px] font-medium">{lbl}</span>
                    <span className="font-mono-tabular text-xs font-bold">
                      {completedDay ? '✓' : future ? '·' : isToday ? 'HOY' : `${dayNum}`}
                    </span>
                  </button>
                );
              })}
            </div>

            {inspectedDay && (
              <div
                className="rounded-2xl border border-white/10 p-5 space-y-4"
                style={{ backgroundColor: 'var(--titan-surface)' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-white">{inspectedDay.sessionName}</h3>
                    <p className="text-xs text-zinc-400">
                      {DAY_LABELS[inspectedDay.dayOfWeek - 1]} · Modalidad {inspectedDay.type}
                    </p>
                  </div>
                  {isFutureDay && (
                    <span className="inline-flex items-center gap-1 text-xs text-zinc-400">
                      <Lock className="w-3.5 h-3.5" />
                      Solo lectura
                    </span>
                  )}
                </div>

                {inspectedDay.prescriptions.length === 0 ? (
                  <p className="text-sm text-zinc-400">Día de descanso programado.</p>
                ) : (
                  <div className="divide-y divide-white/10">
                    {inspectedDay.prescriptions.map((pr) => {
                      const ex = exerciseMap.get(pr.exerciseId) || pr.exercise;
                      const loadText =
                        pr.targetWeight ||
                        pr.rpe ||
                        (pr.weightKg > 0 ? `${pr.weightKg}kg` : 'Corporal');
                      return (
                        <button
                          key={pr.id}
                          type="button"
                          onClick={() => setInspectedPrescription({ exercise: ex, prescription: pr })}
                          className="w-full py-3 px-2 -mx-2 rounded-xl flex items-center justify-between gap-3 text-left hover:bg-white/5 transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <ExerciseMediaPreview
                              exercise={ex}
                              compact
                              className="w-12 h-12 rounded-xl"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-white truncate">
                                {ex?.name || pr.exerciseId}
                              </p>
                              <p className="text-xs text-zinc-400 truncate">
                                {ex?.muscleGroup || 'Fuerza'}
                                {pr.notes ? ` · ${pr.notes}` : ''}
                              </p>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="block font-mono-tabular text-xs font-semibold text-zinc-200">
                              {pr.sets} × {pr.reps} · {loadText}
                            </span>
                            <span className="block font-mono-tabular text-[11px] text-zinc-500">
                              Descanso {pr.restSec}s
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {inspectedPrescription && (
              <ExerciseTechniqueModal
                open={Boolean(inspectedPrescription)}
                exercise={inspectedPrescription.exercise}
                prescription={inspectedPrescription.prescription}
                onClose={() => setInspectedPrescription(null)}
              />
            )}
          </div>
        )}

        {/* TAB: PROGRESO */}
        {tab === 'progreso' && (
          <div className="space-y-6">
            <AthleteConsistencyCard logs={logs} checkedInToday={checkedInToday} startDateIso={user?.createdAt} />

            <div
              className="rounded-2xl border border-white/10 p-5 space-y-3"
              style={{ backgroundColor: 'var(--titan-surface)' }}
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white">Récords Personales (PRs)</h3>
                  <p className="text-xs text-zinc-400">Mejores cargas registradas en tus entrenamientos completados</p>
                </div>
                <span className="font-mono-tabular text-xs text-zinc-400">{personalRecords.length} ejercicio(s)</span>
              </div>
              {personalRecords.length === 0 ? (
                <p className="text-xs text-zinc-400">Completa series con peso asignado para visualizar tus récords aquí.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {personalRecords.slice(0, 6).map((pr) => (
                    <div key={pr.exerciseId} className="rounded-xl border border-white/10 bg-black/25 p-3">
                      <p className="text-xs font-semibold text-white truncate">{pr.exerciseName}</p>
                      <p className="font-mono-tabular text-lg font-bold mt-1" style={{ color: 'var(--titan-primary)' }}>
                        {pr.weightKg} kg
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        {pr.sets} series × {pr.reps} reps · {new Date(pr.date).toLocaleDateString()}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <PerformanceChart
                title="Evolución de Peso Corporal"
                subtitle="Seguimiento histórico en kg"
                unit=" kg"
                primaryLabel="Peso"
                data={measurements.map((m) => ({ label: m.date.slice(5), value: m.weightKg }))}
              />
              <PerformanceChart
                title="Composición Corporal (% Grasa)"
                subtitle="Mediciones registradas"
                unit="%"
                primaryLabel="% Grasa"
                color="#38BDF8"
                data={measurements.map((m) => ({ label: m.date.slice(5), value: m.bodyFatPct }))}
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleSaveMeasurement}
                className="lg:col-span-5 rounded-2xl border border-white/10 p-5 space-y-4"
                style={{ backgroundColor: 'var(--titan-surface)' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-white">
                    {editingMeasurementId ? 'Editar medición corporal' : 'Registrar nueva medición'}
                  </h3>
                  {editingMeasurementId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMeasurementId(null);
                        setNewDate(new Date().toISOString().slice(0, 10));
                      }}
                      className="text-xs text-zinc-400 hover:text-white flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" />
                      Cancelar
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Fecha</label>
                    <input
                      type="date"
                      value={newDate}
                      onChange={(e) => setNewDate(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/30 px-2.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Peso (kg)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={newWeight}
                      onChange={(e) => setNewWeight(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/30 px-3 font-mono-tabular text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">% Grasa</label>
                    <input
                      type="number"
                      step="0.1"
                      value={newFat}
                      onChange={(e) => setNewFat(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/30 px-3 font-mono-tabular text-sm text-white"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full min-h-[48px] rounded-xl font-semibold text-sm text-zinc-950"
                  style={{ backgroundColor: 'var(--titan-primary)' }}
                >
                  {editingMeasurementId ? 'Actualizar medición' : 'Guardar medición'}
                </button>
              </form>

              <div
                className="lg:col-span-7 rounded-2xl border border-white/10 p-5 space-y-3"
                style={{ backgroundColor: 'var(--titan-surface)' }}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-amber-400" />
                    <h3 className="text-sm font-bold text-white">Ranking de adherencia del club (Opt-In)</h3>
                  </div>
                  <span className="text-[11px] text-zinc-400">Solo constancia, nunca cargas</span>
                </div>
                {!leaderboard.enabled ? (
                  <p className="text-xs text-zinc-400">El ranking comunitario está desactivado por tu gimnasio.</p>
                ) : (
                  <div className="divide-y divide-white/10">
                    {leaderboard.entries.map((e, i) => (
                      <div key={e.athleteId} className="py-2.5 flex items-center justify-between text-sm">
                        <div className="flex items-center gap-3">
                          <span className="font-mono-tabular text-xs text-zinc-500 w-5">0{i + 1}</span>
                          <span className={e.athleteId === user?.id ? 'font-semibold text-white' : 'text-zinc-300'}>
                            {e.name}
                          </span>
                        </div>
                        <span className="font-mono-tabular text-xs font-semibold text-emerald-400">
                          {e.adherencePct}% · {e.sessionsCompleted} sesiones
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div
              className="rounded-2xl border border-white/10 p-5 space-y-3"
              style={{ backgroundColor: 'var(--titan-surface)' }}
            >
              <h3 className="text-sm font-bold text-white">Historial de mediciones (Editar / Borrar)</h3>
              {measurements.length === 0 ? (
                <p className="text-xs text-zinc-400">Aún no tienes mediciones registradas.</p>
              ) : (
                <div className="divide-y divide-white/10">
                  {[...measurements].reverse().map((m) => (
                    <div key={m.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                      <div className="flex items-center gap-4">
                        <span className="font-mono-tabular text-xs text-zinc-400">{m.date}</span>
                        <span className="font-mono-tabular font-semibold text-white">{m.weightKg} kg</span>
                        <span className="font-mono-tabular text-xs text-sky-300">{m.bodyFatPct}% grasa</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleStartEditMeasurement(m)}
                          className="min-h-[34px] px-2.5 rounded-lg border border-white/10 bg-white/5 text-xs text-zinc-200 hover:bg-white/10 flex items-center gap-1"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Editar</span>
                        </button>
                        {confirmDeleteMeasurementId === m.id ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleDeleteMeasurement(m.id)}
                              className="min-h-[34px] px-2.5 rounded-lg bg-rose-600 text-xs font-semibold text-white"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMeasurementId(null)}
                              className="min-h-[34px] px-2 rounded-lg border border-white/10 text-xs text-zinc-400"
                            >
                              No
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteMeasurementId(m.id)}
                            className="min-h-[34px] px-2.5 rounded-lg border border-rose-500/30 bg-rose-950/20 text-xs text-rose-300 hover:bg-rose-950/40 flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Borrar</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div
              className="rounded-2xl border border-white/10 p-5 space-y-3"
              style={{ backgroundColor: 'var(--titan-surface)' }}
            >
              <h3 className="text-sm font-bold text-white">Historial reciente de sesiones</h3>
              <div className="divide-y divide-white/10">
                {logs.map((l) => (
                  <div key={l.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <div>
                      <p className="font-medium text-white">{l.sessionName}</p>
                      <p className="text-xs text-zinc-400">
                        {l.date} {l.notes ? `· ${l.notes}` : ''}
                      </p>
                    </div>
                    <span className="font-mono-tabular text-xs text-zinc-300">
                      {l.completed ? 'Completado' : 'Parcial'} · RPE {l.rpe ?? '--'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB: COACH */}
        {tab === 'coach' && <ChatPanel />}

        {/* TAB: PERFIL */}
        {tab === 'perfil' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div
              className="rounded-2xl border border-white/10 p-6 space-y-4"
              style={{ backgroundColor: 'var(--titan-surface)' }}
            >
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-bold text-white">Perfil del Atleta</h2>
                <button
                  type="button"
                  onClick={() => setEditingProfile((prev) => !prev)}
                  className="min-h-[36px] px-3 rounded-lg border border-white/10 bg-white/5 text-xs font-medium text-zinc-200 hover:bg-white/10 flex items-center gap-1.5"
                >
                  {editingProfile ? <X className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
                  <span>{editingProfile ? 'Cancelar' : 'Editar perfil'}</span>
                </button>
              </div>

              {editingProfile ? (
                <form onSubmit={handleSaveProfile} className="space-y-3 text-sm">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Nombre completo</label>
                    <input
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      required
                      minLength={2}
                      className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Objetivo actual</label>
                    <input
                      value={profileGoal}
                      onChange={(e) => setProfileGoal(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Lesiones / Notas médicas</label>
                    <input
                      value={profileInjuries}
                      onChange={(e) => setProfileInjuries(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white"
                    />
                  </div>
                  <label className="flex items-center gap-2.5 text-xs text-zinc-300 pt-1">
                    <input
                      type="checkbox"
                      checked={profileLeaderboardOptIn}
                      onChange={(e) => setProfileLeaderboardOptIn(e.target.checked)}
                    />
                    <span>Participar en el ranking comunitario de adherencia (Opt-In)</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      checked={profileConsentPhotos}
                      onChange={(e) => setProfileConsentPhotos(e.target.checked)}
                    />
                    <span>Autorizo guardar fotos privadas de seguimiento físico</span>
                  </label>
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="w-full min-h-[46px] rounded-xl font-semibold text-sm text-zinc-950 flex items-center justify-center gap-2 disabled:opacity-60"
                    style={{ backgroundColor: 'var(--titan-primary)' }}
                  >
                    <Save className="w-4 h-4" />
                    <span>{savingProfile ? 'Guardando...' : 'Guardar cambios'}</span>
                  </button>
                </form>
              ) : (
                <div className="space-y-2 text-sm">
                  <p><span className="text-zinc-400">Nombre:</span> {user?.name}</p>
                  <p><span className="text-zinc-400">Correo:</span> {user?.email}</p>
                  <p><span className="text-zinc-400">Gimnasio:</span> {tenant?.brandName}</p>
                  <p><span className="text-zinc-400">Objetivo:</span> {user?.athleteProfile?.goal || 'No definido'}</p>
                  <p><span className="text-zinc-400">Lesiones / Notas médicas:</span> {user?.athleteProfile?.injuries || 'Ninguna'}</p>
                  <p>
                    <span className="text-zinc-400">Ranking Opt-In:</span>{' '}
                    {user?.athleteProfile?.leaderboardOptIn ? 'Activo' : 'Desactivado'}
                  </p>
                </div>
              )}
            </div>

            <div
              className="rounded-2xl border border-white/10 p-6 space-y-3"
              style={{ backgroundColor: 'var(--titan-surface)' }}
            >
              <h2 className="text-base font-bold text-white">Preferencias, PWA y Privacidad</h2>
              <PWAInstallButton />
              <button
                type="button"
                disabled={pushEnabled || enablingPush}
                onClick={async () => {
                  setEnablingPush(true);
                  let timer: ReturnType<typeof setTimeout> | undefined;
                  try {
                    await Promise.race([
                      handleEnablePush(),
                      new Promise<never>((_, reject) => {
                        timer = setTimeout(() => reject(new Error('PUSH_TIMEOUT')), 12000);
                      }),
                    ]);
                  } catch (err) {
                    const msg = String((err as { message?: string })?.message || err || '');
                    if (msg === 'PUSH_TIMEOUT') {
                      setStatusNotice('El navegador tardó demasiado en responder al servicio Push. Revisa permisos o prueba en Chrome/Edge.');
                    }
                  } finally {
                    if (timer) clearTimeout(timer);
                    setEnablingPush(false);
                  }
                }}
                className="w-full min-h-[48px] rounded-xl border border-white/10 bg-white/5 text-sm font-medium text-white flex items-center justify-center gap-2 hover:bg-white/10 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <Bell className="w-4 h-4" />
                <span>{pushEnabled ? 'Notificaciones activadas' : enablingPush ? 'Activando...' : 'Activar notificaciones push'}</span>
              </button>
              {pushEnabled && (
                <button
                  type="button"
                  disabled={enablingPush}
                  onClick={async () => {
                    setEnablingPush(true);
                    try {
                      await unsubscribeDeviceFromPush(apiFetch);
                      setPushEnabled(false);
                      setStatusNotice('Notificaciones push desactivadas en este dispositivo.');
                    } finally {
                      setEnablingPush(false);
                    }
                  }}
                  className="w-full py-2 px-4 rounded-xl text-xs font-semibold border border-white/15 bg-white/5 hover:bg-white/10 text-zinc-200 transition"
                >
                  Desactivar push
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleGdprExport()}
                className="w-full min-h-[48px] rounded-xl border border-white/10 bg-white/5 text-sm font-medium text-white flex items-center justify-center gap-2 hover:bg-white/10"
              >
                <Download className="w-4 h-4" />
                <span>Exportar mis datos personales (GDPR)</span>
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="w-full min-h-[48px] rounded-xl border border-rose-500/30 bg-rose-950/20 text-sm font-medium text-rose-300 hover:bg-rose-950/40"
              >
                Cerrar sesión
              </button>
            </div>

            <div
              className="lg:col-span-2 rounded-2xl border border-white/10 p-6 space-y-4"
              style={{ backgroundColor: 'var(--titan-surface)' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-white">Mi Membresía y Planes Disponibles</h2>
                  <p className="text-xs text-zinc-400">Detalle de tu plan activo, vencimiento y opciones de renovación en {tenant?.brandName}</p>
                </div>
                {(() => {
                  const activePlan = gymPlans.find((p) => p.id === user?.athleteProfile?.membershipPlanId);
                  const expiresAt = user?.subscription?.expiresAt || user?.endDate;
                  const daysLeft = expiresAt ? Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86400000) : null;
                  return (
                    <div className="rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-xs">
                      <span className="text-zinc-400">Plan actual: </span>
                      <span className="font-semibold text-white">{activePlan?.name || 'Sin plan asignado'}</span>
                      {activePlan && (
                        <span className="text-zinc-400"> · {activePlan.durationDays || 30} días ({activePlan.billingCycle})</span>
                      )}
                      {expiresAt && (
                        <span className={`ml-2 font-mono-tabular font-semibold ${(daysLeft ?? 0) < 0 ? 'text-rose-400' : (daysLeft ?? 0) <= 5 ? 'text-amber-400' : 'text-emerald-400'}`}>
                          · Vence: {new Date(expiresAt).toLocaleDateString()} ({(daysLeft ?? 0) >= 0 ? `${daysLeft}d restantes` : 'Vencido'})
                        </span>
                      )}
                    </div>
                  );
                })()}
              </div>

              {gymPlans.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {gymPlans.map((plan) => {
                    const isCurrent = plan.id === user?.athleteProfile?.membershipPlanId;
                    return (
                      <div
                        key={plan.id}
                        className={`rounded-xl border p-4 space-y-2 ${isCurrent ? 'border-amber-400/60 bg-amber-500/10' : 'border-white/10 bg-black/30'}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-bold text-sm text-white">{plan.name}</h3>
                          {isCurrent && (
                            <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                              Plan activo
                            </span>
                          )}
                        </div>
                        <p className="font-mono-tabular text-lg font-extrabold text-white">
                          {plan.currency} {plan.price}{' '}
                          <span className="text-xs font-normal text-zinc-400">
                            / {plan.billingCycle} ({plan.durationDays || 30}d) · {plan.sessionsPerWeek} ses./sem
                          </span>
                        </p>
                        {plan.description && <p className="text-xs text-zinc-400">{plan.description}</p>}
                        {plan.features && plan.features.length > 0 && (
                          <ul className="space-y-1 pt-1 text-xs text-zinc-300">
                            {plan.features.map((feat, idx) => (
                              <li key={idx}>• {feat}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-zinc-400">Consulta en recepción los planes vigentes del gimnasio.</p>
              )}
            </div>

            {/* Mis Pagos y Comprobantes */}
            <div
              className="rounded-2xl border border-white/10 p-5 space-y-4"
              style={{ backgroundColor: 'var(--titan-surface)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-emerald-400" />
                  <h3 className="text-sm font-bold text-white">Mis Pagos y Comprobantes</h3>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async (e) => {
                      const btn = e.currentTarget;
                      btn.textContent = 'Buscando...';
                      btn.disabled = true;
                      try {
                        const res = await apiFetch<{ payments?: typeof myPayments; athlete?: { id?: string; email?: string } }>(`/api/athlete/payments?userId=${encodeURIComponent(user?.id || '')}&athleteName=${encodeURIComponent(user?.name || '')}`);
                        const list = res.payments || [];
                        setMyPayments(list);
                        if (list.length === 0) {
                          alert(`Sin pagos vinculados para ${res.athlete?.email || user?.email || 'este atleta'} (ID: ${res.athlete?.id || user?.id})`);
                        }
                      } catch (err) {
                        alert(err instanceof Error ? err.message : 'Error al consultar pagos');
                      } finally {
                        btn.textContent = 'Actualizar';
                        btn.disabled = false;
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-medium text-white border border-white/10 transition-colors disabled:opacity-50"
                  >
                    Actualizar
                  </button>
                  <span className="text-[11px] font-mono-tabular text-zinc-400">
                    {myPayments.length} {myPayments.length === 1 ? 'registro' : 'registros'}
                  </span>
                </div>
              </div>

              {myPayments.length === 0 ? (
                <p className="text-xs text-zinc-400">
                  Aún no tienes pagos registrados en tu cuenta. Cuando realices un abono en recepción aparecerá aquí con su recibo descargable.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {myPayments.map((p) => {
                    const methodLabels: Record<string, string> = {
                      efectivo: 'Efectivo',
                      transferencia: 'Transferencia',
                      tarjeta: 'Tarjeta',
                      otro: 'Otro',
                    };
                    return (
                      <div
                        key={p.id}
                        className="rounded-xl border border-white/10 bg-black/25 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-white">
                              {p.subscription?.membershipPlan?.name || 'Membresía'}
                            </span>
                            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                              Pagado
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-400 font-mono-tabular">
                            Fecha: {new Date(p.paidAt).toLocaleDateString('es-ES')} · {methodLabels[p.method] || p.method}
                            {p.reference ? ` · Ref: ${p.reference}` : ''}
                          </p>
                          {p.validUntil && (
                            <p className="text-[11px] text-zinc-300 font-mono-tabular">
                              Vigencia hasta: <strong>{new Date(p.validUntil).toLocaleDateString('es-ES')}</strong>
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="font-mono-tabular text-sm font-extrabold text-emerald-300">
                            {p.currency} {p.amount.toFixed(2)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handlePrintMyReceipt(p)}
                            className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg border border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Recibo</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {user && (
        <AthleteDigitalPassModal
          open={digitalPassOpen}
          onClose={() => setDigitalPassOpen(false)}
          user={user}
          tenant={tenant}
          gymPlans={gymPlans}
          checkedInToday={checkedInToday}
          onQuickCheckIn={() => void handleAthleteCheckIn()}
        />
      )}

      <WorkoutShareCardModal
        open={shareCardOpen}
        onClose={() => setShareCardOpen(false)}
        tenant={tenant}
        athleteName={user?.name || 'Atleta'}
        sessionName={todayData?.todaySession?.sessionName || 'Entrenamiento del día'}
        date={todayData?.date || new Date().toISOString().slice(0, 10)}
        completedExercises={doneCount}
        totalExercises={totalEx}
        rpe={rpe}
        totalSessionsCompleted={(logs || []).filter((l) => l.completed).length}
        topPrLabel={
          personalRecords[0]
            ? `PR ${personalRecords[0].exerciseName}: ${personalRecords[0].weightKg} kg`
            : null
        }
      />

      {/* Mobile Bottom Thumb-Zone Navigation (<=15% viewport height) */}
      <nav
        aria-label="Navegación principal atleta"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-white/10 backdrop-blur-md pb-safe"
        style={{ backgroundColor: 'color-mix(in srgb, var(--titan-bg) 92%, transparent)' }}
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {(
            [
              { id: 'hoy', label: 'Hoy', icon: Activity },
              { id: 'semana', label: 'Semana', icon: CalendarDays },
              { id: 'progreso', label: 'Progreso', icon: BarChart3 },
              { id: 'coach', label: 'Coach', icon: MessageSquare },
              { id: 'perfil', label: 'Perfil', icon: UserIcon },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className="min-h-[48px] flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors"
                style={{ color: active ? 'var(--titan-primary)' : '#9CA3AF' }}
              >
                <Icon className="w-5 h-5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
      {tab === 'hoy' && <GymMusicPlayer />}
    </div>
  );
};