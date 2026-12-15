import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  applyKeypadInput,
  applyQuantityKeypadInput,
  calculateItemTotal,
  categoryBreakdown,
  formatMoney,
  itemsForMonth,
  monthSummary,
  normalizeQuantity,
  parseKeypadAmount,
  parseKeypadQuantity,
  recentPurchasedItems,
  shiftMonthKey,
  splitMoney,
  type BudgetItemTemplate,
  type MonthItemRecord,
} from './budget.ts';

const templates: BudgetItemTemplate[] = [
  {
    id: 'rice',
    name: 'Rice 5kg',
    category: 'Food',
    budgetedPrice: 400,
    isEstimate: false,
    createdInMonth: '2026-11',
  },
  {
    id: 'data',
    name: 'Data bundle',
    category: 'Utilities',
    budgetedPrice: 300,
    isEstimate: true,
    createdInMonth: '2026-11',
  },
  {
    id: 'gym',
    name: 'Gym pass',
    category: 'Health',
    budgetedPrice: 500,
    isEstimate: false,
    createdInMonth: '2026-12',
  },
  {
    id: 'old-sub',
    name: 'Old magazine',
    category: 'Other',
    budgetedPrice: 100,
    isEstimate: false,
    createdInMonth: '2026-11',
    deletedFromMonth: '2026-12',
  },
];

const records: MonthItemRecord[] = [
  {
    monthKey: '2026-11',
    itemId: 'rice',
    purchased: true,
    actualPrice: 390,
    purchasedAt: '2026-11-05T10:00:00Z',
  },
  {
    monthKey: '2026-12',
    itemId: 'rice',
    purchased: true,
    actualPrice: 420,
    purchasedAt: '2026-12-03T10:00:00Z',
  },
  {
    monthKey: '2026-12',
    itemId: 'data',
    purchased: true,
    actualPrice: 280,
    purchasedAt: '2026-12-08T10:00:00Z',
  },
];

const budgets: Record<string, number> = {
  '2026-11': 1000,
  '2026-12': 1100,
};

describe('itemsForMonth', () => {
  it('derives future months from templates with nothing ticked', () => {
    const jan = itemsForMonth('2027-01', templates, records);
    assert.deepEqual(
      jan.map((i) => i.id),
      ['rice', 'data', 'gym'],
    );
    assert.equal(
      jan.every((i) => !i.purchased && i.actualPrice === undefined),
      true,
    );
  });

  it('excludes items added in later months and keeps items deleted in later months', () => {
    const nov = itemsForMonth('2026-11', templates, records);
    assert.deepEqual(
      nov.map((i) => i.id),
      ['rice', 'data', 'old-sub'],
    );
    assert.equal(nov.find((i) => i.id === 'rice')?.actualPrice, 390);
  });

  it('preserves actualPrice on already-bought items even if template budgetedPrice changes', () => {
    const edited = templates.map((t) =>
      t.id === 'rice' ? { ...t, budgetedPrice: 450 } : t,
    );
    const dec = itemsForMonth('2026-12', edited, records);
    assert.equal(dec.find((i) => i.id === 'rice')?.effectivePrice, 420);

    const jan = itemsForMonth('2027-01', edited, records);
    assert.equal(jan.find((i) => i.id === 'rice')?.effectivePrice, 450);
  });
});

describe('monthSummary', () => {
  it('computes used, left, planned, and warns when planned exceeds budget', () => {
    const summary = monthSummary('2026-12', templates, records, budgets);
    assert.equal(summary.budget, 1100);
    assert.equal(summary.planned, 1200);
    assert.equal(summary.used, 700);
    assert.equal(summary.left, 400);
    assert.equal(summary.percentUsed, 64);
    assert.equal(summary.isDangerUsage, false);
    assert.equal(summary.isPlannedOverBudget, true);
  });

  it('flags danger usage above 90%', () => {
    const tightBudgets = { '2026-12': 750 };
    const summary = monthSummary('2026-12', templates, records, tightBudgets);
    assert.equal(summary.percentUsed, 93);
    assert.equal(summary.isDangerUsage, true);
  });

  it('falls back to latest prior month budget for a brand-new future month', () => {
    const summary = monthSummary('2027-01', templates, records, budgets);
    assert.equal(summary.budget, 1100);
    assert.equal(summary.used, 0);
    assert.equal(summary.left, 1100);
  });
});

describe('categoryBreakdown & recentPurchasedItems', () => {
  it('aggregates purchased items by category sorted descending', () => {
    const slices = categoryBreakdown('2026-12', templates, records);
    assert.equal(slices.length, 2);
    assert.equal(slices[0].category, 'Food');
    assert.equal(slices[0].amount, 420);
    assert.equal(slices[0].percentage, 60);
    assert.equal(slices[1].category, 'Utilities');
    assert.equal(slices[1].percentage, 40);
  });

  it('returns most recently purchased items first', () => {
    const recent = recentPurchasedItems('2026-12', templates, records, 5);
    assert.deepEqual(
      recent.map((i) => i.id),
      ['data', 'rice'],
    );
  });
});

describe('money & keypad helpers', () => {
  it('formats money with thousands separators and split decimals', () => {
    const parts = splitMoney(43731.4, '$');
    assert.equal(parts.whole, '43,731');
    assert.equal(parts.decimals, '.40');
    assert.equal(formatMoney(-125.5, 'GH₵'), '-GH₵125.50');
  });

  it('shifts month keys across year boundaries', () => {
    assert.equal(shiftMonthKey('2026-12', 1), '2027-01');
    assert.equal(shiftMonthKey('2026-01', -1), '2025-12');
  });

  it('validates custom keypad input cleanly', () => {
    let val = '';
    for (const key of ['4', '5', '0', '.', '5', '9', '9']) {
      val = applyKeypadInput(val, key);
    }
    assert.equal(val, '450.59');
    assert.equal(parseKeypadAmount(val), 450.59);
    assert.equal(applyKeypadInput(val, 'backspace'), '450.5');
  });

  it('auto-calculates item totals from unit price and quantity', () => {
    assert.equal(calculateItemTotal(92.75, 2), 185.5);
    assert.equal(calculateItemTotal(19.99, 3), 59.97);
    assert.equal(normalizeQuantity(0), 1);
    assert.equal(normalizeQuantity(1200), 999);

    let qty = '';
    for (const key of ['0', '1', '.', '2', '5', '9']) {
      qty = applyQuantityKeypadInput(qty, key);
    }
    assert.equal(qty, '125');
    assert.equal(parseKeypadQuantity(qty), 125);
  });

  it('resolves unitPrice and quantity into budgetedPrice in itemsForMonth', () => {
    const qtyTemplates: BudgetItemTemplate[] = [
      {
        id: 'eggs',
        name: 'Eggs crate',
        category: 'Food',
        unitPrice: 45.5,
        quantity: 3,
        budgetedPrice: 136.5,
        isEstimate: false,
        createdInMonth: '2026-12',
      },
    ];
    const items = itemsForMonth('2026-12', qtyTemplates, []);
    assert.equal(items[0].quantity, 3);
    assert.equal(items[0].unitPrice, 45.5);
    assert.equal(items[0].budgetedPrice, 136.5);
  });
});
