import { AppError } from '../lib/errors.ts';
import { MAX_MINOR_AMOUNT } from '../lib/money.ts';
import { isValidMonthKey } from '../lib/months.ts';
import { BUDGET_CATEGORIES, type BudgetCategory, type MonthKey } from '../models/index.ts';

export const MIN_NAME_LENGTH = 1;
export const MAX_NAME_LENGTH = 60;
export const MAX_NOTE_LENGTH = 200;

export function assertNonEmptyId(value: string, label: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new AppError('VALIDATION_ERROR', `${label} is required.`);
  }
  return trimmed;
}

export function assertValidMonthKey(monthKey: string): MonthKey {
  if (!isValidMonthKey(monthKey)) {
    throw new AppError(
      'VALIDATION_ERROR',
      'Month must be in YYYY-MM format (for example, 2026-12).',
    );
  }
  return monthKey;
}

export function assertValidItemName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length < MIN_NAME_LENGTH) {
    throw new AppError('VALIDATION_ERROR', 'Item name cannot be empty.');
  }
  if (trimmed.length > MAX_NAME_LENGTH) {
    throw new AppError(
      'VALIDATION_ERROR',
      `Item name must be at most ${MAX_NAME_LENGTH} characters.`,
    );
  }
  return trimmed;
}

export function assertValidCategory(category: string): BudgetCategory {
  if (!(BUDGET_CATEGORIES as readonly string[]).includes(category)) {
    throw new AppError('VALIDATION_ERROR', `Invalid category "${category}".`);
  }
  return category as BudgetCategory;
}

export function assertPositiveMinorAmount(amount: number, label = 'Amount'): number {
  if (!Number.isFinite(amount) || !Number.isInteger(amount)) {
    throw new AppError(
      'VALIDATION_ERROR',
      `${label} must be a whole number in minor currency units.`,
    );
  }
  if (amount <= 0) {
    throw new AppError('VALIDATION_ERROR', `${label} must be greater than zero.`);
  }
  if (amount > MAX_MINOR_AMOUNT) {
    throw new AppError(
      'VALIDATION_ERROR',
      `${label} exceeds the maximum allowed limit.`,
    );
  }
  return amount;
}

export function normalizeOptionalNote(note: string | undefined): string | undefined {
  if (note === undefined) return undefined;
  const trimmed = note.trim();
  if (trimmed.length === 0) return undefined;
  if (trimmed.length > MAX_NOTE_LENGTH) {
    throw new AppError(
      'VALIDATION_ERROR',
      `Note must be at most ${MAX_NOTE_LENGTH} characters.`,
    );
  }
  return trimmed;
}
