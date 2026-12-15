import type { MonthKey } from './MonthBudget.ts';

export interface ItemRecord {
  itemId: string;
  monthKey: MonthKey;
  purchased: boolean;
  /** Actual amount spent in integer minor units, or null when not set. */
  actualAmount: number | null;
  purchasedAt: Date | null;
  updatedAt: Date;
}

export interface UpsertItemRecordData {
  purchased: boolean;
  actualAmount: number | null;
  purchasedAt: Date | null;
}
