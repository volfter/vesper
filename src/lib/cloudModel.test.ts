import { describe, expect, it, jest } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { assertWorkspaceBinding, mergeRemote } from '@/lib/cloudMerge';
import { buildOccurrenceRows, buildPaymentRow, registriesFromRows, rowToPayment, type PaymentRow } from '@/lib/cloudModel';
import { buildExportBundle, loadPayments, parseImportBundle, savePayments } from '@/storage/localStore';
import { CURRENCY_PRESETS } from '@/utils/format';
import { EMPTY_SYNC_META } from '@/storage/syncStore';
import type { Payment } from '@/types';
import { paymentDefaults } from '@/utils/paymentValues';

jest.mock('@react-native-async-storage/async-storage', () => {
  const storage = new Map<string, string>();
  return { __esModule: true, default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (key: string, value: string) => { storage.set(key, value); },
  } };
});

const payment: Payment = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  workspaceId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  userId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  kind: 'expense', currency: 'USD', title: 'Rent', amount: 1000, variance: null, isApproximate: false,
  scheduleType: 'monthly_date', intervalValue: 1, intervalUnit: 'month', dayOfMonth: 31,
  startDate: '2026-01-31', endDate: '2027-12-31', isActive: false,
  remindOnDate: true, remindEnabled: true, remindDaysBefore: 7,
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const empty = { paid: {}, amounts: {} };

function remotePayment(overrides: Partial<PaymentRow> = {}) {
  const result = rowToPayment({
    ...buildPaymentRow(payment, payment.workspaceId, payment.userId), ...overrides,
  });
  if (!result) throw new Error('Fixture rejected');
  return result;
}

describe('payment compatibility across local storage and cloud', () => {
  it.each(CURRENCY_PRESETS.flatMap(({ value: currency }) =>
    (['expense', 'income'] as const).map((kind) => ({ kind, currency })),
  ))('round-trips $kind in $currency locally, through export and cloud', async ({ kind, currency }) => {
    const original = { ...payment, kind, currency };
    await savePayments([original]);
    const local = (await loadPayments())!;
    const row = buildPaymentRow(local[0]!, payment.workspaceId, payment.userId);
    const decoded = rowToPayment(row)!;
    const merged = mergeRemote({ ...empty, payments: local }, { ...empty, payments: [decoded] }, EMPTY_SYNC_META);
    expect(merged.payments[0]).toEqual({ ...original, category: undefined, windowStartDate: null });
    expect(row.remind_days_before).toBe(7);
    expect(row.is_active).toBe(false);
    expect(row.currency).toBe(currency);
    const exported = await buildExportBundle();
    expect(parseImportBundle(JSON.stringify(exported))?.payments).toEqual(local);
  });

  it('round-trips the per-record reminder clock and pinned moment', () => {
    const original = { ...payment, remindTime: '08:30', remindAt: '2026-01-28T18:00' };
    const row = buildPaymentRow(original, payment.workspaceId, payment.userId);
    expect(row.remind_time).toBe('08:30');
    expect(row.remind_at).toBe('2026-01-28T18:00');

    const decoded = rowToPayment(row)!;
    expect(decoded.remindTime).toBe('08:30');
    expect(decoded.remindAt).toBe('2026-01-28T18:00');

    // У старых строк этих колонок просто нет: обе остаются отсутствующими, а не пустыми строками.
    const legacy = rowToPayment({ ...row, remind_time: undefined, remind_at: undefined })!;
    expect(legacy.remindTime).toBeUndefined();
    expect(legacy.remindAt).toBeUndefined();

    // Сломанный момент и нереальное время отбрасываются и никогда не попадают в очередь.
    const broken = rowToPayment({ ...row, remind_time: '25:00', remind_at: '2026-02-31T09:00' })!;
    expect(broken.remindTime).toBeUndefined();
    expect(broken.remindAt).toBeUndefined();
  });

  it('round-trips the income date window and keeps legacy rows intact', () => {
    const original = { ...payment, kind: 'income' as const, windowStartDate: '2026-01-20' };
    const row = buildPaymentRow(original, payment.workspaceId, payment.userId);
    expect(row.window_start_date).toBe('2026-01-20');
    expect(rowToPayment(row)?.windowStartDate).toBe('2026-01-20');

    // У старых строк колонки нет: отсутствие не должно затирать локальное окно при слиянии.
    const legacy = rowToPayment({ ...row, window_start_date: undefined })!;
    expect(legacy.windowStartDate).toBeUndefined();
    const merged = mergeRemote(
      { ...empty, payments: [original] },
      { ...empty, payments: [legacy] },
      EMPTY_SYNC_META,
    );
    expect(merged.payments[0]?.windowStartDate).toBe('2026-01-20');
  });

  it('loads incomplete legacy records with safe defaults instead of dropping them', async () => {
    const legacy: Partial<Payment> = { ...payment };
    for (const field of ['kind', 'currency', 'isActive', 'endDate', 'remindOnDate', 'remindEnabled', 'remindDaysBefore'] as const) {
      delete legacy[field];
    }
    await AsyncStorage.setItem('vesper/payments/v1', JSON.stringify([legacy]));
    const loaded = await loadPayments();
    expect(loaded).toHaveLength(1);
    expect(loaded![0]).toMatchObject({
      kind: 'expense', currency: 'RUB', isActive: true, endDate: null,
      remindOnDate: false, remindEnabled: false, remindDaysBefore: 3,
    });
    expect(parseImportBundle(JSON.stringify({ version: 1, payments: [legacy] }))?.payments).toEqual(loaded);
  });

  it('inherits missing cloud fields without resetting known local choices', () => {
    const remote = remotePayment({
      kind: undefined, currency: undefined, is_active: undefined, end_date: undefined,
      remind_on_date: undefined, remind_enabled: undefined, remind_days_before: undefined,
      title: 'Remote title', updated_at: '2026-12-02T00:00:00.000Z',
    });
    const local = { ...payment, kind: 'income' as const };
    const merged = mergeRemote({ ...empty, payments: [local] }, { ...empty, payments: [remote] }, EMPTY_SYNC_META);
    expect(merged.payments[0]).toMatchObject({ ...local, title: 'Remote title', updatedAt: remote.updatedAt });
  });

  it('defaults a remote-only legacy record but honors explicit false and null edits', () => {
    const legacy = remotePayment({ kind: undefined, currency: undefined, is_active: undefined, remind_enabled: undefined });
    expect(mergeRemote({ ...empty, payments: [] }, { ...empty, payments: [legacy] }, EMPTY_SYNC_META).payments[0])
      .toMatchObject({ kind: 'expense', currency: 'RUB', isActive: true, remindEnabled: false });
    const reset = remotePayment({
      end_date: null, is_active: true, remind_on_date: false, remind_enabled: false,
      remind_days_before: 3, updated_at: '2026-12-02T00:00:00.000Z',
    });
    expect(mergeRemote({ ...empty, payments: [payment] }, { ...empty, payments: [reset] }, EMPTY_SYNC_META).payments[0])
      .toMatchObject({ endDate: null, isActive: true, remindOnDate: false, remindEnabled: false, remindDaysBefore: 3 });
  });

  it.each([null, '', 'BTC', 123])('softly defaults invalid currency %s without dropping the record', async (currency) => {
    await AsyncStorage.setItem('vesper/payments/v1', JSON.stringify([{ ...payment, currency }]));
    expect((await loadPayments())?.[0]?.currency).toBe('RUB');
    const row = { ...buildPaymentRow(payment, payment.workspaceId, payment.userId), currency } as unknown as PaymentRow;
    expect(rowToPayment(row)?.currency).toBe('RUB');
  });

  it('honors explicit remote currency edits and keeps pending local currency edits', () => {
    const remote = remotePayment({ currency: 'EUR', updated_at: '2026-12-02T00:00:00.000Z' });
    const local = { ...empty, payments: [payment] };
    const snapshot = { ...empty, payments: [remote] };
    expect(mergeRemote(local, snapshot, EMPTY_SYNC_META).payments[0]?.currency).toBe('EUR');
    expect(mergeRemote(local, snapshot, {
      ...EMPTY_SYNC_META, dirty: { [payment.id]: true },
    }).payments[0]?.currency).toBe('USD');
  });

  it.each([-1, 31, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('uses the same fallback for invalid lead %s', (lead) => {
    expect(paymentDefaults({ remindDaysBefore: lead }).remindDaysBefore).toBe(3);
    expect(remotePayment({ remind_days_before: lead }).remindDaysBefore).toBe(3);
  });

  it('keeps a zero lead, which fires on the due day itself', () => {
    expect(paymentDefaults({ remindDaysBefore: 0 }).remindDaysBefore).toBe(0);
    expect(remotePayment({ remind_days_before: 0 }).remindDaysBefore).toBe(0);
  });
});

describe('occurrence-level conflict resolution', () => {
  const x = `${payment.id}@2026-12-01`;
  const y = `${payment.id}@2026-12-02`;
  const before = '2026-12-01T09:00:00.000Z';
  const after = '2026-12-02T09:00:00.000Z';
  const paid = { isPaid: true, paidAt: before };

  it('keeps another device’s payment facts while uploading only the local occurrence', () => {
    const result = mergeRemote(
      { payments: [payment], paid: { [y]: paid }, amounts: {} },
      { payments: [payment], paid: { [x]: paid }, amounts: { [x]: 123 },
        occurrenceVersions: { [x]: { paid: before, amount: before } } },
      { ...EMPTY_SYNC_META, stateDirty: true, occurrenceDirty: { [y]: { paid: after } } },
    );
    expect(result.paid).toEqual({ [x]: paid, [y]: paid });
    expect(result.amounts).toEqual({ [x]: 123 });
    expect(result.occurrenceChanges).toEqual({ [y]: { paid: after } });
  });

  it('merges independent fields of the same occurrence', () => {
    const result = mergeRemote(
      { payments: [payment], paid: { [x]: paid }, amounts: { [x]: 100 } },
      { payments: [payment], paid: {}, amounts: { [x]: 250 },
        occurrenceVersions: { [x]: { paid: before, amount: after } } },
      { ...EMPTY_SYNC_META, occurrenceDirty: { [x]: { paid: after } } },
    );
    expect(result.paid[x]).toEqual(paid);
    expect(result.amounts[x]).toBe(250);
    expect(result.occurrenceChanges).toEqual({ [x]: { paid: after } });
  });

  it.each(['paid', 'amount'] as const)('propagates an explicit %s clear without clearing the other field', (field) => {
    const result = mergeRemote(
      { payments: [payment], paid: {}, amounts: {} },
      { payments: [payment], paid: { [x]: paid }, amounts: { [x]: 250 },
        occurrenceVersions: { [x]: { paid: before, amount: before } } },
      { ...EMPTY_SYNC_META, occurrenceDirty: { [x]: { [field]: after } } },
    );
    expect(result.paid[x]).toEqual(field === 'paid' ? undefined : paid);
    expect(result.amounts[x]).toBe(field === 'amount' ? undefined : 250);
    expect(result.occurrenceChanges).toEqual({ [x]: { [field]: after } });
  });

  it.each([before, after])('keeps a newer or equal remote field (%s), including zero', (localStamp) => {
    const result = mergeRemote(
      { payments: [payment], paid: { [x]: paid }, amounts: { [x]: 100 } },
      { payments: [payment], paid: {}, amounts: { [x]: 0 },
        occurrenceVersions: { [x]: { paid: after, amount: after } } },
      { ...EMPTY_SYNC_META, occurrenceDirty: { [x]: { paid: localStamp, amount: localStamp } } },
    );
    expect(result.paid).toEqual({});
    expect(result.amounts[x]).toBe(0);
    expect(result.occurrenceChanges).toEqual({});
  });

  it('does not infer deletes or overwrite known remote facts from a legacy blob flag', () => {
    const result = mergeRemote(
      { payments: [payment], paid: {}, amounts: { [x]: 100, [y]: 50 } },
      { payments: [payment], paid: { [x]: paid }, amounts: { [x]: 250 },
        occurrenceVersions: { [x]: { paid: after, amount: after } } },
      { ...EMPTY_SYNC_META, stateDirty: true, stateUpdatedAt: after },
    );
    expect(result.paid[x]).toEqual(paid);
    expect(result.amounts).toEqual({ [x]: 250, [y]: 50 });
    expect(result.occurrenceChanges).toEqual({ [y]: { amount: after } });
  });

  it('recovers a legacy field when only the other field has ever been edited remotely', () => {
    const result = mergeRemote(
      { payments: [payment], paid: { [x]: paid }, amounts: {} },
      { payments: [payment], paid: {}, amounts: { [x]: 250 },
        occurrenceVersions: { [x]: { paid: '1970-01-01T00:00:00.000Z', amount: after } } },
      EMPTY_SYNC_META,
    );
    expect(result.paid[x]).toEqual(paid);
    expect(result.amounts[x]).toBe(250);
    expect(result.occurrenceChanges[x]?.paid).toBeDefined();
  });

  it('does not resurrect acknowledged facts removed remotely', () => {
    const result = mergeRemote(
      { payments: [payment], paid: { [x]: paid }, amounts: { [x]: 100 } },
      { payments: [payment], paid: {}, amounts: {}, occurrenceVersions: { [x]: { paid: after, amount: after } } },
      { ...EMPTY_SYNC_META, occurrenceVersions: { [x]: { paid: before, amount: before } } },
    );
    expect(result.paid).toEqual({});
    expect(result.amounts).toEqual({});
    expect(result.occurrenceChanges).toEqual({});
  });

  it('sends only named changes with their edit time, including zero and explicit clears', () => {
    const rows = buildOccurrenceRows({ [x]: paid }, { [x]: 123, [y]: 0 },
      new Map([[payment.id, payment]]), payment.workspaceId, [],
      { [x]: { paid: after }, [y]: { amount: after } });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ paid_updated_at: after, amount_updated_at: null, is_paid: true });
    expect(rows[1]).toMatchObject({ paid_updated_at: null, amount_updated_at: after, actual_amount: 0 });
    const cleared = buildOccurrenceRows({}, {}, new Map([[payment.id, payment]]), payment.workspaceId,
      [], { [x]: { paid: after } });
    expect(cleared[0]).toMatchObject({ is_paid: false, paid_at: null, paid_updated_at: after, amount_updated_at: null });
  });

  it('retains cloud clocks even for completely cleared rows and supports legacy timestamps', () => {
    const rows = buildOccurrenceRows({}, {}, new Map([[payment.id, payment]]), payment.workspaceId, [x]);
    const row = { ...rows[0]!, updated_at: before, paid_updated_at: after };
    const decoded = registriesFromRows([row], new Set([payment.id]));
    expect(decoded).toEqual({ paid: {}, amounts: {}, occurrenceVersions: { [x]: { paid: after, amount: before } } });
  });
});

describe('workspace binding guard', () => {
  it('allows the selected budget and guest data but rejects an automatic cross-budget transfer', () => {
    expect(() => assertWorkspaceBinding([payment], payment.workspaceId)).not.toThrow();
    expect(() => assertWorkspaceBinding([{ ...payment, workspaceId: 'ws_local' }], payment.workspaceId)).not.toThrow();
    expect(() => assertWorkspaceBinding([payment], 'dddddddd-dddd-4ddd-8ddd-dddddddddddd')).toThrow('another workspace');
  });

  it('does not replace a partner’s creator when uploading within the same budget', () => {
    expect(buildPaymentRow(payment, payment.workspaceId, 'other-user').user_id).toBe(payment.userId);
  });
});

describe('merge precedence', () => {
  it('keeps pending local edits and queues a newer clean local record', () => {
    const local = { ...payment, title: 'Latest pause', updatedAt: '2026-12-03T00:00:00.000Z' };
    for (const dirty of [{}, { [payment.id]: true as const }]) {
      const result = mergeRemote({ ...empty, payments: [local] }, { ...empty, payments: [remotePayment()] }, {
        ...EMPTY_SYNC_META, dirty,
      });
      expect(result.payments[0]).toMatchObject(local);
      if (!dirty[payment.id]) expect(result.forceUpload).toEqual([payment.id]);
    }
  });

  it('retains dirty records absent from a pull, but respects local tombstones', () => {
    const meta = { ...EMPTY_SYNC_META, dirty: { [payment.id]: true as const }, remote: { [payment.id]: true as const } };
    expect(mergeRemote({ ...empty, payments: [payment] }, { ...empty, payments: [] }, meta).payments).toHaveLength(1);
    expect(mergeRemote({ ...empty, payments: [payment] }, { ...empty, payments: [remotePayment()] }, {
      ...meta, tombstones: { [payment.id]: '2026-12-04T00:00:00.000Z' },
    }).payments).toEqual([]);
    expect(mergeRemote({ ...empty, payments: [payment] }, { ...empty, payments: [] }, {
      ...meta, dirty: {},
    }).payments).toEqual([]);
  });
});
