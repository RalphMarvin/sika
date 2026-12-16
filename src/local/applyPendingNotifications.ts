import type { AppNotification } from '../models/index.ts';
import type { OutboxOp } from './types.ts';

export interface ApplyPendingNotificationsParams {
  serverNotifications: readonly AppNotification[];
  pendingOps: readonly OutboxOp[];
  failedOps?: readonly OutboxOp[];
}

export interface MergedNotificationsState {
  notifications: AppNotification[];
  unreadCount: number;
}

/**
 * Pure reducer merging cached server notifications with pending (and un-discarded
 * failed) notification outbox ops in FIFO order.
 *
 * Guarantees:
 * - Deterministic IDs (`result-YYYY-MM`): creating the same notification twice never
 *   duplicates it and never overwrites an existing `readAt` timestamp.
 * - Delete wins over earlier creates or mark-read ops for the same ID.
 * - Output is sorted newest-first by `createdAt`.
 */
export function applyPendingNotifications({
  serverNotifications,
  pendingOps,
  failedOps = [],
}: ApplyPendingNotificationsParams): MergedNotificationsState {
  const byId = new Map<string, AppNotification>();
  for (const notif of serverNotifications) {
    byId.set(notif.id, notif);
  }

  const deletedIds = new Set<string>();
  const overlayOps = [...failedOps, ...pendingOps];

  for (const op of overlayOps) {
    switch (op.type) {
      case 'createNotification': {
        const p = op.payload;
        if (deletedIds.has(p.id) || byId.has(p.id)) {
          // Snapshot immutability & never overwrite readAt.
          break;
        }
        byId.set(p.id, {
          id: p.id,
          type: p.type,
          title: p.title,
          body: p.body,
          monthKey: p.monthKey,
          budgetAmount: p.budgetAmount,
          usedAmount: p.usedAmount,
          createdAt: new Date(p.createdAtMs),
          readAt: null,
        });
        break;
      }

      case 'markNotificationRead': {
        const p = op.payload;
        if (deletedIds.has(p.notificationId)) break;
        const existing = byId.get(p.notificationId);
        if (!existing || existing.readAt !== null) break;
        byId.set(p.notificationId, {
          ...existing,
          readAt: new Date(p.readAtMs),
        });
        break;
      }

      case 'markAllNotificationsRead': {
        const readAt = new Date(op.payload.readAtMs);
        for (const [id, notif] of byId.entries()) {
          if (notif.readAt === null) {
            byId.set(id, { ...notif, readAt });
          }
        }
        break;
      }

      case 'deleteNotification': {
        const id = op.payload.notificationId;
        deletedIds.add(id);
        byId.delete(id);
        break;
      }

      default:
        break;
    }
  }

  const notifications = Array.from(byId.values()).sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );

  let unreadCount = 0;
  for (const notif of notifications) {
    if (notif.readAt === null) {
      unreadCount += 1;
    }
  }

  return { notifications, unreadCount };
}
