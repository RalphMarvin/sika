import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AppError } from '../lib/errors.ts';
import { LocalStore, MemoryStorage, type OutboxOp } from '../local/index.ts';
import type { BudgetItem, CreateBudgetItemData } from '../models/index.ts';
import { BudgetService } from '../services/BudgetService.ts';
import { ItemService } from '../services/ItemService.ts';
import {
  classifySyncError,
  computeBackoffMs,
  SyncEngine,
  type AppStateAdapter,
  type NetInfoAdapter,
  type NetInfoStateLike,
  type SyncRepositories,
} from './SyncEngine.ts';

function createMockNetInfo(initialOnline = true) {
  let current: NetInfoStateLike = {
    isConnected: initialOnline,
    isInternetReachable: initialOnline,
  };
  const listeners = new Set<(state: NetInfoStateLike) => void>();

  const adapter: NetInfoAdapter = {
    addEventListener(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async fetch() {
      return current;
    },
  };

  return {
    adapter,
    setOnline(online: boolean) {
      current = { isConnected: online, isInternetReachable: online };
      for (const listener of listeners) {
        listener(current);
      }
    },
  };
}

function createMockAppState() {
  const listeners = new Set<(state: string) => void>();
  const adapter: AppStateAdapter = {
    addEventListener(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  return {
    adapter,
    emit(state: string) {
      for (const listener of listeners) {
        listener(state);
      }
    },
  };
}

function createFakeServer() {
  const items = new Map<string, BudgetItem>();
  const budgets = new Map<string, number>();
  const records = new Map<string, { purchased: boolean; actualAmount: number | null }>();
  const callLog: string[] = [];

  const failNext = new Map<string, unknown>();

  const repositories: SyncRepositories = {
    item: {
      async create(uid: string, data: CreateBudgetItemData) {
        const key = `${uid}:${data.id}`;
        callLog.push(`create:${key}`);
        if (failNext.has(key)) {
          const err = failNext.get(key);
          failNext.delete(key);
          throw err;
        }
        const item: BudgetItem = {
          id: data.id ?? 'gen',
          name: data.name,
          category: data.category,
          budgetedAmount: data.budgetedAmount,
          isEstimate: data.isEstimate,
          ...(data.note !== undefined ? { note: data.note } : {}),
          startMonth: data.startMonth,
          endMonth: data.endMonth,
          createdAt: data.createdAt ?? new Date(),
          updatedAt: data.updatedAt ?? new Date(),
        };
        // Idempotent upsert by deterministic ID
        items.set(key, item);
        return item;
      },
      async update(uid, itemId, partial) {
        const key = `${uid}:${itemId}`;
        callLog.push(`update:${key}`);
        if (failNext.has(key)) {
          const err = failNext.get(key);
          failNext.delete(key);
          throw err;
        }
        const prev = items.get(key);
        if (prev) {
          items.set(key, {
            ...prev,
            ...(partial.name !== undefined ? { name: partial.name } : {}),
            ...(partial.budgetedAmount !== undefined
              ? { budgetedAmount: partial.budgetedAmount }
              : {}),
          });
        }
      },
      async softRemoveFromMonth(uid, itemId, endMonth) {
        const key = `${uid}:${itemId}`;
        callLog.push(`softRemove:${key}`);
        const prev = items.get(key);
        if (prev) {
          items.set(key, { ...prev, endMonth });
        }
      },
      async deleteWithRecords(uid, itemId) {
        const key = `${uid}:${itemId}`;
        callLog.push(`delete:${key}`);
        items.delete(key);
      },
    },
    month: {
      async setBudget(uid, monthKey, totalBudget) {
        const key = `${uid}:${monthKey}`;
        callLog.push(`setBudget:${key}`);
        if (failNext.has(key)) {
          const err = failNext.get(key);
          failNext.delete(key);
          throw err;
        }
        budgets.set(key, totalBudget);
        const now = new Date();
        return { monthKey, totalBudget, createdAt: now, updatedAt: now };
      },
    },
    record: {
      async markPurchased(uid, monthKey, itemId, actualAmount) {
        const key = `${uid}:${monthKey}:${itemId}`;
        callLog.push(`markPurchased:${key}`);
        records.set(key, { purchased: true, actualAmount });
      },
      async markUnpurchased(uid, monthKey, itemId) {
        const key = `${uid}:${monthKey}:${itemId}`;
        callLog.push(`markUnpurchased:${key}`);
        records.set(key, { purchased: false, actualAmount: null });
      },
    },
  };

  return { items, budgets, records, callLog, failNext, repositories };
}

function makeAddOp(uid: string, opId: string, itemId: string, name: string): OutboxOp {
  const ts = 1_700_000_000_000;
  return {
    opId,
    uid,
    type: 'addItem',
    path: `users/${uid}/items/${itemId}`,
    entityId: itemId,
    monthKey: '2026-12',
    payload: {
      itemId,
      name,
      category: 'food',
      budgetedAmount: 25_000,
      isEstimate: false,
      startMonth: '2026-12',
      endMonth: null,
      createdAtMs: ts,
      updatedAtMs: ts,
    },
    createdAt: ts,
    attempts: 0,
  };
}

describe('SyncEngine error classification & backoff', () => {
  it('classifies permanent, transient, and unauthenticated errors accurately', () => {
    assert.equal(classifySyncError({ code: 'permission-denied' }), 'permanent');
    assert.equal(classifySyncError({ code: 'invalid-argument' }), 'permanent');
    assert.equal(
      classifySyncError(new AppError('PERMISSION_DENIED', 'Denied')),
      'permanent',
    );
    assert.equal(
      classifySyncError(new AppError('VALIDATION_ERROR', 'Bad input')),
      'permanent',
    );
    assert.equal(classifySyncError({ code: 'unavailable' }), 'transient');
    assert.equal(classifySyncError({ code: 'deadline-exceeded' }), 'transient');
    assert.equal(
      classifySyncError(new AppError('NETWORK_ERROR', 'Offline')),
      'transient',
    );
    assert.equal(classifySyncError({ code: 'unauthenticated' }), 'unauthenticated');
  });

  it('computes bounded exponential backoff with deterministic jitter', () => {
    assert.equal(computeBackoffMs(1, 1000, 60_000, () => 0), 1000);
    assert.equal(computeBackoffMs(2, 1000, 60_000, () => 0), 2000);
    assert.equal(computeBackoffMs(3, 1000, 60_000, () => 0), 4000);
    assert.equal(computeBackoffMs(1, 1000, 60_000, () => 1), 1500);
    // Caps at maxMs
    assert.equal(computeBackoffMs(20, 1000, 60_000, () => 1), 60_000);
  });
});

describe('SyncEngine FIFO, retries, permanent errors & per-uid isolation', () => {
  it('moves permanent errors to failed list without blocking subsequent ops', async () => {
    const storage = new MemoryStorage();
    const localStore = new LocalStore(storage);
    const server = createFakeServer();
    const netInfo = createMockNetInfo(true);

    server.failNext.set('alice:bad-item', { code: 'permission-denied' });

    await localStore.enqueueOp('alice', makeAddOp('alice', 'op-1', 'bad-item', 'Denied'));
    await localStore.enqueueOp('alice', makeAddOp('alice', 'op-2', 'good-item', 'Allowed'));

    const engine = new SyncEngine({
      localStore,
      repositories: server.repositories,
      netInfo: netInfo.adapter,
    });
    engine.start();
    engine.setActiveUser('alice');
    await engine.flush();

    const state = localStore.getState('alice');
    assert.equal(state.outbox.length, 0);
    assert.equal(state.failed.length, 1);
    assert.equal(state.failed[0].opId, 'op-1');
    assert.equal(server.items.has('alice:good-item'), true);

    // Retry failed op now that permission error is cleared
    await engine.retryFailedOp('alice', 'op-1');
    await engine.flush();
    assert.equal(localStore.getState('alice').failed.length, 0);
    assert.equal(server.items.has('alice:bad-item'), true);

    engine.stop();
  });

  it('retries transient failures with scheduled backoff and succeeds on next flush', async () => {
    const storage = new MemoryStorage();
    const localStore = new LocalStore(storage);
    const server = createFakeServer();
    const netInfo = createMockNetInfo(true);
    const scheduled: { fn: () => void; ms: number }[] = [];

    server.failNext.set('alice:item-1', { code: 'unavailable' });
    await localStore.enqueueOp('alice', makeAddOp('alice', 'op-1', 'item-1', 'Rice'));

    const engine = new SyncEngine({
      localStore,
      repositories: server.repositories,
      netInfo: netInfo.adapter,
      baseBackoffMs: 1000,
      random: () => 0,
      scheduleTimer: (fn, ms) => {
        scheduled.push({ fn, ms });
        return scheduled.length as unknown as ReturnType<typeof setTimeout>;
      },
      clearTimer: () => {},
    });
    engine.start();
    engine.setActiveUser('alice');
    await engine.flush();

    // Still in outbox with attempts === 1 and a retry timer scheduled at 1000ms
    assert.equal(localStore.getState('alice').outbox.length, 1);
    assert.equal(localStore.getState('alice').outbox[0].attempts, 1);
    assert.equal(scheduled.length, 1);
    assert.equal(scheduled[0].ms, 1000);

    // Fire the scheduled retry timer
    scheduled[0].fn();
    await engine.flush();

    assert.equal(localStore.getState('alice').outbox.length, 0);
    assert.equal(server.items.has('alice:item-1'), true);
    engine.stop();
  });

  it('enforces per-uid isolation across sign-out and sign-in, and syncs on reconnect', async () => {
    const storage = new MemoryStorage();
    const localStore = new LocalStore(storage);
    const server = createFakeServer();
    const netInfo = createMockNetInfo(false);
    const appState = createMockAppState();

    const engine = new SyncEngine({
      localStore,
      repositories: server.repositories,
      netInfo: netInfo.adapter,
      appState: appState.adapter,
      justSyncedDurationMs: 5000,
      scheduleTimer: () => 1 as unknown as ReturnType<typeof setTimeout>,
      clearTimer: () => {},
    });
    engine.start();

    // Alice queues an op while offline
    engine.setActiveUser('alice');
    await localStore.hydrate('alice');
    await localStore.enqueueOp('alice', makeAddOp('alice', 'op-a1', 'a1', 'Alice Rice'));
    engine.notifyEnqueued('alice');
    await engine.flush();
    assert.equal(server.items.size, 0);

    // Alice signs out (outbox stays on device), Bob signs in while online
    engine.setActiveUser(null);
    localStore.unloadUserInMemory('alice');
    netInfo.setOnline(true);
    engine.setActiveUser('bob');
    await engine.flush();

    // Alice's op was NEVER flushed under Bob!
    assert.equal(server.items.has('alice:a1'), false);
    assert.equal(server.items.has('bob:a1'), false);

    // Bob signs out, Alice signs back in -> Alice's persisted outbox flushes automatically!
    engine.setActiveUser(null);
    engine.setActiveUser('alice');
    await localStore.hydrate('alice');
    await engine.flush();

    assert.equal(server.items.has('alice:a1'), true);
    assert.equal(localStore.getState('alice').outbox.length, 0);
    engine.stop();
  });

  it('supports idempotent replay and instant local-first ItemService + BudgetService writes', async () => {
    const storage = new MemoryStorage();
    const localStore = new LocalStore(storage);
    const server = createFakeServer();
    const netInfo = createMockNetInfo(false);

    const engine = new SyncEngine({
      localStore,
      repositories: server.repositories,
      netInfo: netInfo.adapter,
      scheduleTimer: () => 1 as unknown as ReturnType<typeof setTimeout>,
      clearTimer: () => {},
    });
    engine.start();
    engine.setActiveUser('alice');
    await localStore.hydrate('alice');

    const itemService = new ItemService(
      server.repositories.item as never,
      server.repositories.record as never,
      localStore,
      engine,
    );
    const budgetService = new BudgetService(
      server.repositories.month as never,
      localStore,
      engine,
    );

    // Offline writes resolve immediately with client-generated IDs
    const budget = await budgetService.createOrUpdateMonthBudget('alice', '2026-12', 400_000);
    const item = await itemService.addItem('alice', '2026-12', {
      name: 'Cooking Oil',
      category: 'food',
      budgetedAmount: 35_000,
      isEstimate: false,
    });
    await itemService.markPurchased('alice', item.id, '2026-12', 36_000);

    assert.equal(budget.totalBudget, 400_000);
    assert.ok(item.id.length >= 10);
    assert.equal(localStore.getState('alice').outbox.length, 3);
    assert.equal(server.items.size, 0);

    // Duplicate the addItem op to simulate crash-after-write idempotent replay
    const addOp = localStore.getState('alice').outbox[1];
    await localStore.enqueueOp('alice', { ...addOp, opId: `${addOp.opId}_replay` });

    // Reconnect -> drains all ops cleanly with zero duplicates on server
    netInfo.setOnline(true);
    await engine.flush();

    assert.equal(localStore.getState('alice').outbox.length, 0);
    assert.equal(server.items.size, 1);
    assert.equal(server.items.get(`alice:${item.id}`)?.name, 'Cooking Oil');
    assert.equal(server.budgets.get('alice:2026-12'), 400_000);
    assert.equal(server.records.get(`alice:2026-12:${item.id}`)?.purchased, true);
    assert.equal(engine.getStatus().justSyncedAfterOffline, true);

    engine.stop();
  });
});
