import type {
  DocumentData,
  FirestoreDataConverter,
  QueryDocumentSnapshot,
  SnapshotOptions,
  Timestamp,
  WithFieldValue,
} from 'firebase/firestore';

import {
  BUDGET_CATEGORIES,
  type BudgetCategory,
  type BudgetItem,
  type MonthKey,
} from '../../models/index.ts';
import { dateToFirestoreTimestamp, timestampToDate } from './timestamp.ts';

export interface BudgetItemDoc extends DocumentData {
  name: string;
  category: BudgetCategory;
  budgetedAmount: number;
  isEstimate: boolean;
  note?: string;
  startMonth: MonthKey;
  endMonth: MonthKey | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

function isBudgetCategory(value: unknown): value is BudgetCategory {
  return (
    typeof value === 'string' &&
    (BUDGET_CATEGORIES as readonly string[]).includes(value)
  );
}

export const budgetItemConverter: FirestoreDataConverter<BudgetItem, BudgetItemDoc> = {
  toFirestore(item: WithFieldValue<BudgetItem>): WithFieldValue<BudgetItemDoc> {
    const doc: WithFieldValue<BudgetItemDoc> = {
      name: item.name,
      category: item.category,
      budgetedAmount: item.budgetedAmount,
      isEstimate: item.isEstimate,
      startMonth: item.startMonth,
      endMonth: item.endMonth,
      createdAt: dateToFirestoreTimestamp(item.createdAt),
      updatedAt: dateToFirestoreTimestamp(item.updatedAt),
    };
    if (item.note !== undefined) {
      doc.note = item.note;
    }
    return doc;
  },

  fromFirestore(
    snapshot: QueryDocumentSnapshot<BudgetItemDoc>,
    options?: SnapshotOptions,
  ): BudgetItem {
    const data = snapshot.data(options);
    return {
      id: snapshot.id,
      name: data.name,
      category: isBudgetCategory(data.category) ? data.category : 'other',
      budgetedAmount: data.budgetedAmount,
      isEstimate: Boolean(data.isEstimate),
      note: typeof data.note === 'string' && data.note.length > 0 ? data.note : undefined,
      startMonth: data.startMonth,
      endMonth: data.endMonth ?? null,
      createdAt: timestampToDate(data.createdAt),
      updatedAt: timestampToDate(data.updatedAt),
    };
  },
};
