import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  type Firestore,
} from 'firebase/firestore';

import { itemRecordConverter } from '../data/converters/index.ts';
import { mapFirebaseError } from '../lib/errors.ts';
import type { ItemRecord, MonthKey, UpsertItemRecordData } from '../models/index.ts';
import type { ErrorCallback, Unsubscribe } from './types.ts';

export interface RecordRepository {
  getForMonth(uid: string, monthKey: MonthKey): Promise<ItemRecord[]>;
  subscribeForMonth(
    uid: string,
    monthKey: MonthKey,
    cb: (records: ItemRecord[]) => void,
    onError?: ErrorCallback,
  ): Unsubscribe;
  upsert(
    uid: string,
    monthKey: MonthKey,
    itemId: string,
    data: UpsertItemRecordData,
  ): Promise<void>;
  markPurchased(
    uid: string,
    monthKey: MonthKey,
    itemId: string,
    actualAmount: number | null,
  ): Promise<void>;
  markUnpurchased(uid: string, monthKey: MonthKey, itemId: string): Promise<void>;
}

export class FirestoreRecordRepository implements RecordRepository {
  private readonly db: Firestore;

  constructor(db: Firestore) {
    this.db = db;
  }

  private recordsCollection(uid: string, monthKey: MonthKey) {
    return collection(this.db, 'users', uid, 'months', monthKey, 'records').withConverter(
      itemRecordConverter,
    );
  }

  private rawRecordDocRef(uid: string, monthKey: MonthKey, itemId: string) {
    return doc(this.db, 'users', uid, 'months', monthKey, 'records', itemId);
  }

  async getForMonth(uid: string, monthKey: MonthKey): Promise<ItemRecord[]> {
    try {
      const snapshot = await getDocs(this.recordsCollection(uid, monthKey));
      return snapshot.docs.map((docSnap) => docSnap.data());
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to load month purchase records.');
    }
  }

  subscribeForMonth(
    uid: string,
    monthKey: MonthKey,
    cb: (records: ItemRecord[]) => void,
    onError?: ErrorCallback,
  ): Unsubscribe {
    return onSnapshot(
      this.recordsCollection(uid, monthKey),
      (snapshot) => {
        cb(snapshot.docs.map((docSnap) => docSnap.data()));
      },
      (error) => {
        onError?.(
          mapFirebaseError(error, 'Failed to subscribe to month purchase records.'),
        );
      },
    );
  }

  async upsert(
    uid: string,
    monthKey: MonthKey,
    itemId: string,
    data: UpsertItemRecordData,
  ): Promise<void> {
    try {
      await setDoc(
        this.rawRecordDocRef(uid, monthKey, itemId),
        {
          itemId,
          monthKey,
          purchased: data.purchased,
          actualAmount: data.actualAmount,
          purchasedAt: data.purchasedAt ? Timestamp.fromDate(data.purchasedAt) : null,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to save purchase record.');
    }
  }

  async markPurchased(
    uid: string,
    monthKey: MonthKey,
    itemId: string,
    actualAmount: number | null,
  ): Promise<void> {
    try {
      await setDoc(
        this.rawRecordDocRef(uid, monthKey, itemId),
        {
          itemId,
          monthKey,
          purchased: true,
          actualAmount,
          purchasedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to mark item as purchased.');
    }
  }

  async markUnpurchased(
    uid: string,
    monthKey: MonthKey,
    itemId: string,
  ): Promise<void> {
    try {
      await setDoc(
        this.rawRecordDocRef(uid, monthKey, itemId),
        {
          itemId,
          monthKey,
          purchased: false,
          actualAmount: null,
          purchasedAt: null,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to unmark item as purchased.');
    }
  }
}
