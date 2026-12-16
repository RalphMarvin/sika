import type {
  DocumentData,
  FirestoreDataConverter,
  QueryDocumentSnapshot,
  SnapshotOptions,
  Timestamp,
  WithFieldValue,
} from 'firebase/firestore';

import type { UserProfile } from '../../models/index.ts';
import { dateToFirestoreTimestamp, timestampToDate } from './timestamp.ts';

export interface UserProfileDoc extends DocumentData {
  uid: string;
  name: string;
  email: string;
  monthEndNotificationsEnabled?: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export const userProfileConverter: FirestoreDataConverter<UserProfile, UserProfileDoc> = {
  toFirestore(profile: WithFieldValue<UserProfile>): WithFieldValue<UserProfileDoc> {
    const doc: WithFieldValue<UserProfileDoc> = {
      uid: profile.uid,
      name: profile.name,
      email: profile.email,
      createdAt: dateToFirestoreTimestamp(profile.createdAt),
      updatedAt: dateToFirestoreTimestamp(profile.updatedAt),
    };
    if (profile.monthEndNotificationsEnabled !== undefined) {
      doc.monthEndNotificationsEnabled = profile.monthEndNotificationsEnabled;
    }
    return doc;
  },

  fromFirestore(
    snapshot: QueryDocumentSnapshot<UserProfileDoc>,
    options?: SnapshotOptions,
  ): UserProfile {
    const data = snapshot.data(options);
    return {
      uid: data.uid ?? snapshot.id,
      name: data.name,
      email: data.email,
      ...(typeof data.monthEndNotificationsEnabled === 'boolean'
        ? { monthEndNotificationsEnabled: data.monthEndNotificationsEnabled }
        : {}),
      createdAt: timestampToDate(data.createdAt),
      updatedAt: timestampToDate(data.updatedAt),
    };
  },
};
