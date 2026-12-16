import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { applyPendingNotifications, type UserLocalState } from '@/local';
import { getServiceContainer } from '@/services';

/**
 * Live unread notification count for the Home screen bell badge.
 * Driven by `NotificationRepository.subscribeUnreadCount(uid, cb)` when online
 * and seamlessly falls back to the local cache + outbox overlay when offline
 * or when notification mutations are pending sync.
 */
export function useUnreadNotificationCount(): number {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const [serverState, setServerState] = useState<{
    uid: string | null;
    count: number | null;
  }>({ uid: null, count: null });

  const subscribeLocal = useCallback(
    (onStoreChange: () => void) => {
      if (!uid) return () => {};
      return getServiceContainer().localStore.subscribe((changedUid) => {
        if (changedUid === uid) onStoreChange();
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

  useEffect(() => {
    if (!uid) return;

    const { repositories, syncEngine } = getServiceContainer();
    let active = true;

    const unsubscribe = repositories.notification.subscribeUnreadCount(
      uid,
      (count, meta) => {
        if (!active) return;
        if (meta && !meta.fromCache) {
          syncEngine.notifyServerReachable();
          setServerState({ uid, count });
        }
      },
      () => {
        // Non-fatal: fall back to local cache count.
      },
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [uid]);

  const serverCount = serverState.uid === uid ? serverState.count : null;

  return useMemo(() => {
    if (!uid || !localState) return 0;

    const hasPendingNotifOps = [...localState.outbox, ...localState.failed].some(
      (op) =>
        op.type === 'createNotification' ||
        op.type === 'markNotificationRead' ||
        op.type === 'markAllNotificationsRead' ||
        op.type === 'deleteNotification',
    );

    if (!hasPendingNotifOps && serverCount !== null) {
      return serverCount;
    }

    return applyPendingNotifications({
      serverNotifications: localState.notifications,
      pendingOps: localState.outbox,
      failedOps: localState.failed,
    }).unreadCount;
  }, [uid, localState, serverCount]);
}
