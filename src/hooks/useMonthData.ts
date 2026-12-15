import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';

import { useAuth } from '@/contexts/AuthContext';
import type { AppError } from '@/lib/errors';
import { previousMonthKey } from '@/lib/months';
import {
  buildMonthViewModel,
  type MonthDataViewModel,
} from '@/lib/monthViewModel';
import { applyPending, type UserLocalState } from '@/local';
import type { MonthKey } from '@/models';
import type { SnapshotMeta } from '@/repositories';
import { getServiceContainer } from '@/services';

interface ServerLoadFlags {
  key: string;
  budgetLoaded: boolean;
  itemsLoaded: boolean;
  recordsLoaded: boolean;
  error: AppError | null;
}

function createEmptyFlags(key: string): ServerLoadFlags {
  return {
    key,
    budgetLoaded: false,
    itemsLoaded: false,
    recordsLoaded: false,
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
 * Local-first month data hook:
 * - Hydrates the per-uid AsyncStorage read cache and outbox on mount so screens
 *   render immediately even offline after an app restart.
 * - Subscribes to the 3 scoped Firestore real-time streams (`includeMetadataChanges: true`),
 *   persisting authoritative server snapshots into `LocalStore`.
 * - Overlays pending (and un-discarded failed) outbox ops via `applyPending` and
 *   feeds the merged data into the pure `BudgetService` summary & breakdown functions.
 */
export function useMonthData(monthKey: MonthKey): UseMonthDataResult {
  const { user } = useAuth();
  const uid = user?.uid ?? null;

  const [retryNonce, setRetryNonce] = useState(0);

  const subscribeLocal = useCallback(
    (onStoreChange: () => void) => {
      if (!uid) return () => {};
      return getServiceContainer().localStore.subscribe((changedUid) => {
        if (changedUid === uid) {
          onStoreChange();
        }
      });
    },
    [uid],
  );

  const getLocalSnapshot = useCallback((): UserLocalState | null => {
    if (!uid) return null;
    return getServiceContainer().localStore.getState(uid);
  }, [uid]);

  const localState = useSyncExternalStore(
    subscribeLocal,
    getLocalSnapshot,
    getLocalSnapshot,
  );

  const subscribeSync = useCallback((onStoreChange: () => void) => {
    return getServiceContainer().syncEngine.subscribe(onStoreChange);
  }, []);

  const getOnlineSnapshot = useCallback(
    () => getServiceContainer().syncEngine.getStatus().isOnline,
    [],
  );

  const isOnline = useSyncExternalStore(
    subscribeSync,
    getOnlineSnapshot,
    getOnlineSnapshot,
  );

  const subscriptionKey = uid ? `${uid}:${monthKey}:${retryNonce}` : 'signed-out';

  const [flags, setFlags] = useState<ServerLoadFlags>(() =>
    createEmptyFlags(subscriptionKey),
  );

  const retry = useCallback(() => {
    setRetryNonce((n) => n + 1);
  }, []);

  // Hydrate durable local store for the signed-in user on mount / uid change.
  useEffect(() => {
    if (!uid) return;
    const { localStore } = getServiceContainer();
    localStore.hydrate(uid).catch(() => {});
  }, [uid]);

  // Subscribe to the 3 real-time Firestore streams for (uid, monthKey).
  useEffect(() => {
    if (!uid) return;

    const activeKey = `${uid}:${monthKey}:${retryNonce}`;
    const { repositories, localStore, syncEngine } = getServiceContainer();
    let active = true;

    const handleMeta = (meta?: SnapshotMeta) => {
      if (meta && !meta.fromCache) {
        syncEngine.notifyServerReachable();
      }
    };

    const handleError = (err: AppError) => {
      if (!active) return;
      setFlags((prev) => {
        const base = prev.key === activeKey ? prev : createEmptyFlags(activeKey);
        return { ...base, error: err };
      });
    };

    const unsubBudget = repositories.month.subscribeBudget(
      uid,
      monthKey,
      (budget, meta) => {
        if (!active) return;
        handleMeta(meta);

        // Only overwrite the durable read cache with authoritative server snapshots
        // so an empty cold-start in-memory cache while offline never wipes cached data.
        if (!meta?.fromCache) {
          const prevMonthCache = localStore.getState(uid).months[monthKey];
          void localStore.setMonthCache(uid, monthKey, {
            budget,
            previousMonthBudget: budget
              ? null
              : (prevMonthCache?.previousMonthBudget ?? null),
          });
        }

        setFlags((prev) => {
          const base = prev.key === activeKey ? prev : createEmptyFlags(activeKey);
          return { ...base, budgetLoaded: true, error: null };
        });
      },
      handleError,
    );

    const unsubItems = repositories.item.subscribeActiveInMonth(
      uid,
      monthKey,
      (items, meta) => {
        if (!active) return;
        handleMeta(meta);

        if (!meta?.fromCache) {
          void localStore.setMonthCache(uid, monthKey, { items });
        }

        setFlags((prev) => {
          const base = prev.key === activeKey ? prev : createEmptyFlags(activeKey);
          return { ...base, itemsLoaded: true, error: null };
        });
      },
      handleError,
    );

    const unsubRecords = repositories.record.subscribeForMonth(
      uid,
      monthKey,
      (records, meta) => {
        if (!active) return;
        handleMeta(meta);

        if (!meta?.fromCache) {
          void localStore.setMonthCache(uid, monthKey, { records });
        }

        setFlags((prev) => {
          const base = prev.key === activeKey ? prev : createEmptyFlags(activeKey);
          return { ...base, recordsLoaded: true, error: null };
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

  const cachedMonth = localState?.months[monthKey];
  const hasCachedMonth = Boolean(cachedMonth && cachedMonth.updatedAt > 0);
  const isCurrentFlags = flags.key === subscriptionKey;
  const serverAllLoaded =
    isCurrentFlags &&
    flags.budgetLoaded &&
    flags.itemsLoaded &&
    flags.recordsLoaded;

  const canRender =
    Boolean(uid) &&
    Boolean(localState?.hydrated) &&
    (hasCachedMonth ||
      !isOnline ||
      serverAllLoaded ||
      (localState?.outbox.length ?? 0) > 0 ||
      (localState?.failed.length ?? 0) > 0);

  // Month rollover lookup: only when online and current month has no budget doc yet.
  const needsPrevBudget =
    Boolean(uid) &&
    isOnline &&
    serverAllLoaded &&
    (cachedMonth?.budget ?? null) === null;

  useEffect(() => {
    if (!uid || !needsPrevBudget) return;

    let cancelled = false;
    const prevKey = previousMonthKey(monthKey);
    const { repositories, localStore } = getServiceContainer();

    repositories.month
      .getBudget(uid, prevKey)
      .then((prevBudget) => {
        if (cancelled) return;
        void localStore.setMonthCache(uid, monthKey, {
          previousMonthBudget: prevBudget,
        });
      })
      .catch(() => {
        // Non-fatal: rollover suggestion is optional.
      });

    return () => {
      cancelled = true;
    };
  }, [uid, monthKey, needsPrevBudget]);

  const rawError = isCurrentFlags ? flags.error : null;
  // Never replace usable local/offline data with a blocking error card.
  const error =
    rawError && !canRender && isOnline && rawError.code !== 'NETWORK_ERROR'
      ? rawError
      : null;
  const loading = Boolean(uid) && !canRender && error === null;

  const data = useMemo<MonthDataViewModel | null>(() => {
    if (!uid || !localState || !canRender) return null;
    const { services } = getServiceContainer();

    const serverState = cachedMonth ?? {
      budget: null,
      previousMonthBudget: null,
      items: [],
      records: [],
    };

    const merged = applyPending({
      monthKey,
      serverState,
      pendingOps: localState.outbox,
      failedOps: localState.failed,
    });

    return buildMonthViewModel({
      monthKey,
      budget: merged.budget,
      previousMonthBudget: merged.previousMonthBudget,
      items: merged.items,
      records: merged.records,
      itemSyncStatus: merged.itemSyncStatus,
      budgetSyncStatus: merged.budgetSyncStatus,
      budgetService: services.budget,
    });
  }, [uid, localState, canRender, cachedMonth, monthKey]);

  return { data, loading, error, retry };
}
