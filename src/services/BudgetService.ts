import { generateOpId, type LocalStore } from '../local/index.ts';
import type {
  BudgetCategory,
  BudgetItem,
  ItemRecord,
  MonthBudget,
  MonthKey,
} from '../models/index.ts';
import type { MonthRepository } from '../repositories/index.ts';
import type { SyncEngine } from '../sync/index.ts';
import {
  assertNonEmptyId,
  assertPositiveMinorAmount,
  assertValidMonthKey,
} from './validation.ts';

export interface DomainMonthSummary {
  /** Total monthly budget in integer minor units. */
  budget: number;
  /** Sum of budgeted amounts for all items in integer minor units. */
  planned: number;
  /** Sum of actualAmount ?? budgetedAmount for purchased items in integer minor units. */
  used: number;
  /** Remaining budget (budget - used) in integer minor units. */
  left: number;
  /** Whole-number percentage of budget used (0 when budget is 0). */
  percentUsed: number;
  isDangerUsage: boolean;
  isPlannedOverBudget: boolean;
  purchasedCount: number;
  totalCount: number;
}

export interface DomainCategorySlice {
  category: BudgetCategory;
  /** Total spent in this category in integer minor units. */
  amount: number;
  /** Whole-number percentage of total spent. */
  percentage: number;
  itemCount: number;
}

export class BudgetService {
  private readonly monthRepo: MonthRepository;
  private readonly localStore?: LocalStore;
  private readonly syncEngine?: Pick<SyncEngine, 'notifyEnqueued'>;

  constructor(
    monthRepo: MonthRepository,
    localStore?: LocalStore,
    syncEngine?: Pick<SyncEngine, 'notifyEnqueued'>,
  ) {
    this.monthRepo = monthRepo;
    this.localStore = localStore;
    this.syncEngine = syncEngine;
  }

  async createOrUpdateMonthBudget(
    uid: string,
    monthKey: MonthKey,
    totalBudget: number,
  ): Promise<MonthBudget> {
    const validUid = assertNonEmptyId(uid, 'User ID');
    const validMonth = assertValidMonthKey(monthKey);
    const validAmount = assertPositiveMinorAmount(totalBudget, 'Budget amount');

    if (this.localStore) {
      const nowMs = Date.now();
      const existing = this.localStore.getState(validUid).months[validMonth]?.budget;
      const createdAtMs = existing ? existing.createdAt.getTime() : nowMs;
      const budget: MonthBudget = {
        monthKey: validMonth,
        totalBudget: validAmount,
        createdAt: new Date(createdAtMs),
        updatedAt: new Date(nowMs),
      };

      await this.localStore.enqueueOp(validUid, {
        opId: generateOpId(),
        uid: validUid,
        type: 'setMonthBudget',
        path: `users/${validUid}/months/${validMonth}`,
        entityId: validMonth,
        monthKey: validMonth,
        label: `Save ${validMonth} budget`,
        payload: {
          monthKey: validMonth,
          totalBudget: validAmount,
          createdAtMs,
          updatedAtMs: nowMs,
        },
        createdAt: nowMs,
        attempts: 0,
      });

      this.syncEngine?.notifyEnqueued(validUid);
      return budget;
    }

    return this.monthRepo.setBudget(validUid, validMonth, validAmount);
  }

  /**
   * Pure summary calculation in integer minor units, porting the existing
   * `monthSummary` math (planned, used, left, percentage used).
   */
  getMonthSummary(
    items: readonly BudgetItem[],
    records: readonly ItemRecord[],
    budget: MonthBudget | number | null,
  ): DomainMonthSummary {
    const recordByItemId = new Map<string, ItemRecord>();
    for (const record of records) {
      recordByItemId.set(record.itemId, record);
    }

    const totalBudget =
      typeof budget === 'number' ? budget : (budget?.totalBudget ?? 0);

    let planned = 0;
    let used = 0;
    let purchasedCount = 0;

    for (const item of items) {
      planned += item.budgetedAmount;
      const record = recordByItemId.get(item.id);
      if (record?.purchased) {
        purchasedCount += 1;
        used += record.actualAmount ?? item.budgetedAmount;
      }
    }

    const left = totalBudget - used;
    const percentUsed =
      totalBudget > 0 ? Math.round((used / totalBudget) * 100) : 0;

    return {
      budget: totalBudget,
      planned,
      used,
      left,
      percentUsed,
      isDangerUsage: percentUsed > 90,
      isPlannedOverBudget: totalBudget > 0 && planned > totalBudget,
      purchasedCount,
      totalCount: items.length,
    };
  }

  /**
   * Pure category breakdown for purchased items, sorted descending by spend.
   */
  categoryBreakdown(
    items: readonly BudgetItem[],
    records: readonly ItemRecord[],
  ): DomainCategorySlice[] {
    const recordByItemId = new Map<string, ItemRecord>();
    for (const record of records) {
      recordByItemId.set(record.itemId, record);
    }

    const totals = new Map<BudgetCategory, { amount: number; count: number }>();
    let grandTotal = 0;

    for (const item of items) {
      const record = recordByItemId.get(item.id);
      if (!record?.purchased) continue;

      const spent = record.actualAmount ?? item.budgetedAmount;
      grandTotal += spent;
      const prev = totals.get(item.category) ?? { amount: 0, count: 0 };
      totals.set(item.category, {
        amount: prev.amount + spent,
        count: prev.count + 1,
      });
    }

    if (grandTotal <= 0) {
      return [];
    }

    return Array.from(totals.entries())
      .map(([category, data]) => ({
        category,
        amount: data.amount,
        percentage: Math.round((data.amount / grandTotal) * 100),
        itemCount: data.count,
      }))
      .sort((a, b) => b.amount - a.amount);
  }
}
