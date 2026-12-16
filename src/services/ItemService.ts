import { AppError } from '../lib/errors.ts';
import { compareMonthKeys, previousMonthKey } from '../lib/months.ts';
import {
  generateClientId,
  generateOpId,
  type LocalStore,
} from '../local/index.ts';
import type {
  BudgetCategory,
  BudgetItem,
  MonthKey,
  UpdateBudgetItemData,
} from '../models/index.ts';
import type { ItemRepository, RecordRepository } from '../repositories/index.ts';
import type { SyncEngine } from '../sync/index.ts';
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

function normalizedItemName(name: string): string {
  return name.trim().toLowerCase();
}

export class ItemService {
  private readonly itemRepo: ItemRepository;
  private readonly recordRepo: RecordRepository;
  private readonly localStore?: LocalStore;
  private readonly syncEngine?: Pick<SyncEngine, 'notifyEnqueued'>;

  constructor(
    itemRepo: ItemRepository,
    recordRepo: RecordRepository,
    localStore?: LocalStore,
    syncEngine?: Pick<SyncEngine, 'notifyEnqueued'>,
  ) {
    this.itemRepo = itemRepo;
    this.recordRepo = recordRepo;
    this.localStore = localStore;
    this.syncEngine = syncEngine;
  }

  /**
   * Adds a new repeating budget item starting in `currentMonthKey` with `endMonth: null`.
   * In local-first mode, commits to the durable local outbox and resolves immediately
   * without waiting for Firestore server acknowledgment.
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

    if (this.localStore) {
      await this.localStore.hydrate(validUid);
      this.assertUniqueName(validName, this.localStore.getKnownItems(validUid));
      const itemId = generateClientId();
      const nowMs = Date.now();
      const created: BudgetItem = {
        id: itemId,
        name: validName,
        category: validCategory,
        budgetedAmount: validAmount,
        isEstimate: Boolean(input.isEstimate),
        ...(validNote !== undefined ? { note: validNote } : {}),
        startMonth: validMonth,
        endMonth: null,
        createdAt: new Date(nowMs),
        updatedAt: new Date(nowMs),
      };

      await this.localStore.enqueueOp(validUid, {
        opId: generateOpId(),
        uid: validUid,
        type: 'addItem',
        path: `users/${validUid}/items/${itemId}`,
        entityId: itemId,
        monthKey: validMonth,
        label: `Add "${validName}"`,
        payload: {
          itemId,
          name: validName,
          category: validCategory,
          budgetedAmount: validAmount,
          isEstimate: Boolean(input.isEstimate),
          ...(validNote !== undefined ? { note: validNote } : {}),
          startMonth: validMonth,
          endMonth: null,
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
        },
        createdAt: nowMs,
        attempts: 0,
      });

      this.syncEngine?.notifyEnqueued(validUid);
      return created;
    }

    this.assertUniqueName(validName, await this.itemRepo.listAll(validUid));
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

    if (this.localStore) {
      await this.localStore.hydrate(validUid);
      const existing = this.localStore.findItem(validUid, validItemId);
      if (!existing) {
        throw new AppError('NOT_FOUND', 'Budget item could not be found.');
      }
      if (payload.name && normalizedItemName(payload.name) !== normalizedItemName(existing.name)) {
        this.assertUniqueName(payload.name, this.localStore.getKnownItems(validUid), validItemId);
      }

      const nowMs = Date.now();
      await this.localStore.enqueueOp(validUid, {
        opId: generateOpId(),
        uid: validUid,
        type: 'updateItem',
        path: `users/${validUid}/items/${validItemId}`,
        entityId: validItemId,
        label: `Update "${payload.name ?? existing.name}"`,
        payload: {
          itemId: validItemId,
          updates: payload,
          updatedAtMs: nowMs,
        },
        createdAt: nowMs,
        attempts: 0,
      });

      this.syncEngine?.notifyEnqueued(validUid);
      return;
    }

    const existing = await this.itemRepo.get(validUid, validItemId);
    if (!existing) {
      throw new AppError('NOT_FOUND', 'Budget item could not be found.');
    }

    if (payload.name && normalizedItemName(payload.name) !== normalizedItemName(existing.name)) {
      this.assertUniqueName(payload.name, await this.itemRepo.listAll(validUid), validItemId);
    }
    await this.itemRepo.update(validUid, validItemId, payload);
  }

  private assertUniqueName(name: string, items: BudgetItem[], excludeId?: string): void {
    const duplicate = items.find(
      (item) => item.id !== excludeId && normalizedItemName(item.name) === normalizedItemName(name),
    );
    if (duplicate) {
      throw new AppError(
        'CONFLICT',
        'This item name already exists. Change the name and use notes for extra details.',
      );
    }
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

    if (this.localStore) {
      const existing = this.localStore.findItem(validUid, validItemId, validMonth);
      if (!existing) {
        throw new AppError('NOT_FOUND', 'Budget item could not be found.');
      }

      const isHard = compareMonthKeys(existing.startMonth, validMonth) >= 0;
      const endMonth = isHard ? undefined : previousMonthKey(validMonth);
      const nowMs = Date.now();

      await this.localStore.enqueueOp(validUid, {
        opId: generateOpId(),
        uid: validUid,
        type: 'removeItem',
        path: `users/${validUid}/items/${validItemId}`,
        entityId: validItemId,
        monthKey: validMonth,
        label: `Delete "${existing.name}"`,
        payload: {
          itemId: validItemId,
          currentMonthKey: validMonth,
          mode: isHard ? 'hard' : 'soft',
          ...(endMonth !== undefined ? { endMonth } : {}),
          updatedAtMs: nowMs,
        },
        createdAt: nowMs,
        attempts: 0,
      });

      this.syncEngine?.notifyEnqueued(validUid);
      return;
    }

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

    if (this.localStore) {
      const item = this.localStore.findItem(validUid, validItemId, validMonth);
      if (!item) {
        throw new AppError('NOT_FOUND', 'Budget item could not be found.');
      }

      const resolvedAmount = validatedActual ?? item.budgetedAmount;
      const nowMs = Date.now();
      await this.localStore.enqueueOp(validUid, {
        opId: generateOpId(),
        uid: validUid,
        type: 'setPurchased',
        path: `users/${validUid}/months/${validMonth}/records/${validItemId}`,
        entityId: validItemId,
        monthKey: validMonth,
        label: `Mark "${item.name}" bought`,
        payload: {
          itemId: validItemId,
          monthKey: validMonth,
          purchased: true,
          actualAmount: resolvedAmount,
          purchasedAtMs: nowMs,
          updatedAtMs: nowMs,
        },
        createdAt: nowMs,
        attempts: 0,
      });

      this.syncEngine?.notifyEnqueued(validUid);
      return;
    }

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

    if (this.localStore) {
      const item = this.localStore.findItem(validUid, validItemId, validMonth);
      const nowMs = Date.now();
      await this.localStore.enqueueOp(validUid, {
        opId: generateOpId(),
        uid: validUid,
        type: 'setPurchased',
        path: `users/${validUid}/months/${validMonth}/records/${validItemId}`,
        entityId: validItemId,
        monthKey: validMonth,
        label: item ? `Unmark "${item.name}"` : 'Unmark item',
        payload: {
          itemId: validItemId,
          monthKey: validMonth,
          purchased: false,
          actualAmount: null,
          purchasedAtMs: null,
          updatedAtMs: nowMs,
        },
        createdAt: nowMs,
        attempts: 0,
      });

      this.syncEngine?.notifyEnqueued(validUid);
      return;
    }

    await this.recordRepo.markUnpurchased(validUid, validMonth, validItemId);
  }
}
