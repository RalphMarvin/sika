import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AppError } from '../lib/errors.ts';
import type { UserProfile } from '../models/index.ts';
import type { UserRepository } from '../repositories/index.ts';
import {
  FirebaseAuthService,
  type AuthUser,
  type FirebaseAuthAdapter,
} from './AuthService.ts';

interface MockUser extends AuthUser {
  uid: string;
}

function createHarness(initialUser: MockUser | null = null) {
  let currentUser: MockUser | null = initialUser;
  const order: string[] = [];
  const profileUpdates: { uid: string; partial: { name?: string; email?: string } }[] = [];
  let profileCreateFailuresRemaining = 0;

  const adapter: FirebaseAuthAdapter<MockUser> = {
    getCurrentUser: () => currentUser,
    onAuthStateChanged: (cb) => {
      cb(currentUser);
      return () => {};
    },
    async createUserWithEmailAndPassword(email) {
      order.push(`createAuth:${email}`);
      currentUser = {
        uid: 'uid-1',
        email,
        displayName: null,
        emailVerified: false,
      };
      return currentUser;
    },
    async signInWithEmailAndPassword(email) {
      order.push(`signIn:${email}`);
      currentUser = {
        uid: 'uid-1',
        email,
        displayName: 'Ama',
        emailVerified: true,
      };
      return currentUser;
    },
    async signOut() {
      order.push('signOut');
      currentUser = null;
    },
    async sendPasswordResetEmail(email) {
      order.push(`reset:${email}`);
    },
    async updateDisplayName(user, displayName) {
      order.push(`updateDisplayName:${displayName}`);
      user.displayName = displayName;
    },
    async reauthenticateWithPassword(_user, email) {
      order.push(`reauth:${email}`);
    },
    async verifyBeforeUpdateEmail(_user, newEmail) {
      order.push(`verifyBeforeUpdateEmail:${newEmail}`);
    },
    async updatePassword() {
      order.push('updatePassword');
    },
    async deleteUser(user) {
      order.push(`deleteAuth:${user.uid}`);
      if (currentUser?.uid === user.uid) {
        currentUser = null;
      }
    },
    async reload() {
      order.push('reload');
    },
  };

  const userRepo: UserRepository = {
    async get() {
      return null;
    },
    async create(input) {
      order.push(`createProfile:${input.uid}`);
      if (profileCreateFailuresRemaining > 0) {
        profileCreateFailuresRemaining--;
        throw new Error('Transient Firestore error');
      }
      const now = new Date();
      return {
        ...input,
        createdAt: now,
        updatedAt: now,
      };
    },
    async update(uid, partial) {
      order.push(`updateProfile:${uid}`);
      profileUpdates.push({ uid, partial });
    },
    async deleteAllUserData(uid) {
      order.push(`deleteAllUserData:${uid}`);
    },
    subscribe() {
      return () => {};
    },
  };

  return {
    service: new FirebaseAuthService(adapter, userRepo),
    adapter,
    userRepo,
    order,
    profileUpdates,
    setProfileCreateFailures(count: number) {
      profileCreateFailuresRemaining = count;
    },
  };
}

describe('FirebaseAuthService', () => {
  it('signs up by creating auth user, setting displayName, and creating profile', async () => {
    const { service, order } = createHarness();
    const result = await service.signUp(' Ama Mensah ', 'AMA@Example.com', 'Budget2026!');

    assert.equal(result.user.uid, 'uid-1');
    assert.equal(result.user.displayName, 'Ama Mensah');
    assert.equal(result.profile.email, 'ama@example.com');
    assert.deepEqual(order, [
      'createAuth:ama@example.com',
      'updateDisplayName:Ama Mensah',
      'createProfile:uid-1',
    ]);
  });

  it('retries profile creation once on transient failure during signUp', async () => {
    const { service, order, setProfileCreateFailures } = createHarness();
    setProfileCreateFailures(1);

    const result = await service.signUp('Ama', 'ama@example.com', 'Budget2026!');
    assert.equal(result.profile.uid, 'uid-1');
    assert.deepEqual(order, [
      'createAuth:ama@example.com',
      'updateDisplayName:Ama',
      'createProfile:uid-1',
      'createProfile:uid-1',
    ]);
  });

  it('rolls back newly created auth user when profile creation fails twice', async () => {
    const { service, order, setProfileCreateFailures } = createHarness();
    setProfileCreateFailures(2);

    await assert.rejects(
      () => service.signUp('Ama', 'ama@example.com', 'Budget2026!'),
      (err: unknown) => err instanceof AppError && err.userMessage.includes('not created'),
    );
    assert.deepEqual(order, [
      'createAuth:ama@example.com',
      'updateDisplayName:Ama',
      'createProfile:uid-1',
      'createProfile:uid-1',
      'deleteAuth:uid-1',
    ]);
    assert.equal(service.getCurrentUser(), null);
  });

  it('re-authenticates and calls verifyBeforeUpdateEmail without prematurely updating Firestore email', async () => {
    const { service, order, profileUpdates } = createHarness({
      uid: 'uid-1',
      email: 'old@example.com',
      displayName: 'Ama',
      emailVerified: true,
    });

    await service.updateEmail('NEW@example.com', 'CurrentPass1!');
    assert.deepEqual(order, [
      'reauth:old@example.com',
      'verifyBeforeUpdateEmail:new@example.com',
    ]);
    assert.equal(profileUpdates.length, 0);
  });

  it('reconciles Firestore profile email only when auth email has changed', async () => {
    const { service, profileUpdates } = createHarness();
    const now = new Date();
    const profile: UserProfile = {
      uid: 'uid-1',
      name: 'Ama',
      email: 'old@example.com',
      createdAt: now,
      updatedAt: now,
    };

    await service.reconcileProfileEmail(
      { uid: 'uid-1', email: 'old@example.com', displayName: 'Ama', emailVerified: true },
      profile,
    );
    assert.equal(profileUpdates.length, 0);

    await service.reconcileProfileEmail(
      { uid: 'uid-1', email: 'new@example.com', displayName: 'Ama', emailVerified: true },
      profile,
    );
    assert.deepEqual(profileUpdates, [
      { uid: 'uid-1', partial: { email: 'new@example.com' } },
    ]);
  });

  it('updates both displayName and Firestore profile on updateName', async () => {
    const { service, order, profileUpdates } = createHarness({
      uid: 'uid-1',
      email: 'ama@example.com',
      displayName: 'Ama',
      emailVerified: true,
    });

    await service.updateName('  Ama K.  ');
    assert.deepEqual(order, ['updateDisplayName:Ama K.', 'updateProfile:uid-1']);
    assert.deepEqual(profileUpdates, [{ uid: 'uid-1', partial: { name: 'Ama K.' } }]);
  });

  it('re-authenticates before updating password and rejects identical passwords', async () => {
    const { service, order } = createHarness({
      uid: 'uid-1',
      email: 'ama@example.com',
      displayName: 'Ama',
      emailVerified: true,
    });

    await assert.rejects(
      () => service.updatePassword('SamePass1!', 'SamePass1!'),
      (err: unknown) => err instanceof AppError && err.code === 'VALIDATION_ERROR',
    );

    await service.updatePassword('OldPass1!', 'NewPass2!');
    assert.deepEqual(order, ['reauth:ama@example.com', 'updatePassword']);
  });

  it('re-authenticates, deletes all Firestore user data, then deletes the auth user', async () => {
    const { service, order } = createHarness({
      uid: 'uid-1',
      email: 'ama@example.com',
      displayName: 'Ama',
      emailVerified: true,
    });

    await service.deleteAccount('CurrentPass1!');
    assert.deepEqual(order, [
      'reauth:ama@example.com',
      'deleteAllUserData:uid-1',
      'deleteAuth:uid-1',
    ]);
    assert.equal(service.getCurrentUser(), null);
  });

  it('maps raw Firebase errors into friendly AppErrors', async () => {
    const { service, adapter } = createHarness();
    adapter.signInWithEmailAndPassword = async () => {
      throw { code: 'auth/invalid-credential', message: 'Firebase: raw error' };
    };

    await assert.rejects(
      () => service.signIn('ama@example.com', 'wrongpass'),
      (err: unknown) =>
        err instanceof AppError &&
        err.code === 'UNAUTHENTICATED' &&
        !err.userMessage.includes('Firebase:'),
    );
  });
});
