import NetInfo from '@react-native-community/netinfo';
import { useEffect, useState } from 'react';

import { isNetInfoOnline } from '@/sync';

export interface NetworkStatus {
  isOffline: boolean;
}

/**
 * Tracks device connectivity via `@react-native-community/netinfo` (Expo Go compatible).
 * Treats unknown initial state as online so launch does not flash a false offline banner.
 */
export function useNetworkStatus(): NetworkStatus {
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    let active = true;
    NetInfo.fetch()
      .then((state) => {
        if (!active) return;
        setIsOffline(!isNetInfoOnline(state));
      })
      .catch(() => {});

    const unsub = NetInfo.addEventListener((state) => {
      if (!active) return;
      setIsOffline(!isNetInfoOnline(state));
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  return { isOffline };
}
