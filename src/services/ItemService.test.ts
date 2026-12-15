import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AppError } from '../lib/errors.ts';
import { MAX_MINOR_AMOUNT } from '../lib/money.ts';
import type {
  BudgetCategory,
  BudgetItem,
  CreateBudgetItemData,
  MonthKey,
  UpdateBudgetItemData,
} from '../models/index.ts';
import type { ItemRepository, RecordRepository } from '../repositories/index.ts';
import { ItemService } from './ItemService.ts';

function createMocks(initialItems: BudgetItem[] = []) {
  const items = new Map<string, BudgetItem>(initialItems.map((i) => [i.id, i]));
  const calls = {
    created: [] as CreateBudgetItemData[],
    updated: [] as { itemId: string; partial: UpdateBudgetItemData }[],
    softRemoved: [] as {
      itemId: string;
      endMonth: MonthKey;
      fromMonthKey: MonthKey;
    }[],
    hardDeleted: [] as { itemId: string; currentMonthKey: MonthKey }[],
    markedPurchased: [] as {
      monthKey: MonthKey;
      itemId: string;
      actualAmount: number | null;
    }[],
    markedUnpurchased: [] as { monthKey: MonthKey; itemId: string }[],
  };

  const itemRepo: ItemRepository = {
    async create(_uid, data) {
      calls.created.push(data);
      const now = new Date();
      const created: BudgetItem = {
        id: `item-${items.size + 1}`,
        ...data,
        createdAt: now,
        updatedAt: now,
      };
      items.set(created.id, created);
      return created;
    },
    async update(_uid, itemId, partial) {
      calls.updated.push({ itemId, partial });
    },
    async get(_uid, itemId) {
      return items.get(itemId) ?? null;
    },
    async listActiveInMonth() {
      return Array.from(items.values());
    },
    subscribeActiveInMonth() {
      return () => {};
    },
    async softRemoveFromMonth(_uid, itemId, endMonth, fromMonthKey) {
      calls.softRemoved.push({ itemId, endMonth, fromMonthKey });
    },
    async deleteWithRecords(_uid, itemId, currentMonthKey) {
      calls.hardDeleted.push({ itemId, currentMonthKey });
    },
  };

  const recordRepo: RecordRepository = {
    async getForMonth() {
      return [];
    },
    subscribeForMonth() {
      return () => {};
    },
    async upsert() {},
    async markPurchased(_uid, monthKey, itemId, actualAmount) {
      calls.markedPurchased.push({ monthKey, itemId, actualAmount });
    },
    async markUnpurchased(_uid, monthKey, itemId) {
      calls.markedUnpurchased.push({ monthKey, itemId });
    },
  };

  return { itemRepo, recordRepo, calls };
}

const now = new Date('2026-12-01T00:00:00Z');

describe('ItemService', () => {
  it('adds an item with startMonth set to the viewed month and endMonth null', async () => {
    const { itemRepo, recordRepo, calls } = createMocks();
    const service = new ItemService(itemRepo, recordRepo);

    const created = await service.addItem('user-1', '2026-12', {
      name: '  Rice 5kg  ',
      category: 'food',
      budgetedAmount: 42_000,
      isEstimate: false,
      note: '  Long grain  ',
    });

    assert.equal(created.name, 'Rice 5kg');
    assert.equal(created.startMonth, '2026-12');
    assert.equal(created.endMonth, null);
    assert.equal(created.note, 'Long grain');
    assert.equal(calls.created.length, 1);
  });

  it('rejects invalid addItem inputs with AppError', async () => {
    const { itemRepo, recordRepo } = createMocks();
    const service = new ItemService(itemRepo, recordRepo);

    await assert.rejects(
      () =>
        service.addItem('user-1', '2026-12', {
          name: '   ',
          category: 'food',
          budgetedAmount: 1000,
          isEstimate: false,
        }),
      (err: unknown) => err instanceof AppError && err.code === 'VALIDATION_ERROR',
    );

    await assert.rejects(
      () =>
        service.addItem('user-1', '2026-12', {
          name: 'a'.repeat(61),
          category: 'food',
          budgetedAmount: 1000,
          isEstimate: false,
        }),
      (err: unknown) => err instanceof AppError && err.code === 'VALIDATION_ERROR',
    );

    await assert.rejects(
      () =>
        service.addItem('user-1', '2026-12', {
          name: 'Rice',
          category: 'invalid' as BudgetCategory,
          budgetedAmount: 1000,
          isEstimate: false,
        }),
      (err: unknown) => err instanceof AppError && err.code === 'VALIDATION_ERROR',
    );

    await assert.rejects(
      () =>
        service.addItem('user-1', '2026-12', {
          name: 'Rice',
          category: 'food',
          budgetedAmount: 0,
          isEstimate: false,
        }),
      (err: unknown) => err instanceof AppError && err.code === 'VALIDATION_ERROR',
    );

    await assert.rejects(
      () =>
        service.addItem('user-1', '2026-12', {
          name: 'Rice',
          category: 'food',
          budgetedAmount: MAX_MINOR_AMOUNT + 1,
          isEstimate: false,
        }),
      (err: unknown) => err instanceof AppError && err.code === 'VALIDATION_ERROR',
    );

    await assert.rejects(
      () =>
        service.addItem('user-1', '2026-99', {
          name: 'Rice',
          category: 'food',
          budgetedAmount: 1000,
          isEstimate: false,
        }),
      (err: unknown) => err instanceof AppError && err.code === 'VALIDATION_ERROR',
    );
  });

  it('soft-removes items from prior months and hard-deletes items created in the current month', async () => {
    const existingPrior: BudgetItem = {
      id: 'item-prior',
      name: 'Data bundle',
      category: 'utilities',
      budgetedAmount: 35_000,
      isEstimate: false,
      startMonth: '2026-11',
      endMonth: null,
      createdAt: now,
      updatedAt: now,
    };
    const existingCurrent: BudgetItem = {
      id: 'item-current',
      name: 'Gym pass',
      category: 'health',
      budgetedAmount: 50_000,
      isEstimate: false,
      startMonth: '2026-12',
      endMonth: null,
      createdAt: now,
      updatedAt: now,
    };

    const { itemRepo, recordRepo, calls } = createMocks([
      existingPrior,
      existingCurrent,
    ]);
    const service = new ItemService(itemRepo, recordRepo);

    await service.removeItem('user-1', 'item-prior', '2026-12');
    assert.deepEqual(calls.softRemoved, [
      { itemId: 'item-prior', endMonth: '2026-11', fromMonthKey: '2026-12' },
    ]);
    assert.equal(calls.hardDeleted.length, 0);

    await service.removeItem('user-1', 'item-current', '2026-12');
    assert.deepEqual(calls.hardDeleted, [
      { itemId: 'item-current', currentMonthKey: '2026-12' },
    ]);

    await assert.rejects(
      () => service.removeItem('user-1', 'missing-id', '2026-12'),
      (err: unknown) => err instanceof AppError && err.code === 'NOT_FOUND',
    );
  });

  it('snapshots budgetedAmount when markPurchased omits actualAmount and validates custom actualAmount', async () => {
    const existing: BudgetItem = {
      id: 'item-rice',
      name: 'Rice 5kg',
      category: 'food',
      budgetedAmount: 42_000,
      isEstimate: true,
      startMonth: '2026-11',
      endMonth: null,
      createdAt: now,
      updatedAt: now,
    };
    const { itemRepo, recordRepo, calls } = createMocks([existing]);
    const service = new ItemService(itemRepo, recordRepo);

    await service.markPurchased('user-1', 'item-rice', '2026-12');
    await service.markPurchased('user-1', 'item-rice', '2026-12', 41_500);
    await service.unmarkPurchased('user-1', 'item-rice', '2026-12');

    assert.deepEqual(calls.markedPurchased, [
      { monthKey: '2026-12', itemId: 'item-rice', actualAmount: 42_000 },
      { monthKey: '2026-12', itemId: 'item-rice', actualAmount: 41_500 },
    ]);
    assert.deepEqual(calls.markedUnpurchased, [
      { monthKey: '2026-12', itemId: 'item-rice' },
    ]);

    await assert.rejects(
      () => service.markPurchased('user-1', 'item-rice', '2026-12', -100),
      (err: unknown) => err instanceof AppError && err.code === 'VALIDATION_ERROR',
    );
  });
});
