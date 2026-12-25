import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'test-renderer';

import { CategoriesProvider, useCategories, type CategoriesState } from '@/hooks/useCategories';
import { usePaymentSync, type PaymentSync, type PaymentSyncOptions } from '@/hooks/usePaymentSync';
import { PaymentsProvider, usePeriodPayments, type PeriodState } from '@/hooks/usePeriodPayments';
import { ensureWorkspace, fetchWorkspaceSnapshot, joinWorkspaceByCode, pushOccurrences, pushPayments, softDeletePayments, type WorkspaceInfo, type WorkspaceSnapshot } from '@/lib/cloudApi';
import { loadCategories, saveCategories } from '@/storage/categoriesStore';
import { loadDemoFlag, loadPaidRegistry, loadPayments, saveDemoFlag, saveOccurrenceAmounts, savePaidRegistry, savePayments, savePeriod } from '@/storage/localStore';
import { clearCloudLink, EMPTY_SYNC_META, loadCloudLink, loadSyncMeta, markOccurrenceDirty, markPaymentDirty, saveCloudLink, saveSyncMeta } from '@/storage/syncStore';
import type { Payment } from '@/types';
import { buildDateMarks } from '@/utils/calendar';
import { CATEGORY_PRESETS } from '@/utils/categories';
import { schedulePayments, shiftISODate, todayISO } from '@/utils/dateEngine';
import { toFormValues } from '@/utils/paymentValues';
import { cancelReminders, rescheduleReminders } from '@/utils/reminders';

type NetworkState = { isConnected: boolean | null; isInternetReachable: boolean | null };
const mockNetwork: { state: NetworkState; listener: ((state: NetworkState) => void) | null } = {
  state: { isConnected: true, isInternetReachable: true }, listener: null,
};
const setNetwork = async (state: NetworkState) => {
  mockNetwork.state = state;
  await act(async () => { mockNetwork.listener?.(state); });
};
const mockSession: { user: { id: string } | null; syncEnabled: boolean } = { user: null, syncEnabled: true };
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: mockSession.user }) }));
const mockSettings = { isLoaded: true, remindersEnabled: true, reminderTime: '09:00' };
const mockAuthSignOut = jest.fn(async (_options?: unknown) => ({ error: null }));
jest.mock('@/hooks/useSettings', () => ({ useSettings: () => ({
  isLoaded: mockSettings.isLoaded,
  settings: { ...mockSettings, syncEnabled: mockSession.syncEnabled },
}) }));
jest.mock('@/utils/reminders', () => {
  const actual = jest.requireActual<typeof import('@/utils/reminders')>('@/utils/reminders');
  return { ...actual, rescheduleReminders: jest.fn(actual.rescheduleReminders) };
});
jest.mock('expo-notifications', () => ({
  SchedulableTriggerInputTypes: { DATE: 'date' },
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  scheduleNotificationAsync: jest.fn(async () => 'notification-id'),
}));
jest.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: { auth: { signOut: (options?: unknown) => mockAuthSignOut(options) } },
}));
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true, default: { addEventListener: (listener: (state: NetworkState) => void) => {
    mockNetwork.listener = listener;
    listener(mockNetwork.state);
    return () => { mockNetwork.listener = null; };
  } },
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
    multiRemove: async (keys: readonly string[]) => { for (const key of keys) storage.delete(key); },
  } };
});

const workspaceId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const sharedId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const workspace = (id = workspaceId): WorkspaceInfo => ({ workspaceId: id, role: 'member', inviteCode: 'TEST', name: null });
const payment: Payment = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', workspaceId, userId: 'user',
  kind: 'income', title: 'Salary', amount: 1000, currency: 'USD', variance: null, isApproximate: false,
  scheduleType: 'once', intervalValue: 1, intervalUnit: 'month', dayOfMonth: null,
  startDate: '2026-12-09', endDate: null, isActive: true, remindOnDate: false,
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const remote: WorkspaceSnapshot = { payments: [payment], paid: {}, amounts: {}, occurrenceIds: [] };
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}
const latest: { sync?: PaymentSync; period?: PeriodState; categories?: CategoriesState } = {};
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
function CategoryHarness() {
  const categories = useCategories();
  useEffect(() => { latest.categories = categories; }, [categories]);
  return createElement(ProviderHarness);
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
  mockNetwork.state = { isConnected: true, isInternetReachable: true };
  mockNetwork.listener = null;
  mockSession.user = null;
  mockSession.syncEnabled = true;
  mockSettings.isLoaded = true;
  mockSettings.remindersEnabled = true;
  mockSettings.reminderTime = '09:00';
  latest.sync = undefined;
  latest.period = undefined;
  latest.categories = undefined;
  await Promise.all([null, 'ws_user', workspaceId, sharedId].map((id) => saveCategories(id, [])));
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
  await cancelReminders();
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

const renderCategoryProvider = async () => {
  await act(async () => {
    root.render(createElement(PaymentsProvider, null,
      createElement(CategoriesProvider, null, createElement(CategoryHarness))));
  });
};

describe('network recovery', () => {
  it.each(['payment', 'deletion', 'occurrence', 'legacy-state'] as const)('automatically pulls and pushes queued %s changes on reconnect', async (kind) => {
    const id = `${payment.id}@2026-12-09`;
    mockNetwork.state = { isConnected: false, isInternetReachable: false };
    await saveSyncMeta({ ...EMPTY_SYNC_META,
      dirty: kind === 'payment' ? { [payment.id]: true } : {},
      tombstones: kind === 'deletion' ? { [payment.id]: payment.updatedAt } : {},
      occurrenceDirty: kind === 'occurrence' ? { [id]: { paid: payment.updatedAt } } : {},
      stateDirty: kind === 'legacy-state',
    });
    await render();
    expect(latest.sync!.status).toBe('offline');
    expect(fetchWorkspaceSnapshot).not.toHaveBeenCalled();
    await setNetwork({ isConnected: true, isInternetReachable: false });
    expect(fetchWorkspaceSnapshot).not.toHaveBeenCalled();
    await setNetwork({ isConnected: true, isInternetReachable: true });
    expect(fetchWorkspaceSnapshot).toHaveBeenCalledWith(workspaceId);
    expect(latest.sync!.status).toBe('synced');
    if (kind === 'payment') expect(pushPayments).toHaveBeenCalledWith([expect.objectContaining({ id: payment.id })]);
    if (kind === 'deletion') expect(softDeletePayments).toHaveBeenCalledWith([payment.id], workspaceId);
    if (kind === 'occurrence') expect(pushOccurrences).toHaveBeenCalled();
    expect(await loadSyncMeta()).toMatchObject({ dirty: {}, tombstones: {}, occurrenceDirty: {}, stateDirty: false });
    const calls = jest.mocked(fetchWorkspaceSnapshot).mock.calls.length;
    await setNetwork({ isConnected: true, isInternetReachable: true });
    expect(fetchWorkspaceSnapshot).toHaveBeenCalledTimes(calls);
  });

  it.each(['guest', 'disabled', 'demo', 'clean'] as const)('does not upload on reconnect for %s sessions', async (mode) => {
    mockNetwork.state = { isConnected: false, isInternetReachable: false };
    if (mode !== 'clean') await markPaymentDirty(payment.id);
    options = { ...options, userId: mode === 'guest' ? null : 'user',
      syncEnabled: mode !== 'disabled', isDemoData: mode === 'demo' };
    await render();
    await setNetwork({ isConnected: true, isInternetReachable: true });
    expect(fetchWorkspaceSnapshot).not.toHaveBeenCalled();
    expect(pushPayments).not.toHaveBeenCalled();
  });

  it('retries recovery when the previous in-flight request fails after reconnect', async () => {
    await markPaymentDirty(payment.id);
    const pull = deferred<WorkspaceSnapshot>();
    jest.mocked(fetchWorkspaceSnapshot).mockReturnValueOnce(pull.promise);
    await render();
    await setNetwork({ isConnected: false, isInternetReachable: false });
    await setNetwork({ isConnected: true, isInternetReachable: true });
    await act(async () => { pull.reject(new Error('Connection lost')); });
    expect(fetchWorkspaceSnapshot).toHaveBeenCalledTimes(2);
    expect(pushPayments).toHaveBeenCalledWith([expect.objectContaining({ id: payment.id })]);
    expect(latest.sync!.status).toBe('synced');
  });
});

describe('replacement imports', () => {
  it.each([false, true])('keeps omitted cloud rows deleted after syncing and reloading (empty import: %s)', async (empty) => {
    const cloudOnly = { ...payment, id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' };
    await savePayments([payment]);
    await saveSyncMeta({ ...EMPTY_SYNC_META, remote: { [payment.id]: true, [cloudOnly.id]: true } });
    await renderProvider();
    const imported = empty ? [] : [{ ...payment, title: 'Imported' }];
    await act(async () => {
      await latest.period!.applyBundle({ version: 1, payments: imported, paid: {}, amounts: {}, period: null });
    });
    const removed = empty ? [payment.id, cloudOnly.id] : [cloudOnly.id];
    expect(Object.keys((await loadSyncMeta()).tombstones).sort()).toEqual(removed.sort());
    jest.mocked(fetchWorkspaceSnapshot).mockResolvedValue({ ...remote, payments: [payment, cloudOnly] });
    jest.mocked(softDeletePayments).mockImplementationOnce(async () => {
      jest.mocked(fetchWorkspaceSnapshot).mockResolvedValue({ ...remote, payments: imported });
    });
    mockSession.user = { id: 'user' };
    await renderProvider();
    expect(latest.period!.payments).toMatchObject(imported);
    expect(softDeletePayments).toHaveBeenCalledWith(expect.arrayContaining(removed), workspaceId);
    await act(async () => { await latest.period!.reloadFromStorage(); latest.sync!.syncNow(); });
    expect(latest.period!.payments).toMatchObject(imported);
    expect((await loadSyncMeta()).tombstones).toEqual({});
  });

  it('protects an import while an older cloud pull is in flight', async () => {
    await savePayments([payment]);
    mockSession.user = { id: 'user' };
    const pull = deferred<WorkspaceSnapshot>();
    jest.mocked(fetchWorkspaceSnapshot).mockReturnValueOnce(pull.promise);
    await renderProvider();
    await act(async () => {
      await latest.period!.applyBundle({ version: 1, payments: [], paid: {}, amounts: {}, period: null });
    });
    await act(async () => { pull.resolve(remote); });
    expect(latest.period!.payments).toEqual([]);
    expect(softDeletePayments).toHaveBeenCalledWith([payment.id], workspaceId);
  });

  it('restores imported rows with pending tombstones and clears the persisted demo flag', async () => {
    await saveDemoFlag(true);
    await saveSyncMeta({ ...EMPTY_SYNC_META, tombstones: { [payment.id]: payment.updatedAt } });
    await renderProvider();
    await act(async () => {
      await latest.period!.applyBundle({ version: 1, payments: [payment], paid: {}, amounts: {}, period: null });
    });
    expect(await loadDemoFlag()).toBe(false);
    expect(await loadSyncMeta()).toMatchObject({ tombstones: {}, dirty: { [payment.id]: expect.any(String) } });
    await act(async () => { await latest.period!.reloadFromStorage(); });
    expect(latest.period!.isDemoData).toBe(false);
    expect(latest.period!.payments).toMatchObject([payment]);
  });
});

describe('category reconciliation', () => {
  it('seeds only missing or corrupt storage and preserves saved empty arrays', async () => {
    const key = 'vesper/categories/v1/local';
    await AsyncStorage.removeItem(key);
    expect(await loadCategories(null)).toEqual(CATEGORY_PRESETS);
    await AsyncStorage.setItem(key, 'not JSON');
    expect(await loadCategories(null)).toEqual(CATEGORY_PRESETS);
    await AsyncStorage.setItem(key, '{}');
    expect(await loadCategories(null)).toEqual(CATEGORY_PRESETS);
    await saveCategories(null, []);
    expect(await loadCategories(null)).toEqual([]);
    await AsyncStorage.setItem(key, '[" ", null]');
    expect(await loadCategories(null)).toEqual([]);
  });

  it('reconciles the latest imported labels after a delayed category hydration', async () => {
    const stored = deferred<string | null>();
    const getItem = AsyncStorage.getItem;
    jest.spyOn(AsyncStorage, 'getItem').mockImplementation((key) =>
      key === 'vesper/categories/v1/local' ? stored.promise : getItem(key));
    await renderCategoryProvider();
    await act(async () => {
      await latest.period!.applyBundle({ version: 1, payments: [{ ...payment, category: 'Latest' }], paid: {}, amounts: {}, period: null });
    });
    expect(latest.categories!.isHydrated).toBe(false);
    await act(async () => { stored.resolve('["Saved"]'); });
    expect(latest.categories!.categories).toEqual(['Saved', 'Latest']);
  });
  it('adds imported categories and cloud categories while preserving standalone tabs', async () => {
    await saveCategories(null, ['Standalone']);
    await renderCategoryProvider();
    const imported = { ...payment, category: 'Imported' };
    await act(async () => {
      await latest.period!.applyBundle({ version: 1, payments: [imported], paid: {}, amounts: {}, period: null });
    });
    expect(latest.categories!.categories).toEqual(['Standalone', 'Imported']);
    expect(await loadCategories(null)).toEqual(['Standalone', 'Imported']);
    await saveCategories(workspaceId, ['Cloud standalone']);
    const partner = { ...payment, id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', category: 'Partner' };
    jest.mocked(fetchWorkspaceSnapshot).mockResolvedValue({ ...remote, payments: [imported, partner] });
    mockSession.user = { id: 'user' };
    await renderCategoryProvider();
    expect(latest.categories!.categories).toEqual(['Cloud standalone', 'Imported', 'Partner']);
    expect(await loadCategories(workspaceId)).toEqual(['Cloud standalone', 'Imported', 'Partner']);
  });

  it('keeps an explicitly emptied list empty across removal, reload, and provider remount', async () => {
    await saveCategories(null, ['Only']);
    await savePayments([{ ...payment, category: 'Only' }]);
    await renderCategoryProvider();
    await act(async () => { latest.categories!.removeCategory('Only'); });
    expect(latest.period!.payments[0]!.category).toBeUndefined();
    expect(latest.categories!.categories).toEqual([]);
    expect(await loadCategories(null)).toEqual([]);
    await act(async () => { root.unmount(); });
    root = createRoot();
    await renderCategoryProvider();
    expect(latest.categories!.categories).toEqual([]);
  });

  it('renames categories together with payment records without resurrecting the old name', async () => {
    await savePayments([{ ...payment, category: 'Old' }]);
    await renderCategoryProvider();
    await act(async () => { latest.categories!.renameCategory('Old', 'New'); });
    expect(latest.categories!.categories).toEqual(['New']);
    expect(latest.period!.payments[0]!.category).toBe('New');
    expect(await loadCategories(null)).toEqual(['New']);
  });
});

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
    expect(latest.sync?.syncConflict).toEqual({
      type: 'workspace-mismatch',
      dirtyCount: 0,
      hasUnsyncedChanges: false,
      lastSyncedAt: null,
    });
    expect(latest.sync?.error).toBeNull();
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
  it('keeps income editable with its currency, outside the expense feed and totals', async () => {
    const today = todayISO();
    const income = { ...payment, startDate: today };
    const expense: Payment = {
      ...income, id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', kind: 'expense', currency: 'EUR', amount: 200,
    };
    await savePeriod({ start: today, end: shiftISODate(today, 13) });
    await savePayments([income, expense]);
    await saveOccurrenceAmounts({ [`${income.id}@${today}`]: 1200 });
    await renderProvider();
    expect(latest.period!.rows.map((row) => row.payment.id)).toEqual([expense.id]);
    expect(latest.period!.visibleRows.map((row) => row.payment.id)).toEqual([expense.id]);
    expect(latest.period!.summary.byCurrency).toMatchObject([{ currency: 'EUR', remainingTotal: 200 }]);
    const dayRows = schedulePayments(latest.period!.payments, { start: today, end: today }).map(
      latest.period!.withOverrides,
    );
    expect(buildDateMarks(dayRows, today).get(today)).toMatchObject({ total: 1, income: 1 });
    expect(latest.period!.nextIncome).toMatchObject({ payment: income, currency: 'USD', amount: 1200 });

    await act(async () => {
      latest.period!.savePayment({ ...toFormValues(income), currency: 'KZT' }, { id: income.id });
    });
    expect(latest.period!.nextIncome).toMatchObject({ currency: 'KZT', amount: 1200 });
    expect(latest.period!.payments.find((entry) => entry.id === income.id)?.currency).toBe('KZT');
    let deleted: ReturnType<PeriodState['deletePayment']> = null;
    await act(async () => { deleted = latest.period!.deletePayment(income.id); });
    expect(latest.period!.nextIncome).toBeNull();
    await act(async () => { latest.period!.restorePayment(deleted!); });
    expect(latest.period!.nextIncome).toMatchObject({ currency: 'KZT', amount: 1200 });
    expect(latest.period!.rows).toHaveLength(1);
  });

  it('excludes income with an unconfirmed date window from period income totals', async () => {
    const today = todayISO();
    const windowed: Payment = {
      ...payment,
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      startDate: today,
      windowStartDate: shiftISODate(today, -3),
    };
    const confirmed: Payment = {
      ...payment,
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      startDate: today,
      amount: 500,
    };
    await savePeriod({ start: today, end: shiftISODate(today, 13) });
    await savePayments([windowed, confirmed]);
    await renderProvider();

    expect(latest.period!.periodIncome.totals).toEqual({ USD: 500 });
  });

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
    expect(latest.sync?.syncConflict).toMatchObject({ type: 'workspace-mismatch', hasUnsyncedChanges: false });
    expect(latest.sync?.error).toBeNull();
    expect(latest.period?.payments[0]?.workspaceId).toBe(workspaceId);
    expect(pushPayments).not.toHaveBeenCalled();
    expect(fetchWorkspaceSnapshot).not.toHaveBeenCalled();
  });

  it('adopts guest definitions and payment facts in the selected workspace', async () => {
    const id = `${payment.id}@2026-12-09`;
    // Сначала облако пустое, затем возвращается загруженная строка.
    jest.mocked(fetchWorkspaceSnapshot)
      .mockResolvedValueOnce({ ...remote, payments: [] })
      .mockResolvedValue(remote);
    await savePayments([{ ...payment, workspaceId: 'ws_local', userId: 'guest' }]);
    await savePaidRegistry({ [id]: { isPaid: true, paidAt: payment.updatedAt } });
    await saveOccurrenceAmounts({ [id]: 120 });
    mockSession.user = { id: 'user' };
    await renderProvider();
    expect(latest.sync?.syncConflict).toBeNull();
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

describe('provider-owned local reminders', () => {
  it.each(['guest', 'sync-disabled'] as const)('updates paid, unpaid and undo reminders immediately in %s mode before persistence', async (mode) => {
    mockSession.user = mode === 'guest' ? null : { id: 'user' };
    mockSession.syncEnabled = mode === 'guest';
    const due = shiftISODate(todayISO(), 10);
    const id = `${payment.id}@${due}`;
    const other = `${payment.id}@${shiftISODate(due, 1)}`;
    const paid = { isPaid: true, paidAt: payment.updatedAt };
    const stored = { [other]: paid };
    await savePayments([{ ...payment, startDate: due, remindOnDate: true }]);
    await savePeriod({ start: todayISO(), end: shiftISODate(todayISO(), 2) });
    await savePaidRegistry(stored);
    await renderProvider();
    expect(latest.period!.rows).toEqual([]);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);

    const persistence = deferred<void>();
    const setItem = AsyncStorage.setItem;
    jest.spyOn(AsyncStorage, 'setItem').mockImplementation((key, value) =>
      key === 'vesper/paid-occurrences/v1'
        ? persistence.promise.then(() => setItem(key, value))
        : setItem(key, value));
    try {
      jest.mocked(rescheduleReminders).mockClear();
      jest.mocked(Notifications.cancelAllScheduledNotificationsAsync).mockClear();
      await act(async () => { latest.period!.togglePaid(id); });
      expect(rescheduleReminders).toHaveBeenLastCalledWith(
        latest.period!.payments, { remindersEnabled: true, reminderTime: '09:00' },
        { ...stored, [id]: expect.objectContaining({ isPaid: true }) },
      );
      expect(Notifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(1);
      expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
      expect(await loadPaidRegistry()).toEqual(stored);

      await act(async () => { latest.period!.togglePaid(id); });
      expect(rescheduleReminders).toHaveBeenLastCalledWith(latest.period!.payments, expect.anything(), stored);
      expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(2);
      await act(async () => { latest.period!.setPaidOverride(id, paid); });
      expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(2);
      await act(async () => { latest.period!.setPaidOverride(id, null); });
      expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(3);
      await act(async () => { latest.period!.setPaidOverride(id, { isPaid: false, paidAt: null }); });
      expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(4);
      expect(rescheduleReminders).toHaveBeenCalledTimes(5);
      expect(ensureWorkspace).not.toHaveBeenCalled();
      expect(pushOccurrences).not.toHaveBeenCalled();
    } finally {
      await act(async () => { persistence.resolve(); });
    }
  });

  it('waits for hydration and follows reminder settings without rebuilding for period-only changes', async () => {
    mockSettings.isLoaded = false;
    await savePayments([{ ...payment, startDate: shiftISODate(todayISO(), 10), remindOnDate: true }]);
    await renderProvider();
    expect(rescheduleReminders).not.toHaveBeenCalled();
    mockSettings.isLoaded = true;
    await renderProvider();
    expect(rescheduleReminders).toHaveBeenCalledTimes(1);
    await act(async () => { latest.period!.setPeriod('2027-01-01', '2027-01-10'); });
    expect(rescheduleReminders).toHaveBeenCalledTimes(1);
    mockSettings.reminderTime = '00:30';
    await renderProvider();
    expect(rescheduleReminders).toHaveBeenCalledTimes(2);
    mockSettings.remindersEnabled = false;
    await renderProvider();
    expect(rescheduleReminders).toHaveBeenCalledTimes(3);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(2);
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

describe('sync conflicts (#71)', () => {
  const guestPayment: Payment = {
    ...payment,
    id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    title: 'Guest rent',
    workspaceId: 'ws_local',
    userId: 'guest',
  };

  it('pauses with merge-conflict when guest records meet a non-empty cloud account', async () => {
    await savePayments([guestPayment]);
    mockSession.user = { id: 'user' };
    await renderProvider();
    expect(latest.sync?.syncConflict).toEqual({ type: 'merge-conflict', localCount: 1, remoteCount: 1 });
    expect(latest.sync?.status).toBe('local');
    expect(latest.sync?.error).toBeNull();
    // Никакого тихого объединения: записи остаются за гостем, ничего не сливаем и не выгружаем.
    expect(latest.period?.payments).toMatchObject([{ id: guestPayment.id, workspaceId: 'ws_local', userId: 'guest' }]);
    expect(jest.mocked(fetchWorkspaceSnapshot).mock.calls).toEqual([[workspaceId]]);
    expect(pushPayments).not.toHaveBeenCalled();
    expect(softDeletePayments).not.toHaveBeenCalled();
    expect(pushOccurrences).not.toHaveBeenCalled();
    expect(await loadCloudLink('user')).toBeNull();
  });

  it('merges and uploads guest records only after resolveWithMerge', async () => {
    await savePayments([guestPayment]);
    mockSession.user = { id: 'user' };
    await renderProvider();
    expect(latest.sync?.syncConflict?.type).toBe('merge-conflict');
    await act(async () => { await latest.sync!.resolveWithMerge(); });
    expect(latest.sync?.syncConflict).toBeNull();
    expect(latest.sync?.status).toBe('synced');
    expect(latest.period?.payments.map((entry) => entry.id).sort()).toEqual(
      [payment.id, guestPayment.id].sort(),
    );
    expect(latest.period?.payments.find((entry) => entry.id === guestPayment.id)?.workspaceId).toBe(workspaceId);
    expect(jest.mocked(pushPayments).mock.calls.flatMap(([rows]) => rows)).toContainEqual(
      expect.objectContaining({ id: guestPayment.id, workspace_id: workspaceId }),
    );
    expect(jest.mocked(fetchWorkspaceSnapshot).mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(await loadCloudLink('user')).toMatchObject({ workspaceId });
  });

  it('drops local guest records and applies the cloud snapshot on resolveWithCloud', async () => {
    await savePayments([guestPayment]);
    mockSession.user = { id: 'user' };
    await renderProvider();
    expect(latest.sync?.syncConflict?.type).toBe('merge-conflict');
    await act(async () => { await latest.sync!.resolveWithCloud(); });
    expect(latest.sync?.syncConflict).toBeNull();
    expect(latest.sync?.status).toBe('synced');
    expect(latest.period?.payments.map((entry) => entry.id)).toEqual([payment.id]);
    expect(pushPayments).not.toHaveBeenCalled();
    expect(softDeletePayments).not.toHaveBeenCalled();
    expect(pushOccurrences).not.toHaveBeenCalled();
    expect(await loadCloudLink('user')).toMatchObject({ workspaceId });
    expect(await loadSyncMeta()).toMatchObject({
      dirty: {}, tombstones: {}, occurrenceDirty: {}, lastSyncedAt: expect.any(String),
      remote: { [payment.id]: true },
    });
    await act(async () => {});
    expect((await loadPayments())?.map((entry) => entry.id)).toEqual([payment.id]);
  });

  it('reports workspace-mismatch with the foreign queue summary and reconnects on confirmation', async () => {
    const secondWorkspace = 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1';
    const secondPayment: Payment = {
      ...payment,
      id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
      workspaceId: secondWorkspace,
      userId: 'second',
    };
    const lastSyncedAt = '2026-12-20T10:00:00.000Z';
    await savePayments([payment]);
    await saveSyncMeta({
      ...EMPTY_SYNC_META,
      lastSyncedAt,
      dirty: { [payment.id]: '2026-12-20T11:00:00.000Z' },
      occurrenceDirty: { [`${payment.id}@2026-12-09`]: { paid: '2026-12-20T11:00:00.000Z' } },
    });
    jest.mocked(ensureWorkspace).mockImplementation(async (_userId, preferred) => {
      if (preferred === workspaceId) throw new Error('The selected workspace is no longer accessible');
      return workspace(secondWorkspace);
    });
    jest.mocked(fetchWorkspaceSnapshot).mockResolvedValue({ ...remote, payments: [secondPayment] });
    mockSession.user = { id: 'second' };
    await renderProvider();
    expect(latest.sync?.syncConflict).toEqual({
      type: 'workspace-mismatch',
      dirtyCount: 2,
      hasUnsyncedChanges: true,
      lastSyncedAt,
    });
    expect(latest.period?.payments).toMatchObject([{ id: payment.id, workspaceId }]);
    expect(pushPayments).not.toHaveBeenCalled();
    expect(softDeletePayments).not.toHaveBeenCalled();
    expect(await loadCloudLink('second')).toBeNull();

    await act(async () => { await latest.sync!.resetAndConnectWorkspace(); });
    expect(latest.sync?.syncConflict).toBeNull();
    expect(latest.period?.payments).toMatchObject([{ id: secondPayment.id, workspaceId: secondWorkspace }]);
    expect(await loadCloudLink('second')).toMatchObject({ workspaceId: secondWorkspace, userId: 'second' });
    expect(await loadSyncMeta()).toMatchObject({
      dirty: {}, tombstones: {}, occurrenceDirty: {}, lastSyncedAt: expect.any(String),
    });
    expect(jest.mocked(pushPayments).mock.calls.flatMap(([rows]) => rows)).toEqual([]);
    expect(softDeletePayments).not.toHaveBeenCalled();
    await act(async () => {});
    expect((await loadPayments())?.map((entry) => entry.id)).toEqual([secondPayment.id]);
  });

  it('cancels a conflict locally, keeping records and the pending queue untouched', async () => {
    await savePayments([payment]);
    await saveSyncMeta({ ...EMPTY_SYNC_META, dirty: { [payment.id]: payment.updatedAt } });
    await saveCloudLink({ ...workspace(sharedId), userId: 'user' });
    await render();
    expect(latest.sync?.syncConflict).toEqual({
      type: 'workspace-mismatch', dirtyCount: 1, hasUnsyncedChanges: true, lastSyncedAt: null,
    });
    await act(async () => { await latest.sync!.cancelSyncConflict(); });
    expect(latest.sync?.syncConflict).toBeNull();
    expect(mockAuthSignOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(await loadPayments()).toMatchObject([{ id: payment.id, workspaceId }]);
    expect((await loadSyncMeta()).dirty).toEqual({ [payment.id]: payment.updatedAt });
    expect(await loadCloudLink('user')).toMatchObject({ workspaceId: sharedId });
    expect(options.applyRemote).not.toHaveBeenCalled();
    expect(options.bindWorkspace).not.toHaveBeenCalled();
  });
});
