import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import type { OutboxOp } from '@/local';
import { getServiceContainer } from '@/services';
import type { SyncStatus } from '@/sync';

export interface UseSyncStatusResult {
  isOffline: boolean;
  isFlushing: boolean;
  pendingCount: number;
  failedCount: number;
  failedOps: OutboxOp[];
  justSynced: boolean;
  retryFailedOp: (opId: string) => Promise<void>;
  retryAllFailed: () => Promise<void>;
  discardFailedOp: (opId: string) => Promise<void>;
  triggerFlush: () => void;
}

/**
 * Exposes live connection and background sync state for the signed-in user,
 * plus actions to retry or discard permanently failed outbox operations.
 */
export function useSyncStatus(): UseSyncStatusResult {
  const { user } = useAuth();
  const uid = user?.uid ?? null;

  const [status, setStatus] = useState<SyncStatus>(() =>
    getServiceContainer().syncEngine.getStatus(),
  );
  const [failedOps, setFailedOps] = useState<OutboxOp[]>(() =>
    uid ? getServiceContainer().localStore.getState(uid).failed : [],
  );

  useEffect(() => {
    const { syncEngine, localStore } = getServiceContainer();

    const syncSnapshot = () => {
      setStatus(syncEngine.getStatus());
      setFailedOps(uid ? [...localStore.getState(uid).failed] : []);
    };

    syncSnapshot();

    const unsubEngine = syncEngine.subscribe(() => {
      syncSnapshot();
    });
    const unsubStore = localStore.subscribe((changedUid) => {
      if (!uid || changedUid === uid) {
        syncSnapshot();
      }
    });

    return () => {
      unsubEngine();
      unsubStore();
    };
  }, [uid]);

  const retryFailedOp = useCallback(
    async (opId: string) => {
      if (!uid) return;
      await getServiceContainer().syncEngine.retryFailedOp(uid, opId);
    },
    [uid],
  );

  const retryAllFailed = useCallback(async () => {
    if (!uid) return;
    await getServiceContainer().syncEngine.retryAllFailed(uid);
  }, [uid]);

  const discardFailedOp = useCallback(
    async (opId: string) => {
      if (!uid) return;
      await getServiceContainer().syncEngine.discardFailedOp(uid, opId);
    },
    [uid],
  );

  const triggerFlush = useCallback(() => {
    void getServiceContainer().syncEngine.flush();
  }, []);

  return {
    isOffline: !status.isOnline,
    isFlushing: status.isFlushing,
    pendingCount: status.pendingCount,
    failedCount: status.failedCount,
    failedOps,
    justSynced: status.justSyncedAfterOffline,
    retryFailedOp,
    retryAllFailed,
    discardFailedOp,
    triggerFlush,
  };
}
