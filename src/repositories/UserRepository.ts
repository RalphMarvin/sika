import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentReference,
  type Firestore,
} from 'firebase/firestore';

import { userProfileConverter } from '../data/converters/index.ts';
import { mapFirebaseError } from '../lib/errors.ts';
import type {
  CreateUserProfileInput,
  UpdateUserProfileInput,
  UserProfile,
} from '../models/index.ts';
import type { ErrorCallback, Unsubscribe } from './types.ts';

export const MAX_BATCH_DELETE_OPS = 400;

export interface UserRepository {
  get(uid: string): Promise<UserProfile | null>;
  create(profile: CreateUserProfileInput): Promise<UserProfile>;
  update(uid: string, partial: UpdateUserProfileInput): Promise<void>;
  deleteAllUserData(uid: string): Promise<void>;
  subscribe(
    uid: string,
    cb: (profile: UserProfile | null) => void,
    onError?: ErrorCallback,
  ): Unsubscribe;
}

export class FirestoreUserRepository implements UserRepository {
  private readonly db: Firestore;

  constructor(db: Firestore) {
    this.db = db;
  }

  private userDocRef(uid: string) {
    return doc(this.db, 'users', uid).withConverter(userProfileConverter);
  }

  async get(uid: string): Promise<UserProfile | null> {
    try {
      const snap = await getDoc(this.userDocRef(uid));
      return snap.exists() ? snap.data() : null;
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to load user profile.');
    }
  }

  async create(profile: CreateUserProfileInput): Promise<UserProfile> {
    try {
      const ref = this.userDocRef(profile.uid);
      const now = new Date();
      await setDoc(ref, {
        uid: profile.uid,
        name: profile.name,
        email: profile.email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const snap = await getDoc(ref);
      return snap.exists()
        ? snap.data()
        : {
            uid: profile.uid,
            name: profile.name,
            email: profile.email,
            createdAt: now,
            updatedAt: now,
          };
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to create user profile.');
    }
  }

  async update(uid: string, partial: UpdateUserProfileInput): Promise<void> {
    try {
      const updates: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (partial.name !== undefined) {
        updates.name = partial.name;
      }
      if (partial.email !== undefined) {
        updates.email = partial.email;
      }
      if (partial.monthEndNotificationsEnabled !== undefined) {
        updates.monthEndNotificationsEnabled = partial.monthEndNotificationsEnabled;
      }
      await updateDoc(doc(this.db, 'users', uid), updates);
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to update user profile.');
    }
  }

  async deleteAllUserData(uid: string): Promise<void> {
    try {
      const refsToDelete: DocumentReference[] = [];

      const itemsSnap = await getDocs(collection(this.db, 'users', uid, 'items'));
      for (const itemDoc of itemsSnap.docs) {
        refsToDelete.push(itemDoc.ref);
      }

      const monthsSnap = await getDocs(collection(this.db, 'users', uid, 'months'));
      for (const monthDoc of monthsSnap.docs) {
        const recordsSnap = await getDocs(
          collection(this.db, 'users', uid, 'months', monthDoc.id, 'records'),
        );
        for (const recordDoc of recordsSnap.docs) {
          refsToDelete.push(recordDoc.ref);
        }
        refsToDelete.push(monthDoc.ref);
      }

      const notificationsSnap = await getDocs(
        collection(this.db, 'users', uid, 'notifications'),
      );
      for (const notifDoc of notificationsSnap.docs) {
        refsToDelete.push(notifDoc.ref);
      }

      refsToDelete.push(doc(this.db, 'users', uid));

      for (let i = 0; i < refsToDelete.length; i += MAX_BATCH_DELETE_OPS) {
        const chunk = refsToDelete.slice(i, i + MAX_BATCH_DELETE_OPS);
        const batch = writeBatch(this.db);
        for (const ref of chunk) {
          batch.delete(ref);
        }
        await batch.commit();
      }
    } catch (error) {
      throw mapFirebaseError(error, 'Failed to delete your account data.');
    }
  }

  subscribe(
    uid: string,
    cb: (profile: UserProfile | null) => void,
    onError?: ErrorCallback,
  ): Unsubscribe {
    return onSnapshot(
      this.userDocRef(uid),
      (snap) => {
        cb(snap.exists() ? snap.data() : null);
      },
      (error) => {
        onError?.(mapFirebaseError(error, 'Failed to subscribe to user profile.'));
      },
    );
  }
}
