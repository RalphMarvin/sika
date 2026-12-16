import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { BudgetItem, ItemRecord, MonthBudget } from '../models/index.ts';
import {
  evaluateMonth,
  getClosedMonthsInWindow,
  isMonthClosedForNotification,
  nextMonthNineAm,
} from './monthResult.ts';

const NOW = new Date('2026-04-15T10:00:00.000Z');

function makeBudget(monthKey: string, totalBudget: number): MonthBudget {
  return {
    monthKey,
    totalBudget,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function makeItem(id: string, budgetedAmount: number): BudgetItem {
  return {
    id,
    name: `Item ${id}`,
    category: 'food',
    budgetedAmount,
    isEstimate: false,
    startMonth: '2026-01',
    endMonth: null,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function makeRecord(
  itemId: string,
  monthKey: string,
  purchased: boolean,
  actualAmount: number | null = null,
): ItemRecord {
  return {
    itemId,
    monthKey,
    purchased,
    actualAmount,
    purchasedAt: purchased ? NOW : null,
    updatedAt: NOW,
  };
}

describe('evaluateMonth', () => {
  it('returns within when used is less than budget', () => {
    const budget = makeBudget('2026-03', 100_000);
    const items = [makeItem('a', 40_000), makeItem('b', 35_000)];
    const records = [
      makeRecord('a', '2026-03', true, 38_000),
      makeRecord('b', '2026-03', true, null),
    ];

    const result = evaluateMonth(budget, items, records);
    assert.deepEqual(result, {
      status: 'within',
      budget: 100_000,
      used: 73_000,
      difference: 27_000,
    });
  });

  it('treats spending exactly equal to budget as within with 0 difference', () => {
    const budget = makeBudget('2026-03', 50_000);
    const items = [makeItem('a', 20_000), makeItem('b', 30_000)];
    const records = [
      makeRecord('a', '2026-03', true, 20_000),
      makeRecord('b', '2026-03', true, 30_000),
    ];

    const result = evaluateMonth(budget, items, records);
    assert.deepEqual(result, {
      status: 'within',
      budget: 50_000,
      used: 50_000,
      difference: 0,
    });
  });

  it('returns exceeded when used is strictly greater than budget', () => {
    const budget = makeBudget('2026-03', 50_000);
    const items = [makeItem('a', 20_000), makeItem('b', 30_000)];
    const records = [
      makeRecord('a', '2026-03', true, 25_000),
      makeRecord('b', '2026-03', true, 32_500),
    ];

    const result = evaluateMonth(budget, items, records);
    assert.deepEqual(result, {
      status: 'exceeded',
      budget: 50_000,
      used: 57_500,
      difference: 7_500,
    });
  });

  it('returns skipped when budget document is missing, budget is 0, or no items were purchased', () => {
    const items = [makeItem('a', 20_000)];
    const purchased = [makeRecord('a', '2026-03', true, 15_000)];
    const unpurchased = [makeRecord('a', '2026-03', false, null)];

    assert.equal(evaluateMonth(null, items, purchased).status, 'skipped');
    assert.equal(
      evaluateMonth(makeBudget('2026-03', 0), items, purchased).status,
      'skipped',
    );
    assert.equal(
      evaluateMonth(makeBudget('2026-03', 50_000), items, unpurchased).status,
      'skipped',
    );
    assert.equal(
      evaluateMonth(makeBudget('2026-03', 50_000), items, []).status,
      'skipped',
    );
  });
});

describe('nextMonthNineAm', () => {
  it('computes 09:00 local time on the 1st of the following month across normal, 30/31-day, and leap-year boundaries', () => {
    const jan = nextMonthNineAm('2026-01');
    assert.equal(jan.getFullYear(), 2026);
    assert.equal(jan.getMonth(), 1); // February (0-indexed)
    assert.equal(jan.getDate(), 1);
    assert.equal(jan.getHours(), 9);
    assert.equal(jan.getMinutes(), 0);
    assert.equal(jan.getSeconds(), 0);

    // Leap-year February (2024 has 29 days) -> March 1 09:00
    const leapFeb = nextMonthNineAm('2024-02');
    assert.equal(leapFeb.getFullYear(), 2024);
    assert.equal(leapFeb.getMonth(), 2); // March
    assert.equal(leapFeb.getDate(), 1);
    assert.equal(leapFeb.getHours(), 9);

    // Non-leap February (2025 has 28 days) -> March 1 09:00
    const nonLeapFeb = nextMonthNineAm('2025-02');
    assert.equal(nonLeapFeb.getFullYear(), 2025);
    assert.equal(nonLeapFeb.getMonth(), 2);
    assert.equal(nonLeapFeb.getDate(), 1);
    assert.equal(nonLeapFeb.getHours(), 9);

    // April (30 days) -> May 1 09:00
    const apr = nextMonthNineAm('2026-04');
    assert.equal(apr.getFullYear(), 2026);
    assert.equal(apr.getMonth(), 4);
    assert.equal(apr.getDate(), 1);
    assert.equal(apr.getHours(), 9);
  });

  it('rolls over December to January 1 of the next year at 09:00 local time', () => {
    const dec = nextMonthNineAm('2026-12');
    assert.equal(dec.getFullYear(), 2027);
    assert.equal(dec.getMonth(), 0); // January
    assert.equal(dec.getDate(), 1);
    assert.equal(dec.getHours(), 9);
    assert.equal(dec.getMinutes(), 0);
  });

  it('throws for malformed month keys', () => {
    assert.throws(() => nextMonthNineAm('2026-13'), RangeError);
    assert.throws(() => nextMonthNineAm('bad'), RangeError);
  });
});

describe('isMonthClosedForNotification & getClosedMonthsInWindow', () => {
  it('only treats the previous month as closed once 09:00 on the 1st has passed', () => {
    const beforeNine = new Date(2026, 4, 1, 8, 59, 59, 0); // May 1, 08:59:59
    assert.equal(isMonthClosedForNotification('2026-04', beforeNine), false);
    assert.equal(isMonthClosedForNotification('2026-03', beforeNine), true);

    const atNine = new Date(2026, 4, 1, 9, 0, 0, 0); // May 1, 09:00:00
    assert.equal(isMonthClosedForNotification('2026-04', atNine), true);
  });

  it('returns closed months in the last 12-month window ordered oldest to newest', () => {
    const beforeNine = new Date(2026, 4, 1, 8, 30, 0, 0); // May 1, 08:30
    const monthsBefore = getClosedMonthsInWindow(beforeNine, 12);
    assert.equal(monthsBefore.length, 11);
    assert.equal(monthsBefore[0], '2025-05');
    assert.equal(monthsBefore[monthsBefore.length - 1], '2026-03');

    const afterNine = new Date(2026, 4, 1, 9, 5, 0, 0); // May 1, 09:05
    const monthsAfter = getClosedMonthsInWindow(afterNine, 12);
    assert.equal(monthsAfter.length, 12);
    assert.equal(monthsAfter[0], '2025-05');
    assert.equal(monthsAfter[monthsAfter.length - 1], '2026-04');
  });
});
