import { useCallback, useRef } from 'react';

import { useToast } from '@/components/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { AppError, mapFirebaseError } from '@/lib/errors';
import type { BudgetItem, MonthBudget, MonthKey } from '@/models';
import {
  getServiceContainer,
  type AddBudgetItemInput,
  type UpdateBudgetItemInput,
} from '@/services';
import { useSessionStateStore } from '@/store/sessionStateStore';

export interface BudgetActions {
  saveBudget: (monthKey: MonthKey, totalBudgetMinor: number) => Promise<MonthBudget>;
  copyPreviousMonthBudget: (
    monthKey: MonthKey,
    totalBudgetMinor: number,
  ) => Promise<MonthBudget>;
  addItem: (monthKey: MonthKey, input: AddBudgetItemInput) => Promise<BudgetItem>;
  updateItem: (itemId: string, updates: UpdateBudgetItemInput) => Promise<void>;
  removeItem: (itemId: string, monthKey: MonthKey) => Promise<void>;
  markPurchased: (
    monthKey: MonthKey,
    itemId: string,
    actualAmountMinor?: number,
  ) => Promise<void>;
  unmarkPurchased: (monthKey: MonthKey, itemId: string) => Promise<void>;
}

/**
 * Wraps BudgetService, ItemService, and MonthRepository with friendly error
 * mapping, snackbar notifications on failure, and optimistic UI for purchase ticks.
 */
export function useBudgetActions(): BudgetActions {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const { showToast } = useToast();
  const setOptimisticRecord = useSessionStateStore((s) => s.setOptimisticRecord);
  const clearOptimisticRecord = useSessionStateStore((s) => s.clearOptimisticRecord);
  const inFlightToggleKeys = useRef(new Set<string>());

  const requireUid = useCallback((): string => {
    if (!uid) {
      throw new AppError('UNAUTHENTICATED', 'Please sign in to continue.');
    }
    return uid;
  }, [uid]);

  const handleFailure = useCallback(
    (error: unknown, fallbackMessage: string): never => {
      const appError = mapFirebaseError(error, fallbackMessage);
      showToast({ message: appError.userMessage, tone: 'error' });
      throw appError;
    },
    [showToast],
  );

  const saveBudget = useCallback(
    async (monthKey: MonthKey, totalBudgetMinor: number): Promise<MonthBudget> => {
      try {
        const uid = requireUid();
        const { services } = getServiceContainer();
        return await services.budget.createOrUpdateMonthBudget(
          uid,
          monthKey,
          totalBudgetMinor,
        );
      } catch (error) {
        return handleFailure(error, 'Could not save budget. Please try again.');
      }
    },
    [requireUid, handleFailure],
  );

  const copyPreviousMonthBudget = useCallback(
    async (monthKey: MonthKey, totalBudgetMinor: number): Promise<MonthBudget> => {
      try {
        const uid = requireUid();
        const { repositories } = getServiceContainer();
        return await repositories.month.setBudget(uid, monthKey, totalBudgetMinor);
      } catch (error) {
        return handleFailure(
          error,
          'Could not copy last month’s budget. Please try again.',
        );
      }
    },
    [requireUid, handleFailure],
  );

  const addItem = useCallback(
    async (monthKey: MonthKey, input: AddBudgetItemInput): Promise<BudgetItem> => {
      try {
        const uid = requireUid();
        const { services } = getServiceContainer();
        return await services.item.addItem(uid, monthKey, input);
      } catch (error) {
        return handleFailure(error, 'Could not add item. Please try again.');
      }
    },
    [requireUid, handleFailure],
  );

  const updateItem = useCallback(
    async (itemId: string, updates: UpdateBudgetItemInput): Promise<void> => {
      try {
        const uid = requireUid();
        const { services } = getServiceContainer();
        await services.item.updateItem(uid, itemId, updates);
      } catch (error) {
        handleFailure(error, 'Could not update item. Please try again.');
      }
    },
    [requireUid, handleFailure],
  );

  const removeItem = useCallback(
    async (itemId: string, monthKey: MonthKey): Promise<void> => {
      try {
        const uid = requireUid();
        const { services } = getServiceContainer();
        await services.item.removeItem(uid, itemId, monthKey);
      } catch (error) {
        handleFailure(error, 'Could not remove item. Please try again.');
      }
    },
    [requireUid, handleFailure],
  );

  const markPurchased = useCallback(
    async (
      monthKey: MonthKey,
      itemId: string,
      actualAmountMinor?: number,
    ): Promise<void> => {
      const uid = requireUid();
      const flightKey = `${uid}:${monthKey}:${itemId}`;
      if (inFlightToggleKeys.current.has(flightKey)) return;

      inFlightToggleKeys.current.add(flightKey);
      setOptimisticRecord(uid, monthKey, itemId, {
        purchased: true,
        actualAmount: actualAmountMinor ?? null,
        purchasedAt: new Date(),
      });

      try {
        const { services } = getServiceContainer();
        await services.item.markPurchased(uid, itemId, monthKey, actualAmountMinor);
      } catch (error) {
        clearOptimisticRecord(uid, monthKey, itemId);
        handleFailure(error, 'Could not mark item as purchased. Please try again.');
      } finally {
        inFlightToggleKeys.current.delete(flightKey);
        clearOptimisticRecord(uid, monthKey, itemId);
      }
    },
    [requireUid, setOptimisticRecord, clearOptimisticRecord, handleFailure],
  );

  const unmarkPurchased = useCallback(
    async (monthKey: MonthKey, itemId: string): Promise<void> => {
      const uid = requireUid();
      const flightKey = `${uid}:${monthKey}:${itemId}`;
      if (inFlightToggleKeys.current.has(flightKey)) return;

      inFlightToggleKeys.current.add(flightKey);
      setOptimisticRecord(uid, monthKey, itemId, {
        purchased: false,
        actualAmount: null,
        purchasedAt: null,
      });

      try {
        const { services } = getServiceContainer();
        await services.item.unmarkPurchased(uid, itemId, monthKey);
      } catch (error) {
        clearOptimisticRecord(uid, monthKey, itemId);
        handleFailure(error, 'Could not unmark item. Please try again.');
      } finally {
        inFlightToggleKeys.current.delete(flightKey);
        clearOptimisticRecord(uid, monthKey, itemId);
      }
    },
    [requireUid, setOptimisticRecord, clearOptimisticRecord, handleFailure],
  );

  return {
    saveBudget,
    copyPreviousMonthBudget,
    addItem,
    updateItem,
    removeItem,
    markPurchased,
    unmarkPurchased,
  };
}
