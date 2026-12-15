import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { BudgetItem, ItemRecord, MonthBudget } from '../models/index.ts';
import { applyPending, type MonthServerState } from './applyPending.ts';
import type { OutboxOp } from './types.ts';

function emptyServerState(): MonthServerState {
  return {
    budget: null,
    previousMonthBudget: null,
    items: [],
    records: [],
  };
}

function makeAddOp(overrides: Partial<{
  opId: string;
  itemId: string;
  name: string;
  budgetedAmount: number;
  startMonth: string;
  createdAtMs: number;
  updatedAtMs: number;
}> = {}): OutboxOp {
  const itemId = overrides.itemId ?? 'item-1';
  const createdAtMs = overrides.createdAtMs ?? 1_000;
  const updatedAtMs = overrides.updatedAtMs ?? createdAtMs;
  return {
    opId: overrides.opId ?? 'op-add-1',
    uid: 'u1',
    type: 'addItem',
    path: `users/u1/items/${itemId}`,
    entityId: itemId,
    monthKey: overrides.startMonth ?? '2026-12',
    payload: {
      itemId,
      name: overrides.name ?? 'Rice 5kg',
      category: 'food',
      budgetedAmount: overrides.budgetedAmount ?? 40_000,
      isEstimate: false,
      startMonth: overrides.startMonth ?? '2026-12',
      endMonth: null,
      createdAtMs,
      updatedAtMs,
    },
    createdAt: createdAtMs,
    attempts: 0,
  };
}

describe('applyPending reducer', () => {
  it('applies add -> edit -> tick -> untick in FIFO order', () => {
    const ops: OutboxOp[] = [
      makeAddOp({ opId: 'op-1', itemId: 'i1', name: 'Rice', budgetedAmount: 40_000, createdAtMs: 1000 }),
      {
        opId: 'op-2',
        uid: 'u1',
        type: 'updateItem',
        path: 'users/u1/items/i1',
        entityId: 'i1',
        payload: {
          itemId: 'i1',
          updates: { name: 'Rice 5kg', budgetedAmount: 45_000, note: 'Long grain' },
          updatedAtMs: 2000,
        },
        createdAt: 2000,
        attempts: 0,
      },
      {
        opId: 'op-3',
        uid: 'u1',
        type: 'setPurchased',
        path: 'users/u1/months/2026-12/records/i1',
        entityId: 'i1',
        monthKey: '2026-12',
        payload: {
          itemId: 'i1',
          monthKey: '2026-12',
          purchased: true,
          actualAmount: 44_000,
          purchasedAtMs: 3000,
          updatedAtMs: 3000,
        },
        createdAt: 3000,
        attempts: 0,
      },
    ];

    const ticked = applyPending({
      monthKey: '2026-12',
      serverState: emptyServerState(),
      pendingOps: ops,
    });

    assert.equal(ticked.items.length, 1);
    assert.equal(ticked.items[0].name, 'Rice 5kg');
    assert.equal(ticked.items[0].budgetedAmount, 45_000);
    assert.equal(ticked.items[0].note, 'Long grain');
    assert.equal(ticked.records.length, 1);
    assert.equal(ticked.records[0].purchased, true);
    assert.equal(ticked.records[0].actualAmount, 44_000);
    assert.equal(ticked.itemSyncStatus.i1, 'pending');

    // Now append an untick op
    const unticked = applyPending({
      monthKey: '2026-12',
      serverState: emptyServerState(),
      pendingOps: [
        ...ops,
        {
          opId: 'op-4',
          uid: 'u1',
          type: 'setPurchased',
          path: 'users/u1/months/2026-12/records/i1',
          entityId: 'i1',
          monthKey: '2026-12',
          payload: {
            itemId: 'i1',
            monthKey: '2026-12',
            purchased: false,
            actualAmount: null,
            purchasedAtMs: null,
            updatedAtMs: 4000,
          },
          createdAt: 4000,
          attempts: 0,
        },
      ],
    });

    assert.equal(unticked.records.length, 1);
    assert.equal(unticked.records[0].purchased, false);
    assert.equal(unticked.records[0].actualAmount, null);
  });

  it('enforces delete-wins-over-edit conflict policy for hard and soft deletes', () => {
    const serverItem: BudgetItem = {
      id: 'i1',
      name: 'Gym',
      category: 'health',
      budgetedAmount: 50_000,
      isEstimate: false,
      startMonth: '2026-11',
      endMonth: null,
      createdAt: new Date(500),
      updatedAt: new Date(500),
    };
    const serverRecord: ItemRecord = {
      itemId: 'i1',
      monthKey: '2026-12',
      purchased: true,
      actualAmount: 50_000,
      purchasedAt: new Date(600),
      updatedAt: new Date(600),
    };

    const deleteThenEdit: OutboxOp[] = [
      {
        opId: 'op-del',
        uid: 'u1',
        type: 'removeItem',
        path: 'users/u1/items/i1',
        entityId: 'i1',
        monthKey: '2026-12',
        payload: {
          itemId: 'i1',
          currentMonthKey: '2026-12',
          mode: 'hard',
          updatedAtMs: 2000,
        },
        createdAt: 2000,
        attempts: 0,
      },
      {
        opId: 'op-edit',
        uid: 'u1',
        type: 'updateItem',
        path: 'users/u1/items/i1',
        entityId: 'i1',
        payload: {
          itemId: 'i1',
          updates: { name: 'Gym Premium' },
          updatedAtMs: 2500,
        },
        createdAt: 2500,
        attempts: 0,
      },
    ];

    const res = applyPending({
      monthKey: '2026-12',
      serverState: {
        budget: null,
        previousMonthBudget: null,
        items: [serverItem],
        records: [serverRecord],
      },
      pendingOps: deleteThenEdit,
    });

    assert.equal(res.items.length, 0);
    assert.equal(res.records.length, 0);

    // Soft-remove from 2026-12 preserves 2026-11 and hides from 2026-12
    const softRemoveOp: OutboxOp = {
      opId: 'op-soft',
      uid: 'u1',
      type: 'removeItem',
      path: 'users/u1/items/i1',
      entityId: 'i1',
      monthKey: '2026-12',
      payload: {
        itemId: 'i1',
        currentMonthKey: '2026-12',
        mode: 'soft',
        endMonth: '2026-11',
        updatedAtMs: 3000,
      },
      createdAt: 3000,
      attempts: 0,
    };

    const decView = applyPending({
      monthKey: '2026-12',
      serverState: {
        budget: null,
        previousMonthBudget: null,
        items: [serverItem],
        records: [serverRecord],
      },
      pendingOps: [softRemoveOp],
    });
    assert.equal(decView.items.length, 0);
    assert.equal(decView.records.length, 0);

    const novView = applyPending({
      monthKey: '2026-11',
      serverState: {
        budget: null,
        previousMonthBudget: null,
        items: [serverItem],
        records: [],
      },
      pendingOps: [softRemoveOp],
    });
    assert.equal(novView.items.length, 1);
    assert.equal(novView.items[0].endMonth, '2026-11');
  });

  it('is idempotent: replaying the same op twice yields identical state with no duplicates', () => {
    const addOp = makeAddOp({ opId: 'op-add', itemId: 'same-id', name: 'Milk', createdAtMs: 1000 });
    const budgetOp: OutboxOp = {
      opId: 'op-budget',
      uid: 'u1',
      type: 'setMonthBudget',
      path: 'users/u1/months/2026-12',
      entityId: '2026-12',
      monthKey: '2026-12',
      payload: {
        monthKey: '2026-12',
        totalBudget: 300_000,
        createdAtMs: 1000,
        updatedAtMs: 1000,
      },
      createdAt: 1000,
      attempts: 0,
    };

    const once = applyPending({
      monthKey: '2026-12',
      serverState: emptyServerState(),
      pendingOps: [addOp, budgetOp],
    });
    const twice = applyPending({
      monthKey: '2026-12',
      serverState: emptyServerState(),
      pendingOps: [addOp, addOp, budgetOp, budgetOp],
    });

    assert.equal(once.items.length, 1);
    assert.equal(twice.items.length, 1);
    assert.deepEqual(twice.items, once.items);
    assert.deepEqual(twice.budget, once.budget);

    // Also reconciles cleanly when server snapshot already contains the same item ID
    const reconciled = applyPending({
      monthKey: '2026-12',
      serverState: {
        budget: once.budget,
        previousMonthBudget: null,
        items: once.items,
        records: [],
      },
      pendingOps: [addOp],
    });
    assert.equal(reconciled.items.length, 1);
    assert.equal(reconciled.items[0].id, 'same-id');
  });

  it('marks failed ops with failed status over pending and updates month budget', () => {
    const pendingAdd = makeAddOp({ opId: 'op-p', itemId: 'i1', createdAtMs: 1000 });
    const failedEdit: OutboxOp = {
      opId: 'op-f',
      uid: 'u1',
      type: 'updateItem',
      path: 'users/u1/items/i1',
      entityId: 'i1',
      payload: {
        itemId: 'i1',
        updates: { budgetedAmount: 99_000 },
        updatedAtMs: 2000,
      },
      createdAt: 2000,
      attempts: 1,
      lastError: 'Permission denied',
    };
    const prevBudget: MonthBudget = {
      monthKey: '2026-11',
      totalBudget: 250_000,
      createdAt: new Date(100),
      updatedAt: new Date(100),
    };

    const res = applyPending({
      monthKey: '2026-12',
      serverState: {
        budget: null,
        previousMonthBudget: prevBudget,
        items: [],
        records: [],
      },
      pendingOps: [pendingAdd],
      failedOps: [failedEdit],
    });

    assert.equal(res.itemSyncStatus.i1, 'failed');
    assert.equal(res.budgetSyncStatus, 'synced');
  });

  it('applies pending edits and ticks even when server updatedAt is ahead of device clock', () => {
    const serverFutureTime = new Date(10_000_000);
    const serverItem: BudgetItem = {
      id: 'i1',
      name: 'Old Name',
      category: 'food',
      budgetedAmount: 10_000,
      isEstimate: false,
      startMonth: '2026-12',
      endMonth: null,
      createdAt: serverFutureTime,
      updatedAt: serverFutureTime,
    };

    const editOp: OutboxOp = {
      opId: 'op-edit',
      uid: 'u1',
      type: 'updateItem',
      path: 'users/u1/items/i1',
      entityId: 'i1',
      payload: {
        itemId: 'i1',
        updates: { name: 'New Name', budgetedAmount: 12_500 },
        updatedAtMs: 5_000_000,
      },
      createdAt: 5_000_000,
      attempts: 0,
    };

    const res = applyPending({
      monthKey: '2026-12',
      serverState: {
        budget: null,
        previousMonthBudget: null,
        items: [serverItem],
        records: [],
      },
      pendingOps: [editOp],
    });

    assert.equal(res.items.length, 1);
    assert.equal(res.items[0].name, 'New Name');
    assert.equal(res.items[0].budgetedAmount, 12_500);
  });
});
