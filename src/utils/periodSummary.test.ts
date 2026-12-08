import { describe, expect, it } from '@jest/globals';

import type { Payment } from '@/types';
import type { OccurrenceSummary, ScheduledPayment } from '@/utils/dateEngine';
import { summarizeOccurrences } from '@/utils/dateEngine';
import { formatMoney } from '@/utils/format';
import { describePeriodSummary } from '@/utils/periodSummary';

function makeSummary(overrides: Partial<OccurrenceSummary> = {}): OccurrenceSummary {
  return {
    totalCount: 1,
    paidCount: 0,
    remainingCount: 1,
    remainingTotal: 0,
    remainingMin: 0,
    remainingMax: 0,
    paidTotal: 0,
    hasApproximateAmounts: false,
    hasVariances: false,
    unpricedTitles: [],
    overdueCount: 0,
    overdueTotal: 0,
    overdueUnpricedCount: 0,
    ...overrides,
  };
}

function makePayment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: 'pay',
    workspaceId: 'ws_local',
    userId: 'local',
    kind: 'expense',
    title: 'Платёж',
    amount: null,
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
  overrides: Partial<Payment> & { dueDate: string; actualAmount?: number | null },
): ScheduledPayment {
  const { dueDate, actualAmount = null, ...payment } = overrides;
  const scheduled = makePayment({ ...payment, startDate: dueDate });
  return {
    payment: scheduled,
    occurrence: {
      id: `${scheduled.id}@${dueDate}`,
      paymentId: scheduled.id,
      dueDate,
      actualAmount,
      isPaid: false,
      paidAt: null,
    },
  };
}

describe('describePeriodSummary overdue label', () => {
  it('keeps money when priced and unpriced charges are mixed', () => {
    const text = describePeriodSummary(
      makeSummary({ overdueCount: 2, overdueTotal: 1200, overdueUnpricedCount: 1 }),
    );
    expect(text.overdueLabel).toBe(
      `Просрочено ${formatMoney(1200)} · 1 платёж + 1 без суммы`,
    );
  });

  it('omits the money when only unpriced charges are overdue', () => {
    const text = describePeriodSummary(
      makeSummary({ overdueCount: 1, overdueUnpricedCount: 1 }),
    );
    expect(text.overdueLabel).toBe('Просрочено 1 платёж без суммы');
    expect(text.overdueLabel).not.toContain('₽');
  });

  it('keeps the old shape when every overdue charge is priced', () => {
    const text = describePeriodSummary(makeSummary({ overdueCount: 2, overdueTotal: 3000 }));
    expect(text.overdueLabel).toBe(`Просрочено ${formatMoney(3000)} · 2 платежа`);
  });

  it('stays quiet when nothing is overdue', () => {
    expect(describePeriodSummary(makeSummary()).overdueLabel).toBeNull();
  });

  it('counts unpriced overdue occurrences separately', () => {
    const rows = [
      makeRow({ id: 'rent', dueDate: '2026-12-01', amount: 100 }),
      makeRow({ id: 'utilities', dueDate: '2026-12-02' }),
      makeRow({ id: 'future', dueDate: '2026-12-20', amount: 500 }),
    ];
    const summary = summarizeOccurrences(rows, '2026-12-08');
    expect(summary.overdueCount).toBe(2);
    expect(summary.overdueUnpricedCount).toBe(1);
    expect(describePeriodSummary(summary).overdueLabel).toBe(
      `Просрочено ${formatMoney(100)} · 1 платёж + 1 без суммы`,
    );
  });
});
