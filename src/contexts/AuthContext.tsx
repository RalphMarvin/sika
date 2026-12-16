import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import type { UserProfile } from '@/models';
import {
  getServiceContainer,
  type AuthService,
  type AuthUser,
} from '@/services';
import { useSessionStateStore } from '@/store/sessionStateStore';

export interface AuthContextValue {
  user: AuthUser | null;
  profile: UserProfile | null;
  initializing: boolean;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  updateName: (name: string) => Promise<void>;
  updateMonthEndNotificationsEnabled: (enabled: boolean) => Promise<void>;
  updateEmail: (newEmail: string, currentPassword: string) => Promise<void>;
  updatePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  deleteAccount: (currentPassword: string) => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  children: React.ReactNode;
  authService?: AuthService;
}

export function AuthProvider({ children, authService }: AuthProviderProps) {
  const service = useMemo<AuthService>(
    () => authService ?? getServiceContainer().services.auth,
    [authService],
  );

  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    let lastUid: string | null = null;
    const { syncEngine, localStore } = getServiceContainer();
    const unsubscribe = service.subscribeAuthState((nextUser) => {
      const nextUid = nextUser?.uid ?? null;
      if (nextUid !== lastUid) {
        if (lastUid) {
          localStore.unloadUserInMemory(lastUid);
        }
        useSessionStateStore.getState().resetSessionState();
        syncEngine.setActiveUser(nextUid);
        lastUid = nextUid;
      }
      setUser(nextUser);
      if (!nextUser) {
        setProfile(null);
      }
      setInitializing(false);
    });
    return unsubscribe;
  }, [service]);

  useEffect(() => {
    if (!user) {
      return;
    }

    const unsubscribe = service.subscribeProfile(
      user.uid,
      (nextProfile) => {
        setProfile(nextProfile);
      },
      () => {
        // Subscription errors are non-fatal for auth state; keep existing state.
      },
    );

    return unsubscribe;
  }, [service, user]);

  // Reconcile Firestore profile email after a verified email change takes effect.
  useEffect(() => {
    if (!user || !profile) return;
    service.reconcileProfileEmail(user, profile).catch(() => {
      // Non-fatal: will retry on the next auth refresh or foreground resume.
    });
  }, [service, user, profile]);

  // Refresh the auth user when returning to the foreground (e.g. after confirming
  // an email change link in an external mail app).
  useEffect(() => {
    if (!user) return;
    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        service
          .reloadCurrentUser()
          .then((refreshed) => {
            if (refreshed) {
              setUser(refreshed);
            }
          })
          .catch(() => {});
      }
    };
    const sub = AppState.addEventListener('change', handleAppStateChange);
    return () => sub.remove();
  }, [service, user]);

  const signUp = useCallback(
    async (name: string, email: string, password: string) => {
      const result = await service.signUp(name, email, password);
      setUser(result.user);
      setProfile(result.profile);
    },
    [service],
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      const signedInUser = await service.signIn(email, password);
      setUser(signedInUser);
    },
    [service],
  );

  const signOut = useCallback(async () => {
    const currentUid = user?.uid ?? null;
    const { syncEngine, localStore, services } = getServiceContainer();
    syncEngine.setActiveUser(null);
    // Cancel all scheduled local notifications so one user's budget summary can
    // never fire for another account on this device.
    await services.notification.cancelAllScheduled();
    await service.signOut();
    if (currentUid) {
      // Keep the user's persisted outbox on disk so unsynced changes sync on next sign-in.
      localStore.unloadUserInMemory(currentUid);
    }
    useSessionStateStore.getState().resetSessionState();
    setUser(null);
    setProfile(null);
  }, [service, user]);

  const sendPasswordReset = useCallback(
    async (email: string) => {
      await service.sendPasswordReset(email);
    },
    [service],
  );

  const updateName = useCallback(
    async (name: string) => {
      await service.updateName(name);
      const trimmed = name.trim();
      setUser((prev) => (prev ? { ...prev, displayName: trimmed } : prev));
      setProfile((prev) => (prev ? { ...prev, name: trimmed } : prev));
    },
    [service],
  );

  const updateMonthEndNotificationsEnabled = useCallback(
    async (enabled: boolean) => {
      await service.updateMonthEndNotificationsEnabled(enabled);
      setProfile((prev) =>
        prev ? { ...prev, monthEndNotificationsEnabled: enabled } : prev,
      );
      const { services } = getServiceContainer();
      if (!enabled) {
        await services.notification.cancelAllScheduled();
      } else if (user?.uid) {
        await services.notification
          .syncCurrentMonthSchedule(user.uid, { enabled: true })
          .catch(() => {});
      }
    },
    [service, user],
  );

  const updateEmail = useCallback(
    async (newEmail: string, currentPassword: string) => {
      await service.updateEmail(newEmail, currentPassword);
    },
    [service],
  );

  const updatePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      await service.updatePassword(currentPassword, newPassword);
    },
    [service],
  );

  const deleteAccount = useCallback(
    async (currentPassword: string) => {
      const currentUid = user?.uid ?? null;
      const { syncEngine, localStore, services } = getServiceContainer();
      syncEngine.setActiveUser(null);
      await services.notification.cancelAllScheduled();
      await service.deleteAccount(currentPassword);
      if (currentUid) {
        await localStore.clearUser(currentUid);
      }
      useSessionStateStore.getState().resetSessionState();
      setUser(null);
      setProfile(null);
    },
    [service, user],
  );

  const refreshUser = useCallback(async () => {
    const refreshed = await service.reloadCurrentUser();
    if (refreshed) {
      setUser(refreshed);
    }
  }, [service]);

  const activeProfile = user ? profile : null;

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile: activeProfile,
      initializing,
      signUp,
      signIn,
      signOut,
      sendPasswordReset,
      updateName,
      updateMonthEndNotificationsEnabled,
      updateEmail,
      updatePassword,
      deleteAccount,
      refreshUser,
    }),
    [
      user,
      activeProfile,
      initializing,
      signUp,
      signIn,
      signOut,
      sendPasswordReset,
      updateName,
      updateMonthEndNotificationsEnabled,
      updateEmail,
      updatePassword,
      deleteAccount,
      refreshUser,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return ctx;
}
