import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  getAuthErrorMessage,
  isRequiresRecentLoginError,
  mapAuthError,
} from './authErrors.ts';
import { AppError } from './errors.ts';

describe('authErrors', () => {
  it('maps known Firebase auth error codes to friendly AppErrors without leaking raw strings', () => {
    const cases: { firebaseCode: string; expectedCode: string }[] = [
      { firebaseCode: 'auth/invalid-credential', expectedCode: 'UNAUTHENTICATED' },
      { firebaseCode: 'auth/email-already-in-use', expectedCode: 'CONFLICT' },
      { firebaseCode: 'auth/weak-password', expectedCode: 'VALIDATION_ERROR' },
      { firebaseCode: 'auth/invalid-email', expectedCode: 'VALIDATION_ERROR' },
      { firebaseCode: 'auth/too-many-requests', expectedCode: 'PERMISSION_DENIED' },
      { firebaseCode: 'auth/network-request-failed', expectedCode: 'NETWORK_ERROR' },
      { firebaseCode: 'auth/requires-recent-login', expectedCode: 'REQUIRES_RECENT_LOGIN' },
    ];

    for (const { firebaseCode, expectedCode } of cases) {
      const raw = { code: firebaseCode, message: `Firebase: Error (${firebaseCode}).` };
      const mapped = mapAuthError(raw);
      assert.equal(mapped.code, expectedCode);
      assert.ok(!mapped.userMessage.includes('Firebase:'));
      assert.ok(!mapped.userMessage.includes(firebaseCode));
    }
  });

  it('passes through existing AppError instances unchanged', () => {
    const original = new AppError('VALIDATION_ERROR', 'Custom validation error.');
    assert.equal(mapAuthError(original), original);
    assert.equal(getAuthErrorMessage(original), 'Custom validation error.');
  });

  it('uses fallback message for unknown errors and never exposes raw message', () => {
    const raw = new Error('Firebase: internal raw SDK failure (auth/unknown-code).');
    const mapped = mapAuthError(raw, 'Fallback friendly error.');
    assert.equal(mapped.code, 'UNKNOWN');
    assert.equal(mapped.userMessage, 'Fallback friendly error.');
  });

  it('detects requires-recent-login from both raw Firebase errors and AppError', () => {
    assert.equal(
      isRequiresRecentLoginError({ code: 'auth/requires-recent-login' }),
      true,
    );
    assert.equal(
      isRequiresRecentLoginError(
        new AppError('REQUIRES_RECENT_LOGIN', 'Please re-enter password.'),
      ),
      true,
    );
    assert.equal(
      isRequiresRecentLoginError({ code: 'auth/wrong-password' }),
      false,
    );
  });
});
