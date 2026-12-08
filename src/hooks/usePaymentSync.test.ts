import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'test-renderer';

import { usePaymentSync, type PaymentSync, type PaymentSyncOptions } from '@/hooks/usePaymentSync';
import { PaymentsProvider, usePeriodPayments, type PeriodState } from '@/hooks/usePeriodPayments';
import { ensureWorkspace, fetchWorkspaceSnapshot, joinWorkspaceByCode, pushOccurrences, pushPayments, type WorkspaceInfo, type WorkspaceSnapshot } from '@/lib/cloudApi';
import { saveDemoFlag, saveOccurrenceAmounts, savePaidRegistry, savePayments, savePeriod } from '@/storage/localStore';
import { clearCloudLink, EMPTY_SYNC_META, loadCloudLink, loadSyncMeta, markOccurrenceDirty, markPaymentDirty, saveCloudLink, saveSyncMeta } from '@/storage/syncStore';
import type { Payment } from '@/types';

const mockSession: { user: { id: string } | null; syncEnabled: boolean } = { user: null, syncEnabled: true };
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: mockSession.user }) }));
jest.mock('@/hooks/useSettings', () => ({ useSettings: () => ({ settings: { syncEnabled: mockSession.syncEnabled } }) }));
jest.mock('@/lib/supabase', () => ({ isSupabaseConfigured: true }));
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true, default: { addEventListener: () => () => {} },
}));
jest.mock('@/lib/cloudApi', () => ({
  ensureWorkspace: jest.fn(async () => ({ workspaceId: 'workspace', role: 'owner', inviteCode: 'TEST', name: null })),
  fetchWorkspaceSnapshot: jest.fn(),
  joinWorkspaceByCode: jest.fn(),
  pushPayments: jest.fn(async () => undefined),
  softDeletePayments: jest.fn(async () => undefined),
  pushOccurrences: jest.fn(async () => undefined),
  subscribeToWorkspace: () => () => {},
}));
jest.mock('@react-native-async-storage/async-storage', () => {
  const storage = new Map<string, string>();
  return { __esModule: true, default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (key: string, value: string) => { storage.set(key, value); },
    removeItem: async (key: string) => { storage.delete(key); },
  } };
});

const workspaceId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const sharedId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const workspace = (id = workspaceId): WorkspaceInfo => ({ workspaceId: id, role: 'member', inviteCode: 'TEST', name: null });
const payment: Payment = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', workspaceId, userId: 'user',
  kind: 'income', title: 'Salary', amount: 1000, variance: null, isApproximate: false,
  scheduleType: 'once', intervalValue: 1, intervalUnit: 'month', dayOfMonth: null,
  startDate: '2026-12-09', endDate: null, isActive: true, remindOnDate: false,
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const remote: WorkspaceSnapshot = { payments: [payment], paid: {}, amounts: {}, occurrenceIds: [] };
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
const latest: { sync?: PaymentSync; period?: PeriodState } = {};
function Harness(props: PaymentSyncOptions) {
  const sync = usePaymentSync(props);
  useEffect(() => { latest.sync = sync; }, [sync]);
  return null;
}
function ProviderHarness() {
  const period = usePeriodPayments();
  useEffect(() => { latest.period = period; latest.sync = period.sync; }, [period]);
  return null;
}
let root: Root;
let options: PaymentSyncOptions;
beforeEach(async () => {
  jest.clearAllMocks();
  jest.mocked(ensureWorkspace).mockImplementation(async (_user, preferred) => workspace(preferred));
  jest.mocked(fetchWorkspaceSnapshot).mockReset().mockResolvedValue(remote);
  jest.mocked(pushPayments).mockReset().mockResolvedValue(undefined);
  jest.mocked(pushOccurrences).mockReset().mockResolvedValue(undefined);
  jest.mocked(joinWorkspaceByCode).mockReset();
  mockSession.user = null;
  mockSession.syncEnabled = true;
  latest.sync = undefined;
  latest.period = undefined;
  await clearCloudLink('user');
  await saveSyncMeta(EMPTY_SYNC_META);
  await savePayments([]);
  await savePaidRegistry({});
  await saveOccurrenceAmounts({});
  await saveDemoFlag(false);
  await savePeriod({ start: '2026-12-09', end: '2026-12-22' });
  options = {
    userId: 'user', syncEnabled: true, isHydrated: true, isDemoData: false,
    data: { payments: [payment], paid: {}, amounts: {} },
    applyRemote: jest.fn(), bindWorkspace: jest.fn(() => null),
  };
  root = createRoot();
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  jest.restoreAllMocks();
});
const render = async () => {
  await act(async () => { root.render(createElement(Harness, options)); });
};

const renderProvider = async () => {
  await act(async () => {
    root.render(createElement(PaymentsProvider, null, createElement(ProviderHarness)));
  });
};

describe('restoring the selected workspace', () => {
  it('waits for the account-scoped cached selection after a guest mount', async () => {
    const selected = { ...workspace(sharedId), userId: 'user' };
    await saveCloudLink(selected);
    options = { ...options, userId: null, data: { payments: [], paid: {}, amounts: {} } };
    await render();
    expect(ensureWorkspace).not.toHaveBeenCalled();
    const cached = deferred<string | null>();
    const getItem = AsyncStorage.getItem;
    jest.spyOn(AsyncStorage, 'getItem').mockImplementation((key) =>
      key === 'vesper/cloud/v1/user' ? cached.promise : getItem(key));
    options = { ...options, userId: 'user' };
    await render();
    expect(ensureWorkspace).not.toHaveBeenCalled();
    await act(async () => { cached.resolve(JSON.stringify(selected)); });
    expect(ensureWorkspace).toHaveBeenCalledWith('user', sharedId);
    expect(fetchWorkspaceSnapshot).toHaveBeenCalledWith(sharedId);
    expect(latest.sync?.workspaceId).toBe(sharedId);
  });

  it('restores the saved workspace again after signing out and back in', async () => {
    await saveCloudLink({ ...workspace(), userId: 'user' });
    await render();
    options = { ...options, userId: null };
    await render();
    expect(latest.sync?.workspaceId).toBeNull();
    options = { ...options, userId: 'user' };
    await render();
    expect(jest.mocked(ensureWorkspace).mock.calls).toEqual([
      ['user', workspaceId], ['user', workspaceId],
    ]);
    expect(latest.sync?.workspaceId).toBe(workspaceId);
  });

  it('restores a selection for explicit demo migration without uploading demo records', async () => {
    await saveCloudLink({ ...workspace(sharedId), userId: 'user' });
    options = { ...options, isDemoData: true,
      data: { payments: [{ ...payment, workspaceId: 'ws_demo' }], paid: {}, amounts: {} } };
    await render();
    expect(latest.sync?.workspaceId).toBe(sharedId);
    expect(options.bindWorkspace).not.toHaveBeenCalled();
    expect(fetchWorkspaceSnapshot).not.toHaveBeenCalled();
    expect(pushPayments).not.toHaveBeenCalled();
  });

  it('infers the single cloud-bound cache workspace when no link is saved', async () => {
    await render();
    expect(ensureWorkspace).toHaveBeenCalledWith('user', workspaceId);
    expect(options.bindWorkspace).toHaveBeenCalledWith(workspaceId, 'user');
  });

  it('keeps the selection and data untouched when membership is unavailable', async () => {
    await saveCloudLink({ ...workspace(sharedId), userId: 'user' });
    jest.mocked(ensureWorkspace).mockRejectedValueOnce(new Error('No longer accessible'));
    await render();
    expect(latest.sync?.status).toBe('error');
    expect(ensureWorkspace).toHaveBeenCalledTimes(1);
    expect(await loadCloudLink('user')).toMatchObject({ workspaceId: sharedId });
    expect(options.bindWorkspace).not.toHaveBeenCalled();
    expect(options.applyRemote).not.toHaveBeenCalled();
    expect(pushPayments).not.toHaveBeenCalled();
  });

  it('does not rebind a foreign cache to the account’s selected workspace', async () => {
    await saveCloudLink({ ...workspace(sharedId), userId: 'user' });
    await render();
    expect(latest.sync?.error).toContain('another workspace');
    expect(options.bindWorkspace).not.toHaveBeenCalled();
    expect(fetchWorkspaceSnapshot).not.toHaveBeenCalled();
    expect(pushPayments).not.toHaveBeenCalled();
  });

  it('rejects an unexpected bootstrap result instead of replacing the saved selection', async () => {
    await saveCloudLink({ ...workspace(sharedId), userId: 'user' });
    jest.mocked(ensureWorkspace).mockResolvedValueOnce(workspace());
    await render();
    expect(latest.sync?.status).toBe('error');
    expect(await loadCloudLink('user')).toMatchObject({ workspaceId: sharedId });
    expect(options.bindWorkspace).not.toHaveBeenCalled();
  });

  it('ignores a delayed explicit join response after sign-out', async () => {
    options = { ...options, isHydrated: false };
    await render();
    const joined = deferred<WorkspaceInfo>();
    jest.mocked(joinWorkspaceByCode).mockReturnValueOnce(joined.promise);
    let outcome!: Promise<unknown>;
    await act(async () => { outcome = latest.sync!.joinWorkspace('TEST').catch((error: unknown) => error); });
    options = { ...options, userId: null };
    await render();
    await act(async () => { joined.resolve(workspace(sharedId)); await outcome; });
    expect(await outcome).toBeInstanceOf(Error);
    expect(options.bindWorkspace).not.toHaveBeenCalled();
    expect(await loadCloudLink('user')).toBeNull();
  });
});

describe('occurrence upload revisions', () => {
  const id = `${payment.id}@2026-12-09`;
  const other = `${payment.id}@2026-12-10`;
  const paid = { isPaid: true, paidAt: '2026-12-01T09:00:00.000Z' };

  it('uploads only the edited field and pulls server winners after the write', async () => {
    await markOccurrenceDirty(id, 'paid');
    const changes = (await loadSyncMeta()).occurrenceDirty;
    options = { ...options, data: { ...options.data, paid: { [id]: paid }, amounts: { [id]: 10 } } };
    const snapshot = { ...remote, amounts: { [id]: 250, [other]: 300 }, paid: { [other]: paid },
      occurrenceVersions: { [id]: { amount: paid.paidAt }, [other]: { paid: paid.paidAt, amount: paid.paidAt } } };
    jest.mocked(fetchWorkspaceSnapshot).mockResolvedValue(snapshot);
    await render();
    expect(pushOccurrences).toHaveBeenCalledTimes(1);
    expect(pushOccurrences).toHaveBeenCalledWith(
      { [id]: paid, [other]: paid }, { [id]: 250, [other]: 300 }, expect.any(Map), workspaceId, changes,
    );
    expect(fetchWorkspaceSnapshot).toHaveBeenCalledTimes(2);
    expect((await loadSyncMeta()).occurrenceDirty).toEqual({});
  });

  it('keeps a newer clear pending when an earlier occurrence write finishes', async () => {
    await markOccurrenceDirty(id, 'paid');
    options = { ...options, data: { ...options.data, paid: { [id]: paid } } };
    const upload = deferred<void>();
    const followup = deferred<WorkspaceSnapshot>();
    jest.mocked(pushOccurrences).mockReturnValueOnce(upload.promise);
    jest.mocked(fetchWorkspaceSnapshot).mockResolvedValueOnce(remote).mockReturnValueOnce(followup.promise);
    await render();
    expect(pushOccurrences).toHaveBeenCalledTimes(1);
    await markOccurrenceDirty(id, 'paid');
    const pending = (await loadSyncMeta()).occurrenceDirty;
    options = { ...options, data: { ...options.data, paid: {} } };
    await render();
    await act(async () => { upload.resolve(); });
    expect((await loadSyncMeta()).occurrenceDirty).toEqual(pending);
    await act(async () => { followup.resolve(remote); });
    expect(jest.mocked(pushOccurrences).mock.calls[1]?.[4]).toEqual(pending);
    expect(jest.mocked(pushOccurrences).mock.calls[1]?.[0]).toEqual({});
  });

  it('retains pending edits when the occurrence RPC fails', async () => {
    await markOccurrenceDirty(id, 'amount');
    const pending = (await loadSyncMeta()).occurrenceDirty;
    options = { ...options, data: { ...options.data, amounts: { [id]: 0 } } };
    jest.mocked(pushOccurrences).mockRejectedValueOnce(new Error('Migration required'));
    await render();
    expect(latest.sync?.status).toBe('error');
    expect((await loadSyncMeta()).occurrenceDirty).toEqual(pending);
    expect(fetchWorkspaceSnapshot).toHaveBeenCalledTimes(1);
    await act(async () => { latest.sync!.syncNow(); });
    expect(pushOccurrences).toHaveBeenCalledTimes(2);
    expect((await loadSyncMeta()).occurrenceDirty).toEqual({});
  });
});

describe('real payment provider integration', () => {
  it('restores a shared cache after sign-in without changing the partner’s creator', async () => {
    const sharedPayment = { ...payment, workspaceId: sharedId, userId: 'partner' };
    await savePayments([sharedPayment]);
    await saveCloudLink({ ...workspace(sharedId), userId: 'user' });
    jest.mocked(fetchWorkspaceSnapshot).mockResolvedValue({ ...remote, payments: [sharedPayment] });
    await renderProvider();
    expect(ensureWorkspace).not.toHaveBeenCalled();
    mockSession.user = { id: 'user' };
    await renderProvider();
    expect(ensureWorkspace).toHaveBeenCalledWith('user', sharedId);
    expect(latest.period?.payments[0]).toMatchObject(sharedPayment);
    expect((await loadSyncMeta()).dirty).toEqual({});
    expect(jest.mocked(pushPayments).mock.calls.flatMap(([rows]) => rows)).toEqual([]);
  });

  it('leaves a different workspace’s stored definitions intact on sign-in', async () => {
    await savePayments([payment]);
    await saveCloudLink({ ...workspace(sharedId), userId: 'user' });
    mockSession.user = { id: 'user' };
    await renderProvider();
    expect(latest.sync?.error).toContain('another workspace');
    expect(latest.period?.payments[0]?.workspaceId).toBe(workspaceId);
    expect(pushPayments).not.toHaveBeenCalled();
  });

  it('adopts guest definitions and payment facts in the selected workspace', async () => {
    const id = `${payment.id}@2026-12-09`;
    await savePayments([{ ...payment, workspaceId: 'ws_local', userId: 'guest' }]);
    await savePaidRegistry({ [id]: { isPaid: true, paidAt: payment.updatedAt } });
    await saveOccurrenceAmounts({ [id]: 120 });
    mockSession.user = { id: 'user' };
    await renderProvider();
    expect(latest.period?.payments[0]).toMatchObject({ workspaceId, userId: 'user' });
    expect(pushOccurrences).toHaveBeenCalledWith(
      expect.objectContaining({ [id]: expect.objectContaining({ isPaid: true }) }),
      { [id]: 120 }, expect.any(Map), workspaceId,
      { [id]: { paid: expect.any(String), amount: expect.any(String) } },
    );
  });

  it('permits rebinding only after the user explicitly joins a workspace', async () => {
    await savePayments([payment]);
    mockSession.user = { id: 'user' };
    await renderProvider();
    jest.mocked(joinWorkspaceByCode).mockResolvedValueOnce(workspace(sharedId));
    jest.mocked(fetchWorkspaceSnapshot).mockResolvedValue({ ...remote, payments: [] });
    await act(async () => { await latest.sync!.joinWorkspace('TEST'); });
    expect(latest.period?.payments[0]?.workspaceId).toBe(sharedId);
    expect(await loadCloudLink('user')).toMatchObject({ workspaceId: sharedId });
    expect(jest.mocked(pushPayments).mock.calls.flatMap(([rows]) => rows)).toContainEqual(
      expect.objectContaining({ id: payment.id, workspace_id: sharedId }),
    );
  });

  it('marks paid/amount edits and clears separately, without dirtying facts for period changes', async () => {
    const id = `${payment.id}@2026-12-09`;
    await savePayments([{ ...payment, kind: 'expense' }]);
    await renderProvider();
    await act(async () => { latest.period!.setPeriod('2026-12-01', '2026-12-31'); });
    expect((await loadSyncMeta()).stateDirty).toBe(false);
    await act(async () => { latest.period!.togglePaid(id); });
    const first = await loadSyncMeta();
    expect(first.occurrenceDirty[id]).toEqual({ paid: expect.any(String) });
    await act(async () => { latest.period!.setOccurrenceAmount(id, 0); });
    expect((await loadSyncMeta()).occurrenceDirty[id]).toEqual({ paid: first.occurrenceDirty[id]!.paid, amount: expect.any(String) });
    expect(latest.period!.rows[0]!.occurrence).toMatchObject({ isPaid: true, actualAmount: 0 });
    await act(async () => { latest.period!.setPaidOverride(id, null); latest.period!.setOccurrenceAmount(id, null); });
    const cleared = await loadSyncMeta();
    expect(cleared.occurrenceDirty[id]!.paid).not.toBe(first.occurrenceDirty[id]!.paid);
    expect(latest.period!.rows[0]!.occurrence).toMatchObject({ isPaid: false, actualAmount: null });
  });
});

describe('sync while editing or switching accounts', () => {
  it('merges the latest edit made while the pull is pending', async () => {
    const pull = deferred<WorkspaceSnapshot>();
    jest.mocked(fetchWorkspaceSnapshot).mockReturnValue(pull.promise);
    await render();
    expect(fetchWorkspaceSnapshot).toHaveBeenCalledTimes(1);
    const edited = { ...payment, isActive: false, remindOnDate: true };
    await markPaymentDirty(payment.id);
    options = { ...options, data: { ...options.data, payments: [edited] } };
    await render();
    await act(async () => { pull.resolve(remote); });
    expect(options.applyRemote).toHaveBeenCalledWith(expect.objectContaining({
      payments: [expect.objectContaining({ isActive: false, remindOnDate: true })],
    }));
    expect(pushPayments).toHaveBeenCalledWith([
      expect.objectContaining({ is_active: false, remind_on_date: true }),
    ]);
  });

  it('keeps a repeat edit dirty while an earlier upload finishes', async () => {
    jest.mocked(fetchWorkspaceSnapshot).mockResolvedValue(remote);
    const push = deferred<void>();
    jest.mocked(pushPayments).mockReturnValueOnce(push.promise);
    await markPaymentDirty(payment.id);
    await render();
    expect(pushPayments).toHaveBeenCalledTimes(1);
    await markPaymentDirty(payment.id);
    options = { ...options, data: { ...options.data, payments: [{ ...payment, isActive: false }] } };
    await render();
    await act(async () => { push.resolve(); });
    expect((await loadSyncMeta()).dirty[payment.id]).toBeDefined();
  });

  it.each(['sign-out', 'disabled'] as const)('ignores a pull after %s', async (action) => {
    const pull = deferred<WorkspaceSnapshot>();
    jest.mocked(fetchWorkspaceSnapshot).mockReturnValue(pull.promise);
    await render();
    options = { ...options, ...(action === 'sign-out' ? { userId: null } : { syncEnabled: false }) };
    await render();
    await act(async () => { pull.resolve(remote); });
    expect(options.applyRemote).not.toHaveBeenCalled();
    expect(pushPayments).not.toHaveBeenCalled();
  });
});
