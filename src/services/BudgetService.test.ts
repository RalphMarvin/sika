import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AppError } from '../lib/errors.ts';
import { MAX_MINOR_AMOUNT } from '../lib/money.ts';
import type { BudgetItem, ItemRecord, MonthBudget, MonthKey } from '../models/index.ts';
import type { MonthRepository } from '../repositories/index.ts';
import { BudgetService } from './BudgetService.ts';

function createMockMonthRepo(): {
  repo: MonthRepository;
  saved: { uid: string; monthKey: MonthKey; totalBudget: number }[];
} {
  const saved: { uid: string; monthKey: MonthKey; totalBudget: number }[] = [];
  const repo: MonthRepository = {
    async getBudget() {
      return null;
    },
    async setBudget(uid, monthKey, totalBudget) {
      saved.push({ uid, monthKey, totalBudget });
      const now = new Date();
      return { monthKey, totalBudget, createdAt: now, updatedAt: now };
    },
    subscribeBudget() {
      return () => {};
    },
    async listBudgets() {
      return [];
    },
  };
  return { repo, saved };
}

const now = new Date('2026-12-01T00:00:00Z');

const sampleItems: BudgetItem[] = [
  {
    id: 'rice',
    name: 'Rice 5kg',
    category: 'food',
    budgetedAmount: 40_000,
    isEstimate: false,
    startMonth: '2026-11',
    endMonth: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'data',
    name: 'Data bundle',
    category: 'utilities',
    budgetedAmount: 30_000,
    isEstimate: true,
    startMonth: '2026-11',
    endMonth: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'gym',
    name: 'Gym pass',
    category: 'health',
    budgetedAmount: 50_000,
    isEstimate: false,
    startMonth: '2026-12',
    endMonth: null,
    createdAt: now,
    updatedAt: now,
  },
];

const sampleRecords: ItemRecord[] = [
  {
    itemId: 'rice',
    monthKey: '2026-12',
    purchased: true,
    actualAmount: 42_000,
    purchasedAt: now,
    updatedAt: now,
  },
  {
    itemId: 'data',
    monthKey: '2026-12',
    purchased: true,
    actualAmount: null, // falls back to budgetedAmount (30_000)
    purchasedAt: now,
    updatedAt: now,
  },
];

describe('BudgetService', () => {
  it('computes month summary in integer minor units', () => {
    const { repo } = createMockMonthRepo();
    const service = new BudgetService(repo);
    const budget: MonthBudget = {
      monthKey: '2026-12',
      totalBudget: 110_000,
      createdAt: now,
      updatedAt: now,
    };

    const summary = service.getMonthSummary(sampleItems, sampleRecords, budget);
    assert.equal(summary.budget, 110_000);
    assert.equal(summary.planned, 120_000);
    assert.equal(summary.used, 72_000); // 42_000 + 30_000
    assert.equal(summary.left, 38_000);
    assert.equal(summary.percentUsed, 65);
    assert.equal(summary.isDangerUsage, false);
    assert.equal(summary.isPlannedOverBudget, true);
    assert.equal(summary.purchasedCount, 2);
    assert.equal(summary.totalCount, 3);
  });

  it('flags danger usage above 90% and handles null budget cleanly', () => {
    const { repo } = createMockMonthRepo();
    const service = new BudgetService(repo);

    const tight = service.getMonthSummary(sampleItems, sampleRecords, 75_000);
    assert.equal(tight.percentUsed, 96);
    assert.equal(tight.isDangerUsage, true);

    const empty = service.getMonthSummary(sampleItems, [], null);
    assert.equal(empty.budget, 0);
    assert.equal(empty.used, 0);
    assert.equal(empty.percentUsed, 0);
    assert.equal(empty.isPlannedOverBudget, false);
  });

  it('computes category breakdown for purchased items sorted descending', () => {
    const { repo } = createMockMonthRepo();
    const service = new BudgetService(repo);

    const breakdown = service.categoryBreakdown(sampleItems, sampleRecords);
    assert.equal(breakdown.length, 2);
    assert.deepEqual(breakdown[0], {
      category: 'food',
      amount: 42_000,
      percentage: 58,
      itemCount: 1,
    });
    assert.deepEqual(breakdown[1], {
      category: 'utilities',
      amount: 30_000,
      percentage: 42,
      itemCount: 1,
    });

    assert.deepEqual(service.categoryBreakdown(sampleItems, []), []);
  });

  it('validates createOrUpdateMonthBudget inputs and throws AppError', async () => {
    const { repo, saved } = createMockMonthRepo();
    const service = new BudgetService(repo);

    await assert.rejects(
      () => service.createOrUpdateMonthBudget('user-1', '2026-13', 100_000),
      (err: unknown) => err instanceof AppError && err.code === 'VALIDATION_ERROR',
    );
    await assert.rejects(
      () => service.createOrUpdateMonthBudget('user-1', '2026-12', 0),
      (err: unknown) => err instanceof AppError && err.code === 'VALIDATION_ERROR',
    );
    await assert.rejects(
      () => service.createOrUpdateMonthBudget('user-1', '2026-12', 12.5),
      (err: unknown) => err instanceof AppError && err.code === 'VALIDATION_ERROR',
    );
    await assert.rejects(
      () =>
        service.createOrUpdateMonthBudget('user-1', '2026-12', MAX_MINOR_AMOUNT + 1),
      (err: unknown) => err instanceof AppError && err.code === 'VALIDATION_ERROR',
    );

    const result = await service.createOrUpdateMonthBudget(
      'user-1',
      '2026-12',
      450_000,
    );
    assert.equal(result.totalBudget, 450_000);
    assert.equal(saved.length, 1);
    assert.deepEqual(saved[0], {
      uid: 'user-1',
      monthKey: '2026-12',
      totalBudget: 450_000,
    });
  });
});
