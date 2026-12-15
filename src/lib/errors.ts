export type AppErrorCode =
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'PERMISSION_DENIED'
  | 'UNAUTHENTICATED'
  | 'REQUIRES_RECENT_LOGIN'
  | 'NETWORK_ERROR'
  | 'CONFLICT'
  | 'UNKNOWN';

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly userMessage: string;
  readonly cause?: unknown;

  constructor(code: AppErrorCode, userMessage: string, cause?: unknown) {
    super(userMessage);
    this.name = 'AppError';
    this.code = code;
    this.userMessage = userMessage;
    this.cause = cause;
  }
}

interface FirebaseLikeError {
  code?: unknown;
  message?: unknown;
}

function extractErrorCode(error: unknown): string | null {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as FirebaseLikeError).code;
    if (typeof code === 'string') {
      return code;
    }
  }
  return null;
}

/**
 * Translates raw Firebase/Firestore errors into typed AppErrors with
 * user-friendly messages so raw SDK errors never leak to the UI.
 */
export function mapFirebaseError(
  error: unknown,
  fallbackMessage = 'Something went wrong. Please try again.',
): AppError {
  if (error instanceof AppError) {
    return error;
  }

  const code = extractErrorCode(error);
  switch (code) {
    case 'permission-denied':
      return new AppError(
        'PERMISSION_DENIED',
        'You do not have permission to perform this action.',
        error,
      );
    case 'unauthenticated':
      return new AppError(
        'UNAUTHENTICATED',
        'Please sign in to continue.',
        error,
      );
    case 'not-found':
      return new AppError(
        'NOT_FOUND',
        'The requested record could not be found.',
        error,
      );
    case 'already-exists':
      return new AppError(
        'CONFLICT',
        'This record already exists.',
        error,
      );
    case 'unavailable':
    case 'deadline-exceeded':
    case 'network-request-failed':
      return new AppError(
        'NETWORK_ERROR',
        'Unable to reach the server. Check your internet connection and try again.',
        error,
      );
    case 'invalid-argument':
    case 'failed-precondition':
      return new AppError(
        'VALIDATION_ERROR',
        'The provided data is invalid. Please check your input and try again.',
        error,
      );
    default:
      return new AppError('UNKNOWN', fallbackMessage, error);
  }
}
