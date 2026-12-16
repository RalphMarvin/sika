import { AppError, mapFirebaseError } from '../lib/errors.ts';
import { previousMonthKey } from '../lib/months.ts';
import type { LocalStore, OutboxOp } from '../local/index.ts';
import type {
  ItemRepository,
  MonthRepository,
  NotificationRepository,
  RecordRepository,
} from '../repositories/index.ts';

export type SyncErrorKind = 'permanent' | 'transient' | 'unauthenticated';

export interface NetInfoStateLike {
  isConnected: boolean | null;
  isInternetReachable?: boolean | null;
}

export interface NetInfoAdapter {
  addEventListener(listener: (state: NetInfoStateLike) => void): () => void;
  fetch(): Promise<NetInfoStateLike>;
}

export interface AppStateAdapter {
  addEventListener(listener: (state: string) => void): () => void;
}

export interface SyncStatus {
  uid: string | null;
  isOnline: boolean;
  isFlushing: boolean;
  pendingCount: number;
  failedCount: number;
  lastSyncedAt: number | null;
  justSyncedAfterOffline: boolean;
}

export type SyncStatusListener = (status: SyncStatus) => void;

export interface SyncRepositories {
  item: Pick<
    ItemRepository,
    'create' | 'update' | 'softRemoveFromMonth' | 'deleteWithRecords'
  >;
  month: Pick<MonthRepository, 'setBudget'>;
  record: Pick<RecordRepository, 'markPurchased' | 'markUnpurchased'>;
  notification?: Pick<
    NotificationRepository,
    'upsert' | 'markRead' | 'markAllRead' | 'delete'
  >;
}

export interface SyncEngineOptions {
  localStore: LocalStore;
  repositories: SyncRepositories;
  netInfo?: NetInfoAdapter;
  appState?: AppStateAdapter;
  baseBackoffMs?: number;
  maxBackoffMs?: number;
  justSyncedDurationMs?: number;
  random?: () => number;
  now?: () => number;
  scheduleTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (handle: ReturnType<typeof setTimeout>) => void;
}

const PERMANENT_RAW_CODES = new Set([
  'permission-denied',
  'invalid-argument',
  'failed-precondition',
  'out-of-range',
]);

const TRANSIENT_RAW_CODES = new Set([
  'unavailable',
  'deadline-exceeded',
  'network-request-failed',
  'aborted',
  'internal',
  'resource-exhausted',
  'cancelled',
]);

function extractRawCode(error: unknown): string | null {
  if (typeof error === 'object' && error !== null) {
    const rec = error as { code?: unknown; cause?: unknown };
    if (typeof rec.code === 'string') {
      return rec.code;
    }
    if (rec.cause) {
      return extractRawCode(rec.cause);
    }
  }
  return null;
}

/**
 * Classifies a sync failure as permanent (move to failed list immediately),
 * unauthenticated (pause flush until signed in), or transient (retry with backoff).
 */
export function classifySyncError(error: unknown): SyncErrorKind {
  if (error instanceof AppError) {
    if (
      error.code === 'PERMISSION_DENIED' ||
      error.code === 'VALIDATION_ERROR'
    ) {
      return 'permanent';
    }
    if (error.code === 'UNAUTHENTICATED') {
      return 'unauthenticated';
    }
    if (error.code === 'NETWORK_ERROR') {
      return 'transient';
    }
    const causeCode = extractRawCode(error.cause);
    if (causeCode && PERMANENT_RAW_CODES.has(causeCode)) {
      return 'permanent';
    }
    if (causeCode === 'unauthenticated') {
      return 'unauthenticated';
    }
    return 'transient';
  }

  const rawCode = extractRawCode(error);
  if (rawCode) {
    if (PERMANENT_RAW_CODES.has(rawCode)) return 'permanent';
    if (rawCode === 'unauthenticated') return 'unauthenticated';
    if (TRANSIENT_RAW_CODES.has(rawCode)) return 'transient';
  }

  return 'transient';
}

/**
 * Computes exponential backoff with jitter:
 * `min(maxMs, baseMs * 2^(attempt-1)) + jitter`, capped at `maxMs`.
 */
export function computeBackoffMs(
  attempt: number,
  baseMs = 1000,
  maxMs = 60_000,
  random: () => number = Math.random,
): number {
  const safeAttempt = Math.max(1, attempt);
  const exp = Math.min(maxMs, baseMs * Math.pow(2, safeAttempt - 1));
  const jitterWindow = Math.min(exp * 0.5, 5_000);
  const jitter = Math.floor(Math.max(0, Math.min(1, random())) * jitterWindow);
  return Math.min(maxMs, Math.round(exp + jitter));
}

export function isNetInfoOnline(state: NetInfoStateLike): boolean {
  if (state.isConnected === false) return false;
  if (state.isInternetReachable === false) return false;
  return true;
}

/**
 * Lazily loads `@react-native-community/netinfo` at runtime so Node unit tests
 * can import SyncEngine without loading React Native native modules.
 */
export function createRuntimeNetInfoAdapter(): NetInfoAdapter {
  return {
    addEventListener(listener) {
      let unsub: (() => void) | null = null;
      let cancelled = false;
      import('@react-native-community/netinfo')
        .then((mod) => {
          if (cancelled) return;
          unsub = mod.default.addEventListener((state) => {
            listener({
              isConnected: state.isConnected,
              isInternetReachable: state.isInternetReachable,
            });
          });
        })
        .catch(() => {});
      return () => {
        cancelled = true;
        unsub?.();
      };
    },
    async fetch() {
      try {
        const mod = await import('@react-native-community/netinfo');
        const state = await mod.default.fetch();
        return {
          isConnected: state.isConnected,
          isInternetReachable: state.isInternetReachable,
        };
      } catch {
        return { isConnected: true, isInternetReachable: true };
      }
    },
  };
}

/**
 * Lazily binds React Native `AppState` at runtime.
 */
export function createRuntimeAppStateAdapter(): AppStateAdapter {
  return {
    addEventListener(listener) {
      let remove: (() => void) | null = null;
      let cancelled = false;
      import('react-native')
        .then((rn) => {
          if (cancelled) return;
          const sub = rn.AppState.addEventListener('change', (nextState) => {
            listener(nextState);
          });
          remove = () => sub.remove();
        })
        .catch(() => {});
      return () => {
        cancelled = true;
        remove?.();
      };
    },
  };
}

/**
 * Background FIFO sync engine that drains a user's durable outbox into Firestore
 * via repositories without ever blocking the UI.
 *
 * Guarantees:
 * - Single-flight per engine: only one flush runs at a time, in strict FIFO order.
 * - Strict per-uid isolation: never flushes one account's ops under another account.
 * - Transient errors retry with exponential backoff + jitter.
 * - Permanent errors move to the failed list so subsequent ops continue syncing.
 */
export class SyncEngine {
  private readonly localStore: LocalStore;
  private readonly repositories: SyncRepositories;
  private readonly netInfo?: NetInfoAdapter;
  private readonly appState?: AppStateAdapter;
  private readonly baseBackoffMs: number;
  private readonly maxBackoffMs: number;
  private readonly justSyncedDurationMs: number;
  private readonly random: () => number;
  private readonly now: () => number;
  private readonly scheduleTimer: (
    fn: () => void,
    ms: number,
  ) => ReturnType<typeof setTimeout>;
  private readonly clearTimer: (handle: ReturnType<typeof setTimeout>) => void;

  private activeUid: string | null = null;
  private isOnline = true;
  private isFlushing = false;
  private flushRequested = false;
  private activeFlushPromise: Promise<void> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private justSyncedTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSyncedAt: number | null = null;
  private justSyncedAfterOffline = false;
  private wasOfflineWithPending = false;

  private started = false;
  private netInfoReady: Promise<void> = Promise.resolve();
  private unsubNetInfo: (() => void) | null = null;
  private unsubAppState: (() => void) | null = null;
  private unsubLocalStore: (() => void) | null = null;
  private readonly listeners = new Set<SyncStatusListener>();

  constructor(options: SyncEngineOptions) {
    this.localStore = options.localStore;
    this.repositories = options.repositories;
    this.netInfo = options.netInfo;
    this.appState = options.appState;
    this.baseBackoffMs = options.baseBackoffMs ?? 1_000;
    this.maxBackoffMs = options.maxBackoffMs ?? 60_000;
    this.justSyncedDurationMs = options.justSyncedDurationMs ?? 3_500;
    this.random = options.random ?? Math.random;
    this.now = options.now ?? Date.now;
    this.scheduleTimer = options.scheduleTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = options.clearTimer ?? ((h) => clearTimeout(h));
  }

  start(): void {
    if (this.started) return;
    this.started = true;

    this.unsubLocalStore = this.localStore.subscribe((uid) => {
      if (uid === this.activeUid) {
        this.emit();
      }
    });

    if (this.netInfo) {
      this.netInfoReady = this.netInfo
        .fetch()
        .then((state) => {
          this.handleConnectivityChange(isNetInfoOnline(state));
        })
        .catch(() => {});

      this.unsubNetInfo = this.netInfo.addEventListener((state) => {
        this.handleConnectivityChange(isNetInfoOnline(state));
      });
    }

    if (this.appState) {
      this.unsubAppState = this.appState.addEventListener((nextState) => {
        if (nextState === 'active' && this.activeUid) {
          void this.flush();
        }
      });
    }
  }

  stop(): void {
    if (!this.started) return;
    this.started = false;
    this.unsubNetInfo?.();
    this.unsubNetInfo = null;
    this.unsubAppState?.();
    this.unsubAppState = null;
    this.unsubLocalStore?.();
    this.unsubLocalStore = null;
    this.clearRetryTimer();
    this.clearJustSyncedTimer();
  }

  subscribe(listener: SyncStatusListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getStatus(): SyncStatus {
    const uid = this.activeUid;
    const state = uid ? this.localStore.getState(uid) : null;
    return {
      uid,
      isOnline: this.isOnline,
      isFlushing: this.isFlushing,
      pendingCount: state?.outbox.length ?? 0,
      failedCount: state?.failed.length ?? 0,
      lastSyncedAt: this.lastSyncedAt,
      justSyncedAfterOffline: this.justSyncedAfterOffline,
    };
  }

  private emit(): void {
    const status = this.getStatus();
    for (const listener of this.listeners) {
      listener(status);
    }
  }

  private clearRetryTimer(): void {
    if (this.retryTimer !== null) {
      this.clearTimer(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private clearJustSyncedTimer(): void {
    if (this.justSyncedTimer !== null) {
      this.clearTimer(this.justSyncedTimer);
      this.justSyncedTimer = null;
    }
  }

  private handleConnectivityChange(online: boolean): void {
    const wasOnline = this.isOnline;
    this.isOnline = online;

    if (!online) {
      this.clearRetryTimer();
      if (this.activeUid) {
        const pending = this.localStore.getState(this.activeUid).outbox.length;
        if (pending > 0) {
          this.wasOfflineWithPending = true;
        }
      }
      this.emit();
      return;
    }

    this.emit();
    if (!wasOnline && online && this.activeUid) {
      this.clearRetryTimer();
      void this.flush();
    }
  }

  /**
   * Called when a Firestore snapshot arrives with `fromCache === false`,
   * confirming server connectivity.
   */
  notifyServerReachable(): void {
    if (!this.isOnline) {
      this.handleConnectivityChange(true);
    } else if (this.activeUid) {
      const pending = this.localStore.getState(this.activeUid).outbox.length;
      if (pending > 0 && !this.isFlushing) {
        void this.flush();
      }
    }
  }

  /**
   * Sets the currently signed-in user. Cancels any pending retry timers for
   * the previous user, hydrates the new user's outbox, and triggers a flush.
   */
  setActiveUser(uid: string | null): void {
    if (this.activeUid === uid) return;

    this.clearRetryTimer();
    this.clearJustSyncedTimer();
    this.justSyncedAfterOffline = false;
    this.wasOfflineWithPending = false;
    this.activeUid = uid;
    this.emit();

    if (uid) {
      this.localStore
        .hydrate(uid)
        .then(() => {
          if (this.activeUid !== uid) return;
          this.emit();
          if (this.localStore.getState(uid).outbox.length > 0) {
            if (!this.isOnline) {
              this.wasOfflineWithPending = true;
            } else {
              void this.flush();
            }
          }
        })
        .catch(() => {});
    }
  }

  /**
   * Called right after an op is durably written to LocalStore.
   * Never blocks the caller; triggers a background flush for the active user.
   */
  notifyEnqueued(uid: string): void {
    if (uid !== this.activeUid) return;
    this.justSyncedAfterOffline = false;
    this.clearJustSyncedTimer();

    if (!this.isOnline) {
      this.wasOfflineWithPending = true;
      this.emit();
      return;
    }

    this.emit();
    void this.flush();
  }

  async retryFailedOp(uid: string, opId: string): Promise<void> {
    await this.localStore.retryFailedOp(uid, opId);
    if (uid === this.activeUid && this.isOnline) {
      this.clearRetryTimer();
      void this.flush();
    }
  }

  async retryAllFailed(uid: string): Promise<void> {
    await this.localStore.retryAllFailed(uid);
    if (uid === this.activeUid && this.isOnline) {
      this.clearRetryTimer();
      void this.flush();
    }
  }

  async discardFailedOp(uid: string, opId: string): Promise<void> {
    await this.localStore.discardFailedOp(uid, opId);
    this.emit();
  }

  /**
   * Drains the active user's outbox in strict FIFO order, one flush at a time.
   */
  flush(): Promise<void> {
    if (this.isFlushing) {
      this.flushRequested = true;
      return this.activeFlushPromise ?? Promise.resolve();
    }

    const uid = this.activeUid;
    if (!uid) {
      return Promise.resolve();
    }

    if (!this.isOnline) {
      const pending = this.localStore.getState(uid).outbox.length;
      if (pending > 0) {
        this.wasOfflineWithPending = true;
      }
      this.emit();
      return Promise.resolve();
    }

    this.clearRetryTimer();
    this.isFlushing = true;
    this.flushRequested = false;
    this.emit();

    const run = (async () => {
      let syncedCount = 0;
      let scheduledBackoff = false;

      try {
        // Ensure initial NetInfo probe has settled before attempting network I/O
        // so cold-starting in airplane mode never hangs on a Firestore write.
        await this.netInfoReady;
        if (this.activeUid !== uid || !this.isOnline) {
          if (this.activeUid === uid && this.localStore.getState(uid).outbox.length > 0) {
            this.wasOfflineWithPending = true;
          }
          return;
        }

        await this.localStore.hydrate(uid);

        while (this.activeUid === uid && this.isOnline) {
          const state = this.localStore.getState(uid);
          const nextOp = state.outbox[0];
          if (!nextOp) break;

          // Double-check per-uid isolation before pushing to Firestore.
          if (nextOp.uid !== uid) {
            await this.localStore.moveOpToFailed(
              uid,
              nextOp.opId,
              'Operation belongs to a different account.',
            );
            continue;
          }

          try {
            await this.executeOp(uid, nextOp);
            // Only remove from this user's outbox (it succeeded on the server).
            await this.localStore.removeOp(uid, nextOp.opId);
            syncedCount += 1;
            this.lastSyncedAt = this.now();
          } catch (error) {
            const kind = classifySyncError(error);
            const appError = mapFirebaseError(error, 'Sync failed.');

            if (kind === 'permanent') {
              await this.localStore.moveOpToFailed(
                uid,
                nextOp.opId,
                appError.userMessage,
              );
              // Continue draining the remaining ops in the outbox.
              continue;
            }

            if (kind === 'unauthenticated') {
              // Pause without dropping or failing the op; will retry after re-auth.
              break;
            }

            // Transient failure: increment attempts and schedule backoff + jitter.
            const nextAttempts = nextOp.attempts + 1;
            await this.localStore.updateOp(uid, nextOp.opId, (op) => ({
              ...op,
              attempts: nextAttempts,
              lastError: appError.userMessage,
            }));

            if (this.activeUid === uid && this.isOnline) {
              const delayMs = computeBackoffMs(
                nextAttempts,
                this.baseBackoffMs,
                this.maxBackoffMs,
                this.random,
              );
              scheduledBackoff = true;
              this.retryTimer = this.scheduleTimer(() => {
                this.retryTimer = null;
                if (this.activeUid === uid && this.isOnline) {
                  void this.flush();
                }
              }, delayMs);
            }
            break;
          }
        }
      } finally {
        this.isFlushing = false;
        this.activeFlushPromise = null;

        const remaining =
          this.activeUid === uid
            ? this.localStore.getState(uid).outbox.length
            : 0;

        if (
          this.activeUid === uid &&
          syncedCount > 0 &&
          remaining === 0 &&
          this.wasOfflineWithPending
        ) {
          this.wasOfflineWithPending = false;
          this.justSyncedAfterOffline = true;
          this.clearJustSyncedTimer();
          this.justSyncedTimer = this.scheduleTimer(() => {
            this.justSyncedTimer = null;
            this.justSyncedAfterOffline = false;
            this.emit();
          }, this.justSyncedDurationMs);
        }

        this.emit();

        if (
          this.flushRequested &&
          !scheduledBackoff &&
          this.activeUid === uid &&
          this.isOnline
        ) {
          this.flushRequested = false;
          void this.flush();
        }
      }
    })();

    this.activeFlushPromise = run;
    return run;
  }

  private async executeOp(uid: string, op: OutboxOp): Promise<void> {
    switch (op.type) {
      case 'addItem': {
        const p = op.payload;
        await this.repositories.item.create(uid, {
          id: p.itemId,
          name: p.name,
          category: p.category,
          budgetedAmount: p.budgetedAmount,
          isEstimate: p.isEstimate,
          ...(p.note !== undefined ? { note: p.note } : {}),
          startMonth: p.startMonth,
          endMonth: p.endMonth,
          createdAt: new Date(p.createdAtMs),
          updatedAt: new Date(p.updatedAtMs),
        });
        return;
      }

      case 'updateItem': {
        const p = op.payload;
        await this.repositories.item.update(
          uid,
          p.itemId,
          p.updates,
          new Date(p.updatedAtMs),
        );
        return;
      }

      case 'removeItem': {
        const p = op.payload;
        if (p.mode === 'hard') {
          await this.repositories.item.deleteWithRecords(
            uid,
            p.itemId,
            p.currentMonthKey,
          );
        } else {
          const endMonth = p.endMonth ?? previousMonthKey(p.currentMonthKey);
          await this.repositories.item.softRemoveFromMonth(
            uid,
            p.itemId,
            endMonth,
            p.currentMonthKey,
            new Date(p.updatedAtMs),
          );
        }
        return;
      }

      case 'setPurchased': {
        const p = op.payload;
        if (p.purchased) {
          await this.repositories.record.markPurchased(
            uid,
            p.monthKey,
            p.itemId,
            p.actualAmount,
            p.purchasedAtMs !== null ? new Date(p.purchasedAtMs) : undefined,
            new Date(p.updatedAtMs),
          );
        } else {
          await this.repositories.record.markUnpurchased(
            uid,
            p.monthKey,
            p.itemId,
            new Date(p.updatedAtMs),
          );
        }
        return;
      }

      case 'setMonthBudget': {
        const p = op.payload;
        await this.repositories.month.setBudget(
          uid,
          p.monthKey,
          p.totalBudget,
          {
            createdAt: new Date(p.createdAtMs),
            updatedAt: new Date(p.updatedAtMs),
          },
        );
        return;
      }

      case 'createNotification': {
        const repo = this.repositories.notification;
        if (!repo) return;
        const p = op.payload;
        const saved = await repo.upsert(uid, {
          id: p.id,
          type: p.type,
          title: p.title,
          body: p.body,
          monthKey: p.monthKey,
          budgetAmount: p.budgetAmount,
          usedAmount: p.usedAmount,
          createdAt: new Date(p.createdAtMs),
        });
        const current = this.localStore.getState(uid).notifications;
        if (!current.some((n) => n.id === saved.id)) {
          await this.localStore.setNotificationsCache(uid, [saved, ...current]);
        }
        return;
      }

      case 'markNotificationRead': {
        const repo = this.repositories.notification;
        if (!repo) return;
        const p = op.payload;
        const readAt = new Date(p.readAtMs);
        await repo.markRead(uid, p.notificationId, readAt);
        const current = this.localStore.getState(uid).notifications;
        if (current.some((n) => n.id === p.notificationId && n.readAt === null)) {
          await this.localStore.setNotificationsCache(
            uid,
            current.map((n) =>
              n.id === p.notificationId && n.readAt === null
                ? { ...n, readAt }
                : n,
            ),
          );
        }
        return;
      }

      case 'markAllNotificationsRead': {
        const repo = this.repositories.notification;
        if (!repo) return;
        const readAt = new Date(op.payload.readAtMs);
        await repo.markAllRead(uid, readAt);
        const current = this.localStore.getState(uid).notifications;
        if (current.some((n) => n.readAt === null)) {
          await this.localStore.setNotificationsCache(
            uid,
            current.map((n) => (n.readAt === null ? { ...n, readAt } : n)),
          );
        }
        return;
      }

      case 'deleteNotification': {
        const repo = this.repositories.notification;
        if (!repo) return;
        await repo.delete(uid, op.payload.notificationId);
        const current = this.localStore.getState(uid).notifications;
        if (current.some((n) => n.id === op.payload.notificationId)) {
          await this.localStore.setNotificationsCache(
            uid,
            current.filter((n) => n.id !== op.payload.notificationId),
          );
        }
        return;
      }
    }
  }
}
