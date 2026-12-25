import { describe, expect, it } from '@jest/globals';

import type { Payment } from '@/types';
import {
  DEFAULT_PERIOD_DAYS,
  inclusiveDays,
  periodEnd,
  scheduleIncomeSequence,
  scheduleOverdue,
  schedulePayments,
  summarizeOccurrences,
} from '@/utils/dateEngine';

function makePayment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: 'pay_rent',
    workspaceId: 'ws_local',
    userId: 'local',
    kind: 'expense',
    title: 'Аренда',
    amount: 30000,
    currency: 'RUB',
    variance: null,
    isApproximate: false,
    scheduleType: 'monthly_date',
    intervalValue: 1,
    intervalUnit: 'month',
    dayOfMonth: 10,
    startDate: '2026-01-10',
    endDate: null,
    isActive: true,
    remindOnDate: false,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const dueDates = (rows: { occurrence: { dueDate: string } }[]) =>
  rows.map((row) => row.occurrence.dueDate);

describe('period math across month and year ends', () => {
  it('counts a window that crosses the new year inclusively', () => {
    expect(inclusiveDays('2026-12-25', '2027-01-07')).toBe(14);
    expect(periodEnd('2026-12-25', 14)).toBe('2027-01-07');
    expect(periodEnd('2026-12-31', 2)).toBe('2027-01-01');
  });

  it('keeps a single day, a full month and the default span exact', () => {
    expect(inclusiveDays('2026-12-20', '2026-12-20')).toBe(1);
    expect(inclusiveDays('2026-12-01', '2026-12-31')).toBe(31);
    expect(periodEnd('2026-12-01', 31)).toBe('2026-12-31');
    expect(DEFAULT_PERIOD_DAYS).toBe(14);
    expect(periodEnd('2026-12-10', DEFAULT_PERIOD_DAYS)).toBe('2026-12-23');
  });
});

describe('period bounds and the overdue tail', () => {
  const range = { start: '2026-12-10', end: '2026-12-31' };
  const today = '2026-12-15';
  const neverPaid = () => false;
  const rent = makePayment({ id: 'pay_rent', dayOfMonth: 10 });
  const monthEnd = makePayment({ id: 'pay_end', dayOfMonth: 31, startDate: '2026-01-31' });
  const beforeStart = makePayment({ id: 'pay_before', dayOfMonth: 9, startDate: '2026-01-09' });

  it('includes charges on both bounds and drops everything outside', () => {
    expect(dueDates(schedulePayments([rent, monthEnd], range))).toEqual([
      '2026-12-10',
      '2026-12-31',
    ]);
    expect(dueDates(schedulePayments([rent, monthEnd], { start: '2026-12-11', end: '2026-12-30' })))
      .toEqual([]);
  });

  it('moves the day before the start to the overdue tail', () => {
    expect(dueDates(scheduleOverdue([beforeStart], range, today, neverPaid))).toEqual([
      '2026-01-09',
      '2026-02-09',
      '2026-03-09',
      '2026-04-09',
      '2026-05-09',
      '2026-06-09',
      '2026-07-09',
      '2026-08-09',
      '2026-09-09',
      '2026-10-09',
      '2026-11-09',
      '2026-12-09',
    ]);
    // В самом окне нет ни одного платежа, так что его счётчики остаются нулём.
    const windowRows = schedulePayments([beforeStart], range);
    expect(windowRows).toEqual([]);
    expect(summarizeOccurrences(windowRows, today)).toMatchObject({
      totalCount: 0,
      remainingCount: 0,
    });
  });

  it('keeps the due date on the window end out of the tail', () => {
    // 31-е число прижимается к коротким концам месяцев до окна и там останавливается.
    const tail = dueDates(scheduleOverdue([monthEnd], range, today, neverPaid));
    expect(tail).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
      '2026-06-30',
      '2026-07-31',
      '2026-08-31',
      '2026-09-30',
      '2026-10-31',
      '2026-11-30',
    ]);
    expect(tail).not.toContain('2026-12-31');
    expect(summarizeOccurrences(schedulePayments([monthEnd], range), today)).toMatchObject({
      totalCount: 1,
      remainingCount: 1,
    });
  });

  it('keeps window totals and the carried-over tail apart', () => {
    const windowRows = schedulePayments([rent, monthEnd, beforeStart], range);
    const tailRows = scheduleOverdue([rent, monthEnd, beforeStart], range, today, neverPaid);
    const windowSummary = summarizeOccurrences(windowRows, today);
    const tailSummary = summarizeOccurrences(tailRows, today, { includeInactive: true });
    expect(windowSummary.totalCount).toBe(2);
    expect(windowSummary.overdueCount).toBe(1);
    expect(tailSummary.totalCount).toBe(34);
    expect(tailSummary.overdueCount).toBe(34);
    // Сумма обеих половин считает каждый платёж ровно один раз.
    expect(tailSummary.totalCount + windowSummary.totalCount).toBe(
      windowRows.length + tailRows.length,
    );
  });
});

describe('income sequence ahead of today', () => {
  it('starts with a receipt that lands exactly today', () => {
    const salary = makePayment({ kind: 'income', dayOfMonth: 10 });
    expect(dueDates(scheduleIncomeSequence([salary], '2026-12-10', 2))).toEqual([
      '2026-12-10',
      '2027-01-10',
    ]);
  });

  it('skips paused receipts and charges', () => {
    const salary = makePayment({ id: 'pay_salary', kind: 'income' });
    const paused = makePayment({ id: 'pay_paused', kind: 'income', dayOfMonth: 5, isActive: false });
    const charge = makePayment({ id: 'pay_charge', dayOfMonth: 10 });
    expect(dueDates(scheduleIncomeSequence([salary, paused, charge], '2026-12-10', 2))).toEqual([
      '2026-12-10',
      '2027-01-10',
    ]);
    expect(scheduleIncomeSequence([paused, charge], '2026-12-10', 2)).toEqual([]);
  });

  it('skips receipts with an unconfirmed date window until it is cleared', () => {
    const windowed = makePayment({
      id: 'pay_salary',
      kind: 'income',
      dayOfMonth: 10,
      startDate: '2026-01-10',
      windowStartDate: '2026-01-05',
    });
    expect(scheduleIncomeSequence([windowed], '2026-12-10', 2)).toEqual([]);
    expect(dueDates(scheduleIncomeSequence([{ ...windowed, windowStartDate: null }], '2026-12-10', 2)))
      .toEqual(['2026-12-10', '2027-01-10']);
  });

  it('clamps the 31st to the end of February', () => {
    const salary = makePayment({ kind: 'income', dayOfMonth: 31, startDate: '2026-01-31' });
    expect(dueDates(scheduleIncomeSequence([salary], '2026-01-31', 2))).toEqual([
      '2026-01-31',
      '2026-02-28',
    ]);
  });
});
