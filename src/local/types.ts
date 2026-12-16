import type {
  AppNotification,
  BudgetCategory,
  BudgetItem,
  ItemRecord,
  MonthBudget,
  MonthKey,
  NotificationType,
  UpdateBudgetItemData,
} from '../models/index.ts';

export type OutboxOpType =
  | 'addItem'
  | 'updateItem'
  | 'removeItem'
  | 'setPurchased'
  | 'setMonthBudget'
  | 'createNotification'
  | 'markNotificationRead'
  | 'markAllNotificationsRead'
  | 'deleteNotification';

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

export interface CreateNotificationOpPayload {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  monthKey: MonthKey;
  budgetAmount: number;
  usedAmount: number;
  createdAtMs: number;
}

export interface MarkNotificationReadOpPayload {
  notificationId: string;
  readAtMs: number;
}

export interface MarkAllNotificationsReadOpPayload {
  readAtMs: number;
}

export interface DeleteNotificationOpPayload {
  notificationId: string;
  deletedAtMs: number;
}

export type OutboxOpPayloadMap = {
  addItem: AddItemOpPayload;
  updateItem: UpdateItemOpPayload;
  removeItem: RemoveItemOpPayload;
  setPurchased: SetPurchasedOpPayload;
  setMonthBudget: SetMonthBudgetOpPayload;
  createNotification: CreateNotificationOpPayload;
  markNotificationRead: MarkNotificationReadOpPayload;
  markAllNotificationsRead: MarkAllNotificationsReadOpPayload;
  deleteNotification: DeleteNotificationOpPayload;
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
export type CreateNotificationOutboxOp = BaseOutboxOp<'createNotification'>;
export type MarkNotificationReadOutboxOp = BaseOutboxOp<'markNotificationRead'>;
export type MarkAllNotificationsReadOutboxOp = BaseOutboxOp<'markAllNotificationsRead'>;
export type DeleteNotificationOutboxOp = BaseOutboxOp<'deleteNotification'>;

export type OutboxOp =
  | AddItemOutboxOp
  | UpdateItemOutboxOp
  | RemoveItemOutboxOp
  | SetPurchasedOutboxOp
  | SetMonthBudgetOutboxOp
  | CreateNotificationOutboxOp
  | MarkNotificationReadOutboxOp
  | MarkAllNotificationsReadOutboxOp
  | DeleteNotificationOutboxOp;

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
  notifications: AppNotification[];
  notificationsUpdatedAt: number;
  notificationPrompted: boolean;
  outbox: OutboxOp[];
  failed: OutboxOp[];
  hydrated: boolean;
}
