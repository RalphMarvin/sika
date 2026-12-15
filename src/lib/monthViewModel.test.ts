import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { BudgetItem, ItemRecord, MonthBudget } from '../models/index.ts';
import type { MonthRepository } from '../repositories/index.ts';
import { BudgetService } from '../services/BudgetService.ts';
import { buildMonthViewModel } from './monthViewModel.ts';

const stubMonthRepo = {} as MonthRepository;
const budgetService = new BudgetService(stubMonthRepo);

function makeItem(overrides: Partial<BudgetItem> & { id: string }): BudgetItem {
  const now = new Date('2026-12-01T00:00:00Z');
  return {
    name: 'Item',
    category: 'food',
    budgetedAmount: 10000,
    isEstimate: false,
    startMonth: '2026-11',
    endMonth: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('buildMonthViewModel', () => {
  it('handles zero budget and zero items without NaN or division by zero', () => {
    const vm = buildMonthViewModel({
      monthKey: '2026-12',
      budget: null,
      previousMonthBudget: null,
      items: [],
      records: [],
      budgetService,
    });

    assert.equal(vm.summary.budget, 0);
    assert.equal(vm.summary.planned, 0);
    assert.equal(vm.summary.used, 0);
    assert.equal(vm.summary.left, 0);
    assert.equal(vm.summary.percentUsed, 0);
    assert.equal(Number.isNaN(vm.summary.percentUsed), false);
    assert.deepEqual(vm.items, []);
    assert.deepEqual(vm.recentPurchased, []);
    assert.deepEqual(vm.categoryBreakdown, []);
  });

  it('applies optimistic purchase overrides immediately and updates summary & breakdown', () => {
    const budget: MonthBudget = {
      monthKey: '2026-12',
      totalBudget: 100000,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const items = [
      makeItem({ id: 'a', name: 'Rice', category: 'food', budgetedAmount: 40000 }),
      makeItem({ id: 'b', name: 'Power', category: 'utilities', budgetedAmount: 30000 }),
    ];
    const records: ItemRecord[] = [
      {
        itemId: 'a',
        monthKey: '2026-12',
        purchased: true,
        actualAmount: 40000,
        purchasedAt: new Date('2026-12-02T10:00:00Z'),
        updatedAt: new Date('2026-12-02T10:00:00Z'),
      },
    ];

    // Optimistically tick item 'b' with custom actual amount 25000 and untick 'a'.
    const vm = buildMonthViewModel({
      monthKey: '2026-12',
      budget,
      previousMonthBudget: null,
      items,
      records,
      optimisticOverrides: {
        a: { purchased: false, actualAmount: null, purchasedAt: null },
        b: {
          purchased: true,
          actualAmount: 25000,
          purchasedAt: new Date('2026-12-10T10:00:00Z'),
        },
      },
      budgetService,
    });

    assert.equal(vm.summary.used, 25000);
    assert.equal(vm.summary.left, 75000);
    assert.equal(vm.summary.percentUsed, 25);
    assert.equal(vm.summary.purchasedCount, 1);
    assert.equal(vm.items[0].purchased, false);
    assert.equal(vm.items[0].isPending, true);
    assert.equal(vm.items[1].purchased, true);
    assert.equal(vm.items[1].actualAmount, 25000);
    assert.equal(vm.categoryBreakdown.length, 1);
    assert.equal(vm.categoryBreakdown[0].category, 'utilities');
  });

  it('sorts recentPurchased descending by purchasedAt and caps at 5', () => {
    const items = Array.from({ length: 7 }, (_, i) =>
      makeItem({ id: `item-${i}`, name: `Item ${i}`, budgetedAmount: 1000 }),
    );
    const records: ItemRecord[] = items.map((item, i) => ({
      itemId: item.id,
      monthKey: '2026-12',
      purchased: true,
      actualAmount: 1000,
      purchasedAt: new Date(`2026-12-0${i + 1}T12:00:00Z`),
      updatedAt: new Date(`2026-12-0${i + 1}T12:00:00Z`),
    }));

    const vm = buildMonthViewModel({
      monthKey: '2026-12',
      budget: null,
      previousMonthBudget: {
        monthKey: '2026-11',
        totalBudget: 50000,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      items,
      records,
      budgetService,
    });

    assert.equal(vm.purchasedItems.length, 7);
    assert.equal(vm.recentPurchased.length, 5);
    assert.deepEqual(
      vm.recentPurchased.map((i) => i.id),
      ['item-6', 'item-5', 'item-4', 'item-3', 'item-2'],
    );
    assert.equal(vm.previousMonthBudget?.totalBudget, 50000);
  });
});
