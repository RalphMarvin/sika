import { auth, db } from '../lib/firebase.ts';
import {
  FirestoreItemRepository,
  FirestoreMonthRepository,
  FirestoreRecordRepository,
  FirestoreUserRepository,
  type ItemRepository,
  type MonthRepository,
  type RecordRepository,
  type UserRepository,
} from '../repositories/index.ts';
import {
  createFirebaseAuthAdapter,
  FirebaseAuthService,
  type AuthService,
} from './AuthService.ts';
import { BudgetService } from './BudgetService.ts';
import { ItemService } from './ItemService.ts';

export interface ServiceContainer {
  repositories: {
    user: UserRepository;
    item: ItemRepository;
    month: MonthRepository;
    record: RecordRepository;
  };
  services: {
    auth: AuthService;
    budget: BudgetService;
    item: ItemService;
  };
}

let cachedContainer: ServiceContainer | null = null;

/**
 * Lazily constructs repositories and services once so importing modules in tests
 * does not trigger Firebase initialization until runtime code requests the container.
 */
export function getServiceContainer(): ServiceContainer {
  if (cachedContainer) {
    return cachedContainer;
  }

  const user = new FirestoreUserRepository(db);
  const item = new FirestoreItemRepository(db);
  const month = new FirestoreMonthRepository(db);
  const record = new FirestoreRecordRepository(db);

  cachedContainer = {
    repositories: { user, item, month, record },
    services: {
      auth: new FirebaseAuthService(createFirebaseAuthAdapter(auth), user),
      budget: new BudgetService(month),
      item: new ItemService(item, record),
    },
  };

  return cachedContainer;
}
