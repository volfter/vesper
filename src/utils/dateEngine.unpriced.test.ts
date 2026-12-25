import { describe, expect, it } from '@jest/globals';

import type { Payment } from '@/types';
import type { ScheduledPayment } from '@/utils/dateEngine';
import { summarizeOccurrences } from '@/utils/dateEngine';

function makePayment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: 'pay',
    workspaceId: 'ws_local',
    userId: 'local',
    kind: 'expense',
    title: 'Платёж',
    amount: null,
    currency: 'RUB',
    variance: null,
    isApproximate: false,
    scheduleType: 'once',
    intervalValue: 1,
    intervalUnit: 'month',
    dayOfMonth: null,
    startDate: '2026-12-01',
    endDate: null,
    isActive: true,
    remindOnDate: false,
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeRow(
  overrides: Partial<Payment> & { dueDate: string; actualAmount?: number | null; isPaid?: boolean },
): ScheduledPayment {
  const { dueDate, actualAmount = null, isPaid = false, ...payment } = overrides;
  const scheduled = makePayment({ ...payment, startDate: dueDate });
  return {
    payment: scheduled,
    occurrence: {
      id: `${scheduled.id}@${dueDate}`,
      paymentId: scheduled.id,
      dueDate,
      actualAmount,
      isPaid,
      paidAt: isPaid ? '2026-12-01T10:00:00.000Z' : null,
    },
  };
}

describe('summarizeOccurrences unpriced occurrences (#52)', () => {
  it('keeps one entry per due date: one name on two dates stays two rows', () => {
    const summary = summarizeOccurrences(
      [
        makeRow({ id: 'net-late', title: 'Интернет', dueDate: '2026-12-20' }),
        makeRow({ id: 'net-early', title: 'Интернет', dueDate: '2026-12-05' }),
      ],
      '2026-12-01',
    );
    expect(summary.unpriced).toEqual([
      { title: 'Интернет', dueDate: '2026-12-05' },
      { title: 'Интернет', dueDate: '2026-12-20' },
    ]);
    // Компактная строка тегов всё равно сворачивает одинаковые имена в одно (#52).
    expect(summary.unpricedTitles).toEqual(['Интернет']);
  });

  it('sorts by due date and leaves paid and priced occurrences out', () => {
    const summary = summarizeOccurrences(
      [
        makeRow({ id: 'late', title: 'Свет', dueDate: '2026-12-28' }),
        makeRow({ id: 'paid', title: 'Вода', dueDate: '2026-12-02', isPaid: true }),
        makeRow({ id: 'priced', title: 'Газ', dueDate: '2026-12-03', amount: 500 }),
        makeRow({ id: 'early', title: 'Аренда', dueDate: '2026-12-01' }),
      ],
      '2026-12-09',
    );
    expect(summary.unpriced).toEqual([
      { title: 'Аренда', dueDate: '2026-12-01' },
      { title: 'Свет', dueDate: '2026-12-28' },
    ]);
  });

  it('accepts a confirmed sum as a price, so the occurrence leaves the list', () => {
    const summary = summarizeOccurrences(
      [makeRow({ id: 'meter', title: 'Счётчик', dueDate: '2026-12-06', actualAmount: 0 })],
      '2026-12-09',
    );
    expect(summary.unpriced).toEqual([]);
  });

  it('merges currency groups into one list ordered by date', () => {
    const summary = summarizeOccurrences(
      [
        makeRow({ id: 'usd', title: 'USD bill', dueDate: '2026-12-10', currency: 'USD' }),
        makeRow({ id: 'rub', title: 'RUB bill', dueDate: '2026-12-04', currency: 'RUB' }),
        makeRow({ id: 'eur', title: 'EUR bill', dueDate: '2026-12-07', currency: 'EUR' }),
      ],
      '2026-12-09',
    );
    expect(summary.byCurrency).toHaveLength(3);
    expect(summary.unpriced.map((item) => item.dueDate)).toEqual([
      '2026-12-04',
      '2026-12-07',
      '2026-12-10',
    ]);
  });

  it('stays empty for a paused or receipt-only period', () => {
    const summary = summarizeOccurrences(
      [
        makeRow({ id: 'paused', title: 'Пауза', dueDate: '2026-12-03', isActive: false }),
        makeRow({ id: 'income', title: 'Зарплата', dueDate: '2026-12-04', kind: 'income' }),
      ],
      '2026-12-09',
    );
    expect(summary.unpriced).toEqual([]);
    expect(summary.unpricedTitles).toEqual([]);
  });
});
