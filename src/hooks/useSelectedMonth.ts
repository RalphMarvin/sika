import type { MonthKey } from '@/models';
import { useSessionStateStore } from '@/store/sessionStateStore';

export interface SelectedMonthHandle {
  monthKey: MonthKey;
  next: () => void;
  prev: () => void;
  set: (monthKey: MonthKey) => void;
}

/**
 * Shared selected month state across Home, Items, Overview, and modals.
 * Defaults to the current calendar month ("YYYY-MM") and resets on sign-out.
 */
export function useSelectedMonth(): SelectedMonthHandle {
  const monthKey = useSessionStateStore((s) => s.selectedMonth);
  const next = useSessionStateStore((s) => s.nextMonth);
  const prev = useSessionStateStore((s) => s.prevMonth);
  const set = useSessionStateStore((s) => s.setSelectedMonth);

  return { monthKey, next, prev, set };
}
