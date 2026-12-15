import { AppError } from '../lib/errors.ts';
import { compareMonthKeys, previousMonthKey } from '../lib/months.ts';
import type {
  BudgetCategory,
  BudgetItem,
  MonthKey,
  UpdateBudgetItemData,
} from '../models/index.ts';
import type { ItemRepository, RecordRepository } from '../repositories/index.ts';
import {
  assertNonEmptyId,
  assertPositiveMinorAmount,
  assertValidCategory,
  assertValidItemName,
  assertValidMonthKey,
  normalizeOptionalNote,
} from './validation.ts';

export interface AddBudgetItemInput {
  name: string;
  category: BudgetCategory;
  /** Budgeted amount in integer minor units. */
  budgetedAmount: number;
  isEstimate: boolean;
  note?: string;
}

export interface UpdateBudgetItemInput {
  name?: string;
  category?: BudgetCategory;
  /** Budgeted amount in integer minor units. */
  budgetedAmount?: number;
  isEstimate?: boolean;
  note?: string | null;
}

export class ItemService {
  private readonly itemRepo: ItemRepository;
  private readonly recordRepo: RecordRepository;

  constructor(itemRepo: ItemRepository, recordRepo: RecordRepository) {
    this.itemRepo = itemRepo;
    this.recordRepo = recordRepo;
  }

  /**
   * Adds a new repeating budget item starting in `currentMonthKey` with `endMonth: null`.
   */
  async addItem(
    uid: string,
    currentMonthKey: MonthKey,
    input: AddBudgetItemInput,
  ): Promise<BudgetItem> {
    const validUid = assertNonEmptyId(uid, 'User ID');
    const validMonth = assertValidMonthKey(currentMonthKey);
    const validName = assertValidItemName(input.name);
    const validCategory = assertValidCategory(input.category);
    const validAmount = assertPositiveMinorAmount(
      input.budgetedAmount,
      'Budgeted amount',
    );
    const validNote = normalizeOptionalNote(input.note);

    return this.itemRepo.create(validUid, {
      name: validName,
      category: validCategory,
      budgetedAmount: validAmount,
      isEstimate: Boolean(input.isEstimate),
      ...(validNote !== undefined ? { note: validNote } : {}),
      startMonth: validMonth,
      endMonth: null,
    });
  }

  /**
   * Updates an item template for current unbought and future months.
   * Months where the item was already purchased retain their recorded `actualAmount` snapshot.
   */
  async updateItem(
    uid: string,
    itemId: string,
    updates: UpdateBudgetItemInput,
  ): Promise<void> {
    const validUid = assertNonEmptyId(uid, 'User ID');
    const validItemId = assertNonEmptyId(itemId, 'Item ID');

    const payload: UpdateBudgetItemData = {};
    if (updates.name !== undefined) {
      payload.name = assertValidItemName(updates.name);
    }
    if (updates.category !== undefined) {
      payload.category = assertValidCategory(updates.category);
    }
    if (updates.budgetedAmount !== undefined) {
      payload.budgetedAmount = assertPositiveMinorAmount(
        updates.budgetedAmount,
        'Budgeted amount',
      );
    }
    if (updates.isEstimate !== undefined) {
      payload.isEstimate = Boolean(updates.isEstimate);
    }
    if (updates.note !== undefined) {
      if (updates.note === null) {
        payload.note = null;
      } else {
        const normalized = normalizeOptionalNote(updates.note);
        payload.note = normalized === undefined ? null : normalized;
      }
    }

    if (Object.keys(payload).length === 0) {
      throw new AppError('VALIDATION_ERROR', 'No item fields were provided to update.');
    }

    const existing = await this.itemRepo.get(validUid, validItemId);
    if (!existing) {
      throw new AppError('NOT_FOUND', 'Budget item could not be found.');
    }

    await this.itemRepo.update(validUid, validItemId, payload);
  }

  /**
   * Removes an item from `currentMonthKey` onward:
   * - If the item only started in `currentMonthKey` (or later), hard-deletes the item
   *   and its records in a batched write.
   * - Otherwise, soft-removes by setting `endMonth` to the month before `currentMonthKey`
   *   and deleting records from `currentMonthKey` onward in a batched write.
   */
  async removeItem(
    uid: string,
    itemId: string,
    currentMonthKey: MonthKey,
  ): Promise<void> {
    const validUid = assertNonEmptyId(uid, 'User ID');
    const validItemId = assertNonEmptyId(itemId, 'Item ID');
    const validMonth = assertValidMonthKey(currentMonthKey);

    const existing = await this.itemRepo.get(validUid, validItemId);
    if (!existing) {
      throw new AppError('NOT_FOUND', 'Budget item could not be found.');
    }

    if (compareMonthKeys(existing.startMonth, validMonth) >= 0) {
      await this.itemRepo.deleteWithRecords(validUid, validItemId, validMonth);
      return;
    }

    const endMonth = previousMonthKey(validMonth);
    await this.itemRepo.softRemoveFromMonth(validUid, validItemId, endMonth, validMonth);
  }

  /**
   * Marks an item as purchased in `monthKey`, snapshotting `actualAmount`
   * (or the item's current `budgetedAmount` if omitted) so later template edits
   * never alter historical spending.
   */
  async markPurchased(
    uid: string,
    itemId: string,
    monthKey: MonthKey,
    actualAmount?: number,
  ): Promise<void> {
    const validUid = assertNonEmptyId(uid, 'User ID');
    const validItemId = assertNonEmptyId(itemId, 'Item ID');
    const validMonth = assertValidMonthKey(monthKey);

    const validatedActual =
      actualAmount !== undefined
        ? assertPositiveMinorAmount(actualAmount, 'Actual amount')
        : undefined;

    const item = await this.itemRepo.get(validUid, validItemId);
    if (!item) {
      throw new AppError('NOT_FOUND', 'Budget item could not be found.');
    }

    const resolvedAmount = validatedActual ?? item.budgetedAmount;
    await this.recordRepo.markPurchased(validUid, validMonth, validItemId, resolvedAmount);
  }

  async unmarkPurchased(
    uid: string,
    itemId: string,
    monthKey: MonthKey,
  ): Promise<void> {
    const validUid = assertNonEmptyId(uid, 'User ID');
    const validItemId = assertNonEmptyId(itemId, 'Item ID');
    const validMonth = assertValidMonthKey(monthKey);

    await this.recordRepo.markUnpurchased(validUid, validMonth, validItemId);
  }
}
