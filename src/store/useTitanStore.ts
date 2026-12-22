import { create } from 'zustand';
import { io, type Socket } from 'socket.io-client';
import {
  enqueuePendingSync,
  getAllPendingSync,
  getCachedRecord,
  getCachedRecordSync,
  migrateLegacyLocalStorage,
  putCachedRecord,
  removePendingSync,
  updatePendingSyncRetry,
  type OfflineSyncKind,
  type PendingSyncItem,
} from '../lib/offlineDb';
import type { Tenant, User } from '../types/titan';

export interface PublicTenantSummary {
  id: string;
  slug: string;
  brandName: string;
  shortName: string;
  logoUrl: string;
  palette: Tenant['palette'];
  typography: Tenant['typography'];
  plan: Tenant['plan'];
}

export interface OfflineWorkoutPayload {
  id: string;
  programId: string;
  dayId: string;
  sessionName: string;
  date: string;
  completedPrescriptionIds: string[];
  completed: boolean;
  rpe?: number;
  notes?: string;
  durationMin?: number;
  queuedAt: string;
}

function toLegacyWorkoutList(items: PendingSyncItem[]): OfflineWorkoutPayload[] {
  return items
    .filter((i) => i.kind === 'workout_log')
    .map((i) => ({
      id: i.id,
      programId: String(i.payload.programId || ''),
      dayId: String(i.payload.dayId || ''),
      sessionName: String(i.payload.sessionName || ''),
      date: String(i.payload.date || ''),
      completedPrescriptionIds: Array.isArray(i.payload.completedPrescriptionIds)
        ? (i.payload.completedPrescriptionIds as string[])
        : [],
      completed: Boolean(i.payload.completed),
      rpe: typeof i.payload.rpe === 'number' ? i.payload.rpe : undefined,
      notes: typeof i.payload.notes === 'string' ? i.payload.notes : undefined,
      durationMin: typeof i.payload.durationMin === 'number' ? i.payload.durationMin : undefined,
      queuedAt: new Date(i.timestamp).toISOString(),
    }));
}

export function applyTenantTheme(tenant: Tenant | null) {
  const root = document.documentElement;
  if (!tenant || !tenant.palette) {
    root.style.setProperty('--titan-primary', '#F59E0B');
    root.style.setProperty('--titan-accent', '#FDE047');
    root.style.setProperty('--titan-bg', '#0A0B0E');
    root.style.setProperty('--titan-surface', '#12141A');
    root.style.setProperty('--titan-text', '#F4F4F5');
    root.style.setProperty('--font-display', "'Barlow Condensed', 'Oswald', sans-serif");
    return;
  }

  const p = tenant.palette;
  root.style.setProperty('--titan-primary', p.primary || '#F59E0B');
  root.style.setProperty('--titan-accent', p.accent || '#FDE047');
  root.style.setProperty('--titan-bg', p.background || '#0A0B0E');
  root.style.setProperty('--titan-surface', p.surface || '#12141A');
  root.style.setProperty('--titan-text', p.text || '#F4F4F5');

  const fontDisplay =
    typeof tenant.typography === 'object' && tenant.typography !== null
      ? (tenant.typography as { fontFamilyDisplay?: string }).fontFamilyDisplay || "'Barlow Condensed', sans-serif"
      : typeof tenant.typography === 'string'
      ? tenant.typography
      : "'Barlow Condensed', sans-serif";

  root.style.setProperty('--font-display', fontDisplay);
}

interface EnqueueOfflineActionInput {
  endpoint: string;
  method?: 'POST' | 'PUT' | 'PATCH';
  payload: Record<string, unknown>;
  kind?: OfflineSyncKind;
  dedupeKey?: string;
  id?: string;
}

export interface TenantNotice {
  code: 'TRIAL_EXPIRED' | 'TENANT_SUSPENDED' | 'PLAN_LIMIT_REACHED';
  message: string;
  trialEndsAt?: string | null;
  maxAthletes?: number;
  currentAthletes?: number;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  trialEndsAt?: string | null;
  maxAthletes?: number;
  currentAthletes?: number;

  constructor(
    message: string,
    status: number,
    meta?: {
      code?: string;
      trialEndsAt?: string | null;
      maxAthletes?: number;
      currentAthletes?: number;
    },
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = meta?.code;
    this.trialEndsAt = meta?.trialEndsAt;
    this.maxAthletes = meta?.maxAthletes;
    this.currentAthletes = meta?.currentAthletes;
  }
}

interface TitanState {
  accessToken: string | null;
  user: User | null;
  tenant: Tenant | null;
  impersonatedBy: string | null;
  adminBackupToken: string | null;
  adminBackupUser: User | null;
  publicTenants: PublicTenantSummary[];
  loadingSession: boolean;
  tenantNotice: TenantNotice | null;
  clearTenantNotice: () => void;
  socket: Socket | null;
  pendingOfflineLogs: OfflineWorkoutPayload[];
  pendingSyncQueue: PendingSyncItem[];
  isSyncingOffline: boolean;
  lastOfflineSyncAt: number;
  lastProgramUpdateAt: number;
  setSession: (payload: {
    accessToken: string;
    user: User;
    tenant: Tenant | null;
    impersonatedBy?: string | null;
  }) => void;
  setUser: (user: User) => void;
  setTenant: (tenant: Tenant) => void;
  startImpersonation: (payload: { accessToken: string; user: User; tenant: Tenant | null; impersonatedBy: string }) => void;
  exitImpersonation: () => Promise<void>;
  logout: () => Promise<void>;
  restoreSession: () => Promise<void>;
  fetchPublicTenants: () => Promise<void>;
  apiFetch: <T = unknown>(url: string, init?: RequestInit) => Promise<T>;
  hydrateOfflineState: () => Promise<void>;
  enqueueOfflineAction: (input: EnqueueOfflineActionInput) => Promise<void>;
  queueOfflineWorkout: (payload: OfflineWorkoutPayload) => void;
  syncOfflineQueue: () => Promise<number>;
  cacheTodayWorkout: (data: unknown) => void;
  getCachedTodayWorkout: <T = unknown>() => T | null;
  cacheAthleteSnapshot: <T = unknown>(key: string, data: T) => Promise<void>;
  getCachedAthleteSnapshot: <T = unknown>(key: string) => Promise<T | null>;
}

let activeDrainPromise: Promise<number> | null = null;

export const useTitanStore = create<TitanState>((set, get) => ({
  accessToken: null,
  user: null,
  tenant: null,
  impersonatedBy: null,
  adminBackupToken: null,
  adminBackupUser: null,
  publicTenants: [],
  loadingSession: true,
  tenantNotice: null,
  clearTenantNotice: () => set({ tenantNotice: null }),
  socket: null,
  pendingOfflineLogs: [],
  pendingSyncQueue: [],
  isSyncingOffline: false,
  lastOfflineSyncAt: 0,
  lastProgramUpdateAt: 0,

  setSession: ({ accessToken, user, tenant, impersonatedBy = null }) => {
    const prevSocket = get().socket;
    if (prevSocket) prevSocket.disconnect();

    applyTenantTheme(tenant);

    const socket = io(typeof window !== 'undefined' ? window.location.origin : undefined, {
      auth: { token: accessToken },
      transports: ['polling', 'websocket'],
      reconnectionAttempts: 3,
      timeout: 5000,
      autoConnect: true,
    });

    socket.on('connect_error', (err) => {
      console.warn('[Socket] Conexión degradada o fallida:', err.message);
    });
    socket.on('tenant:updated', (updatedTenant: Tenant) => {
      if (get().tenant?.id === updatedTenant.id) {
        applyTenantTheme(updatedTenant);
        set({ tenant: updatedTenant });
      }
    });
    socket.on('program:updated', () => {
      set({ lastProgramUpdateAt: Date.now() });
    });

    set({ accessToken, user, tenant, impersonatedBy, socket, loadingSession: false });
    void get().hydrateOfflineState().then(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine && get().pendingSyncQueue.length > 0) {
        void get().syncOfflineQueue();
      }
    });
  },

  setUser: (user) => {
    set({ user });
  },

  setTenant: (tenant) => {
    applyTenantTheme(tenant);
    set({ tenant });
  },

  startImpersonation: ({ accessToken, user, tenant, impersonatedBy }) => {
    const current = get();
    set({
      adminBackupToken: current.accessToken,
      adminBackupUser: current.user,
    });
    get().setSession({ accessToken, user, tenant, impersonatedBy });
  },

  exitImpersonation: async () => {
    const backupToken = get().adminBackupToken;
    const backupUser = get().adminBackupUser;
    if (backupToken && backupUser) {
      const tenant = get().tenant;
      set({ adminBackupToken: null, adminBackupUser: null });
      get().setSession({ accessToken: backupToken, user: backupUser, tenant, impersonatedBy: null });
      return;
    }
    await get().restoreSession();
  },

  logout: async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {
      // ignore offline logout error
    }
    get().socket?.disconnect();
    applyTenantTheme(null);
    set({
      accessToken: null,
      user: null,
      tenant: null,
      impersonatedBy: null,
      adminBackupToken: null,
      adminBackupUser: null,
      socket: null,
      loadingSession: false,
    });
  },

  restoreSession: async () => {
    void get().hydrateOfflineState();
    try {
      const res = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' });
      if (!res.ok) {
        set({ loadingSession: false });
        return;
      }
      const data = (await res.json()) as { accessToken: string; user: User; tenant: Tenant | null };
      get().setSession(data);
    } catch {
      set({ loadingSession: false });
    }
  },

  fetchPublicTenants: async () => {
    try {
      const res = await fetch('/api/public/tenants');
      if (res.ok) {
        const data = (await res.json()) as { tenants: PublicTenantSummary[] };
        set({ publicTenants: data.tenants });
      }
    } catch {
      // ignore offline
    }
  },

  apiFetch: async <T = unknown>(url: string, init: RequestInit = {}): Promise<T> => {
    const token = get().accessToken;
    const headers = new Headers(init.headers || {});
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const currentUser = get().user;
    if (currentUser && currentUser.id) {
      headers.set('X-Preview-Athlete-Id', currentUser.id);
      if (currentUser.name) headers.set('X-Preview-Athlete-Name', encodeURIComponent(currentUser.name));
    }
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    let res = await fetch(url, { ...init, headers, credentials: 'include' });
    if (res.status === 401 && !get().impersonatedBy) {
      const refreshRes = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' });
      if (refreshRes.ok) {
        const refreshed = (await refreshRes.json()) as { accessToken: string; user: User; tenant: Tenant | null };
        get().setSession(refreshed);
        headers.set('Authorization', `Bearer ${refreshed.accessToken}`);
        res = await fetch(url, { ...init, headers, credentials: 'include' });
      } else if (refreshRes.status === 401 || refreshRes.status === 403) {
        get().socket?.disconnect();
        set({
          accessToken: null,
          user: null,
          tenant: null,
          impersonatedBy: null,
          socket: null,
          loadingSession: false,
        });
        throw new ApiError('Tu sesi?n ha expirado. Inicia sesi?n nuevamente.', 401, {
          code: 'SESSION_EXPIRED',
        });
      }
    }

    const contentType = res.headers.get('content-type') || '';
    if (!res.ok) {
      const errBody = contentType.includes('application/json') ? await res.json() : { error: res.statusText };
      const parsedErr = errBody as {
        message?: string;
        error?: string;
        code?: string;
        trialEndsAt?: string | null;
        maxAthletes?: number;
        currentAthletes?: number;
      };
      const message = parsedErr.message || parsedErr.error || 'Error en la solicitud';
      if (
        parsedErr.code === 'TRIAL_EXPIRED' ||
        parsedErr.code === 'TENANT_SUSPENDED' ||
        parsedErr.code === 'PLAN_LIMIT_REACHED'
      ) {
        set({
          tenantNotice: {
            code: parsedErr.code,
            message,
            trialEndsAt: parsedErr.trialEndsAt ?? null,
            maxAthletes: parsedErr.maxAthletes,
            currentAthletes: parsedErr.currentAthletes,
          },
        });
      }
      throw new ApiError(message, res.status, {
        code: parsedErr.code,
        trialEndsAt: parsedErr.trialEndsAt,
        maxAthletes: parsedErr.maxAthletes,
        currentAthletes: parsedErr.currentAthletes,
      });
    }
    if (contentType.includes('application/json')) {
      return (await res.json()) as T;
    }
    if (url.startsWith('/api/') && contentType.includes('text/html')) {
      throw new ApiError('El servidor devolvi? una respuesta HTML inesperada en lugar de JSON.', res.status);
    }
    return (await res.text()) as unknown as T;
  },

  hydrateOfflineState: async () => {
    await migrateLegacyLocalStorage();
    const queue = await getAllPendingSync();
    await getCachedRecord('today_workout');
    set({
      pendingSyncQueue: queue,
      pendingOfflineLogs: toLegacyWorkoutList(queue),
    });
  },

  enqueueOfflineAction: async ({ endpoint, method = 'POST', payload, kind = 'generic', dedupeKey, id }) => {
    const item: PendingSyncItem = {
      id: id || `sync-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      dedupeKey,
      timestamp: Date.now(),
      endpoint,
      method,
      payload,
      kind,
      retryCount: 0,
    };
    const updatedQueue = await enqueuePendingSync(item);
    set({
      pendingSyncQueue: updatedQueue,
      pendingOfflineLogs: toLegacyWorkoutList(updatedQueue),
    });
  },

  queueOfflineWorkout: (payload) => {
    void get().enqueueOfflineAction({
      id: payload.id || `offline-${Date.now()}`,
      dedupeKey: `workout:${payload.date}`,
      endpoint: '/api/workouts/log',
      method: 'POST',
      kind: 'workout_log',
      payload: {
        programId: payload.programId,
        dayId: payload.dayId,
        sessionName: payload.sessionName,
        date: payload.date,
        completedPrescriptionIds: payload.completedPrescriptionIds,
        completed: payload.completed,
        rpe: payload.rpe,
        notes: payload.notes,
        durationMin: payload.durationMin,
      },
    });
  },

  syncOfflineQueue: async () => {
    if (activeDrainPromise) return activeDrainPromise;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return 0;
    if (!get().accessToken) return 0;

    activeDrainPromise = (async () => {
      set({ isSyncingOffline: true });
      let syncedCount = 0;
      try {
        const queue = await getAllPendingSync();
        if (queue.length === 0) {
          set({ pendingSyncQueue: [], pendingOfflineLogs: [] });
          return 0;
        }

        for (const item of queue) {
          if (typeof navigator !== 'undefined' && !navigator.onLine) break;
          if (!get().accessToken) break;
          if (item.retryCount >= 5) continue;
          try {
            await get().apiFetch(item.endpoint, {
              method: item.method,
              body: JSON.stringify(item.payload),
            });
            await removePendingSync(item.id);
            syncedCount += 1;
          } catch (err) {
            await updatePendingSyncRetry(item.id, item.retryCount + 1);
            const msg = err instanceof Error ? err.message.toLowerCase() : '';
            if (msg.includes('expirado') || msg.includes('no autenticado') || msg.includes('token')) {
              break;
            }
          }
        }

        const remaining = await getAllPendingSync();
        set({
          pendingSyncQueue: remaining,
          pendingOfflineLogs: toLegacyWorkoutList(remaining),
          lastOfflineSyncAt: syncedCount > 0 ? Date.now() : get().lastOfflineSyncAt,
        });
        return syncedCount;
      } finally {
        set({ isSyncingOffline: false });
        activeDrainPromise = null;
      }
    })();

    return activeDrainPromise;
  },

  cacheTodayWorkout: (data) => {
    void putCachedRecord('today_workout', data);
  },

  getCachedTodayWorkout: <T = unknown>() => {
    return getCachedRecordSync<T>('today_workout');
  },

  cacheAthleteSnapshot: async <T = unknown>(key: string, data: T) => {
    await putCachedRecord(key, data);
  },

  getCachedAthleteSnapshot: async <T = unknown>(key: string) => {
    return getCachedRecord<T>(key);
  },
}));

// Global browser connectivity listener: drain IndexedDB pending_sync_queue automatically on 'online'
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    const state = useTitanStore.getState();
    void state.hydrateOfflineState().then(() => {
      if (useTitanStore.getState().pendingSyncQueue.length > 0) {
        void useTitanStore.getState().syncOfflineQueue();
      }
    });
  });
}
