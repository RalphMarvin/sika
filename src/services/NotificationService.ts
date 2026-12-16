import {
  evaluateMonth,
  getClosedMonthsInWindow,
  nextMonthNineAm,
} from '../lib/monthResult.ts';
import { currentMonthKey } from '../lib/months.ts';
import { buildMonthResultNotificationCopy } from '../lib/notificationCopy.ts';
import {
  applyPending,
  applyPendingNotifications,
  generateOpId,
  type LocalStore,
} from '../local/index.ts';
import {
  monthResultNotificationId,
  monthResultScheduleId,
  type AppNotification,
  type BudgetItem,
  type ItemRecord,
  type MonthBudget,
  type MonthKey,
} from '../models/index.ts';
import type {
  NotificationPermissionStatus,
  NotificationScheduler,
} from '../notifications/NotificationScheduler.ts';
import type {
  ItemRepository,
  MonthRepository,
  NotificationRepository,
  RecordRepository,
} from '../repositories/index.ts';
import type { SyncEngine } from '../sync/index.ts';
import { assertNonEmptyId, assertValidMonthKey } from './validation.ts';

export interface MonthDataSnapshot {
  budget: MonthBudget | null;
  items: readonly BudgetItem[];
  records: readonly ItemRecord[];
}

export interface SyncScheduleResult {
  scheduled: boolean;
  reason?: 'disabled' | 'permission_denied' | 'skipped';
  identifier?: string;
  triggerDate?: Date;
}

export interface NotificationServiceOptions {
  notificationRepo: NotificationRepository;
  monthRepo: Pick<MonthRepository, 'getBudget'>;
  itemRepo: Pick<ItemRepository, 'listActiveInMonth'>;
  recordRepo: Pick<RecordRepository, 'getForMonth'>;
  localStore: LocalStore;
  syncEngine?: Pick<SyncEngine, 'notifyEnqueued' | 'getStatus'>;
  scheduler: NotificationScheduler;
  now?: () => Date;
}

export class NotificationService {
  private readonly notificationRepo: NotificationRepository;
  private readonly monthRepo: Pick<MonthRepository, 'getBudget'>;
  private readonly itemRepo: Pick<ItemRepository, 'listActiveInMonth'>;
  private readonly recordRepo: Pick<RecordRepository, 'getForMonth'>;
  private readonly localStore: LocalStore;
  private readonly syncEngine?: Pick<SyncEngine, 'notifyEnqueued' | 'getStatus'>;
  private readonly scheduler: NotificationScheduler;
  private readonly now: () => Date;

  constructor(options: NotificationServiceOptions) {
    this.notificationRepo = options.notificationRepo;
    this.monthRepo = options.monthRepo;
    this.itemRepo = options.itemRepo;
    this.recordRepo = options.recordRepo;
    this.localStore = options.localStore;
    this.syncEngine = options.syncEngine;
    this.scheduler = options.scheduler;
    this.now = options.now ?? (() => new Date());
  }

  private isOnline(): boolean {
    return this.syncEngine ? this.syncEngine.getStatus().isOnline : true;
  }

  private getMergedNotifications(uid: string): AppNotification[] {
    const state = this.localStore.getState(uid);
    return applyPendingNotifications({
      serverNotifications: state.notifications,
      pendingOps: state.outbox,
      failedOps: state.failed,
    }).notifications;
  }

  /**
   * Resolves the latest merged data for `(uid, monthKey)`.
   * Uses `LocalStore` + pending outbox ops first; when online and the month is
   * not yet cached locally, fetches from Firestore repositories and caches it.
   */
  private async resolveMonthData(
    uid: string,
    monthKey: MonthKey,
    preloaded?: MonthDataSnapshot,
  ): Promise<MonthDataSnapshot> {
    if (preloaded) {
      return preloaded;
    }

    const state = this.localStore.getState(uid);
    let cached = state.months[monthKey];

    if ((!cached || cached.updatedAt === 0) && this.isOnline()) {
      try {
        const [budget, items, records] = await Promise.all([
          this.monthRepo.getBudget(uid, monthKey),
          this.itemRepo.listActiveInMonth(uid, monthKey),
          this.recordRepo.getForMonth(uid, monthKey),
        ]);
        await this.localStore.setMonthCache(uid, monthKey, {
          budget,
          items,
          records,
        });
        cached = this.localStore.getState(uid).months[monthKey];
      } catch {
        // Offline or transient read failure: fall back to whatever is in localStore.
      }
    }

    const currentState = this.localStore.getState(uid);
    const serverState = cached ?? {
      budget: null,
      previousMonthBudget: null,
      items: [],
      records: [],
    };
    const merged = applyPending({
      monthKey,
      serverState,
      pendingOps: currentState.outbox,
      failedOps: currentState.failed,
    });

    return {
      budget: merged.budget,
      items: merged.items,
      records: merged.records,
    };
  }

  /**
   * Evaluates `monthKey` and creates a deterministic `result-YYYY-MM` inbox entry
   * through the local-first outbox.
   *
   * - Returns `null` when the month is `skipped`.
   * - Never rewrites an existing snapshot or overwrites `readAt`.
   * - Resolves immediately after the local commit (never awaits Firestore writes).
   */
  async createMonthResult(
    uid: string,
    monthKey: MonthKey,
    preloaded?: MonthDataSnapshot,
    options?: { now?: Date; skipRemoteExistenceCheck?: boolean },
  ): Promise<AppNotification | null> {
    const validUid = assertNonEmptyId(uid, 'User ID');
    const validMonth = assertValidMonthKey(monthKey);
    const id = monthResultNotificationId(validMonth);

    // Check merged local state first (server cache + pending/failed outbox).
    const existingLocal = this.getMergedNotifications(validUid).find(
      (n) => n.id === id,
    );
    if (existingLocal) {
      return existingLocal;
    }

    // Also respect a pending delete so a deleted notification isn't recreated
    // in the same outbox cycle.
    const state = this.localStore.getState(validUid);
    const hasPendingCreate = [...state.failed, ...state.outbox].some(
      (op) => op.type === 'createNotification' && op.entityId === id,
    );
    if (hasPendingCreate) {
      return null;
    }

    // If online and we haven't hydrated the server inbox yet, check remote once
    // so we don't overwrite or duplicate a snapshot created on another device.
    if (
      !options?.skipRemoteExistenceCheck &&
      state.notificationsUpdatedAt === 0 &&
      this.isOnline()
    ) {
      try {
        const remote = await this.notificationRepo.get(validUid, id);
        if (remote) {
          return remote;
        }
      } catch {
        // Non-fatal: deterministic ID + idempotent upsert protects against duplicates.
      }
    }

    const monthData = await this.resolveMonthData(validUid, validMonth, preloaded);
    const evaluation = evaluateMonth(
      monthData.budget,
      monthData.items,
      monthData.records,
    );
    const copy = buildMonthResultNotificationCopy(validMonth, evaluation);
    if (!copy || evaluation.status === 'skipped') {
      return null;
    }

    const now = options?.now ?? this.now();
    const triggerMs = nextMonthNineAm(validMonth, now).getTime();
    const createdAtMs = Math.min(now.getTime(), triggerMs);
    const type =
      evaluation.status === 'within' ? 'budget_within' : 'budget_exceeded';

    const notification: AppNotification = {
      id,
      type,
      title: copy.title,
      body: copy.body,
      monthKey: validMonth,
      budgetAmount: evaluation.budget,
      usedAmount: evaluation.used,
      createdAt: new Date(createdAtMs),
      readAt: null,
    };

    await this.localStore.enqueueOp(validUid, {
      opId: generateOpId(),
      uid: validUid,
      type: 'createNotification',
      path: `users/${validUid}/notifications/${id}`,
      entityId: id,
      monthKey: validMonth,
      label: `Save ${validMonth} budget summary`,
      payload: {
        id,
        type,
        title: copy.title,
        body: copy.body,
        monthKey: validMonth,
        budgetAmount: evaluation.budget,
        usedAmount: evaluation.used,
        createdAtMs,
      },
      createdAt: now.getTime(),
      attempts: 0,
    });

    this.syncEngine?.notifyEnqueued(validUid);
    return notification;
  }

  async markRead(uid: string, notificationId: string): Promise<void> {
    const validUid = assertNonEmptyId(uid, 'User ID');
    const validId = assertNonEmptyId(notificationId, 'Notification ID');

    const existing = this.getMergedNotifications(validUid).find(
      (n) => n.id === validId,
    );
    if (existing && existing.readAt !== null) {
      return;
    }

    const nowMs = this.now().getTime();
    await this.localStore.enqueueOp(validUid, {
      opId: generateOpId(),
      uid: validUid,
      type: 'markNotificationRead',
      path: `users/${validUid}/notifications/${validId}`,
      entityId: validId,
      label: 'Mark notification read',
      payload: {
        notificationId: validId,
        readAtMs: nowMs,
      },
      createdAt: nowMs,
      attempts: 0,
    });

    this.syncEngine?.notifyEnqueued(validUid);
  }

  async markAllRead(uid: string): Promise<void> {
    const validUid = assertNonEmptyId(uid, 'User ID');
    const nowMs = this.now().getTime();

    await this.localStore.enqueueOp(validUid, {
      opId: generateOpId(),
      uid: validUid,
      type: 'markAllNotificationsRead',
      path: `users/${validUid}/notifications`,
      entityId: 'all',
      label: 'Mark all notifications read',
      payload: {
        readAtMs: nowMs,
      },
      createdAt: nowMs,
      attempts: 0,
    });

    this.syncEngine?.notifyEnqueued(validUid);
  }

  async remove(uid: string, notificationId: string): Promise<void> {
    const validUid = assertNonEmptyId(uid, 'User ID');
    const validId = assertNonEmptyId(notificationId, 'Notification ID');
    const nowMs = this.now().getTime();

    await this.localStore.enqueueOp(validUid, {
      opId: generateOpId(),
      uid: validUid,
      type: 'deleteNotification',
      path: `users/${validUid}/notifications/${validId}`,
      entityId: validId,
      label: 'Delete notification',
      payload: {
        notificationId: validId,
        deletedAtMs: nowMs,
      },
      createdAt: nowMs,
      attempts: 0,
    });

    this.syncEngine?.notifyEnqueued(validUid);
  }

  /**
   * Catch-up job: checks every closed month within the last 12 months whose
   * 09:00 trigger time on the 1st has passed, and creates any missing
   * `result-YYYY-MM` inbox entry.
   *
   * - Idempotent via deterministic IDs.
   * - Never fires retroactive OS notifications.
   * - `includeCurrentMonth` is used only by the `__DEV__` "Simulate month end" tool.
   */
  async finalizeClosedMonths(
    uid: string,
    options?: { now?: Date; includeCurrentMonth?: boolean },
  ): Promise<AppNotification[]> {
    const validUid = assertNonEmptyId(uid, 'User ID');
    const now = options?.now ?? this.now();

    await this.localStore.hydrate(validUid);

    // Refresh server notifications cache when online so we know which closed
    // months already have snapshots (including ones created on another device).
    if (this.isOnline()) {
      try {
        const latest = await this.notificationRepo.listLatest(validUid, 50);
        await this.localStore.setNotificationsCache(validUid, latest, now.getTime());
      } catch {
        // Offline or transient failure: proceed with local cache.
      }
    }

    const months = getClosedMonthsInWindow(now, 12);
    if (options?.includeCurrentMonth) {
      const current = currentMonthKey(now);
      if (!months.includes(current)) {
        months.push(current);
      }
    }

    const existingIds = new Set(
      this.getMergedNotifications(validUid).map((n) => n.id),
    );
    const created: AppNotification[] = [];

    for (const monthKey of months) {
      const id = monthResultNotificationId(monthKey);
      if (existingIds.has(id)) {
        continue;
      }

      const notif = await this.createMonthResult(validUid, monthKey, undefined, {
        now,
        skipRemoteExistenceCheck: true,
      });
      if (notif) {
        existingIds.add(notif.id);
        created.push(notif);
      }
    }

    return created;
  }

  /**
   * Cancels and reschedules the single local OS notification for the month
   * currently in progress (`budget-result-YYYY-MM`), firing at 09:00 device-local
   * time on the 1st of the following month.
   *
   * - Cancels when notifications are disabled in Settings or when the month is `skipped`.
   * - Never throws if system notification permission is denied.
   */
  async syncCurrentMonthSchedule(
    uid: string,
    options?: {
      enabled?: boolean;
      now?: Date;
      preloaded?: MonthDataSnapshot;
    },
  ): Promise<SyncScheduleResult> {
    const validUid = assertNonEmptyId(uid, 'User ID');
    const now = options?.now ?? this.now();
    const monthKey = currentMonthKey(now);
    const identifier = monthResultScheduleId(monthKey);

    if (options?.enabled === false) {
      await this.scheduler.cancel(identifier).catch(() => {});
      return { scheduled: false, reason: 'disabled' };
    }

    const permission = await this.scheduler.getPermissionStatus();
    if (permission !== 'granted') {
      return { scheduled: false, reason: 'permission_denied' };
    }

    await this.localStore.hydrate(validUid);
    const monthData = await this.resolveMonthData(
      validUid,
      monthKey,
      options?.preloaded,
    );
    const evaluation = evaluateMonth(
      monthData.budget,
      monthData.items,
      monthData.records,
    );
    const copy = buildMonthResultNotificationCopy(monthKey, evaluation);

    if (!copy || evaluation.status === 'skipped') {
      await this.scheduler.cancel(identifier).catch(() => {});
      return { scheduled: false, reason: 'skipped' };
    }

    const triggerDate = nextMonthNineAm(monthKey, now);

    // Cancel any existing scheduled notification for this month before rescheduling
    // with the updated precomputed numbers.
    await this.scheduler.cancel(identifier).catch(() => {});
    await this.scheduler.schedule({
      identifier,
      title: copy.title,
      body: copy.body,
      triggerDate,
      data: {
        type: 'month_result',
        notificationId: monthResultNotificationId(monthKey),
        monthKey,
        url: '/notifications',
      },
    });

    return { scheduled: true, identifier, triggerDate };
  }

  /**
   * Dev-only helper: schedules a realistic local notification in `delaySeconds`
   * (default 5s) for manual QA without waiting for the 1st of the month.
   */
  async scheduleTestNotification(
    variant: 'within' | 'exceeded',
    delaySeconds = 5,
    now: Date = this.now(),
  ): Promise<NotificationPermissionStatus> {
    let status = await this.scheduler.getPermissionStatus();
    if (status !== 'granted') {
      status = await this.scheduler.requestPermission();
    }
    if (status !== 'granted') {
      return status;
    }

    const monthKey = currentMonthKey(now);
    const evaluation =
      variant === 'within'
        ? {
            status: 'within' as const,
            budget: 250_000,
            used: 195_000,
            difference: 55_000,
          }
        : {
            status: 'exceeded' as const,
            budget: 200_000,
            used: 235_000,
            difference: 35_000,
          };

    const copy = buildMonthResultNotificationCopy(monthKey, evaluation);
    if (!copy) return status;

    await this.scheduler.schedule({
      identifier: `dev-test-${variant}-${Date.now()}`,
      title: copy.title,
      body: copy.body,
      delaySeconds,
      data: {
        type: 'month_result',
        notificationId: monthResultNotificationId(monthKey),
        monthKey,
        url: '/notifications',
      },
    });

    return status;
  }

  async cancelAllScheduled(): Promise<void> {
    await this.scheduler.cancelAll().catch(() => {});
  }
}
