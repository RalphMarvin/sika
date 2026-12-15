import type { MonthKey } from './MonthBudget.ts';

export const BUDGET_CATEGORIES = [
  'food',
  'household',
  'transport',
  'utilities',
  'health',
  'savings',
  'other',
] as const;

export type BudgetCategory = (typeof BUDGET_CATEGORIES)[number];

export interface BudgetItem {
  id: string;
  name: string;
  category: BudgetCategory;
  /** Budgeted amount in integer minor units (e.g. cents/pesewas). */
  budgetedAmount: number;
  isEstimate: boolean;
  note?: string;
  /** First month (inclusive, YYYY-MM) this item appears in. */
  startMonth: MonthKey;
  /** Last month (inclusive, YYYY-MM) this item appears in; null means ongoing. */
  endMonth: MonthKey | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateBudgetItemData {
  name: string;
  category: BudgetCategory;
  budgetedAmount: number;
  isEstimate: boolean;
  note?: string;
  startMonth: MonthKey;
  endMonth: MonthKey | null;
}

export interface UpdateBudgetItemData {
  name?: string;
  category?: BudgetCategory;
  budgetedAmount?: number;
  isEstimate?: boolean;
  note?: string | null;
  startMonth?: MonthKey;
  endMonth?: MonthKey | null;
}
