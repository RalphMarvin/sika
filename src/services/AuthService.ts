import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reload,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updatePassword as firebaseUpdatePassword,
  updateProfile,
  verifyBeforeUpdateEmail,
  type Auth,
  type User,
} from 'firebase/auth';

import { mapAuthError } from '../lib/authErrors.ts';
import {
  normalizeEmail,
  validateEmail,
  validateName,
  validatePassword,
} from '../lib/authValidation.ts';
import { AppError } from '../lib/errors.ts';
import type { UserProfile } from '../models/index.ts';
import type { ErrorCallback, Unsubscribe, UserRepository } from '../repositories/index.ts';

export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
}

export interface SignUpResult {
  user: AuthUser;
  profile: UserProfile;
}

export interface AuthService {
  getCurrentUser(): AuthUser | null;
  subscribeAuthState(cb: (user: AuthUser | null) => void): Unsubscribe;
  subscribeProfile(
    uid: string,
    cb: (profile: UserProfile | null) => void,
    onError?: ErrorCallback,
  ): Unsubscribe;
  reloadCurrentUser(): Promise<AuthUser | null>;
  reconcileProfileEmail(authUser: AuthUser, profile: UserProfile | null): Promise<void>;
  signUp(name: string, email: string, password: string): Promise<SignUpResult>;
  signIn(email: string, password: string): Promise<AuthUser>;
  signOut(): Promise<void>;
  sendPasswordReset(email: string): Promise<void>;
  updateName(name: string): Promise<void>;
  updateMonthEndNotificationsEnabled(enabled: boolean): Promise<void>;
  updateEmail(newEmail: string, currentPassword: string): Promise<void>;
  updatePassword(currentPassword: string, newPassword: string): Promise<void>;
  deleteAccount(currentPassword: string): Promise<void>;
}

/**
 * Thin adapter around `firebase/auth` functions so `FirebaseAuthService` can be
 * thoroughly unit-tested against a deterministic mock without hitting network APIs.
 */
export interface FirebaseAuthAdapter<TUser extends AuthUser = User> {
  getCurrentUser(): TUser | null;
  onAuthStateChanged(cb: (user: TUser | null) => void): Unsubscribe;
  createUserWithEmailAndPassword(email: string, password: string): Promise<TUser>;
  signInWithEmailAndPassword(email: string, password: string): Promise<TUser>;
  signOut(): Promise<void>;
  sendPasswordResetEmail(email: string): Promise<void>;
  updateDisplayName(user: TUser, displayName: string): Promise<void>;
  reauthenticateWithPassword(
    user: TUser,
    email: string,
    currentPassword: string,
  ): Promise<void>;
  verifyBeforeUpdateEmail(user: TUser, newEmail: string): Promise<void>;
  updatePassword(user: TUser, newPassword: string): Promise<void>;
  deleteUser(user: TUser): Promise<void>;
  reload(user: TUser): Promise<void>;
}

export function createFirebaseAuthAdapter(authInstance: Auth): FirebaseAuthAdapter<User> {
  return {
    getCurrentUser: () => authInstance.currentUser,
    onAuthStateChanged: (cb) => onAuthStateChanged(authInstance, cb),
    createUserWithEmailAndPassword: async (email, password) => {
      const cred = await createUserWithEmailAndPassword(authInstance, email, password);
      return cred.user;
    },
    signInWithEmailAndPassword: async (email, password) => {
      const cred = await signInWithEmailAndPassword(authInstance, email, password);
      return cred.user;
    },
    signOut: () => firebaseSignOut(authInstance),
    sendPasswordResetEmail: (email) => sendPasswordResetEmail(authInstance, email),
    updateDisplayName: (user, displayName) => updateProfile(user, { displayName }),
    reauthenticateWithPassword: async (user, email, currentPassword) => {
      const credential = EmailAuthProvider.credential(email, currentPassword);
      await reauthenticateWithCredential(user, credential);
    },
    verifyBeforeUpdateEmail: (user, newEmail) => verifyBeforeUpdateEmail(user, newEmail),
    updatePassword: (user, newPassword) => firebaseUpdatePassword(user, newPassword),
    deleteUser: (user) => deleteUser(user),
    reload: (user) => reload(user),
  };
}

function toAuthUser(user: AuthUser): AuthUser {
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    emailVerified: user.emailVerified,
  };
}

function assertValid(errorMessage: string | null): void {
  if (errorMessage) {
    throw new AppError('VALIDATION_ERROR', errorMessage);
  }
}

export class FirebaseAuthService<TUser extends AuthUser = User> implements AuthService {
  private readonly adapter: FirebaseAuthAdapter<TUser>;
  private readonly userRepo: UserRepository;

  constructor(adapter: FirebaseAuthAdapter<TUser>, userRepo: UserRepository) {
    this.adapter = adapter;
    this.userRepo = userRepo;
  }

  private requireCurrentUser(): TUser {
    const user = this.adapter.getCurrentUser();
    if (!user) {
      throw new AppError('UNAUTHENTICATED', 'Please sign in to continue.');
    }
    return user;
  }

  getCurrentUser(): AuthUser | null {
    const user = this.adapter.getCurrentUser();
    return user ? toAuthUser(user) : null;
  }

  subscribeAuthState(cb: (user: AuthUser | null) => void): Unsubscribe {
    return this.adapter.onAuthStateChanged((user) => {
      cb(user ? toAuthUser(user) : null);
    });
  }

  subscribeProfile(
    uid: string,
    cb: (profile: UserProfile | null) => void,
    onError?: ErrorCallback,
  ): Unsubscribe {
    return this.userRepo.subscribe(uid, cb, onError);
  }

  async reloadCurrentUser(): Promise<AuthUser | null> {
    const user = this.adapter.getCurrentUser();
    if (!user) return null;
    try {
      await this.adapter.reload(user);
      const refreshed = this.adapter.getCurrentUser();
      return refreshed ? toAuthUser(refreshed) : null;
    } catch (error) {
      throw mapAuthError(error, 'Unable to refresh your account details.');
    }
  }

  async reconcileProfileEmail(
    authUser: AuthUser,
    profile: UserProfile | null,
  ): Promise<void> {
    if (!authUser.email || !profile) return;
    const normalizedAuthEmail = normalizeEmail(authUser.email);
    const normalizedProfileEmail = normalizeEmail(profile.email);
    if (normalizedAuthEmail === normalizedProfileEmail) return;

    await this.userRepo.update(authUser.uid, { email: normalizedAuthEmail });
  }

  async signUp(name: string, email: string, password: string): Promise<SignUpResult> {
    assertValid(validateName(name));
    assertValid(validateEmail(email));
    assertValid(validatePassword(password));

    const trimmedName = name.trim();
    const normalizedEmail = normalizeEmail(email);

    let createdUser: TUser;
    try {
      createdUser = await this.adapter.createUserWithEmailAndPassword(
        normalizedEmail,
        password,
      );
    } catch (error) {
      throw mapAuthError(error, 'Unable to create your account. Please try again.');
    }

    try {
      await this.adapter.updateDisplayName(createdUser, trimmedName);
    } catch {
      // Non-fatal: Firestore profile stores the authoritative display name,
      // and we still proceed to create the profile document.
    }

    let profile: UserProfile | null = null;
    let lastProfileError: unknown = null;

    // Retry profile creation once before rolling back the newly created auth user.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        profile = await this.userRepo.create({
          uid: createdUser.uid,
          name: trimmedName,
          email: normalizedEmail,
        });
        break;
      } catch (error) {
        lastProfileError = error;
      }
    }

    if (!profile) {
      try {
        await this.adapter.deleteUser(createdUser);
      } catch {
        // Best-effort cleanup so the user is not left with a half-created account.
      }
      throw new AppError(
        'UNKNOWN',
        'We could not finish setting up your profile. Your account was not created — please try again.',
        lastProfileError,
      );
    }

    return {
      user: {
        uid: createdUser.uid,
        email: createdUser.email ?? normalizedEmail,
        displayName: trimmedName,
        emailVerified: createdUser.emailVerified,
      },
      profile,
    };
  }

  async signIn(email: string, password: string): Promise<AuthUser> {
    assertValid(validateEmail(email));
    if (password.length === 0) {
      throw new AppError('VALIDATION_ERROR', 'Password is required.');
    }

    try {
      const user = await this.adapter.signInWithEmailAndPassword(
        normalizeEmail(email),
        password,
      );
      return toAuthUser(user);
    } catch (error) {
      throw mapAuthError(error, 'Unable to sign in. Please try again.');
    }
  }

  async signOut(): Promise<void> {
    try {
      await this.adapter.signOut();
    } catch (error) {
      throw mapAuthError(error, 'Unable to sign out right now. Please try again.');
    }
  }

  async sendPasswordReset(email: string): Promise<void> {
    assertValid(validateEmail(email));
    try {
      await this.adapter.sendPasswordResetEmail(normalizeEmail(email));
    } catch (error) {
      throw mapAuthError(error, 'Unable to send password reset email. Please try again.');
    }
  }

  async updateName(name: string): Promise<void> {
    assertValid(validateName(name));
    const user = this.requireCurrentUser();
    const trimmedName = name.trim();

    try {
      await this.adapter.updateDisplayName(user, trimmedName);
      await this.userRepo.update(user.uid, { name: trimmedName });
    } catch (error) {
      throw mapAuthError(error, 'Unable to update your name. Please try again.');
    }
  }

  async updateMonthEndNotificationsEnabled(enabled: boolean): Promise<void> {
    const user = this.requireCurrentUser();
    try {
      await this.userRepo.update(user.uid, {
        monthEndNotificationsEnabled: Boolean(enabled),
      });
    } catch (error) {
      throw mapAuthError(
        error,
        'Unable to update notification preference. Please try again.',
      );
    }
  }

  async updateEmail(newEmail: string, currentPassword: string): Promise<void> {
    assertValid(validateEmail(newEmail));
    if (currentPassword.length === 0) {
      throw new AppError('VALIDATION_ERROR', 'Please enter your current password.');
    }

    const user = this.requireCurrentUser();
    if (!user.email) {
      throw new AppError(
        'UNAUTHENTICATED',
        'Your account does not have an email address associated with it.',
      );
    }

    const normalizedNewEmail = normalizeEmail(newEmail);
    if (normalizedNewEmail === normalizeEmail(user.email)) {
      throw new AppError(
        'VALIDATION_ERROR',
        'New email address must be different from your current email.',
      );
    }

    try {
      await this.adapter.reauthenticateWithPassword(user, user.email, currentPassword);
      // Firebase sends a verification link to the new address; Firestore profile email
      // is reconciled automatically once the user confirms and auth state refreshes.
      await this.adapter.verifyBeforeUpdateEmail(user, normalizedNewEmail);
    } catch (error) {
      throw mapAuthError(
        error,
        'Unable to send the email verification link. Please try again.',
      );
    }
  }

  async updatePassword(currentPassword: string, newPassword: string): Promise<void> {
    if (currentPassword.length === 0) {
      throw new AppError('VALIDATION_ERROR', 'Please enter your current password.');
    }
    assertValid(validatePassword(newPassword));
    if (currentPassword === newPassword) {
      throw new AppError(
        'VALIDATION_ERROR',
        'New password must be different from your current password.',
      );
    }

    const user = this.requireCurrentUser();
    if (!user.email) {
      throw new AppError(
        'UNAUTHENTICATED',
        'Your account does not have an email address associated with it.',
      );
    }

    try {
      await this.adapter.reauthenticateWithPassword(user, user.email, currentPassword);
      await this.adapter.updatePassword(user, newPassword);
    } catch (error) {
      throw mapAuthError(error, 'Unable to update your password. Please try again.');
    }
  }

  async deleteAccount(currentPassword: string): Promise<void> {
    if (currentPassword.length === 0) {
      throw new AppError('VALIDATION_ERROR', 'Please enter your current password.');
    }

    const user = this.requireCurrentUser();
    if (!user.email) {
      throw new AppError(
        'UNAUTHENTICATED',
        'Your account does not have an email address associated with it.',
      );
    }

    try {
      await this.adapter.reauthenticateWithPassword(user, user.email, currentPassword);
      await this.userRepo.deleteAllUserData(user.uid);
      await this.adapter.deleteUser(user);
    } catch (error) {
      throw mapAuthError(error, 'Unable to delete your account. Please try again.');
    }
  }
}
