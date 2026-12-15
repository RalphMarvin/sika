export const MIN_PASSWORD_LENGTH = 8;
export const MAX_DISPLAY_NAME_LENGTH = 60;
export const MAX_EMAIL_LENGTH = 254;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export type PasswordStrengthLevel = 'empty' | 'weak' | 'fair' | 'good' | 'strong';

export interface PasswordStrength {
  level: PasswordStrengthLevel;
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  hint: string;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validateName(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    return 'Full name is required.';
  }
  if (trimmed.length > MAX_DISPLAY_NAME_LENGTH) {
    return `Name must be at most ${MAX_DISPLAY_NAME_LENGTH} characters.`;
  }
  return null;
}

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (trimmed.length === 0) {
    return 'Email address is required.';
  }
  if (trimmed.length > MAX_EMAIL_LENGTH || !EMAIL_REGEX.test(trimmed)) {
    return 'Please enter a valid email address.';
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (password.length === 0) {
    return 'Password is required.';
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  return null;
}

export function validateConfirmPassword(
  password: string,
  confirmPassword: string,
): string | null {
  if (confirmPassword.length === 0) {
    return 'Please confirm your password.';
  }
  if (password !== confirmPassword) {
    return 'Passwords do not match.';
  }
  return null;
}

export function getPasswordStrength(password: string): PasswordStrength {
  if (password.length === 0) {
    return {
      level: 'empty',
      score: 0,
      label: '',
      hint: `Use at least ${MIN_PASSWORD_LENGTH} characters with letters and numbers.`,
    };
  }

  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      level: 'weak',
      score: 1,
      label: 'Too short',
      hint: `Add ${MIN_PASSWORD_LENGTH - password.length} more character${
        MIN_PASSWORD_LENGTH - password.length === 1 ? '' : 's'
      }.`,
    };
  }

  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);
  const varietyCount = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;

  if (password.length >= 12 && varietyCount >= 3) {
    return {
      level: 'strong',
      score: 4,
      label: 'Strong',
      hint: 'Great password.',
    };
  }

  if (password.length >= 10 && varietyCount >= 3) {
    return {
      level: 'good',
      score: 3,
      label: 'Good',
      hint: 'Solid choice. Adding a symbol or extra length makes it even stronger.',
    };
  }

  if (varietyCount >= 2) {
    return {
      level: 'fair',
      score: 2,
      label: 'Fair',
      hint: 'Mix uppercase, lowercase, numbers, or symbols to strengthen it.',
    };
  }

  return {
    level: 'weak',
    score: 1,
    label: 'Weak',
    hint: 'Add numbers, uppercase letters, or symbols to make it stronger.',
  };
}

export function getUserInitial(
  name?: string | null,
  email?: string | null,
): string {
  const trimmedName = name?.trim();
  if (trimmedName && trimmedName.length > 0) {
    return trimmedName[0].toUpperCase();
  }
  const trimmedEmail = email?.trim();
  if (trimmedEmail && trimmedEmail.length > 0) {
    return trimmedEmail[0].toUpperCase();
  }
  return 'S';
}
