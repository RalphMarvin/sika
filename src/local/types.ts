import type {
  BudgetCategory,
  BudgetItem,
  ItemRecord,
  MonthBudget,
  MonthKey,
  UpdateBudgetItemData,
} from '../models/index.ts';

export type OutboxOpType =
  | 'addItem'
  | 'updateItem'
  | 'removeItem'
  | 'setPurchased'
  | 'setMonthBudget';

export type SyncBadgeStatus = 'synced' | 'pending' | 'failed';

export interface AddItemOpPayload {
  itemId: string;
  name: string;
  category: BudgetCategory;
  budgetedAmount: number;
  isEstimate: boolean;
  note?: string;
  startMonth: MonthKey;
  endMonth: MonthKey | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface UpdateItemOpPayload {
  itemId: string;
  updates: UpdateBudgetItemData;
  updatedAtMs: number;
}

export interface RemoveItemOpPayload {
  itemId: string;
  currentMonthKey: MonthKey;
  mode: 'hard' | 'soft';
  endMonth?: MonthKey;
  updatedAtMs: number;
}

export interface SetPurchasedOpPayload {
  itemId: string;
  monthKey: MonthKey;
  purchased: boolean;
  actualAmount: number | null;
  purchasedAtMs: number | null;
  updatedAtMs: number;
}

export interface SetMonthBudgetOpPayload {
  monthKey: MonthKey;
  totalBudget: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export type OutboxOpPayloadMap = {
  addItem: AddItemOpPayload;
  updateItem: UpdateItemOpPayload;
  removeItem: RemoveItemOpPayload;
  setPurchased: SetPurchasedOpPayload;
  setMonthBudget: SetMonthBudgetOpPayload;
};

export interface BaseOutboxOp<TType extends OutboxOpType = OutboxOpType> {
  opId: string;
  uid: string;
  type: TType;
  /** Deterministic Firestore document path for idempotent replay. */
  path: string;
  /** Entity identifier (itemId for item/record ops, monthKey for budget ops). */
  entityId: string;
  /** Associated monthKey when the operation targets a specific month. */
  monthKey?: MonthKey;
  /** Human-readable summary for failed-op banners and Settings. */
  label?: string;
  payload: OutboxOpPayloadMap[TType];
  /** Client creation timestamp in epoch ms. */
  createdAt: number;
  attempts: number;
  lastError?: string;
}

export type AddItemOutboxOp = BaseOutboxOp<'addItem'>;
export type UpdateItemOutboxOp = BaseOutboxOp<'updateItem'>;
export type RemoveItemOutboxOp = BaseOutboxOp<'removeItem'>;
export type SetPurchasedOutboxOp = BaseOutboxOp<'setPurchased'>;
export type SetMonthBudgetOutboxOp = BaseOutboxOp<'setMonthBudget'>;

export type OutboxOp =
  | AddItemOutboxOp
  | UpdateItemOutboxOp
  | RemoveItemOutboxOp
  | SetPurchasedOutboxOp
  | SetMonthBudgetOutboxOp;

export interface CachedMonthState {
  monthKey: MonthKey;
  budget: MonthBudget | null;
  previousMonthBudget: MonthBudget | null;
  items: BudgetItem[];
  records: ItemRecord[];
  /** Epoch ms when this month's cache was last written from a server snapshot. */
  updatedAt: number;
}

export interface UserLocalState {
  uid: string;
  months: Record<MonthKey, CachedMonthState>;
  allItems: BudgetItem[] | null;
  outbox: OutboxOp[];
  failed: OutboxOp[];
  hydrated: boolean;
}
