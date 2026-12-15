import type { Persistence } from 'firebase/auth';

/**
 * TypeScript resolves @firebase/auth's top-level "types" field before the
 * "react-native" export condition, which omits getReactNativePersistence even
 * though Metro bundles the React Native entry point at runtime.
 */
declare module 'firebase/auth' {
  export interface ReactNativeAsyncStorage {
    setItem(key: string, value: string): Promise<void>;
    getItem(key: string): Promise<string | null>;
    removeItem(key: string): Promise<void>;
  }

  export function getReactNativePersistence(
    storage: ReactNativeAsyncStorage,
  ): Persistence;
}
