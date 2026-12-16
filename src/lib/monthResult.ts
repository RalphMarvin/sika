import type {
  BudgetItem,
  ItemRecord,
  MonthBudget,
  MonthKey,
} from '../models/index.ts';
import {
  currentMonthKey,
  isValidMonthKey,
  nextMonthKey,
  shiftMonthKey,
} from './months.ts';

export type MonthResultStatus = 'within' | 'exceeded' | 'skipped';

export interface MonthEvaluation {
  status: MonthResultStatus;
  /** Total configured budget in integer minor units (0 when absent). */
  budget: number;
  /** Sum of actualAmount ?? budgetedAmount for purchased items in integer minor units. */
  used: number;
  /**
   * Non-negative magnitude in integer minor units:
   * - `within`: amount left (`budget - used`)
   * - `exceeded`: amount over (`used - budget`)
   * - `skipped`: `0`
   */
  difference: number;
}

/**
 * Pure month-end evaluation using the same summary math as `BudgetService.getMonthSummary`:
 * `used` is the sum of `actualAmount ?? budgetedAmount` across purchased items in integer minor units.
 *
 * - `skipped` when the month has no budget document, the budget is 0, or no item was purchased.
 * - `within` when `used <= totalBudget` (exact equality counts as within).
 * - `exceeded` when `used > totalBudget`.
 */
export function evaluateMonth(
  budget: MonthBudget | null | undefined,
  items: readonly BudgetItem[],
  records: readonly ItemRecord[],
): MonthEvaluation {
  const totalBudget = budget?.totalBudget ?? 0;

  const recordByItemId = new Map<string, ItemRecord>();
  for (const record of records) {
    recordByItemId.set(record.itemId, record);
  }

  let used = 0;
  let purchasedCount = 0;

  for (const item of items) {
    const record = recordByItemId.get(item.id);
    if (record?.purchased) {
      purchasedCount += 1;
      used += record.actualAmount ?? item.budgetedAmount;
    }
  }

  if (!budget || totalBudget <= 0 || purchasedCount === 0) {
    return {
      status: 'skipped',
      budget: totalBudget,
      used,
      difference: 0,
    };
  }

  if (used <= totalBudget) {
    return {
      status: 'within',
      budget: totalBudget,
      used,
      difference: totalBudget - used,
    };
  }

  return {
    status: 'exceeded',
    budget: totalBudget,
    used,
    difference: used - totalBudget,
  };
}

/**
 * Computes 09:00 device-local time on the 1st of the month following `monthKey`.
 * Handles varying month lengths, leap-year February, and December -> January rollover.
 */
export function nextMonthNineAm(
  monthKey: MonthKey,
  _now?: Date,
): Date {
  if (!isValidMonthKey(monthKey)) {
    throw new RangeError(`Invalid month key "${monthKey}". Expected YYYY-MM.`);
  }
  const following = nextMonthKey(monthKey);
  const [year, month] = following.split('-').map(Number);
  return new Date(year, month - 1, 1, 9, 0, 0, 0);
}

/**
 * Returns true when `monthKey` has ended and its 09:00 local-time trigger on the
 * 1st of the following month has passed.
 */
export function isMonthClosedForNotification(
  monthKey: MonthKey,
  now: Date = new Date(),
): boolean {
  return now.getTime() >= nextMonthNineAm(monthKey, now).getTime();
}

/**
 * Returns closed months within the last `maxMonths` calendar months (default 12),
 * ordered oldest to newest, whose 09:00 trigger time on the 1st has passed.
 */
export function getClosedMonthsInWindow(
  now: Date = new Date(),
  maxMonths = 12,
): MonthKey[] {
  const current = currentMonthKey(now);
  const closed: MonthKey[] = [];

  for (let offset = maxMonths; offset >= 1; offset -= 1) {
    const candidate = shiftMonthKey(current, -offset);
    if (isMonthClosedForNotification(candidate, now)) {
      closed.push(candidate);
    }
  }

  return closed;
}
