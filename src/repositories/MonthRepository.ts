import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  type Firestore,
} from 'firebase/firestore';

import { monthBudgetConverter } from '../data/converters/index.ts';
import { mapFirebaseError } from '../lib/errors.ts';
import type { MonthBudget, MonthKey } from '../models/index.ts';
import type { ErrorCallback, Unsubscribe } from './types.ts';

export interface MonthRepository {
  getBudget(uid: string, monthKey: MonthKey): Promise<MonthBudget | null>;
  setBudget(uid: string, monthKey: MonthKey, totalBudget: number): Promise<MonthBudget>;
  subscribeBudget(
    uid: string,
    monthKey: MonthKey,
    cb: (budget: MonthBudget | null) => void,
    onError?: ErrorCallback,
  ): Unsubscribe;
  listBudgets(uid: string, maxCount?: number): Promise<MonthBudget[]>;
}

export class FirestoreMonthRepository implements MonthRepository {
  private readonly db: Firestore;

  constructor(db: Firestore) {
    this.db = db;
  }

  private monthsCollection(uid: string) {
    return collection(this.db, 'users', uid, 'months').withConverter(
      monthBudgetConverter,
    );
  }

  private monthDocRef(uid: string, monthKey: MonthKey) {
    return doc(this.db, 'users', uid, 'months', monthKey).withConverter(
      monthBudgetConverter,
    );
  }

  async getBudget(uid: string, monthKey: MonthKey): Promise<MonthBudget | null> {
    try {
      const snap = await getDoc(this.monthDocRef(uid, monthKey));
      return snap.exists() ? snap.data() : null;
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to load monthly budget.');
    }
  }

  async setBudget(
    uid: string,
    monthKey: MonthKey,
    totalBudget: number,
  ): Promise<MonthBudget> {
    try {
      const ref = this.monthDocRef(uid, monthKey);
      const rawRef = doc(this.db, 'users', uid, 'months', monthKey);

      // Use a transaction so `createdAt` is written only on creation and preserved
      // on updates (matching Firestore security rules).
      await runTransaction(this.db, async (tx) => {
        const existing = await tx.get(ref);
        if (existing.exists()) {
          tx.update(rawRef, {
            totalBudget,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(ref, {
            monthKey,
            totalBudget,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      });

      const snap = await getDoc(ref);
      const now = new Date();
      return snap.exists()
        ? snap.data()
        : {
            monthKey,
            totalBudget,
            createdAt: now,
            updatedAt: now,
          };
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to save monthly budget.');
    }
  }

  subscribeBudget(
    uid: string,
    monthKey: MonthKey,
    cb: (budget: MonthBudget | null) => void,
    onError?: ErrorCallback,
  ): Unsubscribe {
    return onSnapshot(
      this.monthDocRef(uid, monthKey),
      (snap) => {
        cb(snap.exists() ? snap.data() : null);
      },
      (error) => {
        onError?.(mapFirebaseError(error, 'Failed to subscribe to monthly budget.'));
      },
    );
  }

  async listBudgets(uid: string, maxCount = 24): Promise<MonthBudget[]> {
    try {
      const q = query(
        this.monthsCollection(uid),
        orderBy('monthKey', 'desc'),
        limit(maxCount),
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map((docSnap) => docSnap.data());
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to load monthly budgets.');
    }
  }
}
