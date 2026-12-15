import type {
  DocumentData,
  FirestoreDataConverter,
  QueryDocumentSnapshot,
  SnapshotOptions,
  Timestamp,
  WithFieldValue,
} from 'firebase/firestore';

import type { MonthBudget, MonthKey } from '../../models/index.ts';
import { dateToFirestoreTimestamp, timestampToDate } from './timestamp.ts';

export interface MonthBudgetDoc extends DocumentData {
  monthKey: MonthKey;
  totalBudget: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export const monthBudgetConverter: FirestoreDataConverter<MonthBudget, MonthBudgetDoc> = {
  toFirestore(budget: WithFieldValue<MonthBudget>): WithFieldValue<MonthBudgetDoc> {
    return {
      monthKey: budget.monthKey,
      totalBudget: budget.totalBudget,
      createdAt: dateToFirestoreTimestamp(budget.createdAt),
      updatedAt: dateToFirestoreTimestamp(budget.updatedAt),
    };
  },

  fromFirestore(
    snapshot: QueryDocumentSnapshot<MonthBudgetDoc>,
    options?: SnapshotOptions,
  ): MonthBudget {
    const data = snapshot.data(options);
    return {
      monthKey: data.monthKey ?? snapshot.id,
      totalBudget: data.totalBudget,
      createdAt: timestampToDate(data.createdAt),
      updatedAt: timestampToDate(data.updatedAt),
    };
  },
};
