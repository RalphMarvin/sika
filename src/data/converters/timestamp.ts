import { FieldValue, Timestamp, type WithFieldValue } from 'firebase/firestore';

export function timestampToDate(value: unknown): Date {
  if (value instanceof Timestamp) {
    return value.toDate();
  }
  if (value instanceof Date) {
    return value;
  }
  return new Date();
}

export function nullableTimestampToDate(value: unknown): Date | null {
  if (value === null || value === undefined) {
    return null;
  }
  return timestampToDate(value);
}

export function dateToFirestoreTimestamp(
  value: FieldValue | WithFieldValue<Date>,
): Timestamp | FieldValue {
  if (value instanceof Date) {
    return Timestamp.fromDate(value);
  }
  if (value instanceof FieldValue) {
    return value;
  }
  return Timestamp.now();
}

export function nullableDateToFirestoreTimestamp(
  value: FieldValue | WithFieldValue<Date | null>,
): Timestamp | FieldValue | null {
  if (value === null) {
    return null;
  }
  if (value instanceof Date) {
    return Timestamp.fromDate(value);
  }
  if (value instanceof FieldValue) {
    return value;
  }
  return null;
}
