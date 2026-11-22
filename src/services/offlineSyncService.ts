import { httpClient, ApiError } from '../api/httpClient';

export type OfflineItemType = 'CREATE_DEBT' | 'REGISTER_PAYMENT' | 'ADD_CUSTOMER' | 'POS_CHECKOUT';

export interface OfflineQueueItem {
  id: string;
  type: OfflineItemType;
  title: string;
  endpoint: string;
  method: 'POST' | 'PUT';
  payload: Record<string, unknown>;
  createdAt: string;
  status: 'PENDING' | 'SYNCING' | 'SUCCESS' | 'FAILED';
  retryCount: number;
  lastError?: string;
  localOptimisticData?: Record<string, unknown>;
}

const STORAGE_KEY = 'watheq_offline_queue_v1';
const EVENT_QUEUE_CHANGED = 'watheq:offline-queue-changed';
const EVENT_SYNC_START = 'watheq:offline-sync-start';
const EVENT_SYNC_COMPLETE = 'watheq:offline-sync-complete';

let isSyncInProgress = false;

/** Check whether browser has active internet connection */
export function isOnline(): boolean {
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return navigator.onLine;
  }
  return true;
}

/** Get all queue items from localStorage */
export function getOfflineQueue(): OfflineQueueItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineQueueItem[]) : [];
  } catch (err) {
    console.error('[offlineSync] Failed to read queue from localStorage', err);
    return [];
  }
}

/** Save queue items to localStorage */
function saveOfflineQueue(items: OfflineQueueItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    window.dispatchEvent(
      new CustomEvent(EVENT_QUEUE_CHANGED, {
        detail: {
          items,
          count: items.filter((i) => i.status === 'PENDING' || i.status === 'FAILED').length,
        },
      })
    );
  } catch (err) {
    console.error('[offlineSync] Failed to save queue to localStorage', err);
  }
}

/** Get only pending or failed items that need syncing */
export function getPendingQueue(): OfflineQueueItem[] {
  return getOfflineQueue().filter((item) => item.status === 'PENDING' || item.status === 'FAILED');
}

/** Get count of pending items */
export function getPendingCount(): number {
  return getPendingQueue().length;
}

/** Add a new operation to the offline sync queue */
export function enqueueOfflineItem(
  params: Omit<OfflineQueueItem, 'id' | 'createdAt' | 'status' | 'retryCount'>
): OfflineQueueItem {
  const queue = getOfflineQueue();
  const newItem: OfflineQueueItem = {
    ...params,
    id: `offline_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
    createdAt: new Date().toISOString(),
    status: 'PENDING',
    retryCount: 0,
  };

  queue.push(newItem);
  saveOfflineQueue(queue);
  console.log('[offlineSync] Enqueued offline operation:', newItem.title, newItem);
  return newItem;
}

/** Remove an item from the queue */
export function removeOfflineItem(id: string): void {
  const queue = getOfflineQueue().filter((item) => item.id !== id);
  saveOfflineQueue(queue);
}

/** Clear all successfully synced items */
export function clearSyncedItems(): void {
  const queue = getOfflineQueue().filter((item) => item.status !== 'SUCCESS');
  saveOfflineQueue(queue);
}

/** Synchronize a single offline item against the real API */
export async function syncSingleItem(item: OfflineQueueItem): Promise<boolean> {
  try {
    console.log(`[offlineSync] Syncing item ${item.id} (${item.type}): ${item.title}...`);

    let response: unknown = null;

    if (item.type === 'CREATE_DEBT') {
      response = await httpClient.post(item.endpoint, item.payload);
    } else if (item.type === 'REGISTER_PAYMENT') {
      // In payment registration, payload has JSON fields
      response = await httpClient.post(item.endpoint, item.payload);
    } else if (item.type === 'ADD_CUSTOMER') {
      response = await httpClient.post(item.endpoint, item.payload);
    } else if (item.type === 'POS_CHECKOUT') {
      response = await httpClient.post(item.endpoint, item.payload);
    } else {
      // Generic fallback
      if (item.method === 'POST') {
        response = await httpClient.post(item.endpoint, item.payload);
      } else {
        response = await httpClient.put(item.endpoint, item.payload);
      }
    }

    console.log(`[offlineSync] Successfully synced item ${item.id}:`, response);

    // Update item status in queue
    const queue = getOfflineQueue();
    const idx = queue.findIndex((q) => q.id === item.id);
    if (idx !== -1) {
      queue[idx] = {
        ...queue[idx],
        status: 'SUCCESS',
        lastError: undefined,
      };
      saveOfflineQueue(queue);
    }

    // Trigger UI updates
    window.dispatchEvent(new Event('watheq:activity-updated'));
    window.dispatchEvent(new Event('watheq:customers-changed'));
    window.dispatchEvent(new Event('watheq:pos-transaction-completed'));

    return true;
  } catch (err: unknown) {
    const errorMsg =
      err instanceof ApiError
        ? err.message
        : err instanceof Error
        ? err.message
        : 'فشل الاتصال بالخادم أثناء المزامنة';

    console.error(`[offlineSync] Failed to sync item ${item.id}:`, errorMsg, err);

    const queue = getOfflineQueue();
    const idx = queue.findIndex((q) => q.id === item.id);
    if (idx !== -1) {
      queue[idx] = {
        ...queue[idx],
        status: 'FAILED',
        retryCount: (queue[idx].retryCount || 0) + 1,
        lastError: errorMsg,
      };
      saveOfflineQueue(queue);
    }

    return false;
  }
}

/** Synchronize all pending items in the offline queue */
export async function syncAllPending(): Promise<{ total: number; succeeded: number; failed: number }> {
  if (isSyncInProgress) {
    console.warn('[offlineSync] Sync already in progress, skipping concurrent call.');
    return { total: 0, succeeded: 0, failed: 0 };
  }

  if (!isOnline()) {
    console.log('[offlineSync] Cannot sync while offline.');
    return { total: 0, succeeded: 0, failed: 0 };
  }

  const pending = getPendingQueue();
  if (pending.length === 0) {
    return { total: 0, succeeded: 0, failed: 0 };
  }

  isSyncInProgress = true;
  window.dispatchEvent(new CustomEvent(EVENT_SYNC_START, { detail: { count: pending.length } }));

  let succeeded = 0;
  let failed = 0;

  try {
    for (const item of pending) {
      // Mark as syncing in state
      const queue = getOfflineQueue();
      const idx = queue.findIndex((q) => q.id === item.id);
      if (idx !== -1) {
        queue[idx] = { ...queue[idx], status: 'SYNCING' };
        saveOfflineQueue(queue);
      }

      const ok = await syncSingleItem(item);
      if (ok) {
        succeeded++;
      } else {
        failed++;
      }
    }

    // After processing, remove all successful items to keep localStorage tidy
    clearSyncedItems();
  } finally {
    isSyncInProgress = false;
    window.dispatchEvent(
      new CustomEvent(EVENT_SYNC_COMPLETE, {
        detail: { total: pending.length, succeeded, failed },
      })
    );
  }

  return { total: pending.length, succeeded, failed };
}

/** Check if sync is currently running */
export function isSyncing(): boolean {
  return isSyncInProgress;
}

/** Setup auto-sync listeners when internet returns */
export function initOfflineSyncListeners(): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleOnline = () => {
    console.log('[offlineSync] Internet connection restored. Initiating automatic sync...');
    // Slight debounce to allow network sockets to stabilize
    setTimeout(() => {
      syncAllPending().catch((err) => {
        console.error('[offlineSync] Error during auto-sync on reconnect:', err);
      });
    }, 1500);
  };

  const handleOffline = () => {
    console.warn('[offlineSync] Internet connection lost. Switched to offline-first mode.');
  };

  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);

  // If already online and has pending items on app init, sync them
  if (isOnline() && getPendingCount() > 0) {
    setTimeout(() => {
      syncAllPending().catch(() => {});
    }, 2000);
  }

  return () => {
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
  };
}
