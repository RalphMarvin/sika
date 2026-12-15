import { useCallback } from 'react';

import { useToast } from '@/components/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { AppError, mapFirebaseError } from '@/lib/errors';
import type { BudgetItem, MonthBudget, MonthKey } from '@/models';
import {
  getServiceContainer,
  type AddBudgetItemInput,
  type UpdateBudgetItemInput,
} from '@/services';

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
 * Wraps local-first BudgetService and ItemService mutations with friendly error
 * mapping and snackbar notifications. All mutations commit to the durable local
 * outbox and resolve in milliseconds without blocking on the network.
 */
export function useBudgetActions(): BudgetActions {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const { showToast } = useToast();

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
        const activeUid = requireUid();
        const { services } = getServiceContainer();
        return await services.budget.createOrUpdateMonthBudget(
          activeUid,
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
        const activeUid = requireUid();
        const { services } = getServiceContainer();
        return await services.budget.createOrUpdateMonthBudget(
          activeUid,
          monthKey,
          totalBudgetMinor,
        );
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
        const activeUid = requireUid();
        const { services } = getServiceContainer();
        return await services.item.addItem(activeUid, monthKey, input);
      } catch (error) {
        return handleFailure(error, 'Could not add item. Please try again.');
      }
    },
    [requireUid, handleFailure],
  );

  const updateItem = useCallback(
    async (itemId: string, updates: UpdateBudgetItemInput): Promise<void> => {
      try {
        const activeUid = requireUid();
        const { services } = getServiceContainer();
        await services.item.updateItem(activeUid, itemId, updates);
      } catch (error) {
        handleFailure(error, 'Could not update item. Please try again.');
      }
    },
    [requireUid, handleFailure],
  );

  const removeItem = useCallback(
    async (itemId: string, monthKey: MonthKey): Promise<void> => {
      try {
        const activeUid = requireUid();
        const { services } = getServiceContainer();
        await services.item.removeItem(activeUid, itemId, monthKey);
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
      try {
        const activeUid = requireUid();
        const { services } = getServiceContainer();
        await services.item.markPurchased(
          activeUid,
          itemId,
          monthKey,
          actualAmountMinor,
        );
      } catch (error) {
        handleFailure(error, 'Could not mark item as purchased. Please try again.');
      }
    },
    [requireUid, handleFailure],
  );

  const unmarkPurchased = useCallback(
    async (monthKey: MonthKey, itemId: string): Promise<void> => {
      try {
        const activeUid = requireUid();
        const { services } = getServiceContainer();
        await services.item.unmarkPurchased(activeUid, itemId, monthKey);
      } catch (error) {
        handleFailure(error, 'Could not unmark item. Please try again.');
      }
    },
    [requireUid, handleFailure],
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
