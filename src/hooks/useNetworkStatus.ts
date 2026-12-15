import * as Network from 'expo-network';

export interface NetworkStatus {
  isOffline: boolean;
}

/**
 * Tracks device connectivity via expo-network. Treats undefined initial states
 * as online so launch does not flash a false offline banner.
 */
export function useNetworkStatus(): NetworkStatus {
  const state = Network.useNetworkState();
  const isOffline =
    state.isConnected === false || state.isInternetReachable === false;
  return { isOffline };
}
