import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';

import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';

import {
  FirestoreItemRepository,
  FirestoreMonthRepository,
  FirestoreRecordRepository,
  FirestoreUserRepository,
} from '../src/repositories/index.ts';
import { BudgetService } from '../src/services/BudgetService.ts';
import { ItemService } from '../src/services/ItemService.ts';

const PROJECT_ID = 'sika-rules-test';
const RULES_PATH = resolve(process.cwd(), 'firestore.rules');

let testEnv: RulesTestEnvironment;

function makeServices(db: Firestore) {
  const userRepo = new FirestoreUserRepository(db);
  const itemRepo = new FirestoreItemRepository(db);
  const monthRepo = new FirestoreMonthRepository(db);
  const recordRepo = new FirestoreRecordRepository(db);
  const budgetService = new BudgetService(monthRepo);
  const itemService = new ItemService(itemRepo, recordRepo);
  return { userRepo, itemRepo, monthRepo, recordRepo, budgetService, itemService };
}

describe('Firestore security rules against real Sika queries', () => {
  before(async () => {
    const [host, portStr] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        host,
        port: Number(portStr),
        rules: readFileSync(RULES_PATH, 'utf8'),
      },
    });
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  after(async () => {
    await testEnv.cleanup();
  });

  it('allows full owner lifecycle: sign up, set/update budget, add/update/tick/remove item, delete account', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore() as unknown as Firestore;
    const { userRepo, itemRepo, monthRepo, recordRepo, budgetService, itemService } =
      makeServices(aliceDb);

    // 1. Sign up: create and update profile
    const profile = await assertSucceeds(
      userRepo.create({ uid: 'alice', name: 'Alice K', email: 'alice@example.com' }),
    );
    assert.equal(profile.name, 'Alice K');
    await assertSucceeds(userRepo.update('alice', { name: 'Alice Mensah' }));
    const updatedProfile = await assertSucceeds(userRepo.get('alice'));
    assert.equal(updatedProfile?.name, 'Alice Mensah');

    // 2. Create and update monthly budget (create + transaction update + listBudgets)
    const novBudget = await assertSucceeds(
      budgetService.createOrUpdateMonthBudget('alice', '2026-11', 420000),
    );
    assert.equal(novBudget.totalBudget, 420000);
    const updatedNovBudget = await assertSucceeds(
      budgetService.createOrUpdateMonthBudget('alice', '2026-11', 450000),
    );
    assert.equal(updatedNovBudget.totalBudget, 450000);
    const budgets = await assertSucceeds(monthRepo.listBudgets('alice'));
    assert.equal(budgets.length, 1);

    // 3. Add item, list active items, update item (including clearing note)
    const rice = await assertSucceeds(
      itemService.addItem('alice', '2026-11', {
        name: 'Rice 5kg',
        category: 'food',
        budgetedAmount: 42000,
        isEstimate: false,
        note: 'Long grain',
      }),
    );
    const activeNov = await assertSucceeds(itemRepo.listActiveInMonth('alice', '2026-11'));
    assert.equal(activeNov.length, 1);
    await assertSucceeds(itemService.updateItem('alice', rice.id, { note: null }));

    // 4. Tick and untick item, read month records
    await assertSucceeds(itemService.markPurchased('alice', rice.id, '2026-11', 41500));
    const recordsNov = await assertSucceeds(recordRepo.getForMonth('alice', '2026-11'));
    assert.equal(recordsNov.length, 1);
    assert.equal(recordsNov[0].purchased, true);
    assert.equal(recordsNov[0].actualAmount, 41500);

    await assertSucceeds(itemService.unmarkPurchased('alice', rice.id, '2026-11'));

    // 5. Soft-remove item in next month (preserves Nov, ends before Dec)
    await assertSucceeds(itemService.removeItem('alice', rice.id, '2026-12'));
    const activeDec = await assertSucceeds(itemRepo.listActiveInMonth('alice', '2026-12'));
    assert.equal(activeDec.length, 0);

    // 6. Delete account data (lists items, months, records, and batch deletes everything)
    await assertSucceeds(userRepo.deleteAllUserData('alice'));
    const deletedProfile = await assertSucceeds(userRepo.get('alice'));
    assert.equal(deletedProfile, null);
  });

  it('denies unauthenticated and cross-user reads and writes', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore() as unknown as Firestore;
    const { userRepo, budgetService, itemService } = makeServices(aliceDb);

    await userRepo.create({ uid: 'alice', name: 'Alice', email: 'alice@example.com' });
    await budgetService.createOrUpdateMonthBudget('alice', '2026-12', 500000);
    const item = await itemService.addItem('alice', '2026-12', {
      name: 'Electricity',
      category: 'utilities',
      budgetedAmount: 60000,
      isEstimate: true,
    });
    await itemService.markPurchased('alice', item.id, '2026-12', 58000);

    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const anonDb = testEnv.unauthenticatedContext().firestore();

    // Cross-user (Bob -> Alice)
    await assertFails(getDoc(doc(bobDb, 'users', 'alice')));
    await assertFails(getDocs(collection(bobDb, 'users', 'alice', 'items')));
    await assertFails(getDoc(doc(bobDb, 'users', 'alice', 'months', '2026-12')));
    await assertFails(
      getDocs(collection(bobDb, 'users', 'alice', 'months', '2026-12', 'records')),
    );
    await assertFails(
      setDoc(doc(bobDb, 'users', 'alice', 'months', '2026-12'), {
        monthKey: '2026-12',
        totalBudget: 1000,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    // Unauthenticated
    await assertFails(getDoc(doc(anonDb, 'users', 'alice')));
    await assertFails(getDocs(collection(anonDb, 'users', 'alice', 'items')));
  });

  it('rejects invalid payloads (negative amounts, bad category, bad monthKey)', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();

    await assertFails(
      setDoc(doc(aliceDb, 'users', 'alice', 'items', 'bad-amount'), {
        name: 'Bad',
        category: 'food',
        budgetedAmount: -100,
        isEstimate: false,
        startMonth: '2026-12',
        endMonth: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    await assertFails(
      setDoc(doc(aliceDb, 'users', 'alice', 'items', 'bad-cat'), {
        name: 'Bad',
        category: 'luxury',
        budgetedAmount: 100,
        isEstimate: false,
        startMonth: '2026-12',
        endMonth: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    await assertFails(
      setDoc(doc(aliceDb, 'users', 'alice', 'months', '2026-13'), {
        monthKey: '2026-13',
        totalBudget: 10000,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('enforces owner-only access, create validation, readAt-only updates, and delete on notifications', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const notifRef = doc(aliceDb, 'users', 'alice', 'notifications', 'result-2026-04');

    // Valid create by owner
    await assertSucceeds(
      setDoc(notifRef, {
        id: 'result-2026-04',
        type: 'budget_within',
        title: 'You stayed within budget! 🎉',
        body: 'Great discipline!',
        monthKey: '2026-04',
        budgetAmount: 100000,
        usedAmount: 85000,
        createdAt: serverTimestamp(),
        readAt: null,
      }),
    );

    // Cross-user read/write denied
    await assertFails(
      getDoc(doc(bobDb, 'users', 'alice', 'notifications', 'result-2026-04')),
    );

    // Invalid notification type rejected
    await assertFails(
      setDoc(doc(aliceDb, 'users', 'alice', 'notifications', 'result-2026-05'), {
        id: 'result-2026-05',
        type: 'unknown_type',
        title: 'Bad',
        body: 'Bad',
        monthKey: '2026-05',
        budgetAmount: 1000,
        usedAmount: 500,
        createdAt: serverTimestamp(),
        readAt: null,
      }),
    );

    // Owner can update readAt only
    await assertSucceeds(updateDoc(notifRef, { readAt: serverTimestamp() }));

    // Updating title or body is rejected (snapshot immutability)
    await assertFails(updateDoc(notifRef, { title: 'Tampered' }));

    // Owner can delete
    await assertSucceeds(deleteDoc(notifRef));
  });
});
