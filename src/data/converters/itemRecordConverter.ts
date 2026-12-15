import type {
  DocumentData,
  FirestoreDataConverter,
  QueryDocumentSnapshot,
  SnapshotOptions,
  Timestamp,
  WithFieldValue,
} from 'firebase/firestore';

import type { ItemRecord, MonthKey } from '../../models/index.ts';
import {
  dateToFirestoreTimestamp,
  nullableDateToFirestoreTimestamp,
  nullableTimestampToDate,
  timestampToDate,
} from './timestamp.ts';

export interface ItemRecordDoc extends DocumentData {
  itemId: string;
  monthKey: MonthKey;
  purchased: boolean;
  actualAmount: number | null;
  purchasedAt: Timestamp | null;
  updatedAt: Timestamp;
}

export const itemRecordConverter: FirestoreDataConverter<ItemRecord, ItemRecordDoc> = {
  toFirestore(record: WithFieldValue<ItemRecord>): WithFieldValue<ItemRecordDoc> {
    return {
      itemId: record.itemId,
      monthKey: record.monthKey,
      purchased: record.purchased,
      actualAmount: record.actualAmount,
      purchasedAt: nullableDateToFirestoreTimestamp(record.purchasedAt),
      updatedAt: dateToFirestoreTimestamp(record.updatedAt),
    };
  },

  fromFirestore(
    snapshot: QueryDocumentSnapshot<ItemRecordDoc>,
    options?: SnapshotOptions,
  ): ItemRecord {
    const data = snapshot.data(options);
    return {
      itemId: data.itemId ?? snapshot.id,
      monthKey: data.monthKey,
      purchased: Boolean(data.purchased),
      actualAmount: typeof data.actualAmount === 'number' ? data.actualAmount : null,
      purchasedAt: nullableTimestampToDate(data.purchasedAt),
      updatedAt: timestampToDate(data.updatedAt),
    };
  },
};
