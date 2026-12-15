import { CURRENCY_SYMBOL } from '../config.ts';

export const CATEGORIES = [
  'Food',
  'Household',
  'Transport',
  'Utilities',
  'Health',
  'Savings',
  'Other',
] as const;

export type Category = (typeof CATEGORIES)[number];

/** YYYY-MM string, e.g. '2026-12' */
export type MonthKey = string;

export interface BudgetItemTemplate {
  id: string;
  name: string;
  category: Category;
  /** Total budgeted amount for this item (unitPrice * quantity). */
  budgetedPrice: number;
  /** Price per single unit; defaults to budgetedPrice when omitted. */
  unitPrice?: number;
  /** Item count; defaults to 1 when omitted. */
  quantity?: number;
  isEstimate: boolean;
  note?: string;
  /** First month (inclusive) in which this item appears. */
  createdInMonth: MonthKey;
  /** First month (inclusive) from which this item is deleted; past months keep it. */
  deletedFromMonth?: MonthKey;
}

export interface MonthItemRecord {
  monthKey: MonthKey;
  itemId: string;
  purchased: boolean;
  actualPrice?: number;
  purchasedAt?: string;
}

export interface ResolvedMonthItem {
  id: string;
  name: string;
  category: Category;
  budgetedPrice: number;
  unitPrice: number;
  quantity: number;
  isEstimate: boolean;
  note?: string;
  purchased: boolean;
  actualPrice?: number;
  /** Price counted toward spending when purchased, or budgeted price otherwise. */
  effectivePrice: number;
  purchasedAt?: string;
}

export interface MonthSummary {
  monthKey: MonthKey;
  budget: number;
  planned: number;
  used: number;
  left: number;
  percentUsed: number;
  isDangerUsage: boolean;
  isPlannedOverBudget: boolean;
  purchasedCount: number;
  totalCount: number;
}

export interface CategorySlice {
  category: Category;
  amount: number;
  percentage: number;
  itemCount: number;
}

export interface MoneyParts {
  sign: string;
  currency: string;
  whole: string;
  decimals: string;
  formatted: string;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function normalizeQuantity(quantity?: number): number {
  if (quantity === undefined || !Number.isFinite(quantity)) return 1;
  return Math.max(1, Math.min(999, Math.floor(quantity)));
}

export function calculateItemTotal(unitPrice: number, quantity: number): number {
  const safePrice = Number.isFinite(unitPrice) ? Math.max(0, unitPrice) : 0;
  return roundMoney(safePrice * normalizeQuantity(quantity));
}

export function compareMonthKeys(a: MonthKey, b: MonthKey): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function parseMonthKey(monthKey: MonthKey): { year: number; month: number } {
  const [y, m] = monthKey.split('-').map(Number);
  return { year: y, month: m };
}

export function toMonthKey(year: number, month: number): MonthKey {
  const padded = String(month).padStart(2, '0');
  return `${year}-${padded}`;
}

export function shiftMonthKey(monthKey: MonthKey, deltaMonths: number): MonthKey {
  const { year, month } = parseMonthKey(monthKey);
  const total = year * 12 + (month - 1) + deltaMonths;
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12 + 1;
  return toMonthKey(nextYear, nextMonth);
}

export function formatMonthLabel(monthKey: MonthKey): string {
  const { year, month } = parseMonthKey(monthKey);
  const name = MONTH_NAMES[month - 1] ?? 'Month';
  return `${name} ${year}`;
}

export function formatMonthName(monthKey: MonthKey): string {
  const { month } = parseMonthKey(monthKey);
  return MONTH_NAMES[month - 1] ?? 'Month';
}

export function formatShortDate(isoDate?: string): string {
  if (!isoDate) return '';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  const monthName = MONTH_NAMES[date.getUTCMonth()]?.slice(0, 3) ?? '';
  const day = date.getUTCDate();
  return `${monthName} ${day}`;
}

/**
 * Resolves all items active for a given month by combining persistent templates
 * with per-month purchase records.
 */
export function itemsForMonth(
  monthKey: MonthKey,
  templates: readonly BudgetItemTemplate[],
  records: readonly MonthItemRecord[],
): ResolvedMonthItem[] {
  const recordByItemId = new Map<string, MonthItemRecord>();
  for (const record of records) {
    if (record.monthKey === monthKey) {
      recordByItemId.set(record.itemId, record);
    }
  }

  const resolved: ResolvedMonthItem[] = [];
  for (const template of templates) {
    if (compareMonthKeys(monthKey, template.createdInMonth) < 0) {
      continue;
    }
    if (
      template.deletedFromMonth &&
      compareMonthKeys(monthKey, template.deletedFromMonth) >= 0
    ) {
      continue;
    }

    const record = recordByItemId.get(template.id);
    const quantity = normalizeQuantity(template.quantity);
    const unitPrice =
      template.unitPrice !== undefined
        ? roundMoney(Math.max(0, template.unitPrice))
        : roundMoney(template.budgetedPrice / quantity);
    const budgetedPrice =
      template.unitPrice !== undefined
        ? calculateItemTotal(unitPrice, quantity)
        : roundMoney(template.budgetedPrice);

    const purchased = record?.purchased ?? false;
    const actualPrice = purchased ? record?.actualPrice : undefined;
    const effectivePrice = purchased
      ? (actualPrice ?? budgetedPrice)
      : budgetedPrice;

    resolved.push({
      id: template.id,
      name: template.name,
      category: template.category,
      budgetedPrice,
      unitPrice,
      quantity,
      isEstimate: template.isEstimate,
      note: template.note,
      purchased,
      actualPrice,
      effectivePrice,
      purchasedAt: purchased ? record?.purchasedAt : undefined,
    });
  }

  return resolved;
}

/**
 * Returns the budget configured for `monthKey`, falling back to the most recent
 * earlier month's budget if one has not been explicitly saved yet.
 */
export function resolveMonthBudget(
  monthKey: MonthKey,
  monthBudgets: Readonly<Record<MonthKey, number>>,
): number {
  if (monthKey in monthBudgets) {
    return roundMoney(monthBudgets[monthKey]);
  }
  const priorKeys = Object.keys(monthBudgets)
    .filter((k) => compareMonthKeys(k, monthKey) < 0)
    .sort(compareMonthKeys);
  if (priorKeys.length > 0) {
    return roundMoney(monthBudgets[priorKeys[priorKeys.length - 1]]);
  }
  return 0;
}

export function monthSummary(
  monthKey: MonthKey,
  templates: readonly BudgetItemTemplate[],
  records: readonly MonthItemRecord[],
  monthBudgets: Readonly<Record<MonthKey, number>>,
): MonthSummary {
  const items = itemsForMonth(monthKey, templates, records);
  const budget = resolveMonthBudget(monthKey, monthBudgets);

  let planned = 0;
  let used = 0;
  let purchasedCount = 0;

  for (const item of items) {
    planned += item.budgetedPrice;
    if (item.purchased) {
      purchasedCount += 1;
      used += item.actualPrice ?? item.budgetedPrice;
    }
  }

  planned = roundMoney(planned);
  used = roundMoney(used);
  const left = roundMoney(budget - used);
  const percentUsed = budget > 0 ? Math.round((used / budget) * 100) : 0;

  return {
    monthKey,
    budget,
    planned,
    used,
    left,
    percentUsed,
    isDangerUsage: percentUsed > 90,
    isPlannedOverBudget: budget > 0 && planned > budget,
    purchasedCount,
    totalCount: items.length,
  };
}

export function categoryBreakdown(
  monthKey: MonthKey,
  templates: readonly BudgetItemTemplate[],
  records: readonly MonthItemRecord[],
): CategorySlice[] {
  const items = itemsForMonth(monthKey, templates, records).filter((i) => i.purchased);
  const totals = new Map<Category, { amount: number; count: number }>();

  let grandTotal = 0;
  for (const item of items) {
    const price = item.actualPrice ?? item.budgetedPrice;
    grandTotal += price;
    const prev = totals.get(item.category) ?? { amount: 0, count: 0 };
    totals.set(item.category, {
      amount: roundMoney(prev.amount + price),
      count: prev.count + 1,
    });
  }

  if (grandTotal <= 0) {
    return [];
  }

  return Array.from(totals.entries())
    .map(([category, data]) => ({
      category,
      amount: data.amount,
      percentage: Math.round((data.amount / grandTotal) * 100),
      itemCount: data.count,
    }))
    .sort((a, b) => b.amount - a.amount);
}

export function recentPurchasedItems(
  monthKey: MonthKey,
  templates: readonly BudgetItemTemplate[],
  records: readonly MonthItemRecord[],
  limit = 5,
): ResolvedMonthItem[] {
  return itemsForMonth(monthKey, templates, records)
    .filter((item) => item.purchased)
    .sort((a, b) => {
      const aTime = a.purchasedAt ? Date.parse(a.purchasedAt) : 0;
      const bTime = b.purchasedAt ? Date.parse(b.purchasedAt) : 0;
      return bTime - aTime;
    })
    .slice(0, limit);
}

export function splitMoney(amount: number, currency = CURRENCY_SYMBOL): MoneyParts {
  const isNegative = amount < 0;
  const abs = Math.abs(roundMoney(amount));
  const fixed = abs.toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  const withCommas = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const sign = isNegative ? '-' : '';
  return {
    sign,
    currency,
    whole: withCommas,
    decimals: `.${decPart}`,
    formatted: `${sign}${currency}${withCommas}.${decPart}`,
  };
}

export function formatMoney(amount: number, currency = CURRENCY_SYMBOL): string {
  return splitMoney(amount, currency).formatted;
}

export function parseKeypadAmount(raw: string): number {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned || cleaned === '.') return 0;
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? roundMoney(parsed) : 0;
}

export function applyKeypadInput(current: string, key: string): string {
  if (key === 'backspace') {
    return current.slice(0, -1);
  }
  if (key === '.') {
    if (current.includes('.')) return current;
    return current === '' ? '0.' : `${current}.`;
  }
  if (!/^[0-9]$/.test(key)) return current;

  const [whole, dec] = current.split('.');
  if (dec !== undefined) {
    if (dec.length >= 2) return current;
    return `${whole}.${dec}${key}`;
  }
  if (whole.length >= 7) return current;
  if (whole === '0') return key;
  return `${whole}${key}`;
}

export function applyQuantityKeypadInput(current: string, key: string): string {
  if (key === 'backspace') {
    return current.slice(0, -1);
  }
  if (!/^[0-9]$/.test(key)) return current;
  if (current.length >= 3) return current;
  if (current === '0' || current === '') {
    return key === '0' ? '' : key;
  }
  return `${current}${key}`;
}

export function parseKeypadQuantity(raw: string): number {
  const cleaned = raw.replace(/[^0-9]/g, '');
  if (!cleaned) return 0;
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isFinite(parsed) ? Math.min(999, Math.max(0, parsed)) : 0;
}
