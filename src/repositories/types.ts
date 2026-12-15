import type { AppError } from '../lib/errors.ts';

export type Unsubscribe = () => void;

export type ErrorCallback = (error: AppError) => void;

export interface SnapshotMeta {
  fromCache: boolean;
  hasPendingWrites: boolean;
}
