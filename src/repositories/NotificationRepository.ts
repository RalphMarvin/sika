import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';

import { notificationConverter } from '../data/converters/index.ts';
import { mapFirebaseError } from '../lib/errors.ts';
import type {
  AppNotification,
  UpsertNotificationInput,
} from '../models/index.ts';
import type { ErrorCallback, SnapshotMeta, Unsubscribe } from './types.ts';

const MAX_BATCH_UPDATE_OPS = 400;

export interface NotificationRepository {
  get(uid: string, id: string): Promise<AppNotification | null>;
  listLatest(uid: string, maxCount?: number): Promise<AppNotification[]>;
  subscribeLatest(
    uid: string,
    maxCount: number,
    cb: (notifications: AppNotification[], meta?: SnapshotMeta) => void,
    onError?: ErrorCallback,
  ): Unsubscribe;
  subscribeUnreadCount(
    uid: string,
    cb: (count: number, meta?: SnapshotMeta) => void,
    onError?: ErrorCallback,
  ): Unsubscribe;
  upsert(
    uid: string,
    notification: UpsertNotificationInput,
  ): Promise<AppNotification>;
  markRead(uid: string, id: string, readAt?: Date): Promise<void>;
  markAllRead(uid: string, readAt?: Date): Promise<void>;
  delete(uid: string, id: string): Promise<void>;
}

export class FirestoreNotificationRepository implements NotificationRepository {
  private readonly db: Firestore;

  constructor(db: Firestore) {
    this.db = db;
  }

  private notificationsCollection(uid: string) {
    return collection(this.db, 'users', uid, 'notifications').withConverter(
      notificationConverter,
    );
  }

  private notificationDocRef(uid: string, id: string) {
    return doc(this.db, 'users', uid, 'notifications', id).withConverter(
      notificationConverter,
    );
  }

  async get(uid: string, id: string): Promise<AppNotification | null> {
    try {
      const snap = await getDoc(this.notificationDocRef(uid, id));
      return snap.exists() ? snap.data() : null;
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to load notification.');
    }
  }

  async listLatest(uid: string, maxCount = 50): Promise<AppNotification[]> {
    try {
      const q = query(
        this.notificationsCollection(uid),
        orderBy('createdAt', 'desc'),
        limit(maxCount),
      );
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data());
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to load notifications.');
    }
  }

  subscribeLatest(
    uid: string,
    maxCount = 50,
    cb: (notifications: AppNotification[], meta?: SnapshotMeta) => void,
    onError?: ErrorCallback,
  ): Unsubscribe {
    const q = query(
      this.notificationsCollection(uid),
      orderBy('createdAt', 'desc'),
      limit(maxCount),
    );

    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        cb(
          snap.docs.map((d) => d.data()),
          {
            fromCache: snap.metadata.fromCache,
            hasPendingWrites: snap.metadata.hasPendingWrites,
          },
        );
      },
      (error) => {
        onError?.(
          mapFirebaseError(error, 'Failed to subscribe to notifications.'),
        );
      },
    );
  }

  subscribeUnreadCount(
    uid: string,
    cb: (count: number, meta?: SnapshotMeta) => void,
    onError?: ErrorCallback,
  ): Unsubscribe {
    const q = query(
      this.notificationsCollection(uid),
      where('readAt', '==', null),
    );

    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        cb(snap.size, {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
        });
      },
      (error) => {
        onError?.(
          mapFirebaseError(error, 'Failed to subscribe to unread count.'),
        );
      },
    );
  }

  /**
   * Idempotently creates a deterministic notification document using `setDoc` +
   * `{ merge: true }` only when absent, preserving existing snapshots and `readAt`.
   */
  async upsert(
    uid: string,
    notification: UpsertNotificationInput,
  ): Promise<AppNotification> {
    const ref = this.notificationDocRef(uid, notification.id);
    try {
      const existing = await getDoc(ref);
      if (existing.exists()) {
        return existing.data();
      }

      const full: AppNotification = {
        ...notification,
        readAt: null,
      };
      await setDoc(ref, full, { merge: true });
      return full;
    } catch (error) {
      // If another device concurrently created the same deterministic doc,
      // treat as an idempotent success rather than overwriting `readAt` or snapshot.
      const existingAfter = await getDoc(ref).catch(() => null);
      if (existingAfter?.exists()) {
        return existingAfter.data();
      }
      throw mapFirebaseError(error, 'Failed to save notification.');
    }
  }

  async markRead(
    uid: string,
    id: string,
    readAt: Date = new Date(),
  ): Promise<void> {
    try {
      const ref = doc(this.db, 'users', uid, 'notifications', id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        return;
      }
      await updateDoc(ref, {
        readAt: Timestamp.fromDate(readAt),
      });
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to mark notification as read.');
    }
  }

  async markAllRead(uid: string, readAt: Date = new Date()): Promise<void> {
    try {
      const q = query(
        collection(this.db, 'users', uid, 'notifications'),
        where('readAt', '==', null),
      );
      const snap = await getDocs(q);
      if (snap.empty) {
        return;
      }

      const ts = Timestamp.fromDate(readAt);
      for (let i = 0; i < snap.docs.length; i += MAX_BATCH_UPDATE_OPS) {
        const chunk = snap.docs.slice(i, i + MAX_BATCH_UPDATE_OPS);
        const batch = writeBatch(this.db);
        for (const docSnap of chunk) {
          batch.update(docSnap.ref, { readAt: ts });
        }
        await batch.commit();
      }
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to mark all notifications as read.');
    }
  }

  async delete(uid: string, id: string): Promise<void> {
    try {
      await deleteDoc(doc(this.db, 'users', uid, 'notifications', id));
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to delete notification.');
    }
  }
}
