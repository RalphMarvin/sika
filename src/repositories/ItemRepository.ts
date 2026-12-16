import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  Timestamp,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';

import { budgetItemConverter } from '../data/converters/index.ts';
import { mapFirebaseError } from '../lib/errors.ts';
import { isItemActiveInMonth } from '../lib/months.ts';
import type {
  BudgetItem,
  CreateBudgetItemData,
  MonthKey,
  UpdateBudgetItemData,
} from '../models/index.ts';
import type { ErrorCallback, SnapshotMeta, Unsubscribe } from './types.ts';

export interface ItemRepository {
  create(uid: string, data: CreateBudgetItemData): Promise<BudgetItem>;
  update(
    uid: string,
    itemId: string,
    partial: UpdateBudgetItemData,
    updatedAt?: Date,
  ): Promise<void>;
  get(uid: string, itemId: string): Promise<BudgetItem | null>;
  listAll(uid: string): Promise<BudgetItem[]>;
  subscribeAll(
    uid: string,
    cb: (items: BudgetItem[], meta?: SnapshotMeta) => void,
    onError?: ErrorCallback,
  ): Unsubscribe;
  listActiveInMonth(uid: string, monthKey: MonthKey): Promise<BudgetItem[]>;
  subscribeActiveInMonth(
    uid: string,
    monthKey: MonthKey,
    cb: (items: BudgetItem[], meta?: SnapshotMeta) => void,
    onError?: ErrorCallback,
  ): Unsubscribe;
  /**
   * Soft-removes an item by setting `endMonth` and removing any records
   * from `fromMonthKey` onward in a single batched write.
   */
  softRemoveFromMonth(
    uid: string,
    itemId: string,
    endMonth: MonthKey,
    fromMonthKey: MonthKey,
    updatedAt?: Date,
  ): Promise<void>;
  /**
   * Hard-deletes an item and its per-month records in a single batched write.
   */
  deleteWithRecords(uid: string, itemId: string, currentMonthKey: MonthKey): Promise<void>;
}

/**
 * Query strategy for active items in a month:
 * We query Firestore with `where('startMonth', '<=', monthKey)` +
 * `orderBy('startMonth', 'asc'), orderBy('createdAt', 'asc')` and filter
 * `endMonth` client-side via `isItemActiveInMonth`.
 *
 * Why this approach over a sentinel `endMonth: "9999-12"`:
 * - Persisted documents stay faithful to the domain model (`endMonth: string | null`)
 *   with no sentinel translation leaking into security rules, converters, or queries.
 * - Avoids Firestore's multi-field inequality caveats while still pruning all
 *   future-only items server-side.
 * - A single user's repeating budget list is small (tens of items), so client-side
 *   `endMonth` filtering is negligible.
 * - The composite index `(startMonth ASC, createdAt ASC)` is declared in
 *   `firestore.indexes.json`.
 */
export class FirestoreItemRepository implements ItemRepository {
  private readonly db: Firestore;

  constructor(db: Firestore) {
    this.db = db;
  }

  private itemsCollection(uid: string) {
    return collection(this.db, 'users', uid, 'items').withConverter(budgetItemConverter);
  }

  private itemDocRef(uid: string, itemId: string) {
    return doc(this.db, 'users', uid, 'items', itemId).withConverter(budgetItemConverter);
  }

  private activeItemsQuery(uid: string, monthKey: MonthKey) {
    return query(
      this.itemsCollection(uid),
      where('startMonth', '<=', monthKey),
      orderBy('startMonth', 'asc'),
      orderBy('createdAt', 'asc'),
    );
  }

  async create(uid: string, data: CreateBudgetItemData): Promise<BudgetItem> {
    try {
      const ref = data.id
        ? this.itemDocRef(uid, data.id)
        : doc(this.itemsCollection(uid));
      const createdAt = data.createdAt ?? new Date();
      const updatedAt = data.updatedAt ?? createdAt;

      const item: BudgetItem = {
        id: ref.id,
        name: data.name,
        category: data.category,
        budgetedAmount: data.budgetedAmount,
        isEstimate: data.isEstimate,
        ...(data.note !== undefined ? { note: data.note } : {}),
        startMonth: data.startMonth,
        endMonth: data.endMonth,
        createdAt,
        updatedAt,
      };

      // Idempotent setDoc with merge: replaying the same create op with the same
      // client ID and createdAt succeeds on both initial create and retry.
      await setDoc(ref, item, { merge: true });
      return item;
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to create budget item.');
    }
  }

  async update(
    uid: string,
    itemId: string,
    partial: UpdateBudgetItemData,
    updatedAt?: Date,
  ): Promise<void> {
    try {
      const updates: Record<string, unknown> = {
        updatedAt: updatedAt ? Timestamp.fromDate(updatedAt) : Timestamp.now(),
      };
      if (partial.name !== undefined) updates.name = partial.name;
      if (partial.category !== undefined) updates.category = partial.category;
      if (partial.budgetedAmount !== undefined) {
        updates.budgetedAmount = partial.budgetedAmount;
      }
      if (partial.isEstimate !== undefined) updates.isEstimate = partial.isEstimate;
      if (partial.note !== undefined) {
        updates.note = partial.note === null ? deleteField() : partial.note;
      }
      if (partial.startMonth !== undefined) updates.startMonth = partial.startMonth;
      if (partial.endMonth !== undefined) updates.endMonth = partial.endMonth;

      // Omit createdAt so Firestore merge preserves the existing createdAt value.
      await setDoc(doc(this.db, 'users', uid, 'items', itemId), updates, {
        merge: true,
      });
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to update budget item.');
    }
  }

  async get(uid: string, itemId: string): Promise<BudgetItem | null> {
    try {
      const snap = await getDoc(this.itemDocRef(uid, itemId));
      return snap.exists() ? snap.data() : null;
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to load budget item.');
    }
  }

  async listAll(uid: string): Promise<BudgetItem[]> {
    try {
      const snapshot = await getDocs(this.itemsCollection(uid));
      return snapshot.docs.map((docSnap) => docSnap.data());
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to load budget items.');
    }
  }

  subscribeAll(
    uid: string,
    cb: (items: BudgetItem[], meta?: SnapshotMeta) => void,
    onError?: ErrorCallback,
  ): Unsubscribe {
    return onSnapshot(
      this.itemsCollection(uid),
      { includeMetadataChanges: true },
      (snapshot) => {
        cb(snapshot.docs.map((docSnap) => docSnap.data()), {
          fromCache: snapshot.metadata.fromCache,
          hasPendingWrites: snapshot.metadata.hasPendingWrites,
        });
      },
      (error) => onError?.(mapFirebaseError(error, 'Failed to load budget items.')),
    );
  }

  async listActiveInMonth(uid: string, monthKey: MonthKey): Promise<BudgetItem[]> {
    try {
      const snapshot = await getDocs(this.activeItemsQuery(uid, monthKey));
      return snapshot.docs
        .map((docSnap) => docSnap.data())
        .filter((item) => isItemActiveInMonth(item, monthKey));
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to load budget items.');
    }
  }

  subscribeActiveInMonth(
    uid: string,
    monthKey: MonthKey,
    cb: (items: BudgetItem[], meta?: SnapshotMeta) => void,
    onError?: ErrorCallback,
  ): Unsubscribe {
    return onSnapshot(
      this.activeItemsQuery(uid, monthKey),
      { includeMetadataChanges: true },
      (snapshot) => {
        const items = snapshot.docs
          .map((docSnap) => docSnap.data())
          .filter((item) => isItemActiveInMonth(item, monthKey));
        cb(items, {
          fromCache: snapshot.metadata.fromCache,
          hasPendingWrites: snapshot.metadata.hasPendingWrites,
        });
      },
      (error) => {
        onError?.(mapFirebaseError(error, 'Failed to subscribe to budget items.'));
      },
    );
  }

  async softRemoveFromMonth(
    uid: string,
    itemId: string,
    endMonth: MonthKey,
    fromMonthKey: MonthKey,
    updatedAt?: Date,
  ): Promise<void> {
    try {
      const itemRef = doc(this.db, 'users', uid, 'items', itemId);
      const existingSnap = await getDoc(itemRef);

      const monthsSnap = await getDocs(collection(this.db, 'users', uid, 'months'));
      const monthKeys = new Set<MonthKey>([fromMonthKey]);
      for (const monthDoc of monthsSnap.docs) {
        if (monthDoc.id >= fromMonthKey) {
          monthKeys.add(monthDoc.id);
        }
      }

      const batch = writeBatch(this.db);
      if (existingSnap.exists()) {
        batch.update(itemRef, {
          endMonth,
          updatedAt: updatedAt ? Timestamp.fromDate(updatedAt) : Timestamp.now(),
        });
      }
      for (const mk of monthKeys) {
        batch.delete(doc(this.db, 'users', uid, 'months', mk, 'records', itemId));
      }
      await batch.commit();
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to remove budget item.');
    }
  }

  async deleteWithRecords(
    uid: string,
    itemId: string,
    currentMonthKey: MonthKey,
  ): Promise<void> {
    try {
      const monthsSnap = await getDocs(collection(this.db, 'users', uid, 'months'));
      const monthKeys = new Set<MonthKey>([currentMonthKey]);
      for (const monthDoc of monthsSnap.docs) {
        monthKeys.add(monthDoc.id);
      }

      const batch = writeBatch(this.db);
      batch.delete(doc(this.db, 'users', uid, 'items', itemId));
      for (const mk of monthKeys) {
        batch.delete(doc(this.db, 'users', uid, 'months', mk, 'records', itemId));
      }
      await batch.commit();
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to delete budget item.');
    }
  }
}
