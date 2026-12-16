import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';

import { auth, db } from '../lib/firebase.ts';
import { LocalStore } from '../local/index.ts';
import {
  ExpoNotificationScheduler,
  type NotificationScheduler,
} from '../notifications/index.ts';
import {
  FirestoreItemRepository,
  FirestoreMonthRepository,
  FirestoreNotificationRepository,
  FirestoreRecordRepository,
  FirestoreUserRepository,
  type ItemRepository,
  type MonthRepository,
  type NotificationRepository,
  type RecordRepository,
  type UserRepository,
} from '../repositories/index.ts';
import {
  SyncEngine,
  type AppStateAdapter,
  type NetInfoAdapter,
} from '../sync/index.ts';
import {
  createFirebaseAuthAdapter,
  FirebaseAuthService,
  type AuthService,
} from './AuthService.ts';
import { BudgetService } from './BudgetService.ts';
import { ItemService } from './ItemService.ts';
import { NotificationService } from './NotificationService.ts';

export interface ServiceContainer {
  localStore: LocalStore;
  syncEngine: SyncEngine;
  notificationScheduler: NotificationScheduler;
  repositories: {
    user: UserRepository;
    item: ItemRepository;
    month: MonthRepository;
    record: RecordRepository;
    notification: NotificationRepository;
  };
  services: {
    auth: AuthService;
    budget: BudgetService;
    item: ItemService;
    notification: NotificationService;
  };
}

let cachedContainer: ServiceContainer | null = null;

function createStaticNetInfoAdapter(): NetInfoAdapter {
  return {
    addEventListener(listener) {
      return NetInfo.addEventListener((state) => {
        listener({
          isConnected: state.isConnected,
          isInternetReachable: state.isInternetReachable,
        });
      });
    },
    async fetch() {
      const state = await NetInfo.fetch();
      return {
        isConnected: state.isConnected,
        isInternetReachable: state.isInternetReachable,
      };
    },
  };
}

function createStaticAppStateAdapter(): AppStateAdapter {
  return {
    addEventListener(listener) {
      const sub = AppState.addEventListener('change', (nextState) => {
        listener(nextState);
      });
      return () => sub.remove();
    },
  };
}

/**
 * Lazily constructs repositories, local persistence, sync engine, and services once
 * so importing modules in tests does not trigger Firebase initialization until runtime
 * code requests the container.
 */
export function getServiceContainer(): ServiceContainer {
  if (cachedContainer) {
    return cachedContainer;
  }

  const user = new FirestoreUserRepository(db);
  const item = new FirestoreItemRepository(db);
  const month = new FirestoreMonthRepository(db);
  const record = new FirestoreRecordRepository(db);
  const notification = new FirestoreNotificationRepository(db);
  const notificationScheduler = new ExpoNotificationScheduler();

  const localStore = new LocalStore(AsyncStorage);
  const syncEngine = new SyncEngine({
    localStore,
    repositories: { item, month, record, notification },
    netInfo: createStaticNetInfoAdapter(),
    appState: createStaticAppStateAdapter(),
  });
  syncEngine.start();

  const notificationService = new NotificationService({
    notificationRepo: notification,
    monthRepo: month,
    itemRepo: item,
    recordRepo: record,
    localStore,
    syncEngine,
    scheduler: notificationScheduler,
  });

  cachedContainer = {
    localStore,
    syncEngine,
    notificationScheduler,
    repositories: { user, item, month, record, notification },
    services: {
      auth: new FirebaseAuthService(createFirebaseAuthAdapter(auth), user),
      budget: new BudgetService(month, localStore, syncEngine),
      item: new ItemService(item, record, localStore, syncEngine),
      notification: notificationService,
    },
  };

  return cachedContainer;
}
