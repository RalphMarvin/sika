/** YYYY-MM string, e.g. '2026-12' */
export type MonthKey = string;

export interface MonthBudget {
  monthKey: MonthKey;
  /** Total budget for the month in integer minor units (e.g. cents/pesewas). */
  totalBudget: number;
  createdAt: Date;
  updatedAt: Date;
}
