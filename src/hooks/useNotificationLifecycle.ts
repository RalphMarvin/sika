import { router } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { useAuth } from '@/contexts/AuthContext';
import { currentMonthKey } from '@/lib/months';
import { applyPending } from '@/local';
import { monthResultNotificationId } from '@/models';
import {
  useLastNotificationResponseEvent,
  type NotificationResponseEvent,
} from '@/notifications';
import { getServiceContainer } from '@/services';

const RESCHEDULE_DEBOUNCE_MS = 1_000;

function computeCurrentMonthFingerprint(uid: string): string {
  const { localStore } = getServiceContainer();
  const state = localStore.getState(uid);
  const monthKey = currentMonthKey();
  const serverState = state.months[monthKey] ?? {
    budget: null,
    previousMonthBudget: null,
    items: [],
    records: [],
  };
  const merged = applyPending({
    monthKey,
    serverState,
    pendingOps: state.outbox,
    failedOps: state.failed,
  });

  const budgetPart = merged.budget ? String(merged.budget.totalBudget) : 'none';
  const itemsPart = merged.items
    .map((i) => `${i.id}:${i.budgetedAmount}`)
    .join(',');
  const recordsPart = merged.records
    .filter((r) => r.purchased)
    .map((r) => `${r.itemId}:${r.actualAmount ?? 'null'}`)
    .sort()
    .join(',');

  return `${monthKey}|${budgetPart}|${itemsPart}|${recordsPart}`;
}

/**
 * Coordinates the app's local-notification lifecycle once the user is signed in:
 * 1. Configures the foreground notification handler & Android channel on startup.
 * 2. Runs closed-month catch-up (`finalizeClosedMonths`) on start, on foreground,
 *    and when a notification is received while the app is open.
 * 3. Debounces (~1s) `syncCurrentMonthSchedule` whenever current-month data,
 *    foreground state, or the user's Settings toggle changes.
 * 4. Handles notification taps (both warm listener and cold-start response) by
 *    marking the entry read and navigating to `/notifications`.
 */
export function useNotificationLifecycle(): void {
  const { user, profile, initializing } = useAuth();
  const uid = user?.uid ?? null;
  const enabled = profile?.monthEndNotificationsEnabled ?? true;

  const lastResponse = useLastNotificationResponseEvent();
  const handledResponseIdRef = useRef<string | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastFingerprintRef = useRef<string | null>(null);

  // Configure Android channel and foreground notification handler once at startup.
  useEffect(() => {
    const { notificationScheduler } = getServiceContainer();
    notificationScheduler.configure().catch(() => {});
  }, []);

  const scheduleSyncDebounced = useCallback(
    (activeUid: string, isEnabled: boolean) => {
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        const { services } = getServiceContainer();
        services.notification
          .syncCurrentMonthSchedule(activeUid, { enabled: isEnabled })
          .catch(() => {});
      }, RESCHEDULE_DEBOUNCE_MS);
    },
    [],
  );

  // Run catch-up + initial schedule sync on sign-in / auth ready, on foreground,
  // and when a notification arrives in the foreground.
  useEffect(() => {
    if (initializing || !uid) return;

    const { services, localStore, notificationScheduler } = getServiceContainer();

    const runCatchUpAndSync = () => {
      services.notification.finalizeClosedMonths(uid).catch(() => {});
      services.notification
        .syncCurrentMonthSchedule(uid, { enabled })
        .catch(() => {});
    };

    lastFingerprintRef.current = computeCurrentMonthFingerprint(uid);
    runCatchUpAndSync();

    // Reschedule (debounced ~1s) whenever the current month's budget, items, or records change.
    const unsubLocal = localStore.subscribe((changedUid) => {
      if (changedUid !== uid) return;
      const nextFingerprint = computeCurrentMonthFingerprint(uid);
      if (nextFingerprint === lastFingerprintRef.current) return;
      lastFingerprintRef.current = nextFingerprint;
      scheduleSyncDebounced(uid, enabled);
    });

    const appStateSub = AppState.addEventListener(
      'change',
      (nextState: AppStateStatus) => {
        if (nextState === 'active') {
          runCatchUpAndSync();
        }
      },
    );

    const unsubReceived = notificationScheduler.addReceivedListener(() => {
      services.notification.finalizeClosedMonths(uid).catch(() => {});
    });

    return () => {
      unsubLocal();
      appStateSub.remove();
      unsubReceived();
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [initializing, uid, enabled, scheduleSyncDebounced]);

  const handleNotificationResponse = useCallback(
    (response: NotificationResponseEvent) => {
      if (initializing || !uid) return;
      if (handledResponseIdRef.current === response.identifier) return;
      handledResponseIdRef.current = response.identifier;

      const { services, notificationScheduler } = getServiceContainer();
      const rawNotificationId =
        typeof response.data.notificationId === 'string'
          ? response.data.notificationId
          : typeof response.data.monthKey === 'string'
            ? monthResultNotificationId(response.data.monthKey)
            : null;

      if (rawNotificationId) {
        services.notification.markRead(uid, rawNotificationId).catch(() => {});
      }

      notificationScheduler.clearLastResponse();

      if (rawNotificationId) {
        router.push({
          pathname: '/notifications',
          params: { highlight: rawNotificationId },
        });
      } else {
        router.push('/notifications');
      }
    },
    [initializing, uid],
  );

  // Warm-app notification tap listener.
  useEffect(() => {
    if (initializing || !uid) return;
    const { notificationScheduler } = getServiceContainer();
    return notificationScheduler.addResponseListener(handleNotificationResponse);
  }, [initializing, uid, handleNotificationResponse]);

  // Cold-start notification tap handler (via useLastNotificationResponse).
  useEffect(() => {
    if (initializing || !uid || !lastResponse) return;
    handleNotificationResponse(lastResponse);
  }, [initializing, uid, lastResponse, handleNotificationResponse]);
}
