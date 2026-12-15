import { CURRENCY_SYMBOL } from '../config.ts';

/**
 * Money helpers for converting between major currency units (UI boundary)
 * and integer minor units (e.g. cents/pesewas) stored in domain & Firestore.
 */

export const MINOR_UNITS_PER_MAJOR = 100;

/** Sensible upper bound: 100,000,000.00 in major units (10,000,000,000 minor units). */
export const MAX_MINOR_AMOUNT = 10_000_000_000;

export interface MinorMoneyParts {
  sign: string;
  currency: string;
  whole: string;
  decimals: string;
  formatted: string;
}

/**
 * Converts a major-unit decimal amount (e.g. 12.34) into integer minor units (1234).
 * Uses half-away-from-zero rounding to avoid binary floating-point truncation
 * (e.g. 1.005 -> 101).
 */
export function toMinor(major: number): number {
  if (!Number.isFinite(major)) {
    throw new RangeError(`Expected a finite number for major amount, received ${major}`);
  }
  const sign = major < 0 ? -1 : 1;
  const rounded = Math.round((Math.abs(major) + Number.EPSILON) * MINOR_UNITS_PER_MAJOR);
  const result = sign * rounded;
  return result === 0 ? 0 : result;
}

/**
 * Converts integer minor units (e.g. 1234) into a major-unit decimal amount (12.34).
 */
export function fromMinor(minor: number): number {
  if (!Number.isFinite(minor) || !Number.isInteger(minor)) {
    throw new RangeError(`Expected an integer for minor amount, received ${minor}`);
  }
  const result = minor / MINOR_UNITS_PER_MAJOR;
  return result === 0 ? 0 : result;
}

/**
 * Formats integer minor units into display parts using pure integer arithmetic
 * so floating-point precision never leaks into the UI.
 */
export function splitMinorMoney(
  minor: number,
  currency = CURRENCY_SYMBOL,
): MinorMoneyParts {
  const safeMinor = Number.isFinite(minor) ? Math.round(minor) : 0;
  const isNegative = safeMinor < 0;
  const abs = Math.abs(safeMinor);
  const wholeInt = Math.floor(abs / MINOR_UNITS_PER_MAJOR);
  const decInt = abs % MINOR_UNITS_PER_MAJOR;
  const whole = String(wholeInt).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const decPart = String(decInt).padStart(2, '0');
  const sign = isNegative ? '-' : '';
  return {
    sign,
    currency,
    whole,
    decimals: `.${decPart}`,
    formatted: `${sign}${currency}${whole}.${decPart}`,
  };
}

/**
 * Formats integer minor units as a localized currency string (e.g. 123456 -> "$1,234.56").
 */
export function formatMinorMoney(
  minor: number,
  currency = CURRENCY_SYMBOL,
): string {
  return splitMinorMoney(minor, currency).formatted;
}

/**
 * Parses a custom keypad string (e.g. "12.34", "4500", ".5") directly into
 * integer minor units without floating-point rounding drift.
 */
export function parseKeypadToMinor(raw: string): number {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned || cleaned === '.') return 0;

  const [wholeRaw = '', decRaw = ''] = cleaned.split('.');
  const whole = wholeRaw ? Number.parseInt(wholeRaw, 10) : 0;
  const decPadded = decRaw.slice(0, 2).padEnd(2, '0');
  const dec = Number.parseInt(decPadded, 10);

  if (!Number.isFinite(whole) || !Number.isFinite(dec)) return 0;
  const total = whole * MINOR_UNITS_PER_MAJOR + dec;
  return Math.min(MAX_MINOR_AMOUNT, Math.max(0, total));
}

/**
 * Converts integer minor units to an editable keypad string (e.g. 450000 -> "4500",
 * 18550 -> "185.5", 18505 -> "185.05", 0 -> "").
 */
export function minorToKeypadString(minor: number): string {
  if (!Number.isFinite(minor) || minor <= 0) return '';
  const rounded = Math.round(minor);
  const whole = Math.floor(rounded / MINOR_UNITS_PER_MAJOR);
  const dec = rounded % MINOR_UNITS_PER_MAJOR;
  if (dec === 0) return String(whole);
  const decStr = String(dec).padStart(2, '0').replace(/0+$/, '');
  return `${whole}.${decStr}`;
}

/**
 * Multiplies an integer minor-unit price by an integer quantity, clamped to MAX_MINOR_AMOUNT.
 */
export function multiplyMinor(unitMinor: number, quantity: number): number {
  if (!Number.isFinite(unitMinor) || unitMinor <= 0) return 0;
  const safeQty = Number.isFinite(quantity)
    ? Math.max(1, Math.min(999, Math.floor(quantity)))
    : 1;
  return Math.min(MAX_MINOR_AMOUNT, Math.round(unitMinor) * safeQty);
}
