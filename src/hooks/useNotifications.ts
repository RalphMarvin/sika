import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';

import { useAuth } from '@/contexts/AuthContext';
import type { AppError } from '@/lib/errors';
import { applyPendingNotifications, type UserLocalState } from '@/local';
import type { AppNotification } from '@/models';
import type { SnapshotMeta } from '@/repositories';
import { getServiceContainer } from '@/services';

export interface UseNotificationsResult {
  notifications: AppNotification[];
  unreadCount: number;
  loading: boolean;
  error: AppError | null;
  retry: () => void;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  remove: (id: string) => Promise<void>;
}

/**
 * Local-first hook powering the Notification Center screen.
 * Hydrates from AsyncStorage cache, subscribes to Firestore `subscribeLatest(uid, 50)`,
 * and overlays pending/failed notification outbox operations so reads and writes
 * work seamlessly offline.
 */
export function useNotifications(maxCount = 50): UseNotificationsResult {
  const { user } = useAuth();
  const uid = user?.uid ?? null;

  const [retryNonce, setRetryNonce] = useState(0);
  const subscriptionKey = uid ? `${uid}:${maxCount}:${retryNonce}` : 'signed-out';
  const [serverState, setServerState] = useState<{
    key: string;
    loaded: boolean;
    error: AppError | null;
  }>(() => ({ key: subscriptionKey, loaded: false, error: null }));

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

  useEffect(() => {
    if (!uid) return;
    getServiceContainer().localStore.hydrate(uid).catch(() => {});
  }, [uid]);

  useEffect(() => {
    if (!uid) return;

    const activeKey = `${uid}:${maxCount}:${retryNonce}`;
    const { repositories, localStore, syncEngine } = getServiceContainer();
    let active = true;

    const unsubscribe = repositories.notification.subscribeLatest(
      uid,
      maxCount,
      (notifications, meta?: SnapshotMeta) => {
        if (!active) return;
        if (meta && !meta.fromCache) {
          syncEngine.notifyServerReachable();
          void localStore.setNotificationsCache(uid, notifications);
        }
        setServerState({ key: activeKey, loaded: true, error: null });
      },
      (err) => {
        if (!active) return;
        setServerState({ key: activeKey, loaded: false, error: err });
      },
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [uid, maxCount, retryNonce]);

  const retry = useCallback(() => {
    setRetryNonce((n) => n + 1);
  }, []);

  const isCurrentKey = serverState.key === subscriptionKey;
  const serverLoaded = isCurrentKey && serverState.loaded;
  const rawError = isCurrentKey ? serverState.error : null;

  const hasCached = Boolean(localState && localState.notificationsUpdatedAt > 0);
  const hasPendingNotifOps = Boolean(
    localState &&
      [...localState.outbox, ...localState.failed].some(
        (op) =>
          op.type === 'createNotification' ||
          op.type === 'markNotificationRead' ||
          op.type === 'markAllNotificationsRead' ||
          op.type === 'deleteNotification',
      ),
  );

  const canRender =
    Boolean(uid) &&
    Boolean(localState?.hydrated) &&
    (hasCached || !isOnline || serverLoaded || hasPendingNotifOps);

  const error =
    rawError && !canRender && isOnline && rawError.code !== 'NETWORK_ERROR'
      ? rawError
      : null;
  const loading = Boolean(uid) && !canRender && error === null;

  const merged = useMemo(() => {
    if (!localState) {
      return { notifications: [] as AppNotification[], unreadCount: 0 };
    }
    return applyPendingNotifications({
      serverNotifications: localState.notifications,
      pendingOps: localState.outbox,
      failedOps: localState.failed,
    });
  }, [localState]);

  const markRead = useCallback(
    async (id: string) => {
      if (!uid) return;
      await getServiceContainer().services.notification.markRead(uid, id);
    },
    [uid],
  );

  const markAllRead = useCallback(async () => {
    if (!uid) return;
    await getServiceContainer().services.notification.markAllRead(uid);
  }, [uid]);

  const remove = useCallback(
    async (id: string) => {
      if (!uid) return;
      await getServiceContainer().services.notification.remove(uid, id);
    },
    [uid],
  );

  return {
    notifications: merged.notifications,
    unreadCount: merged.unreadCount,
    loading,
    error,
    retry,
    markRead,
    markAllRead,
    remove,
  };
}
