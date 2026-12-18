import { describe, expect, it } from '@jest/globals';

import type { Payment } from '@/types';
import type { ScheduledPayment } from '@/utils/dateEngine';
import { groupRowsByPayment, summarizeGroupAmounts } from '@/utils/feed';

function makePayment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: 'pay_utility',
    workspaceId: 'ws_local',
    userId: 'local',
    kind: 'expense',
    title: 'Коммуналка',
    amount: 1000,
    currency: 'RUB',
    variance: null,
    isApproximate: false,
    scheduleType: 'monthly_date',
    intervalValue: 1,
    intervalUnit: 'month',
    dayOfMonth: 15,
    startDate: '2026-08-15',
    endDate: null,
    isActive: true,
    remindOnDate: false,
    updatedAt: '2026-08-01T00:00:00.000Z',
    ...overrides,
  };
}

function row(
  payment: Payment,
  dueDate: string,
  overrides: { actualAmount?: number | null; isPaid?: boolean } = {},
): ScheduledPayment {
  return {
    payment,
    occurrence: {
      id: `${payment.id}@${dueDate}`,
      paymentId: payment.id,
      dueDate,
      actualAmount: overrides.actualAmount ?? null,
      isPaid: overrides.isPaid ?? false,
      paidAt: null,
    },
  };
}

describe('groupRowsByPayment', () => {
  it('collects several overdue months of one bill into one oldest-first group', () => {
    const utility = makePayment();
    const rent = makePayment({ id: 'pay_rent', title: 'Аренда', amount: 30000 });
    const groups = groupRowsByPayment([
      row(utility, '2026-10-15'),
      row(rent, '2026-11-10'),
      row(utility, '2026-08-15'),
      row(utility, '2026-09-15'),
    ]);
    expect(groups.map((group) => group.payment.id)).toEqual(['pay_utility', 'pay_rent']);
    expect(groups[0]?.rows.map((item) => item.occurrence.dueDate)).toEqual([
      '2026-08-15',
      '2026-09-15',
      '2026-10-15',
    ]);
    expect(groups[1]?.rows).toHaveLength(1);
  });

  it('orders groups with the same first date by title', () => {
    const b = makePayment({ id: 'b', title: 'Банк' });
    const a = makePayment({ id: 'a', title: 'Авто' });
    const groups = groupRowsByPayment([row(b, '2026-08-15'), row(a, '2026-08-15')]);
    expect(groups.map((group) => group.payment.title)).toEqual(['Авто', 'Банк']);
  });
});

describe('summarizeGroupAmounts', () => {
  it('sums rule amounts and confirmed overrides, flagging an approximate rule', () => {
    const payment = makePayment({ amount: 1000, isApproximate: true });
    const summary = summarizeGroupAmounts(payment, [
      row(payment, '2026-08-15', { actualAmount: 1200.5 }),
      row(payment, '2026-09-15'),
    ]);
    expect(summary).toEqual({
      knownTotal: 2200.5,
      unpricedCount: 0,
      isApproximate: true,
    });
  });

  it('keeps unpriced occurrences out of the total and counts them', () => {
    const payment = makePayment({ amount: null });
    const summary = summarizeGroupAmounts(payment, [
      row(payment, '2026-08-15'),
      row(payment, '2026-09-15'),
    ]);
    expect(summary).toEqual({
      knownTotal: null,
      unpricedCount: 2,
      isApproximate: false,
    });

    const mixed = makePayment({ id: 'mixed', amount: null });
    const partially = summarizeGroupAmounts(mixed, [
      row(mixed, '2026-08-15'),
      row(mixed, '2026-09-15', { actualAmount: 650 }),
    ]);
    expect(partially).toEqual({
      knownTotal: 650,
      unpricedCount: 1,
      isApproximate: false,
    });
  });
});
