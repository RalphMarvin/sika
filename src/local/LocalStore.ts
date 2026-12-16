import type {
  AppNotification,
  BudgetItem,
  ItemRecord,
  MonthBudget,
  MonthKey,
  NotificationType,
} from '../models/index.ts';
import { applyPending } from './applyPending.ts';
import {
  createAsyncStorageAdapter,
  type KeyValueStorage,
} from './storage.ts';
import type { CachedMonthState, OutboxOp, UserLocalState } from './types.ts';

const STORAGE_PREFIX = 'sika:v1';

function monthsKey(uid: string): string {
  return `${STORAGE_PREFIX}:months:${uid}`;
}

function itemsKey(uid: string): string {
  return `${STORAGE_PREFIX}:items:${uid}`;
}

function outboxKey(uid: string): string {
  return `${STORAGE_PREFIX}:outbox:${uid}`;
}

function failedKey(uid: string): string {
  return `${STORAGE_PREFIX}:failed:${uid}`;
}

function notificationsKey(uid: string): string {
  return `${STORAGE_PREFIX}:notifications:${uid}`;
}

function notificationPromptedKey(uid: string): string {
  return `${STORAGE_PREFIX}:notif_prompted:${uid}`;
}

interface SerializedAppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  monthKey: MonthKey;
  budgetAmount: number;
  usedAmount: number;
  createdAt: string;
  readAt: string | null;
}

interface SerializedNotificationsCache {
  notifications: SerializedAppNotification[];
  updatedAt: number;
}

function serializeNotification(n: AppNotification): SerializedAppNotification {
  return {
    id: n.id,
    type: n.type,
    title: n.title,
    body: n.body,
    monthKey: n.monthKey,
    budgetAmount: n.budgetAmount,
    usedAmount: n.usedAmount,
    createdAt: n.createdAt.toISOString(),
    readAt: n.readAt ? n.readAt.toISOString() : null,
  };
}

function deserializeNotification(n: SerializedAppNotification): AppNotification {
  return {
    id: n.id,
    type: n.type,
    title: n.title,
    body: n.body,
    monthKey: n.monthKey,
    budgetAmount: n.budgetAmount,
    usedAmount: n.usedAmount,
    createdAt: new Date(n.createdAt),
    readAt: n.readAt ? new Date(n.readAt) : null,
  };
}

interface SerializedMonthBudget {
  monthKey: MonthKey;
  totalBudget: number;
  createdAt: string;
  updatedAt: string;
}

interface SerializedBudgetItem {
  id: string;
  name: BudgetItem['name'];
  category: BudgetItem['category'];
  budgetedAmount: number;
  isEstimate: boolean;
  note?: string;
  startMonth: MonthKey;
  endMonth: MonthKey | null;
  createdAt: string;
  updatedAt: string;
}

interface SerializedItemRecord {
  itemId: string;
  monthKey: MonthKey;
  purchased: boolean;
  actualAmount: number | null;
  purchasedAt: string | null;
  updatedAt: string;
}

interface SerializedCachedMonthState {
  monthKey: MonthKey;
  budget: SerializedMonthBudget | null;
  previousMonthBudget: SerializedMonthBudget | null;
  items: SerializedBudgetItem[];
  records: SerializedItemRecord[];
  updatedAt: number;
}

function serializeMonthBudget(
  b: MonthBudget | null,
): SerializedMonthBudget | null {
  if (!b) return null;
  return {
    monthKey: b.monthKey,
    totalBudget: b.totalBudget,
    createdAt: b.createdAt.toISOString(),
    updatedAt: b.updatedAt.toISOString(),
  };
}

function deserializeMonthBudget(
  b: SerializedMonthBudget | null | undefined,
): MonthBudget | null {
  if (!b) return null;
  return {
    monthKey: b.monthKey,
    totalBudget: b.totalBudget,
    createdAt: new Date(b.createdAt),
    updatedAt: new Date(b.updatedAt),
  };
}

function serializeBudgetItem(item: BudgetItem): SerializedBudgetItem {
  return {
    id: item.id,
    name: item.name,
    category: item.category,
    budgetedAmount: item.budgetedAmount,
    isEstimate: item.isEstimate,
    ...(item.note !== undefined ? { note: item.note } : {}),
    startMonth: item.startMonth,
    endMonth: item.endMonth,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

function deserializeBudgetItem(item: SerializedBudgetItem): BudgetItem {
  return {
    id: item.id,
    name: item.name,
    category: item.category,
    budgetedAmount: item.budgetedAmount,
    isEstimate: item.isEstimate,
    ...(item.note !== undefined ? { note: item.note } : {}),
    startMonth: item.startMonth,
    endMonth: item.endMonth,
    createdAt: new Date(item.createdAt),
    updatedAt: new Date(item.updatedAt),
  };
}

function serializeItemRecord(rec: ItemRecord): SerializedItemRecord {
  return {
    itemId: rec.itemId,
    monthKey: rec.monthKey,
    purchased: rec.purchased,
    actualAmount: rec.actualAmount,
    purchasedAt: rec.purchasedAt ? rec.purchasedAt.toISOString() : null,
    updatedAt: rec.updatedAt.toISOString(),
  };
}

function deserializeItemRecord(rec: SerializedItemRecord): ItemRecord {
  return {
    itemId: rec.itemId,
    monthKey: rec.monthKey,
    purchased: rec.purchased,
    actualAmount: rec.actualAmount,
    purchasedAt: rec.purchasedAt ? new Date(rec.purchasedAt) : null,
    updatedAt: new Date(rec.updatedAt),
  };
}

function serializeMonthsMap(
  months: Record<MonthKey, CachedMonthState>,
): Record<MonthKey, SerializedCachedMonthState> {
  const result: Record<MonthKey, SerializedCachedMonthState> = {};
  for (const [k, m] of Object.entries(months)) {
    result[k] = {
      monthKey: m.monthKey,
      budget: serializeMonthBudget(m.budget),
      previousMonthBudget: serializeMonthBudget(m.previousMonthBudget),
      items: m.items.map(serializeBudgetItem),
      records: m.records.map(serializeItemRecord),
      updatedAt: m.updatedAt,
    };
  }
  return result;
}

function deserializeMonthsMap(
  raw: Record<MonthKey, SerializedCachedMonthState> | null,
): Record<MonthKey, CachedMonthState> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<MonthKey, CachedMonthState> = {};
  for (const [k, m] of Object.entries(raw)) {
    result[k] = {
      monthKey: m.monthKey ?? k,
      budget: deserializeMonthBudget(m.budget),
      previousMonthBudget: deserializeMonthBudget(m.previousMonthBudget),
      items: Array.isArray(m.items) ? m.items.map(deserializeBudgetItem) : [],
      records: Array.isArray(m.records)
        ? m.records.map(deserializeItemRecord)
        : [],
      updatedAt: typeof m.updatedAt === 'number' ? m.updatedAt : 0,
    };
  }
  return result;
}

function createEmptyUserState(uid: string): UserLocalState {
  return {
    uid,
    months: {},
    allItems: null,
    notifications: [],
    notificationsUpdatedAt: 0,
    notificationPrompted: false,
    outbox: [],
    failed: [],
    hydrated: false,
  };
}

function createEmptyMonthCache(monthKey: MonthKey): CachedMonthState {
  return {
    monthKey,
    budget: null,
    previousMonthBudget: null,
    items: [],
    records: [],
    updatedAt: 0,
  };
}

function safeParseJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export type LocalStoreListener = (uid: string) => void;

/**
 * Per-uid durable local persistence layer backed by AsyncStorage (or an
 * injected KeyValueStorage in tests).
 *
 * Maintains:
 * - A read cache of last-known server state per month
 * - An ordered FIFO outbox of pending mutations
 * - A list of permanently failed operations awaiting user Retry or Discard
 */
export class LocalStore {
  private readonly storage: KeyValueStorage;
  private readonly states = new Map<string, UserLocalState>();
  private readonly hydratePromises = new Map<string, Promise<UserLocalState>>();
  private readonly writeChains = new Map<string, Promise<void>>();
  private readonly listeners = new Set<LocalStoreListener>();

  constructor(storage: KeyValueStorage = createAsyncStorageAdapter()) {
    this.storage = storage;
  }

  private enqueuePersist(uid: string, task: () => Promise<void>): Promise<void> {
    const prev = this.writeChains.get(uid) ?? Promise.resolve();
    const next = prev.catch(() => {}).then(task);
    this.writeChains.set(uid, next);
    return next;
  }

  subscribe(listener: LocalStoreListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(uid: string): void {
    for (const listener of this.listeners) {
      listener(uid);
    }
  }

  private ensureState(uid: string): UserLocalState {
    let state = this.states.get(uid);
    if (!state) {
      state = createEmptyUserState(uid);
      this.states.set(uid, state);
    }
    return state;
  }

  getState(uid: string): UserLocalState {
    return this.ensureState(uid);
  }

  /**
   * Hydrates a user's read cache, outbox, and failed ops from durable storage.
   * Safe to call multiple times; deduplicates concurrent hydration calls.
   */
  async hydrate(uid: string): Promise<UserLocalState> {
    const current = this.states.get(uid);
    if (current?.hydrated) {
      return current;
    }

    const inFlight = this.hydratePromises.get(uid);
    if (inFlight) {
      return inFlight;
    }

    const promise = (async () => {
      let rawMonths: string | null = null;
      let rawItems: string | null = null;
      let rawOutbox: string | null = null;
      let rawFailed: string | null = null;
      let rawNotifications: string | null = null;
      let rawPrompted: string | null = null;

      try {
        [
          rawMonths,
          rawItems,
          rawOutbox,
          rawFailed,
          rawNotifications,
          rawPrompted,
        ] = await Promise.all([
          this.storage.getItem(monthsKey(uid)),
          this.storage.getItem(itemsKey(uid)),
          this.storage.getItem(outboxKey(uid)),
          this.storage.getItem(failedKey(uid)),
          this.storage.getItem(notificationsKey(uid)),
          this.storage.getItem(notificationPromptedKey(uid)),
        ]);
      } catch {
        // Fall back to empty durable state so the UI is never stuck unhydrated.
      }

      const storedMonths = deserializeMonthsMap(
        safeParseJson<Record<MonthKey, SerializedCachedMonthState>>(rawMonths),
      );
      const storedOutbox = safeParseJson<OutboxOp[]>(rawOutbox) ?? [];
      const storedFailed = safeParseJson<OutboxOp[]>(rawFailed) ?? [];
      const storedItems = safeParseJson<SerializedBudgetItem[]>(rawItems);
      const storedNotifCache = safeParseJson<SerializedNotificationsCache>(
        rawNotifications,
      );
      const storedNotifications = Array.isArray(storedNotifCache?.notifications)
        ? storedNotifCache.notifications.map(deserializeNotification)
        : [];
      const storedNotificationsUpdatedAt =
        typeof storedNotifCache?.updatedAt === 'number'
          ? storedNotifCache.updatedAt
          : 0;
      const storedPrompted = rawPrompted === 'true';

      // Merge with any in-memory writes that happened before hydration resolved.
      const existing = this.ensureState(uid);
      const mergedMonths: Record<MonthKey, CachedMonthState> = {
        ...storedMonths,
        ...existing.months,
      };
      const existingOutboxIds = new Set(existing.outbox.map((o) => o.opId));
      const mergedOutbox = [
        ...storedOutbox.filter((o) => o.uid === uid && !existingOutboxIds.has(o.opId)),
        ...existing.outbox,
      ];
      const existingFailedIds = new Set(existing.failed.map((o) => o.opId));
      const mergedFailed = [
        ...storedFailed.filter((o) => o.uid === uid && !existingFailedIds.has(o.opId)),
        ...existing.failed,
      ];

      const next: UserLocalState = {
        uid,
        months: mergedMonths,
        allItems: existing.allItems ?? (Array.isArray(storedItems)
          ? storedItems.map(deserializeBudgetItem)
          : null),
        notifications:
          existing.notificationsUpdatedAt > 0
            ? existing.notifications
            : storedNotifications,
        notificationsUpdatedAt:
          existing.notificationsUpdatedAt > 0
            ? existing.notificationsUpdatedAt
            : storedNotificationsUpdatedAt,
        notificationPrompted: existing.notificationPrompted || storedPrompted,
        outbox: mergedOutbox,
        failed: mergedFailed,
        hydrated: true,
      };
      this.states.set(uid, next);
      this.emit(uid);
      return next;
    })();

    this.hydratePromises.set(uid, promise);
    try {
      return await promise;
    } finally {
      this.hydratePromises.delete(uid);
    }
  }

  private persistMonths(uid: string): Promise<void> {
    return this.enqueuePersist(uid, async () => {
      const state = this.ensureState(uid);
      await this.storage.setItem(
        monthsKey(uid),
        JSON.stringify(serializeMonthsMap(state.months)),
      );
    });
  }

  private persistOutbox(uid: string): Promise<void> {
    return this.enqueuePersist(uid, async () => {
      const state = this.ensureState(uid);
      await this.storage.setItem(outboxKey(uid), JSON.stringify(state.outbox));
    });
  }

  private persistFailed(uid: string): Promise<void> {
    return this.enqueuePersist(uid, async () => {
      const state = this.ensureState(uid);
      await this.storage.setItem(failedKey(uid), JSON.stringify(state.failed));
    });
  }

  async setMonthCache(
    uid: string,
    monthKey: MonthKey,
    partial: Partial<Omit<CachedMonthState, 'monthKey'>>,
  ): Promise<void> {
    const state = this.ensureState(uid);
    const prev = state.months[monthKey] ?? createEmptyMonthCache(monthKey);
    const nextMonth: CachedMonthState = {
      ...prev,
      ...partial,
      monthKey,
      updatedAt: partial.updatedAt ?? Date.now(),
    };
    this.states.set(uid, {
      ...state,
      months: {
        ...state.months,
        [monthKey]: nextMonth,
      },
    });
    this.emit(uid);
    await this.persistMonths(uid);
  }

  async setAllItemsCache(uid: string, items: BudgetItem[]): Promise<void> {
    const state = this.ensureState(uid);
    this.states.set(uid, { ...state, allItems: items });
    this.emit(uid);
    await this.enqueuePersist(uid, async () => {
      const currentItems = this.ensureState(uid).allItems;
      await this.storage.setItem(
        itemsKey(uid),
        JSON.stringify(currentItems?.map(serializeBudgetItem) ?? null),
      );
    });
  }

  async setNotificationsCache(
    uid: string,
    notifications: AppNotification[],
    updatedAt: number = Date.now(),
  ): Promise<void> {
    const state = this.ensureState(uid);
    this.states.set(uid, {
      ...state,
      notifications,
      notificationsUpdatedAt: updatedAt,
    });
    this.emit(uid);
    await this.enqueuePersist(uid, async () => {
      const current = this.ensureState(uid);
      const payload: SerializedNotificationsCache = {
        notifications: current.notifications.map(serializeNotification),
        updatedAt: current.notificationsUpdatedAt,
      };
      await this.storage.setItem(notificationsKey(uid), JSON.stringify(payload));
    });
  }

  async setNotificationPrompted(uid: string, prompted = true): Promise<void> {
    const state = this.ensureState(uid);
    if (state.notificationPrompted === prompted) return;
    this.states.set(uid, { ...state, notificationPrompted: prompted });
    this.emit(uid);
    await this.enqueuePersist(uid, async () => {
      await this.storage.setItem(
        notificationPromptedKey(uid),
        prompted ? 'true' : 'false',
      );
    });
  }

  async enqueueOp(uid: string, op: OutboxOp): Promise<void> {
    if (op.uid !== uid) {
      throw new Error('Outbox operation uid mismatch.');
    }
    const state = this.ensureState(uid);
    const nextState: UserLocalState = {
      ...state,
      outbox: [...state.outbox, op],
    };
    this.states.set(uid, nextState);
    this.emit(uid);
    await this.persistOutbox(uid);
  }

  async updateOp(
    uid: string,
    opId: string,
    updater: (op: OutboxOp) => OutboxOp,
  ): Promise<void> {
    const state = this.ensureState(uid);
    let changed = false;
    const nextOutbox = state.outbox.map((op) => {
      if (op.opId !== opId) return op;
      changed = true;
      return updater(op);
    });
    if (!changed) return;
    this.states.set(uid, { ...state, outbox: nextOutbox });
    this.emit(uid);
    await this.persistOutbox(uid);
  }

  async removeOp(uid: string, opId: string): Promise<void> {
    const state = this.ensureState(uid);
    const nextOutbox = state.outbox.filter((op) => op.opId !== opId);
    if (nextOutbox.length === state.outbox.length) return;
    this.states.set(uid, { ...state, outbox: nextOutbox });
    this.emit(uid);
    await this.persistOutbox(uid);
  }

  async moveOpToFailed(
    uid: string,
    opId: string,
    errorMessage: string,
  ): Promise<void> {
    const state = this.ensureState(uid);
    const target = state.outbox.find((op) => op.opId === opId);
    if (!target) return;
    const failedOp: OutboxOp = {
      ...target,
      lastError: errorMessage,
    };
    this.states.set(uid, {
      ...state,
      outbox: state.outbox.filter((op) => op.opId !== opId),
      failed: [...state.failed, failedOp],
    });
    this.emit(uid);
    await Promise.all([this.persistOutbox(uid), this.persistFailed(uid)]);
  }

  async retryFailedOp(uid: string, opId: string): Promise<void> {
    const state = this.ensureState(uid);
    const target = state.failed.find((op) => op.opId === opId);
    if (!target) return;
    const retried: OutboxOp = {
      ...target,
      attempts: 0,
      lastError: undefined,
    };
    this.states.set(uid, {
      ...state,
      failed: state.failed.filter((op) => op.opId !== opId),
      outbox: [...state.outbox, retried],
    });
    this.emit(uid);
    await Promise.all([this.persistOutbox(uid), this.persistFailed(uid)]);
  }

  async retryAllFailed(uid: string): Promise<void> {
    const state = this.ensureState(uid);
    if (state.failed.length === 0) return;
    const retried = state.failed.map((op) => ({
      ...op,
      attempts: 0,
      lastError: undefined,
    }));
    this.states.set(uid, {
      ...state,
      failed: [],
      outbox: [...state.outbox, ...retried],
    });
    this.emit(uid);
    await Promise.all([this.persistOutbox(uid), this.persistFailed(uid)]);
  }

  async discardFailedOp(uid: string, opId: string): Promise<void> {
    const state = this.ensureState(uid);
    const nextFailed = state.failed.filter((op) => op.opId !== opId);
    if (nextFailed.length === state.failed.length) return;
    this.states.set(uid, { ...state, failed: nextFailed });
    this.emit(uid);
    await this.persistFailed(uid);
  }

  /**
   * Finds the latest merged view of a BudgetItem from cached months + pending/failed
   * outbox ops so ItemService mutations work completely offline without network reads.
   */
  findItem(
    uid: string,
    itemId: string,
    preferredMonthKey?: MonthKey,
  ): BudgetItem | null {
    const state = this.ensureState(uid);

    // Check preferred month first with pending ops applied.
    if (preferredMonthKey) {
      const monthCache = state.months[preferredMonthKey] ?? {
        budget: null,
        previousMonthBudget: null,
        items: [],
        records: [],
      };
      const merged = applyPending({
        monthKey: preferredMonthKey,
        serverState: monthCache,
        pendingOps: state.outbox,
        failedOps: state.failed,
      });
      const found = merged.items.find((i) => i.id === itemId);
      if (found) return found;
    }

    // Gather the latest cached item, then apply item-level ops.
    let base: BudgetItem | null = state.allItems?.find((i) => i.id === itemId) ?? null;
    for (const month of Object.values(state.months)) {
      const match = month.items.find((i) => i.id === itemId);
      if (match && (!base || match.updatedAt.getTime() >= base.updatedAt.getTime())) {
        base = match;
      }
    }

    const overlayOps = [...state.failed, ...state.outbox];
    for (const op of overlayOps) {
      if (op.entityId !== itemId) continue;
      if (op.type === 'addItem') {
        const p = op.payload;
        base = {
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
      } else if (op.type === 'updateItem' && base) {
        const u = op.payload.updates;
        const updated: BudgetItem = {
          ...base,
          ...(u.name !== undefined ? { name: u.name } : {}),
          ...(u.category !== undefined ? { category: u.category } : {}),
          ...(u.budgetedAmount !== undefined
            ? { budgetedAmount: u.budgetedAmount }
            : {}),
          ...(u.isEstimate !== undefined ? { isEstimate: u.isEstimate } : {}),
          ...(u.startMonth !== undefined ? { startMonth: u.startMonth } : {}),
          ...(u.endMonth !== undefined ? { endMonth: u.endMonth } : {}),
          updatedAt: new Date(op.payload.updatedAtMs),
        };
        if (u.note === null) {
          delete updated.note;
        } else if (u.note !== undefined) {
          updated.note = u.note;
        }
        base = updated;
      } else if (op.type === 'removeItem') {
        if (op.payload.mode === 'hard') {
          base = null;
        } else if (base && op.payload.endMonth) {
          base = {
            ...base,
            endMonth: op.payload.endMonth,
            updatedAt: new Date(op.payload.updatedAtMs),
          };
        }
      }
    }

    return base;
  }

  getKnownItems(uid: string): BudgetItem[] {
    const state = this.ensureState(uid);
    const ids = new Set(
      (state.allItems ?? Object.values(state.months).flatMap((month) => month.items))
        .map((item) => item.id),
    );
    for (const op of [...state.failed, ...state.outbox]) {
      if (op.type === 'addItem') ids.add(op.entityId);
    }
    return Array.from(ids, (id) => this.findItem(uid, id))
      .filter((item): item is BudgetItem => item !== null);
  }

  /**
   * Unloads in-memory state on sign-out while preserving durable storage on disk
   * so unsynced changes stay on this device and sync the next time the user signs in.
   */
  unloadUserInMemory(uid: string): void {
    this.states.delete(uid);
    this.hydratePromises.delete(uid);
    this.emit(uid);
  }

  /**
   * Permanently clears all local cached data, outbox, and failed ops for `uid`.
   * Used on account deletion.
   */
  async clearUser(uid: string): Promise<void> {
    this.states.delete(uid);
    this.hydratePromises.delete(uid);
    const keys = [
      monthsKey(uid),
      itemsKey(uid),
      outboxKey(uid),
      failedKey(uid),
      notificationsKey(uid),
      notificationPromptedKey(uid),
    ];
    if (this.storage.multiRemove) {
      await this.storage.multiRemove(keys);
    } else {
      await Promise.all(keys.map((k) => this.storage.removeItem(k)));
    }
    this.emit(uid);
  }
}
