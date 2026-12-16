import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  applyPendingNotifications,
  LocalStore,
  MemoryStorage,
} from '../local/index.ts';
import type {
  AppNotification,
  BudgetItem,
  ItemRecord,
  MonthBudget,
  MonthKey,
  UpsertNotificationInput,
} from '../models/index.ts';
import type {
  NotificationPermissionStatus,
  NotificationScheduler,
  ScheduleNotificationInput,
} from '../notifications/NotificationScheduler.ts';
import type {
  ItemRepository,
  MonthRepository,
  NotificationRepository,
  RecordRepository,
} from '../repositories/index.ts';
import { SyncEngine, type NetInfoAdapter } from '../sync/index.ts';
import { NotificationService } from './NotificationService.ts';

const UID = 'user-1';
const BASE_DATE = new Date(2026, 4, 5, 10, 0, 0, 0); // May 5, 2026 10:00 local

class FakeScheduler implements NotificationScheduler {
  permission: NotificationPermissionStatus = 'granted';
  scheduled = new Map<string, ScheduleNotificationInput>();
  scheduleCalls: ScheduleNotificationInput[] = [];
  cancelCalls: string[] = [];
  cancelAllCalls = 0;

  async configure(): Promise<void> {}

  async schedule(input: ScheduleNotificationInput): Promise<string> {
    this.scheduleCalls.push(input);
    this.scheduled.set(input.identifier, input);
    return input.identifier;
  }

  async cancel(identifier: string): Promise<void> {
    this.cancelCalls.push(identifier);
    this.scheduled.delete(identifier);
  }

  async cancelAll(): Promise<void> {
    this.cancelAllCalls += 1;
    this.scheduled.clear();
  }

  async requestPermission(): Promise<NotificationPermissionStatus> {
    return this.permission;
  }

  async getPermissionStatus(): Promise<NotificationPermissionStatus> {
    return this.permission;
  }

  addReceivedListener(): () => void {
    return () => {};
  }

  addResponseListener(): () => void {
    return () => {};
  }

  getLastResponse() {
    return null;
  }

  clearLastResponse(): void {}
}

class InMemoryNotificationRepo implements NotificationRepository {
  docs = new Map<string, AppNotification>();
  upsertCalls = 0;
  markReadCalls = 0;
  markAllReadCalls = 0;
  deleteCalls = 0;

  private key(uid: string, id: string): string {
    return `${uid}/${id}`;
  }

  async get(uid: string, id: string): Promise<AppNotification | null> {
    return this.docs.get(this.key(uid, id)) ?? null;
  }

  async listLatest(uid: string, maxCount = 50): Promise<AppNotification[]> {
    return Array.from(this.docs.entries())
      .filter(([k]) => k.startsWith(`${uid}/`))
      .map(([, v]) => v)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, maxCount);
  }

  subscribeLatest() {
    return () => {};
  }

  subscribeUnreadCount() {
    return () => {};
  }

  async upsert(
    uid: string,
    notification: UpsertNotificationInput,
  ): Promise<AppNotification> {
    this.upsertCalls += 1;
    const k = this.key(uid, notification.id);
    const existing = this.docs.get(k);
    if (existing) {
      // Never overwrite existing snapshot or readAt.
      return existing;
    }
    const created: AppNotification = { ...notification, readAt: null };
    this.docs.set(k, created);
    return created;
  }

  async markRead(uid: string, id: string, readAt: Date = new Date()): Promise<void> {
    this.markReadCalls += 1;
    const k = this.key(uid, id);
    const existing = this.docs.get(k);
    if (existing) {
      this.docs.set(k, { ...existing, readAt });
    }
  }

  async markAllRead(uid: string, readAt: Date = new Date()): Promise<void> {
    this.markAllReadCalls += 1;
    for (const [k, v] of this.docs.entries()) {
      if (k.startsWith(`${uid}/`) && v.readAt === null) {
        this.docs.set(k, { ...v, readAt });
      }
    }
  }

  async delete(uid: string, id: string): Promise<void> {
    this.deleteCalls += 1;
    this.docs.delete(this.key(uid, id));
  }
}

function makeBudget(monthKey: MonthKey, totalBudget: number): MonthBudget {
  return { monthKey, totalBudget, createdAt: BASE_DATE, updatedAt: BASE_DATE };
}

function makeItem(id: string, budgetedAmount: number): BudgetItem {
  return {
    id,
    name: `Item ${id}`,
    category: 'food',
    budgetedAmount,
    isEstimate: false,
    startMonth: '2025-01',
    endMonth: null,
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
  };
}

function makeRecord(
  itemId: string,
  monthKey: MonthKey,
  purchased: boolean,
  actualAmount: number | null = null,
): ItemRecord {
  return {
    itemId,
    monthKey,
    purchased,
    actualAmount,
    purchasedAt: purchased ? BASE_DATE : null,
    updatedAt: BASE_DATE,
  };
}

function createHarness(options?: {
  online?: boolean;
  now?: Date;
  budgets?: Record<MonthKey, MonthBudget>;
  itemsByMonth?: Record<MonthKey, BudgetItem[]>;
  recordsByMonth?: Record<MonthKey, ItemRecord[]>;
}) {
  const storage = new MemoryStorage();
  const localStore = new LocalStore(storage);
  const notificationRepo = new InMemoryNotificationRepo();
  const scheduler = new FakeScheduler();
  let isOnline = options?.online ?? true;
  let netListener: ((s: { isConnected: boolean; isInternetReachable: boolean }) => void) | null =
    null;

  const netInfo: NetInfoAdapter = {
    addEventListener(cb) {
      netListener = cb;
      return () => {
        netListener = null;
      };
    },
    async fetch() {
      return { isConnected: isOnline, isInternetReachable: isOnline };
    },
  };

  const budgets = options?.budgets ?? {};
  const itemsByMonth = options?.itemsByMonth ?? {};
  const recordsByMonth = options?.recordsByMonth ?? {};

  const monthRepo: Pick<MonthRepository, 'getBudget' | 'setBudget'> = {
    async getBudget(_uid, monthKey) {
      return budgets[monthKey] ?? null;
    },
    async setBudget(_uid, monthKey, totalBudget) {
      const b = makeBudget(monthKey, totalBudget);
      budgets[monthKey] = b;
      return b;
    },
  };

  const itemRepo: Pick<
    ItemRepository,
    'listActiveInMonth' | 'create' | 'update' | 'softRemoveFromMonth' | 'deleteWithRecords'
  > = {
    async listActiveInMonth(_uid, monthKey) {
      return itemsByMonth[monthKey] ?? [];
    },
    async create() {
      throw new Error('unused');
    },
    async update() {},
    async softRemoveFromMonth() {},
    async deleteWithRecords() {},
  };

  const recordRepo: Pick<
    RecordRepository,
    'getForMonth' | 'markPurchased' | 'markUnpurchased'
  > = {
    async getForMonth(_uid, monthKey) {
      return recordsByMonth[monthKey] ?? [];
    },
    async markPurchased() {
      throw new Error('unused');
    },
    async markUnpurchased() {
      throw new Error('unused');
    },
  };

  const syncEngine = new SyncEngine({
    localStore,
    repositories: {
      item: itemRepo,
      month: monthRepo,
      record: recordRepo,
      notification: notificationRepo,
    },
    netInfo,
  });
  syncEngine.start();
  syncEngine.setActiveUser(UID);

  const nowDate = options?.now ?? BASE_DATE;
  const service = new NotificationService({
    notificationRepo,
    monthRepo,
    itemRepo,
    recordRepo,
    localStore,
    syncEngine,
    scheduler,
    now: () => nowDate,
  });

  return {
    localStore,
    notificationRepo,
    scheduler,
    syncEngine,
    service,
    setOnline(next: boolean) {
      isOnline = next;
      netListener?.({ isConnected: next, isInternetReachable: next });
    },
  };
}

describe('NotificationService catch-up & idempotency', () => {
  it('creates entries for multiple missed months, skips skipped months, and is idempotent when run twice', async () => {
    const items = [makeItem('groceries', 50_000)];
    const { service, notificationRepo, scheduler, syncEngine } = createHarness({
      now: new Date(2026, 4, 5, 10, 0, 0, 0), // May 5, 2026
      budgets: {
        '2026-02': makeBudget('2026-02', 100_000), // within
        '2026-03': makeBudget('2026-03', 80_000), // skipped (no purchases)
        '2026-04': makeBudget('2026-04', 60_000), // exceeded
      },
      itemsByMonth: {
        '2026-02': items,
        '2026-03': items,
        '2026-04': items,
      },
      recordsByMonth: {
        '2026-02': [makeRecord('groceries', '2026-02', true, 75_000)],
        '2026-03': [], // no purchased items -> skipped
        '2026-04': [makeRecord('groceries', '2026-04', true, 70_000)],
      },
    });

    const firstPass = await service.finalizeClosedMonths(UID);
    assert.equal(firstPass.length, 2);
    assert.deepEqual(
      firstPass.map((n) => ({ id: n.id, type: n.type })),
      [
        { id: 'result-2026-02', type: 'budget_within' },
        { id: 'result-2026-04', type: 'budget_exceeded' },
      ],
    );
    // Catch-up must never fire retroactive OS notifications.
    assert.equal(scheduler.scheduleCalls.length, 0);

    await syncEngine.flush();
    assert.equal(notificationRepo.docs.size, 2);

    // Running catch-up a second time creates zero new entries.
    const secondPass = await service.finalizeClosedMonths(UID);
    assert.equal(secondPass.length, 0);
    assert.equal(notificationRepo.docs.size, 2);
    syncEngine.stop();
  });

  it('keeps existing snapshots immutable and never overwrites readAt', async () => {
    const items = [makeItem('rent', 100_000)];
    const { service, notificationRepo, localStore, syncEngine } = createHarness({
      budgets: { '2026-04': makeBudget('2026-04', 120_000) },
      itemsByMonth: { '2026-04': items },
      recordsByMonth: {
        '2026-04': [makeRecord('rent', '2026-04', true, 90_000)],
      },
    });

    await service.finalizeClosedMonths(UID);
    await syncEngine.flush();

    await service.markRead(UID, 'result-2026-04');
    await syncEngine.flush();

    const readSnap = await notificationRepo.get(UID, 'result-2026-04');
    assert.ok(readSnap?.readAt);

    // Simulate cache refresh from server and later edit to April spending.
    await localStore.setNotificationsCache(UID, [readSnap!]);
    const recreated = await service.createMonthResult(UID, '2026-04', {
      budget: makeBudget('2026-04', 120_000),
      items,
      records: [makeRecord('rent', '2026-04', true, 150_000)],
    });

    assert.equal(recreated?.type, 'budget_within');
    assert.equal(recreated?.usedAmount, 90_000);
    assert.ok(recreated?.readAt);
    syncEngine.stop();
  });
});

describe('NotificationService scheduling', () => {
  it('cancels and reschedules with updated precomputed content when current month data changes', async () => {
    const items = [makeItem('food', 50_000)];
    const { service, scheduler, localStore, syncEngine } = createHarness({
      now: new Date(2026, 4, 15, 12, 0, 0, 0), // May 15, 2026
    });

    await localStore.setMonthCache(UID, '2026-05', {
      budget: makeBudget('2026-05', 100_000),
      items,
      records: [makeRecord('food', '2026-05', true, 40_000)],
    });

    const first = await service.syncCurrentMonthSchedule(UID, { enabled: true });
    assert.equal(first.scheduled, true);
    assert.equal(first.identifier, 'budget-result-2026-05');
    assert.equal(first.triggerDate?.getFullYear(), 2026);
    assert.equal(first.triggerDate?.getMonth(), 5); // June (0-indexed)
    assert.equal(first.triggerDate?.getDate(), 1);
    assert.equal(first.triggerDate?.getHours(), 9);
    assert.equal(
      scheduler.scheduled.get('budget-result-2026-05')?.title,
      'You stayed within budget! 🎉',
    );

    // Spending increases above budget -> cancels and reschedules with exceeded copy.
    await localStore.setMonthCache(UID, '2026-05', {
      budget: makeBudget('2026-05', 100_000),
      items,
      records: [makeRecord('food', '2026-05', true, 120_000)],
    });

    const second = await service.syncCurrentMonthSchedule(UID, { enabled: true });
    assert.equal(second.scheduled, true);
    assert.equal(scheduler.cancelCalls.length, 2);
    assert.equal(scheduler.scheduleCalls.length, 2);
    assert.equal(
      scheduler.scheduled.get('budget-result-2026-05')?.title,
      'Over budget this time',
    );

    // Turning setting off cancels scheduled notification.
    const disabled = await service.syncCurrentMonthSchedule(UID, { enabled: false });
    assert.equal(disabled.scheduled, false);
    assert.equal(disabled.reason, 'disabled');
    assert.equal(scheduler.scheduled.size, 0);

    // Skipped month (no purchases) cancels any scheduled notification.
    await localStore.setMonthCache(UID, '2026-05', {
      budget: makeBudget('2026-05', 100_000),
      items,
      records: [],
    });
    const skipped = await service.syncCurrentMonthSchedule(UID, { enabled: true });
    assert.equal(skipped.scheduled, false);
    assert.equal(skipped.reason, 'skipped');
    syncEngine.stop();
  });
});

describe('NotificationService outbox & offline replay', () => {
  it('enqueues offline ops, reflects them in merged view immediately, and replays without duplicates on reconnect', async () => {
    const items = [makeItem('food', 50_000)];
    const { service, localStore, notificationRepo, syncEngine, setOnline } =
      createHarness({
        online: false,
      });

    await localStore.hydrate(UID);
    await localStore.setMonthCache(UID, '2026-04', {
      budget: makeBudget('2026-04', 100_000),
      items,
      records: [makeRecord('food', '2026-04', true, 65_000)],
    });

    // Create while offline.
    const created = await service.createMonthResult(UID, '2026-04');
    assert.ok(created);
    assert.equal(notificationRepo.docs.size, 0);

    // Merged view shows the unread notification immediately while offline.
    let state = localStore.getState(UID);
    let merged = applyPendingNotifications({
      serverNotifications: state.notifications,
      pendingOps: state.outbox,
      failedOps: state.failed,
    });
    assert.equal(merged.notifications.length, 1);
    assert.equal(merged.unreadCount, 1);

    // Mark read while offline.
    await service.markRead(UID, 'result-2026-04');
    state = localStore.getState(UID);
    merged = applyPendingNotifications({
      serverNotifications: state.notifications,
      pendingOps: state.outbox,
      failedOps: state.failed,
    });
    assert.equal(merged.unreadCount, 0);

    // Reconnect and flush; verify server state has 1 doc marked read and zero duplicates.
    setOnline(true);
    await syncEngine.flush();
    assert.equal(notificationRepo.docs.size, 1);
    const serverDoc = await notificationRepo.get(UID, 'result-2026-04');
    assert.ok(serverDoc?.readAt);

    // Simulate idempotent replay of the create op -> still 1 doc, readAt preserved.
    await notificationRepo.upsert(UID, {
      id: 'result-2026-04',
      type: 'budget_within',
      title: created.title,
      body: created.body,
      monthKey: '2026-04',
      budgetAmount: 100_000,
      usedAmount: 65_000,
      createdAt: created.createdAt,
    });
    assert.equal(notificationRepo.docs.size, 1);
    assert.ok((await notificationRepo.get(UID, 'result-2026-04'))?.readAt);

    // Delete via outbox.
    await service.remove(UID, 'result-2026-04');
    await syncEngine.flush();
    assert.equal(notificationRepo.docs.size, 0);
    syncEngine.stop();
  });
});
