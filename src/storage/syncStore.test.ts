import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import {
  EMPTY_SYNC_META, applyPushResult, countPendingChanges, loadSyncMeta, markPaymentDirty, markPaymentDeleted,
  markStateDirty, rekeySyncEntries, saveSyncMeta, markOccurrenceDirty, trackOccurrences,
  loadCloudLink, saveCloudLink, clearCloudLink, markOccurrencesDirty, markPaymentsReplaced,
} from '@/storage/syncStore';

/** AsyncStorage в памяти: очередь живёт там, поэтому тестам он нужен. */
jest.mock('@react-native-async-storage/async-storage', () => {
  const storage = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: (key: string): Promise<string | null> => Promise.resolve(storage.get(key) ?? null),
      setItem: (key: string, value: string): Promise<void> => {
        storage.set(key, value);
        return Promise.resolve();
      },
      removeItem: (key: string): Promise<void> => {
        storage.delete(key);
        return Promise.resolve();
      },
    },
  };
});

// Каждый тест переписывает всю мету целиком, так что лишние ключи не утекут между тестами.
beforeEach(async () => {
  await saveSyncMeta(EMPTY_SYNC_META);
});

describe('in-flight edits', () => {
  it('keeps a second edit to the same payment queued after the first push', async () => {
    await markPaymentDirty('payment');
    const snapshot = await loadSyncMeta();
    await markPaymentDirty('payment');
    await markPaymentDirty('other');
    const result = await applyPushResult(snapshot, '2026-12-09T12:00:00.000Z');
    expect(result.dirty.payment).toBeDefined();
    expect(result.dirty.payment).not.toEqual(snapshot.dirty.payment);
    expect(result.dirty.other).toBeDefined();
    expect((await applyPushResult(result, '2026-12-09T12:00:01.000Z')).dirty).toEqual({});
  });

  it('preserves later state edits and repeat deletions even in the same millisecond', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1796817600000);
    try {
      await markStateDirty();
      await markPaymentDeleted('payment');
      const snapshot = await loadSyncMeta();
      await markStateDirty();
      await markPaymentDeleted('payment');
      const result = await applyPushResult(snapshot, '2026-12-09T12:00:00.000Z');
      expect(result.stateDirty).toBe(true);
      expect(result.tombstones.payment).not.toBe(snapshot.tombstones.payment);
    } finally {
      now.mockRestore();
    }
  });

  it('loads boolean legacy marks and preserves tokens when re-keying', async () => {
    await saveSyncMeta({ ...EMPTY_SYNC_META, dirty: { legacy: true } });
    await markPaymentDirty('modern');
    const before = await loadSyncMeta();
    await rekeySyncEntries(new Map([['modern', 'new-id']]));
    const after = await loadSyncMeta();
    expect(after.dirty['new-id']).toBe(before.dirty.modern);
    expect(after.dirty.legacy).toBe(true);
    expect((await applyPushResult(after, '2026-12-09T12:00:00.000Z')).dirty).toEqual({});
  });
});

describe('replacement import queue', () => {
  it('atomically replaces dirty ids, keeps deletions and removes orphaned occurrence edits', async () => {
    await saveSyncMeta({ ...EMPTY_SYNC_META,
      dirty: { pending: true, kept: true }, remote: { remoteOnly: true },
      tombstones: { restored: '2026-12-01T00:00:00.000Z', deleted: '2026-12-01T00:00:00.000Z' },
      occurrenceDirty: { 'pending@2026-12-09': { paid: '2026-12-01T00:00:00.000Z' } },
    });
    await markPaymentsReplaced(['local', 'kept'], ['kept', 'restored', 'new']);
    const meta = await loadSyncMeta();
    expect(Object.keys(meta.dirty).sort()).toEqual(['kept', 'new', 'restored']);
    expect(Object.keys(meta.tombstones).sort()).toEqual(['deleted', 'local', 'pending', 'remoteOnly']);
    expect(meta.occurrenceDirty).toEqual({});
    expect(meta.remote).toEqual({ remoteOnly: true });
  });

  it('does not acknowledge import deletions or edits with an older upload snapshot', async () => {
    await markPaymentDirty('kept');
    await markPaymentDirty('removed');
    const uploaded = await loadSyncMeta();
    await markPaymentsReplaced(['kept', 'removed'], ['kept']);
    const replaced = await loadSyncMeta();
    const finished = await applyPushResult(uploaded, '2026-12-09T12:00:00.000Z');
    expect(finished.dirty).toEqual(replaced.dirty);
    expect(finished.tombstones).toEqual(replaced.tombstones);
  });
});

describe('per-occurrence revisions', () => {
  const id = 'payment@2026-12-09';

  it('acknowledges only the uploaded field revision, retaining later edits and clears', async () => {
    await markOccurrenceDirty(id, 'paid');
    const uploaded = await loadSyncMeta();
    await markOccurrenceDirty(id, 'paid');
    await markOccurrenceDirty(id, 'amount');
    await markOccurrenceDirty('other@2026-12-09', 'paid');
    const current = await loadSyncMeta();
    const acknowledged = await applyPushResult(uploaded, '2026-12-09T12:00:00.000Z');
    expect(acknowledged.occurrenceDirty).toEqual(current.occurrenceDirty);
    expect(acknowledged.stateDirty).toBe(true);
    const done = await applyPushResult(current, '2026-12-09T12:00:01.000Z');
    expect(done.occurrenceDirty).toEqual({});
    expect(done.occurrenceVersions).toEqual(current.occurrenceVersions);
  });

  it('does not dirty occurrence state for an empty adoption', async () => {
    await markOccurrencesDirty([], []);
    expect(await loadSyncMeta()).toEqual(EMPTY_SYNC_META);
  });

  it('advances edits beyond an observed remote clock, even with a slow local clock', async () => {
    const future = '2099-12-09T12:00:00.000Z';
    await trackOccurrences({ [id]: { amount: future } }, {});
    await markOccurrenceDirty(id, 'amount');
    const meta = await loadSyncMeta();
    expect(Date.parse(meta.occurrenceDirty[id]!.amount!)).toBeGreaterThan(Date.parse(future));
    expect(meta.occurrenceDirty[id]!.paid).toBeUndefined();
  });

  it('rekeys occurrence tokens and clocks with their payment, without losing a newer collision', async () => {
    await saveSyncMeta({ ...EMPTY_SYNC_META,
      occurrenceDirty: { [id]: { paid: '2026-12-09T01:00:00.000Z' }, 'new@2026-12-09': { paid: '2026-12-10T01:00:00.000Z' } },
      occurrenceVersions: { [id]: { amount: '2026-12-09T01:00:00.000Z' } },
    });
    await rekeySyncEntries(new Map([['payment', 'new']]));
    const meta = await loadSyncMeta();
    expect(meta.occurrenceDirty).toEqual({ 'new@2026-12-09': { paid: '2026-12-10T01:00:00.000Z' } });
    expect(meta.occurrenceVersions).toEqual({ 'new@2026-12-09': { amount: '2026-12-09T01:00:00.000Z' } });
  });
});

describe('account-scoped workspace selection', () => {
  it('keeps each account’s last selection and never returns another account’s legacy link', async () => {
    const first = { userId: 'first', workspaceId: 'shared', inviteCode: 'ONE', role: 'member', name: null };
    const second = { ...first, userId: 'second', workspaceId: 'personal' };
    await saveCloudLink(first);
    await saveCloudLink(second);
    expect(await loadCloudLink('first')).toEqual(first);
    expect(await loadCloudLink('second')).toEqual(second);
    expect(await loadCloudLink('third')).toBeNull();
    await clearCloudLink('first');
    expect(await loadCloudLink('first')).toBeNull();
    expect(await loadCloudLink('second')).toEqual(second);
  });
});

describe('rekeySyncEntries', () => {
  it('moves dirty, tombstone and remote keys to the new id', async () => {
    await saveSyncMeta({
      ...EMPTY_SYNC_META,
      dirty: { pay_rent: true, keep: true },
      tombstones: { pay_utilities: '2026-01-01T00:00:00.000Z' },
      remote: { pay_rent: true },
    });

    const remap = new Map([['pay_rent', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']]);
    await rekeySyncEntries(remap);

    const meta = await loadSyncMeta();
    expect(Object.keys(meta.dirty).sort()).toEqual([
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'keep',
    ]);
    expect(meta.tombstones).toEqual({ pay_utilities: '2026-01-01T00:00:00.000Z' });
    expect(Object.keys(meta.remote)).toEqual(['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']);
  });

  it('keeps the newest deletion when a tombstone follows a re-keyed id', async () => {
    await saveSyncMeta({
      ...EMPTY_SYNC_META,
      tombstones: { pay_rent: '2026-01-01T00:00:00.000Z' },
    });

    await rekeySyncEntries(new Map([['pay_rent', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']]));

    const meta = await loadSyncMeta();
    expect(meta.tombstones).toEqual({
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa': '2026-01-01T00:00:00.000Z',
    });
  });

  it('is a no-op for an empty map', async () => {
    await saveSyncMeta({ ...EMPTY_SYNC_META, dirty: { pay_rent: true } });
    await rekeySyncEntries(new Map());
    expect((await loadSyncMeta()).dirty).toEqual({ pay_rent: true });
  });
});

describe('pending change counter', () => {
  it('counts dirty payments, tombstones, occurrence edits and the legacy state flag', async () => {
    await saveSyncMeta({
      ...EMPTY_SYNC_META,
      dirty: { first: true, second: true },
      tombstones: { deleted: '2026-12-01T00:00:00.000Z' },
      occurrenceDirty: { 'first@2026-12-09': { paid: '2026-12-01T00:00:00.000Z' } },
      stateDirty: true,
    });
    expect(countPendingChanges(await loadSyncMeta())).toBe(5);
    expect(countPendingChanges(EMPTY_SYNC_META)).toBe(0);
  });
});
