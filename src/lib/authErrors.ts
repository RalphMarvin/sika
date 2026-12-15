import { AppError, type AppErrorCode } from './errors.ts';

interface FirebaseAuthLikeError {
  code?: unknown;
}

const AUTH_ERROR_MESSAGES: Record<string, { code: AppErrorCode; message: string }> = {
  'auth/invalid-credential': {
    code: 'UNAUTHENTICATED',
    message: 'Incorrect email or password. Please check your details and try again.',
  },
  'auth/invalid-login-credentials': {
    code: 'UNAUTHENTICATED',
    message: 'Incorrect email or password. Please check your details and try again.',
  },
  'auth/wrong-password': {
    code: 'UNAUTHENTICATED',
    message: 'The password you entered is incorrect. Please try again.',
  },
  'auth/user-not-found': {
    code: 'NOT_FOUND',
    message: 'No account was found with that email address.',
  },
  'auth/email-already-in-use': {
    code: 'CONFLICT',
    message: 'An account with this email address already exists.',
  },
  'auth/credential-already-in-use': {
    code: 'CONFLICT',
    message: 'This email address is already linked to another account.',
  },
  'auth/weak-password': {
    code: 'VALIDATION_ERROR',
    message: 'Please choose a stronger password with at least 8 characters.',
  },
  'auth/invalid-email': {
    code: 'VALIDATION_ERROR',
    message: 'Please enter a valid email address.',
  },
  'auth/missing-email': {
    code: 'VALIDATION_ERROR',
    message: 'Please enter your email address.',
  },
  'auth/missing-password': {
    code: 'VALIDATION_ERROR',
    message: 'Please enter your password.',
  },
  'auth/too-many-requests': {
    code: 'PERMISSION_DENIED',
    message: 'Too many attempts. Please wait a few minutes and try again.',
  },
  'auth/network-request-failed': {
    code: 'NETWORK_ERROR',
    message: 'Unable to connect. Check your internet connection and try again.',
  },
  'auth/requires-recent-login': {
    code: 'REQUIRES_RECENT_LOGIN',
    message: 'For your security, please enter your current password to continue.',
  },
  'auth/user-disabled': {
    code: 'PERMISSION_DENIED',
    message: 'This account has been disabled. Please contact support.',
  },
  'auth/operation-not-allowed': {
    code: 'PERMISSION_DENIED',
    message: 'Email and password sign-in is currently unavailable.',
  },
  'auth/invalid-new-email': {
    code: 'VALIDATION_ERROR',
    message: 'Please enter a valid new email address.',
  },
  'auth/user-mismatch': {
    code: 'UNAUTHENTICATED',
    message: 'The credentials provided do not match the signed-in account.',
  },
  'auth/user-token-expired': {
    code: 'UNAUTHENTICATED',
    message: 'Your session has expired. Please sign in again.',
  },
  'auth/internal-error': {
    code: 'UNKNOWN',
    message: 'Something went wrong while contacting the server. Please try again.',
  },
};

export function extractAuthErrorCode(error: unknown): string | null {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as FirebaseAuthLikeError).code;
    if (typeof code === 'string') {
      return code;
    }
  }
  return null;
}

export function isRequiresRecentLoginError(error: unknown): boolean {
  if (error instanceof AppError && error.code === 'REQUIRES_RECENT_LOGIN') {
    return true;
  }
  return extractAuthErrorCode(error) === 'auth/requires-recent-login';
}

/**
 * Translates Firebase Auth errors into typed AppErrors with friendly copy so
 * raw SDK strings are never shown in the UI.
 */
export function mapAuthError(
  error: unknown,
  fallbackMessage = 'Something went wrong. Please try again.',
): AppError {
  if (error instanceof AppError) {
    return error;
  }

  const code = extractAuthErrorCode(error);
  if (code && code in AUTH_ERROR_MESSAGES) {
    const entry = AUTH_ERROR_MESSAGES[code];
    return new AppError(entry.code, entry.message, error);
  }

  return new AppError('UNKNOWN', fallbackMessage, error);
}

export function getAuthErrorMessage(
  error: unknown,
  fallbackMessage = 'Something went wrong. Please try again.',
): string {
  return mapAuthError(error, fallbackMessage).userMessage;
}
