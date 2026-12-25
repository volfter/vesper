import { describe, expect, it } from '@jest/globals';

import { rekeyOccurrenceKey, rekeyPaymentIds, type RekeyedPayments } from '@/lib/ids';
import type { Payment } from '@/types';
import { isUUID, randomUUID } from '@/utils/uuid';

/** Строгий формат v4: версионный ниббл должен быть 4, биты варианта — 8/9/a/b. */
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Доступ по индексу при `noUncheckedIndexedAccess`: падаем громко вместо `undefined`. */
function at<T>(items: readonly T[], index: number): T {
  const value = items[index];
  if (value === undefined) {
    throw new Error(`Missing item at index ${index}`);
  }
  return value;
}

function payment(id: string): Payment {
  return {
    id,
    workspaceId: 'ws_vesper_personal',
    userId: 'user_rajan',
    kind: 'expense',
    title: 'Аренда',
    amount: 42_000,
    currency: 'RUB',
    variance: null,
    isApproximate: false,
    scheduleType: 'monthly_date',
    intervalValue: 1,
    intervalUnit: 'month',
    dayOfMonth: 5,
    startDate: '2026-01-05',
    endDate: null,
    isActive: true,
    remindOnDate: false,
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('randomUUID', () => {
  it('generates version 4 identifiers', () => {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const id = randomUUID();
      expect(id).toMatch(UUID_V4);
      expect(isUUID(id)).toBe(true);
    }
  });
});

describe('rekeyPaymentIds', () => {
  it('leaves cloud-ready ids untouched', () => {
    const id = randomUUID();
    const original = payment(id);
    const result = rekeyPaymentIds([original], { [`${id}@2026-01-05`]: { isPaid: true, paidAt: null } }, {});

    expect(result.changed).toBe(false);
    expect(result.remap.size).toBe(0);
    expect(result.payments).toEqual([original]);
  });

  it('replaces a legacy slug with a v4 uuid', () => {
    const result = rekeyPaymentIds([payment('pay_rent')], {}, {});
    const rekeyed = at(result.payments, 0);

    expect(result.changed).toBe(true);
    expect(rekeyed.title).toBe('Аренда');
    expect(rekeyed.id).not.toBe('pay_rent');
    expect(rekeyed.id).toMatch(UUID_V4);
    expect(result.remap.get('pay_rent')).toBe(rekeyed.id);
  });

  it('moves every occurrence override to the new payment id', () => {
    const result = rekeyPaymentIds(
      [payment('pay_rent')],
      { 'pay_rent@2026-01-05': { isPaid: true, paidAt: '2026-01-05T10:00:00.000Z' } },
      { 'pay_rent@2026-02-05': 40_000 },
    );
    const nextId = at(result.payments, 0).id;

    expect(result.paid[`pay_rent@2026-01-05`]).toBeUndefined();
    expect(result.paid[`${nextId}@2026-01-05`]).toEqual({
      isPaid: true,
      paidAt: '2026-01-05T10:00:00.000Z',
    });
    expect(result.amounts).toEqual({ [`${nextId}@2026-02-05`]: 40_000 });
  });

  it('migrates pay_rent only once across a local JSON save and reload', () => {
    const legacy = {
      payments: [payment('pay_rent')],
      paid: {
        'pay_rent@2026-01-05': { isPaid: true, paidAt: '2026-01-05T10:00:00.000Z' },
        'pay_rent@2026-02-05': { isPaid: false, paidAt: null },
      },
      amounts: { 'pay_rent@2026-01-05': 40_000, 'pay_rent@2026-02-05': 0 },
    };
    const originalJSON = JSON.stringify(legacy);

    const migrated = rekeyPaymentIds(legacy.payments, legacy.paid, legacy.amounts);
    const migratedId = at(migrated.payments, 0).id;

    expect(migrated.changed).toBe(true);
    expect(migratedId).toMatch(UUID_V4);
    expect([...migrated.remap]).toEqual([['pay_rent', migratedId]]);
    expect(migrated.payments).toEqual([{ ...at(legacy.payments, 0), id: migratedId }]);
    expect(migrated.paid).toEqual({
      [`${migratedId}@2026-01-05`]: legacy.paid['pay_rent@2026-01-05'],
      [`${migratedId}@2026-02-05`]: legacy.paid['pay_rent@2026-02-05'],
    });
    expect(migrated.amounts).toEqual({
      [`${migratedId}@2026-01-05`]: 40_000,
      [`${migratedId}@2026-02-05`]: 0,
    });
    expect(JSON.stringify(legacy)).toBe(originalJSON);

    // Сохраняем только локальные данные, без временной карты замен.
    const stored = JSON.stringify({
      payments: migrated.payments,
      paid: migrated.paid,
      amounts: migrated.amounts,
    });
    const restored = JSON.parse(stored) as Pick<RekeyedPayments, 'payments' | 'paid' | 'amounts'>;
    const reloaded = rekeyPaymentIds(restored.payments, restored.paid, restored.amounts);

    expect(reloaded.changed).toBe(false);
    expect(reloaded.remap.size).toBe(0);
    expect(reloaded.payments).toEqual(migrated.payments);
    expect(reloaded.paid).toEqual(migrated.paid);
    expect(reloaded.amounts).toEqual(migrated.amounts);
  });

  it('keeps overrides of untouched and unknown payments', () => {
    const validId = randomUUID();
    const result = rekeyPaymentIds(
      [payment('pay_rent'), payment(validId)],
      {
        [`${validId}@2026-01-05`]: { isPaid: true, paidAt: null },
        'pay_gone@2026-01-05': { isPaid: true, paidAt: null },
      },
      {},
    );

    expect(result.paid[`${validId}@2026-01-05`]).toBeDefined();
    expect(result.paid['pay_gone@2026-01-05']).toBeDefined();
  });
});

describe('rekeyOccurrenceKey', () => {
  const remap = new Map([['pay_rent', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']]);

  it('rewrites the payment part of an occurrence key', () => {
    expect(rekeyOccurrenceKey('pay_rent@2026-01-05', remap)).toBe(
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa@2026-01-05',
    );
  });

  it('leaves unrelated keys and plain ids alone', () => {
    expect(rekeyOccurrenceKey('pay_utilities@2026-01-05', remap)).toBe('pay_utilities@2026-01-05');
    expect(rekeyOccurrenceKey('pay_rent', remap)).toBe('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    expect(rekeyOccurrenceKey('pay_utilities', remap)).toBe('pay_utilities');
  });
});
