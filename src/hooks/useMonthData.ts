import { useCallback, useEffect, useMemo, useState } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import type { AppError } from '@/lib/errors';
import { previousMonthKey } from '@/lib/months';
import {
  buildMonthViewModel,
  type MonthDataViewModel,
} from '@/lib/monthViewModel';
import type { BudgetItem, ItemRecord, MonthBudget, MonthKey } from '@/models';
import { getServiceContainer } from '@/services';
import {
  useSessionStateStore,
  type OptimisticRecordOverride,
} from '@/store/sessionStateStore';

interface RawMonthSnapshot {
  key: string;
  budget: MonthBudget | null;
  budgetLoaded: boolean;
  items: BudgetItem[];
  itemsLoaded: boolean;
  records: ItemRecord[];
  recordsLoaded: boolean;
  previousMonthBudget: MonthBudget | null;
  error: AppError | null;
}

function createEmptySnapshot(key: string): RawMonthSnapshot {
  return {
    key,
    budget: null,
    budgetLoaded: false,
    items: [],
    itemsLoaded: false,
    records: [],
    recordsLoaded: false,
    previousMonthBudget: null,
    error: null,
  };
}

export interface UseMonthDataResult {
  data: MonthDataViewModel | null;
  loading: boolean;
  error: AppError | null;
  retry: () => void;
}

/**
 * Subscribes in real time to the signed-in user's month budget, active items,
 * and month purchase records, merging them with optimistic overrides and
 * computing summary & category breakdown via BudgetService.
 *
 * Always unsubscribes on unmount or when user/month changes, and never leaks
 * data from a previous account.
 */
export function useMonthData(monthKey: MonthKey): UseMonthDataResult {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const optimisticRecords = useSessionStateStore((s) => s.optimisticRecords);

  const [retryNonce, setRetryNonce] = useState(0);
  const subscriptionKey = uid ? `${uid}:${monthKey}:${retryNonce}` : 'signed-out';

  const [snapshot, setSnapshot] = useState<RawMonthSnapshot>(() =>
    createEmptySnapshot(subscriptionKey),
  );

  const retry = useCallback(() => {
    setRetryNonce((n) => n + 1);
  }, []);

  // Subscribe to the 3 real-time Firestore streams for (uid, monthKey).
  // No synchronous setState needed here: `isCurrentSnapshot` compares
  // `snapshot.key === subscriptionKey`, so changing uid/monthKey immediately
  // yields `loading: true` and `data: null` without stale data flashing.
  useEffect(() => {
    if (!uid) {
      return;
    }

    const activeKey = `${uid}:${monthKey}:${retryNonce}`;
    const { repositories } = getServiceContainer();
    let active = true;

    const handleError = (err: AppError) => {
      if (!active) return;
      setSnapshot((prev) => {
        const base = prev.key === activeKey ? prev : createEmptySnapshot(activeKey);
        return { ...base, error: err };
      });
    };

    const unsubBudget = repositories.month.subscribeBudget(
      uid,
      monthKey,
      (budget) => {
        if (!active) return;
        setSnapshot((prev) => {
          const base = prev.key === activeKey ? prev : createEmptySnapshot(activeKey);
          return {
            ...base,
            budget,
            budgetLoaded: true,
            error: null,
            // Clear previousMonthBudget once this month has its own budget.
            previousMonthBudget: budget ? null : base.previousMonthBudget,
          };
        });
      },
      handleError,
    );

    const unsubItems = repositories.item.subscribeActiveInMonth(
      uid,
      monthKey,
      (items) => {
        if (!active) return;
        setSnapshot((prev) => {
          const base = prev.key === activeKey ? prev : createEmptySnapshot(activeKey);
          return { ...base, items, itemsLoaded: true, error: null };
        });
      },
      handleError,
    );

    const unsubRecords = repositories.record.subscribeForMonth(
      uid,
      monthKey,
      (records) => {
        if (!active) return;
        setSnapshot((prev) => {
          const base = prev.key === activeKey ? prev : createEmptySnapshot(activeKey);
          return { ...base, records, recordsLoaded: true, error: null };
        });
      },
      handleError,
    );

    return () => {
      active = false;
      unsubBudget();
      unsubItems();
      unsubRecords();
    };
  }, [uid, monthKey, retryNonce]);

  // Month rollover lookup: only when the current month has no budget document,
  // read the previous month's budget (1 doc read, never auto-writes).
  const needsPrevBudget =
    Boolean(uid) &&
    snapshot.key === subscriptionKey &&
    snapshot.budgetLoaded &&
    snapshot.budget === null;

  useEffect(() => {
    if (!uid || !needsPrevBudget) return;

    let cancelled = false;
    const prevKey = previousMonthKey(monthKey);
    const { repositories } = getServiceContainer();

    repositories.month
      .getBudget(uid, prevKey)
      .then((prevBudget) => {
        if (cancelled) return;
        setSnapshot((prev) => {
          if (prev.key !== subscriptionKey) return prev;
          return { ...prev, previousMonthBudget: prevBudget };
        });
      })
      .catch(() => {
        // Non-fatal: rollover suggestion is optional.
      });

    return () => {
      cancelled = true;
    };
  }, [uid, monthKey, needsPrevBudget, subscriptionKey]);

  const monthOptimisticOverrides = useMemo(() => {
    if (!uid) return {};
    const prefix = `${uid}:${monthKey}:`;
    const filtered: Record<string, OptimisticRecordOverride> = {};
    for (const [k, value] of Object.entries(optimisticRecords)) {
      if (k.startsWith(prefix)) {
        filtered[k.slice(prefix.length)] = value;
      }
    }
    return filtered;
  }, [uid, monthKey, optimisticRecords]);

  const isCurrentSnapshot = snapshot.key === subscriptionKey;
  const allLoaded =
    isCurrentSnapshot &&
    snapshot.budgetLoaded &&
    snapshot.itemsLoaded &&
    snapshot.recordsLoaded;
  const error = isCurrentSnapshot ? snapshot.error : null;
  const loading = Boolean(uid) && !allLoaded && error === null;

  const data = useMemo<MonthDataViewModel | null>(() => {
    if (!uid || !allLoaded) return null;
    const { services } = getServiceContainer();
    return buildMonthViewModel({
      monthKey,
      budget: snapshot.budget,
      previousMonthBudget: snapshot.previousMonthBudget,
      items: snapshot.items,
      records: snapshot.records,
      optimisticOverrides: monthOptimisticOverrides,
      budgetService: services.budget,
    });
  }, [
    uid,
    allLoaded,
    monthKey,
    snapshot.budget,
    snapshot.previousMonthBudget,
    snapshot.items,
    snapshot.records,
    monthOptimisticOverrides,
  ]);

  return { data, loading, error, retry };
}
