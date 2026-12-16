import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AppError } from '../lib/errors.ts';
import { MAX_MINOR_AMOUNT } from '../lib/money.ts';
import { LocalStore, MemoryStorage } from '../local/index.ts';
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
    async listAll() {
      return Array.from(items.values());
    },
    subscribeAll() {
      return () => {};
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

  it('rejects duplicate names regardless of case, whitespace, or item month', async () => {
    const oldItem: BudgetItem = {
      id: 'old-rice',
      name: 'Rice',
      category: 'food',
      budgetedAmount: 1000,
      isEstimate: false,
      startMonth: '2025-01',
      endMonth: '2025-02',
      createdAt: now,
      updatedAt: now,
    };
    const { itemRepo, recordRepo, calls } = createMocks([oldItem]);
    const service = new ItemService(itemRepo, recordRepo);
    await assert.rejects(
      () => service.addItem('user-1', '2026-12', {
        name: '  rICE  ',
        category: 'food',
        budgetedAmount: 1000,
        isEstimate: false,
      }),
      (err: unknown) =>
        err instanceof AppError &&
        err.code === 'CONFLICT' &&
        err.userMessage.includes('notes'),
    );
    assert.equal(calls.created.length, 0);
  });

  it('prevents renaming to another item name without blocking unchanged names', async () => {
    const rice: BudgetItem = {
      id: 'rice',
      name: 'Rice',
      category: 'food',
      budgetedAmount: 1000,
      isEstimate: false,
      startMonth: '2025-01',
      endMonth: null,
      createdAt: now,
      updatedAt: now,
    };
    const beans: BudgetItem = { ...rice, id: 'beans', name: 'Beans' };
    const { itemRepo, recordRepo, calls } = createMocks([rice, beans]);
    const service = new ItemService(itemRepo, recordRepo);

    await assert.rejects(() => service.updateItem('user-1', beans.id, { name: ' rice ' }), /already exists/);
    await service.updateItem('user-1', beans.id, { name: 'BEANS', note: 'Extra details' });
    assert.equal(calls.updated.length, 1);
  });

  it('checks offline cached and pending names, including edits and deletions', async () => {
    const rice: BudgetItem = {
      id: 'rice',
      name: 'Rice',
      category: 'food',
      budgetedAmount: 1000,
      isEstimate: false,
      startMonth: '2027-01',
      endMonth: null,
      createdAt: now,
      updatedAt: now,
    };
    const storage = new MemoryStorage();
    const initialStore = new LocalStore(storage);
    await initialStore.setAllItemsCache('user-1', [rice]);
    const store = new LocalStore(storage);
    const { itemRepo, recordRepo } = createMocks();
    const service = new ItemService(itemRepo, recordRepo, store);
    const input = {
      name: 'rice',
      category: 'food' as const,
      budgetedAmount: 1000,
      isEstimate: false,
    };

    await assert.rejects(() => service.addItem('user-1', '2026-12', input), /already exists/);
    const beans = await service.addItem('user-1', '2026-12', { ...input, name: 'Beans' });
    await assert.rejects(() => service.addItem('user-1', '2026-12', { ...input, name: ' BEANS ' }), /already exists/);
    await assert.rejects(() => service.updateItem('user-1', beans.id, { name: 'RICE' }), /already exists/);
    await service.updateItem('user-1', beans.id, { name: 'beans', note: 'Red beans' });
    await service.updateItem('user-1', beans.id, { name: 'Lentils' });
    await service.addItem('user-1', '2026-12', { ...input, name: 'Beans' });
    await service.removeItem('user-1', rice.id, '2026-12');
    await service.addItem('user-1', '2026-12', input);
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
