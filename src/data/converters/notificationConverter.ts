import type {
  DocumentData,
  FirestoreDataConverter,
  QueryDocumentSnapshot,
  SnapshotOptions,
  Timestamp,
  WithFieldValue,
} from 'firebase/firestore';

import type {
  AppNotification,
  MonthKey,
  NotificationType,
} from '../../models/index.ts';
import {
  dateToFirestoreTimestamp,
  nullableDateToFirestoreTimestamp,
  nullableTimestampToDate,
  timestampToDate,
} from './timestamp.ts';

export interface AppNotificationDoc extends DocumentData {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  monthKey: MonthKey;
  budgetAmount: number;
  usedAmount: number;
  createdAt: Timestamp;
  readAt: Timestamp | null;
}

export const notificationConverter: FirestoreDataConverter<
  AppNotification,
  AppNotificationDoc
> = {
  toFirestore(
    notification: WithFieldValue<AppNotification>,
  ): WithFieldValue<AppNotificationDoc> {
    return {
      id: notification.id,
      type: notification.type,
      title: notification.title,
      body: notification.body,
      monthKey: notification.monthKey,
      budgetAmount: notification.budgetAmount,
      usedAmount: notification.usedAmount,
      createdAt: dateToFirestoreTimestamp(notification.createdAt),
      readAt: nullableDateToFirestoreTimestamp(notification.readAt),
    };
  },

  fromFirestore(
    snapshot: QueryDocumentSnapshot<AppNotificationDoc>,
    options?: SnapshotOptions,
  ): AppNotification {
    const data = snapshot.data(options);
    return {
      id: data.id ?? snapshot.id,
      type: data.type,
      title: data.title,
      body: data.body,
      monthKey: data.monthKey,
      budgetAmount: data.budgetAmount,
      usedAmount: data.usedAmount,
      createdAt: timestampToDate(data.createdAt),
      readAt: nullableTimestampToDate(data.readAt),
    };
  },
};
