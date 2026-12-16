import {
  compareMonthKeys,
  isItemActiveInMonth,
  previousMonthKey,
} from '../lib/months.ts';
import type {
  BudgetItem,
  ItemRecord,
  MonthBudget,
  MonthKey,
} from '../models/index.ts';
import type { OutboxOp, SyncBadgeStatus } from './types.ts';

export interface MonthServerState {
  budget: MonthBudget | null;
  previousMonthBudget: MonthBudget | null;
  items: readonly BudgetItem[];
  records: readonly ItemRecord[];
}

export interface ApplyPendingParams {
  monthKey: MonthKey;
  serverState: MonthServerState;
  pendingOps: readonly OutboxOp[];
  failedOps?: readonly OutboxOp[];
}

export interface MergedMonthState {
  budget: MonthBudget | null;
  previousMonthBudget: MonthBudget | null;
  items: BudgetItem[];
  records: ItemRecord[];
  /** Per-item sync badge status; synced items are omitted. */
  itemSyncStatus: Record<string, Exclude<SyncBadgeStatus, 'synced'>>;
  budgetSyncStatus: SyncBadgeStatus;
}

function opUpdatedAtMs(op: OutboxOp): number {
  switch (op.type) {
    case 'addItem':
      return op.payload.updatedAtMs;
    case 'updateItem':
      return op.payload.updatedAtMs;
    case 'removeItem':
      return op.payload.updatedAtMs;
    case 'setPurchased':
      return op.payload.updatedAtMs;
    case 'setMonthBudget':
      return op.payload.updatedAtMs;
    default:
      return op.createdAt;
  }
}

/**
 * Pure reducer: View model = cached server state + pending (and un-discarded failed)
 * outbox ops applied on top in FIFO order.
 *
 * Conflict policy:
 * - Last write wins per document by client timestamp (`updatedAtMs` / `createdAt`).
 * - A delete (`removeItem`) wins over an edit (`updateItem`) for the same item.
 * - All operations match by deterministic document ID (`itemId` or `monthKey`) so
 *   replaying an op or receiving a server snapshot confirming a pending write never
 *   produces duplicate rows or UI flicker.
 */
export function applyPending({
  monthKey,
  serverState,
  pendingOps,
  failedOps = [],
}: ApplyPendingParams): MergedMonthState {
  let budget: MonthBudget | null = serverState.budget;
  let previousMonthBudget: MonthBudget | null = serverState.previousMonthBudget;

  const itemsById = new Map<string, BudgetItem>();
  for (const item of serverState.items) {
    itemsById.set(item.id, item);
  }

  const recordsByItemId = new Map<string, ItemRecord>();
  for (const record of serverState.records) {
    recordsByItemId.set(record.itemId, record);
  }

  // Track hard-deleted item IDs and their deletion timestamp so delete wins over edits.
  const deletedAtByItemId = new Map<string, number>();

  // Combine failed (not yet discarded) and pending ops in chronological / FIFO order
  // so user changes remain visible with a warning badge until retried or discarded.
  const allOverlayOps = [...failedOps, ...pendingOps];

  const prevKey = previousMonthKey(monthKey);

  for (const op of allOverlayOps) {
    const ts = opUpdatedAtMs(op);

    switch (op.type) {
      case 'addItem': {
        const p = op.payload;
        const deletedAt = deletedAtByItemId.get(p.itemId);
        if (deletedAt !== undefined && deletedAt >= ts) {
          break;
        }
        const candidate: BudgetItem = {
          id: p.itemId,
          name: p.name,
          category: p.category,
          budgetedAmount: p.budgetedAmount,
          isEstimate: p.isEstimate,
          ...(p.note !== undefined ? { note: p.note } : {}),
          startMonth: p.startMonth,
          endMonth: p.endMonth,
          createdAt: new Date(p.createdAtMs),
          updatedAt: new Date(p.updatedAtMs),
        };
        if (isItemActiveInMonth(candidate, monthKey)) {
          itemsById.set(candidate.id, candidate);
        } else {
          itemsById.delete(candidate.id);
        }
        break;
      }

      case 'updateItem': {
        const p = op.payload;
        // Delete wins over edit.
        if (deletedAtByItemId.has(p.itemId)) {
          break;
        }
        const existing = itemsById.get(p.itemId);
        if (!existing) {
          break;
        }
        const u = p.updates;
        const updated: BudgetItem = {
          ...existing,
          ...(u.name !== undefined ? { name: u.name } : {}),
          ...(u.category !== undefined ? { category: u.category } : {}),
          ...(u.budgetedAmount !== undefined
            ? { budgetedAmount: u.budgetedAmount }
            : {}),
          ...(u.isEstimate !== undefined ? { isEstimate: u.isEstimate } : {}),
          ...(u.startMonth !== undefined ? { startMonth: u.startMonth } : {}),
          ...(u.endMonth !== undefined ? { endMonth: u.endMonth } : {}),
          updatedAt: new Date(p.updatedAtMs),
        };
        if (u.note === null) {
          delete updated.note;
        } else if (u.note !== undefined) {
          updated.note = u.note;
        }

        if (isItemActiveInMonth(updated, monthKey)) {
          itemsById.set(updated.id, updated);
        } else {
          itemsById.delete(updated.id);
        }
        break;
      }

      case 'removeItem': {
        const p = op.payload;
        if (p.mode === 'hard') {
          deletedAtByItemId.set(p.itemId, ts);
          itemsById.delete(p.itemId);
          recordsByItemId.delete(p.itemId);
        } else {
          const existing = itemsById.get(p.itemId);
          const nextEndMonth = p.endMonth ?? previousMonthKey(p.currentMonthKey);
          if (existing) {
            const updated: BudgetItem = {
              ...existing,
              endMonth: nextEndMonth,
              updatedAt: new Date(p.updatedAtMs),
            };
            if (isItemActiveInMonth(updated, monthKey)) {
              itemsById.set(updated.id, updated);
            } else {
              deletedAtByItemId.set(p.itemId, ts);
              itemsById.delete(p.itemId);
            }
          } else if (compareMonthKeys(monthKey, p.currentMonthKey) >= 0) {
            deletedAtByItemId.set(p.itemId, ts);
          }

          if (compareMonthKeys(monthKey, p.currentMonthKey) >= 0) {
            recordsByItemId.delete(p.itemId);
          }
        }
        break;
      }

      case 'setPurchased': {
        const p = op.payload;
        if (p.monthKey !== monthKey) {
          break;
        }
        if (deletedAtByItemId.has(p.itemId)) {
          break;
        }
        recordsByItemId.set(p.itemId, {
          itemId: p.itemId,
          monthKey: p.monthKey,
          purchased: p.purchased,
          actualAmount: p.actualAmount,
          purchasedAt: p.purchasedAtMs !== null ? new Date(p.purchasedAtMs) : null,
          updatedAt: new Date(p.updatedAtMs),
        });
        break;
      }

      case 'setMonthBudget': {
        const p = op.payload;
        if (p.monthKey === monthKey) {
          budget = {
            monthKey: p.monthKey,
            totalBudget: p.totalBudget,
            createdAt: budget?.createdAt ?? new Date(p.createdAtMs),
            updatedAt: new Date(p.updatedAtMs),
          };
          previousMonthBudget = null;
        } else if (p.monthKey === prevKey && budget === null) {
          previousMonthBudget = {
            monthKey: p.monthKey,
            totalBudget: p.totalBudget,
            createdAt:
              previousMonthBudget?.createdAt ?? new Date(p.createdAtMs),
            updatedAt: new Date(p.updatedAtMs),
          };
        }
        break;
      }
    }
  }

  // Compute per-item and budget sync statuses (failed takes precedence over pending).
  const itemSyncStatus: Record<string, Exclude<SyncBadgeStatus, 'synced'>> = {};
  let budgetSyncStatus: SyncBadgeStatus = 'synced';

  for (const op of pendingOps) {
    if (op.type === 'setMonthBudget') {
      if (op.payload.monthKey === monthKey && budgetSyncStatus === 'synced') {
        budgetSyncStatus = 'pending';
      }
    } else if (op.type === 'setPurchased') {
      if (op.payload.monthKey === monthKey) {
        itemSyncStatus[op.entityId] = 'pending';
      }
    } else if (
      op.type === 'addItem' ||
      op.type === 'updateItem' ||
      op.type === 'removeItem'
    ) {
      itemSyncStatus[op.entityId] = 'pending';
    }
  }

  for (const op of failedOps) {
    if (op.type === 'setMonthBudget') {
      if (op.payload.monthKey === monthKey) {
        budgetSyncStatus = 'failed';
      }
    } else if (op.type === 'setPurchased') {
      if (op.payload.monthKey === monthKey) {
        itemSyncStatus[op.entityId] = 'failed';
      }
    } else if (
      op.type === 'addItem' ||
      op.type === 'updateItem' ||
      op.type === 'removeItem'
    ) {
      itemSyncStatus[op.entityId] = 'failed';
    }
  }

  // Sort items deterministically by (startMonth ASC, createdAt ASC) to match Firestore.
  const mergedItems = Array.from(itemsById.values()).sort((a, b) => {
    const monthCmp = compareMonthKeys(a.startMonth, b.startMonth);
    if (monthCmp !== 0) return monthCmp;
    return a.createdAt.getTime() - b.createdAt.getTime();
  });

  return {
    budget,
    previousMonthBudget,
    items: mergedItems,
    records: Array.from(recordsByItemId.values()),
    itemSyncStatus,
    budgetSyncStatus,
  };
}
