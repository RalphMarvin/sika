import type { BudgetItem, MonthKey } from '../models/index.ts';

export const MONTH_KEY_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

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

export function isValidMonthKey(monthKey: string): boolean {
  return MONTH_KEY_REGEX.test(monthKey);
}

export function currentMonthKey(now: Date = new Date()): MonthKey {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

export function compareMonthKeys(a: MonthKey, b: MonthKey): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function shiftMonthKey(monthKey: MonthKey, deltaMonths: number): MonthKey {
  if (!isValidMonthKey(monthKey)) {
    throw new RangeError(`Invalid month key "${monthKey}". Expected YYYY-MM.`);
  }
  const [year, month] = monthKey.split('-').map(Number);
  const total = year * 12 + (month - 1) + deltaMonths;
  const nextYear = Math.floor(total / 12);
  const nextMonth = (((total % 12) + 12) % 12) + 1;
  return `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}`;
}

export function previousMonthKey(monthKey: MonthKey): MonthKey {
  return shiftMonthKey(monthKey, -1);
}

export function nextMonthKey(monthKey: MonthKey): MonthKey {
  return shiftMonthKey(monthKey, 1);
}

export function formatMonthLabel(monthKey: MonthKey): string {
  if (!isValidMonthKey(monthKey)) return monthKey;
  const [year, month] = monthKey.split('-').map(Number);
  const name = MONTH_NAMES[month - 1] ?? 'Month';
  return `${name} ${year}`;
}

export function formatMonthName(monthKey: MonthKey): string {
  if (!isValidMonthKey(monthKey)) return monthKey;
  const [, month] = monthKey.split('-').map(Number);
  return MONTH_NAMES[month - 1] ?? 'Month';
}

export function formatShortDate(date: Date | null | undefined): string {
  if (!date || Number.isNaN(date.getTime())) return '';
  const monthName = MONTH_NAMES[date.getMonth()]?.slice(0, 3) ?? '';
  const day = date.getDate();
  return `${monthName} ${day}`;
}

/**
 * An item is active in month M if `startMonth <= M` and (`endMonth` is null or `M <= endMonth`).
 * YYYY-MM strings compare lexicographically.
 */
export function isItemActiveInMonth(
  item: Pick<BudgetItem, 'startMonth' | 'endMonth'>,
  monthKey: MonthKey,
): boolean {
  if (!isValidMonthKey(monthKey) || !isValidMonthKey(item.startMonth)) {
    return false;
  }
  if (item.endMonth !== null && !isValidMonthKey(item.endMonth)) {
    return false;
  }
  if (monthKey < item.startMonth) {
    return false;
  }
  if (item.endMonth !== null && monthKey > item.endMonth) {
    return false;
  }
  return true;
}
