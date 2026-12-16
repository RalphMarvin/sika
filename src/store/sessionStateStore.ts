import { create } from 'zustand';

import { currentMonthKey, isValidMonthKey, nextMonthKey, previousMonthKey } from '../lib/months';
import type { MonthKey } from '../models';

export interface OptimisticRecordOverride {
  purchased: boolean;
  actualAmount: number | null;
  purchasedAt: Date | null;
}

export function makeOptimisticKey(
  uid: string,
  monthKey: MonthKey,
  itemId: string,
): string {
  return `${uid}:${monthKey}:${itemId}`;
}

interface SessionState {
  selectedMonth: MonthKey;
  optimisticRecords: Record<string, OptimisticRecordOverride>;
  pendingNotificationPrompt: boolean;

  setSelectedMonth: (monthKey: MonthKey) => void;
  nextMonth: () => void;
  prevMonth: () => void;
  setOptimisticRecord: (
    uid: string,
    monthKey: MonthKey,
    itemId: string,
    override: OptimisticRecordOverride,
  ) => void;
  clearOptimisticRecord: (uid: string, monthKey: MonthKey, itemId: string) => void;
  setPendingNotificationPrompt: (pending: boolean) => void;
  resetSessionState: () => void;
}

export const useSessionStateStore = create<SessionState>((set) => ({
  selectedMonth: currentMonthKey(),
  optimisticRecords: {},
  pendingNotificationPrompt: false,

  setSelectedMonth: (monthKey) => {
    if (!isValidMonthKey(monthKey)) return;
    set({ selectedMonth: monthKey });
  },

  nextMonth: () =>
    set((state) => ({
      selectedMonth: nextMonthKey(state.selectedMonth),
    })),

  prevMonth: () =>
    set((state) => ({
      selectedMonth: previousMonthKey(state.selectedMonth),
    })),

  setOptimisticRecord: (uid, monthKey, itemId, override) =>
    set((state) => ({
      optimisticRecords: {
        ...state.optimisticRecords,
        [makeOptimisticKey(uid, monthKey, itemId)]: override,
      },
    })),

  clearOptimisticRecord: (uid, monthKey, itemId) =>
    set((state) => {
      const key = makeOptimisticKey(uid, monthKey, itemId);
      if (!(key in state.optimisticRecords)) return state;
      const next = { ...state.optimisticRecords };
      delete next[key];
      return { optimisticRecords: next };
    }),

  setPendingNotificationPrompt: (pending) =>
    set({ pendingNotificationPrompt: pending }),

  resetSessionState: () =>
    set({
      selectedMonth: currentMonthKey(),
      optimisticRecords: {},
      pendingNotificationPrompt: false,
    }),
}));
