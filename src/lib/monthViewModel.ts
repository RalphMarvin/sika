import type { SyncBadgeStatus } from '../local/types.ts';
import type {
  BudgetCategory,
  BudgetItem,
  ItemRecord,
  MonthBudget,
  MonthKey,
} from '../models/index.ts';
import type {
  BudgetService,
  DomainCategorySlice,
  DomainMonthSummary,
} from '../services/BudgetService.ts';
import type { OptimisticRecordOverride } from '../store/sessionStateStore.ts';

export interface MonthItemViewModel {
  id: string;
  name: string;
  category: BudgetCategory;
  /** Budgeted amount in integer minor units. */
  budgetedAmount: number;
  isEstimate: boolean;
  note?: string;
  startMonth: MonthKey;
  endMonth: MonthKey | null;
  purchased: boolean;
  /** Actual amount spent in integer minor units when purchased, or null. */
  actualAmount: number | null;
  /** Amount counted toward spending when purchased, or budgetedAmount otherwise (minor units). */
  effectiveAmount: number;
  purchasedAt: Date | null;
  /** True while an optimistic purchase toggle write is in flight. */
  isPending: boolean;
  /** Background sync state for this item ('synced', 'pending', or 'failed'). */
  syncStatus: SyncBadgeStatus;
}

export interface MonthDataViewModel {
  monthKey: MonthKey;
  budget: MonthBudget | null;
  previousMonthBudget: MonthBudget | null;
  items: MonthItemViewModel[];
  purchasedItems: MonthItemViewModel[];
  recentPurchased: MonthItemViewModel[];
  summary: DomainMonthSummary;
  categoryBreakdown: DomainCategorySlice[];
  budgetSyncStatus: SyncBadgeStatus;
}

export interface BuildMonthViewModelParams {
  monthKey: MonthKey;
  budget: MonthBudget | null;
  previousMonthBudget: MonthBudget | null;
  items: readonly BudgetItem[];
  records: readonly ItemRecord[];
  optimisticOverrides?: Readonly<Record<string, OptimisticRecordOverride>>;
  itemSyncStatus?: Readonly<Record<string, Exclude<SyncBadgeStatus, 'synced'>>>;
  budgetSyncStatus?: SyncBadgeStatus;
  budgetService: Pick<BudgetService, 'getMonthSummary' | 'categoryBreakdown'>;
}

/**
 * Purely combines live Firestore budget, active items, records, and any in-flight
 * optimistic overrides into a single view model for screens.
 */
export function buildMonthViewModel({
  monthKey,
  budget,
  previousMonthBudget,
  items,
  records,
  optimisticOverrides = {},
  itemSyncStatus = {},
  budgetSyncStatus = 'synced',
  budgetService,
}: BuildMonthViewModelParams): MonthDataViewModel {
  const recordByItemId = new Map<string, ItemRecord>();
  for (const record of records) {
    recordByItemId.set(record.itemId, record);
  }

  const effectiveRecords: ItemRecord[] = [];
  const viewItems: MonthItemViewModel[] = [];

  for (const item of items) {
    const serverRecord = recordByItemId.get(item.id);
    const optimistic = optimisticOverrides[item.id];

    const purchased = optimistic
      ? optimistic.purchased
      : (serverRecord?.purchased ?? false);
    const actualAmount = purchased
      ? optimistic
        ? (optimistic.actualAmount ?? item.budgetedAmount)
        : (serverRecord?.actualAmount ?? item.budgetedAmount)
      : null;
    const purchasedAt = purchased
      ? optimistic
        ? optimistic.purchasedAt
        : (serverRecord?.purchasedAt ?? null)
      : null;

    if (purchased || serverRecord) {
      effectiveRecords.push({
        itemId: item.id,
        monthKey,
        purchased,
        actualAmount,
        purchasedAt,
        updatedAt: serverRecord?.updatedAt ?? new Date(),
      });
    }

    viewItems.push({
      id: item.id,
      name: item.name,
      category: item.category,
      budgetedAmount: item.budgetedAmount,
      isEstimate: item.isEstimate,
      note: item.note,
      startMonth: item.startMonth,
      endMonth: item.endMonth,
      purchased,
      actualAmount,
      effectiveAmount: purchased
        ? (actualAmount ?? item.budgetedAmount)
        : item.budgetedAmount,
      purchasedAt,
      isPending: Boolean(optimistic),
      syncStatus: itemSyncStatus[item.id] ?? 'synced',
    });
  }

  const summary = budgetService.getMonthSummary(items, effectiveRecords, budget);
  const categoryBreakdown = budgetService.categoryBreakdown(items, effectiveRecords);

  const purchasedItems = viewItems
    .filter((item) => item.purchased)
    .sort((a, b) => {
      const aTime = a.purchasedAt ? a.purchasedAt.getTime() : 0;
      const bTime = b.purchasedAt ? b.purchasedAt.getTime() : 0;
      return bTime - aTime;
    });

  return {
    monthKey,
    budget,
    previousMonthBudget,
    items: viewItems,
    purchasedItems,
    recentPurchased: purchasedItems.slice(0, 5),
    summary,
    categoryBreakdown,
    budgetSyncStatus,
  };
}
