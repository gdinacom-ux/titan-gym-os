/**
 * TITAN GYM OS — IndexedDB Offline Persistence Engine
 * Replaces fragile localStorage usage with structured IndexedDB stores:
 *  - 'pending_sync_queue': queued offline mutations (workouts, sets, measurements, attendance)
 *  - 'cached_workouts': cached athlete routines, exercise library & history for offline viewing
 */

export type OfflineSyncKind = 'workout_log' | 'measurement' | 'attendance' | 'generic';

export interface PendingSyncItem {
  id: string;
  dedupeKey?: string;
  timestamp: number;
  endpoint: string;
  method: 'POST' | 'PUT' | 'PATCH';
  payload: Record<string, unknown>;
  kind: OfflineSyncKind;
  retryCount: number;
}

export interface CachedWorkoutRecord<T = unknown> {
  key: string;
  updatedAt: number;
  data: T;
}

const DB_NAME = 'titan_gym_os_offline_v1';
const DB_VERSION = 1;
export const STORE_PENDING_SYNC = 'pending_sync_queue';
export const STORE_CACHED_WORKOUTS = 'cached_workouts';

// Legacy localStorage keys for one-time transparent migration
const LEGACY_QUEUE_KEY = 'titan_offline_workout_queue_v1';
const LEGACY_CACHED_WORKOUT_KEY = 'titan_cached_today_workout_v1';

let dbPromise: Promise<IDBDatabase | null> | null = null;
let legacyMigrated = false;

// In-memory fallback mirror when IndexedDB is unavailable (e.g. private browsing restrictions)
const memoryQueue = new Map<string, PendingSyncItem>();
const memoryCache = new Map<string, CachedWorkoutRecord>();

function isIndexedDbSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDbSupported()) {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_PENDING_SYNC)) {
          const queueStore = db.createObjectStore(STORE_PENDING_SYNC, { keyPath: 'id' });
          queueStore.createIndex('timestamp', 'timestamp', { unique: false });
          queueStore.createIndex('dedupeKey', 'dedupeKey', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_CACHED_WORKOUTS)) {
          const cacheStore = db.createObjectStore(STORE_CACHED_WORKOUTS, { keyPath: 'key' });
          cacheStore.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };

      request.onblocked = () => {
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function runIdbRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB request failed'));
  });
}

function waitTransaction(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

/**
 * One-time transparent migration from legacy localStorage entries into IndexedDB.
 */
export async function migrateLegacyLocalStorage(): Promise<void> {
  if (legacyMigrated || typeof window === 'undefined') return;
  legacyMigrated = true;

  try {
    const rawQueue = window.localStorage.getItem(LEGACY_QUEUE_KEY);
    if (rawQueue) {
      const parsed = JSON.parse(rawQueue) as Array<Record<string, unknown>>;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (!item || typeof item !== 'object') continue;
          const dateStr = typeof item.date === 'string' ? item.date : String(Date.now());
          await enqueuePendingSync({
            id: typeof item.id === 'string' ? item.id : `offline-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            dedupeKey: `workout:${dateStr}`,
            timestamp: typeof item.queuedAt === 'string' ? Date.parse(item.queuedAt) || Date.now() : Date.now(),
            endpoint: '/api/workouts/log',
            method: 'POST',
            kind: 'workout_log',
            retryCount: 0,
            payload: {
              programId: item.programId,
              dayId: item.dayId,
              sessionName: item.sessionName,
              date: item.date,
              completedPrescriptionIds: item.completedPrescriptionIds,
              completed: item.completed,
              rpe: item.rpe,
              notes: item.notes,
              durationMin: item.durationMin,
            },
          });
        }
      }
      window.localStorage.removeItem(LEGACY_QUEUE_KEY);
    }

    const rawCached = window.localStorage.getItem(LEGACY_CACHED_WORKOUT_KEY);
    if (rawCached) {
      const parsed = JSON.parse(rawCached) as unknown;
      await putCachedRecord('today_workout', parsed);
      window.localStorage.removeItem(LEGACY_CACHED_WORKOUT_KEY);
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export async function enqueuePendingSync(item: PendingSyncItem): Promise<PendingSyncItem[]> {
  const db = await openOfflineDb();
  if (!db) {
    if (item.dedupeKey) {
      for (const [key, existing] of memoryQueue.entries()) {
        if (existing.dedupeKey === item.dedupeKey) {
          memoryQueue.delete(key);
        }
      }
    }
    memoryQueue.set(item.id, item);
    return Array.from(memoryQueue.values()).sort((a, b) => a.timestamp - b.timestamp);
  }

  const tx = db.transaction(STORE_PENDING_SYNC, 'readwrite');
  const store = tx.objectStore(STORE_PENDING_SYNC);

  if (item.dedupeKey) {
    const existingAll = await runIdbRequest(store.getAll());
    for (const existing of existingAll as PendingSyncItem[]) {
      if (existing.dedupeKey && existing.dedupeKey === item.dedupeKey && existing.id !== item.id) {
        store.delete(existing.id);
      }
    }
  }

  store.put(item);
  await waitTransaction(tx);
  return getAllPendingSync();
}

export async function getAllPendingSync(): Promise<PendingSyncItem[]> {
  const db = await openOfflineDb();
  if (!db) {
    return Array.from(memoryQueue.values()).sort((a, b) => a.timestamp - b.timestamp);
  }

  const tx = db.transaction(STORE_PENDING_SYNC, 'readonly');
  const store = tx.objectStore(STORE_PENDING_SYNC);
  const items = (await runIdbRequest(store.getAll())) as PendingSyncItem[];
  return items.sort((a, b) => a.timestamp - b.timestamp);
}

export async function removePendingSync(id: string): Promise<void> {
  memoryQueue.delete(id);
  const db = await openOfflineDb();
  if (!db) return;

  const tx = db.transaction(STORE_PENDING_SYNC, 'readwrite');
  tx.objectStore(STORE_PENDING_SYNC).delete(id);
  await waitTransaction(tx);
}

export async function updatePendingSyncRetry(id: string, retryCount: number): Promise<void> {
  const mem = memoryQueue.get(id);
  if (mem) {
    memoryQueue.set(id, { ...mem, retryCount });
  }
  const db = await openOfflineDb();
  if (!db) return;

  const tx = db.transaction(STORE_PENDING_SYNC, 'readwrite');
  const store = tx.objectStore(STORE_PENDING_SYNC);
  const existing = (await runIdbRequest(store.get(id))) as PendingSyncItem | undefined;
  if (existing) {
    store.put({ ...existing, retryCount });
  }
  await waitTransaction(tx);
}

export async function putCachedRecord<T>(key: string, data: T): Promise<void> {
  const record: CachedWorkoutRecord<T> = {
    key,
    updatedAt: Date.now(),
    data,
  };
  memoryCache.set(key, record);

  const db = await openOfflineDb();
  if (!db) return;

  const tx = db.transaction(STORE_CACHED_WORKOUTS, 'readwrite');
  tx.objectStore(STORE_CACHED_WORKOUTS).put(record);
  await waitTransaction(tx);
}

export async function getCachedRecord<T>(key: string): Promise<T | null> {
  const db = await openOfflineDb();
  if (!db) {
    const hit = memoryCache.get(key);
    return hit ? (hit.data as T) : null;
  }

  try {
    const tx = db.transaction(STORE_CACHED_WORKOUTS, 'readonly');
    const rec = (await runIdbRequest(tx.objectStore(STORE_CACHED_WORKOUTS).get(key))) as
      | CachedWorkoutRecord<T>
      | undefined;
    if (rec) {
      memoryCache.set(key, rec);
      return rec.data;
    }
    return null;
  } catch {
    const hit = memoryCache.get(key);
    return hit ? (hit.data as T) : null;
  }
}

export function getCachedRecordSync<T>(key: string): T | null {
  const hit = memoryCache.get(key);
  return hit ? (hit.data as T) : null;
}

export async function clearOfflineStorage(): Promise<void> {
  memoryQueue.clear();
  memoryCache.clear();
  const db = await openOfflineDb();
  if (!db) return;

  const tx = db.transaction([STORE_PENDING_SYNC, STORE_CACHED_WORKOUTS], 'readwrite');
  tx.objectStore(STORE_PENDING_SYNC).clear();
  tx.objectStore(STORE_CACHED_WORKOUTS).clear();
  await waitTransaction(tx);
}
