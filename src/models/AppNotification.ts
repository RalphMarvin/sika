import type { MonthKey } from './MonthBudget.ts';

export const NOTIFICATION_TYPES = ['budget_within', 'budget_exceeded'] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface AppNotification {
  /** Deterministic ID for month results: `result-YYYY-MM`. */
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  monthKey: MonthKey;
  /** Configured monthly budget in integer minor units. */
  budgetAmount: number;
  /** Total spending in integer minor units. */
  usedAmount: number;
  createdAt: Date;
  readAt: Date | null;
}

export interface UpsertNotificationInput {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  monthKey: MonthKey;
  budgetAmount: number;
  usedAmount: number;
  createdAt: Date;
}

/** Deterministic Firestore document ID for a month-end budget result. */
export function monthResultNotificationId(monthKey: MonthKey): string {
  return `result-${monthKey}`;
}

/** Deterministic local OS notification identifier for a month-end budget result. */
export function monthResultScheduleId(monthKey: MonthKey): string {
  return `budget-result-${monthKey}`;
}
