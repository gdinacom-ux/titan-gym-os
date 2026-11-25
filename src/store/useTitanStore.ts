import { create } from 'zustand';
import { io, type Socket } from 'socket.io-client';
import type { Tenant, User, WorkoutLog } from '../types/titan';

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

const OFFLINE_QUEUE_KEY = 'titan_offline_workout_queue_v1';
const CACHED_WORKOUT_KEY = 'titan_cached_today_workout_v1';

function readOfflineQueue(): OfflineWorkoutPayload[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    return raw ? (JSON.parse(raw) as OfflineWorkoutPayload[]) : [];
  } catch {
    return [];
  }
}

function writeOfflineQueue(queue: OfflineWorkoutPayload[]) {
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // ignore storage quota
  }
}

export function applyTenantTheme(tenant: Tenant | null) {
  const root = document.documentElement;
  if (!tenant) {
    root.style.setProperty('--titan-primary', '#F59E0B');
    root.style.setProperty('--titan-accent', '#FDE047');
    root.style.setProperty('--titan-bg', '#0A0B0E');
    root.style.setProperty('--titan-surface', '#12141A');
    root.style.setProperty('--titan-text', '#F4F4F5');
    root.style.setProperty('--font-display', "'Barlow Condensed', 'Oswald', sans-serif");
    return;
  }
  root.style.setProperty('--titan-primary', tenant.palette.primary);
  root.style.setProperty('--titan-accent', tenant.palette.accent);
  root.style.setProperty('--titan-bg', tenant.palette.background);
  root.style.setProperty('--titan-surface', tenant.palette.surface);
  root.style.setProperty('--titan-text', tenant.palette.text);
  root.style.setProperty('--font-display', `'${tenant.typography}', sans-serif`);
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
  socket: Socket | null;
  pendingOfflineLogs: OfflineWorkoutPayload[];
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
  queueOfflineWorkout: (payload: OfflineWorkoutPayload) => void;
  syncOfflineQueue: () => Promise<number>;
  cacheTodayWorkout: (data: unknown) => void;
  getCachedTodayWorkout: <T = unknown>() => T | null;
}

export const useTitanStore = create<TitanState>((set, get) => ({
  accessToken: null,
  user: null,
  tenant: null,
  impersonatedBy: null,
  adminBackupToken: null,
  adminBackupUser: null,
  publicTenants: [],
  loadingSession: true,
  socket: null,
  pendingOfflineLogs: readOfflineQueue(),
  lastProgramUpdateAt: 0,

  setSession: ({ accessToken, user, tenant, impersonatedBy = null }) => {
    const prevSocket = get().socket;
    if (prevSocket) prevSocket.disconnect();

    applyTenantTheme(tenant);

    const socket = io({
      auth: { token: accessToken },
      transports: ['websocket', 'polling'],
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
      }
    }

    const contentType = res.headers.get('content-type') || '';
    if (!res.ok) {
      const errBody = contentType.includes('application/json') ? await res.json() : { error: res.statusText };
      throw new Error((errBody as { error?: string }).error || 'Error en la solicitud');
    }
    if (contentType.includes('application/json')) {
      return (await res.json()) as T;
    }
    return (await res.text()) as unknown as T;
  },

  queueOfflineWorkout: (payload) => {
    const existing = get().pendingOfflineLogs.filter((p) => p.date !== payload.date);
    const updated = [...existing, payload];
    writeOfflineQueue(updated);
    set({ pendingOfflineLogs: updated });
  },

  syncOfflineQueue: async () => {
    const queue = get().pendingOfflineLogs;
    if (queue.length === 0 || !navigator.onLine || !get().accessToken) return 0;

    let syncedCount = 0;
    const remaining: OfflineWorkoutPayload[] = [];
    for (const item of queue) {
      try {
        await get().apiFetch<{ log: WorkoutLog }>('/api/workouts/log', {
          method: 'POST',
          body: JSON.stringify({
            programId: item.programId,
            dayId: item.dayId,
            sessionName: item.sessionName,
            date: item.date,
            completedPrescriptionIds: item.completedPrescriptionIds,
            completed: item.completed,
            rpe: item.rpe,
            notes: item.notes,
            durationMin: item.durationMin,
          }),
        });
        syncedCount += 1;
      } catch {
        remaining.push(item);
      }
    }
    writeOfflineQueue(remaining);
    set({ pendingOfflineLogs: remaining });
    return syncedCount;
  },

  cacheTodayWorkout: (data) => {
    try {
      localStorage.setItem(CACHED_WORKOUT_KEY, JSON.stringify(data));
    } catch {
      // ignore
    }
  },

  getCachedTodayWorkout: <T = unknown>() => {
    try {
      const raw = localStorage.getItem(CACHED_WORKOUT_KEY);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  },
}));
