import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { LocalStore } from './LocalStore.ts';
import { MemoryStorage } from './storage.ts';
import type { OutboxOp } from './types.ts';

function makeOp(uid: string, opId: string, itemId: string, name: string): OutboxOp {
  const now = 1_700_000_000_000;
  return {
    opId,
    uid,
    type: 'addItem',
    path: `users/${uid}/items/${itemId}`,
    entityId: itemId,
    monthKey: '2026-12',
    payload: {
      itemId,
      name,
      category: 'food',
      budgetedAmount: 15_000,
      isEstimate: false,
      startMonth: '2026-12',
      endMonth: null,
      createdAtMs: now,
      updatedAtMs: now,
    },
    createdAt: now,
    attempts: 0,
  };
}

describe('LocalStore persistence & isolation', () => {
  it('persists read cache and outbox across a simulated app crash and restart', async () => {
    const storage = new MemoryStorage();
    const storeBeforeCrash = new LocalStore(storage);

    const createdAt = new Date('2026-12-01T10:00:00.000Z');
    await storeBeforeCrash.setMonthCache('alice', '2026-12', {
      budget: {
        monthKey: '2026-12',
        totalBudget: 500_000,
        createdAt,
        updatedAt: createdAt,
      },
      items: [],
      records: [],
    });

    await storeBeforeCrash.enqueueOp('alice', makeOp('alice', 'op-1', 'item-1', 'Bread'));
    await storeBeforeCrash.enqueueOp('alice', makeOp('alice', 'op-2', 'item-2', 'Eggs'));
    await storeBeforeCrash.moveOpToFailed('alice', 'op-2', 'Permission denied');

    // Simulate process death: discard storeBeforeCrash and create a brand-new instance
    // reading from the same durable storage.
    const storeAfterRestart = new LocalStore(storage);
    const hydrated = await storeAfterRestart.hydrate('alice');

    assert.equal(hydrated.hydrated, true);
    assert.equal(hydrated.months['2026-12'].budget?.totalBudget, 500_000);
    assert.ok(hydrated.months['2026-12'].budget?.createdAt instanceof Date);
    assert.equal(
      hydrated.months['2026-12'].budget?.createdAt.toISOString(),
      createdAt.toISOString(),
    );
    assert.equal(hydrated.outbox.length, 1);
    assert.equal(hydrated.outbox[0].opId, 'op-1');
    assert.equal(hydrated.failed.length, 1);
    assert.equal(hydrated.failed[0].opId, 'op-2');
    assert.equal(hydrated.failed[0].lastError, 'Permission denied');
  });

  it('isolates data strictly per uid', async () => {
    const storage = new MemoryStorage();
    const store = new LocalStore(storage);

    await store.enqueueOp('alice', makeOp('alice', 'op-a', 'item-a', 'Alice Item'));
    await store.enqueueOp('bob', makeOp('bob', 'op-b', 'item-b', 'Bob Item'));

    await assert.rejects(
      () => store.enqueueOp('alice', makeOp('bob', 'op-bad', 'item-x', 'Wrong User')),
      /uid mismatch/,
    );

    const store2 = new LocalStore(storage);
    const aliceState = await store2.hydrate('alice');
    const bobState = await store2.hydrate('bob');

    assert.deepEqual(
      aliceState.outbox.map((o) => o.opId),
      ['op-a'],
    );
    assert.deepEqual(
      bobState.outbox.map((o) => o.opId),
      ['op-b'],
    );
  });

  it('preserves outbox on sign-out (unloadUserInMemory) and wipes on account deletion (clearUser)', async () => {
    const storage = new MemoryStorage();
    const store = new LocalStore(storage);

    await store.enqueueOp('alice', makeOp('alice', 'op-1', 'item-1', 'Coffee'));

    // Sign out: unload in-memory state, durable storage remains intact.
    store.unloadUserInMemory('alice');
    assert.equal(store.getState('alice').hydrated, false);
    assert.equal(store.getState('alice').outbox.length, 0);

    // Sign back in: hydrate recovers the persisted op.
    const rehydrated = await store.hydrate('alice');
    assert.equal(rehydrated.outbox.length, 1);
    assert.equal(rehydrated.outbox[0].opId, 'op-1');

    // Account deletion: clearUser wipes both memory and durable storage.
    await store.clearUser('alice');
    const afterDelete = await store.hydrate('alice');
    assert.equal(afterDelete.outbox.length, 0);
    assert.equal(Object.keys(afterDelete.months).length, 0);
  });

  it('persists and clears the all-items cache per user', async () => {
    const storage = new MemoryStorage();
    const store = new LocalStore(storage);
    const timestamp = new Date('2026-12-01T10:00:00.000Z');
    await store.setAllItemsCache('alice', [{
      id: 'rice',
      name: 'Rice',
      category: 'food',
      budgetedAmount: 100,
      isEstimate: false,
      startMonth: '2027-01',
      endMonth: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    }]);

    const restarted = new LocalStore(storage);
    await restarted.hydrate('alice');
    assert.equal(restarted.getKnownItems('alice')[0]?.name, 'Rice');
    assert.ok(restarted.getKnownItems('alice')[0]?.createdAt instanceof Date);
    await restarted.hydrate('bob');
    assert.deepEqual(restarted.getKnownItems('bob'), []);
    await restarted.clearUser('alice');
    await restarted.hydrate('alice');
    assert.deepEqual(restarted.getKnownItems('alice'), []);
  });
});
