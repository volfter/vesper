import { describe, expect, it } from '@jest/globals';

import type { Payment } from '@/types';
import {
  inclusiveDays,
  monthlyEquivalent,
  occurrenceId,
  overdueDays,
  periodEnd,
  scheduleIncomeAroundToday,
  scheduleIncomeSequence,
  scheduleOverdue,
  schedulePayments,
  scheduleUpcoming,
  shiftISODate,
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
    dayOfMonth: 15,
    startDate: '2026-08-15',
    endDate: null,
    isActive: true,
    remindOnDate: false,
    updatedAt: '2026-08-01T00:00:00.000Z',
    ...overrides,
  };
}

const dueDates = (rows: { occurrence: { dueDate: string } }[]) =>
  rows.map((row) => row.occurrence.dueDate);

describe('scheduleOverdue', () => {
  const range = { start: '2026-12-20', end: '2027-01-19' };
  const today = '2026-12-20';
  const neverPaid = () => false;

  it('collects the days skipped before the period started', () => {
    const rows = scheduleOverdue([makePayment()], range, today, neverPaid);
    expect(dueDates(rows)).toEqual([
      '2026-08-15',
      '2026-09-15',
      '2026-10-15',
      '2026-11-15',
      '2026-12-15',
    ]);
  });

  it('drops days that are already paid', () => {
    const paid = occurrenceId('pay_rent', '2026-11-15');
    const rows = scheduleOverdue([makePayment()], range, today, (id) => id === paid);
    expect(dueDates(rows)).toEqual([
      '2026-08-15',
      '2026-09-15',
      '2026-10-15',
      '2026-12-15',
    ]);
  });

  it('keeps the whole unpaid history instead of cutting it at 60 days', () => {
    const rows = scheduleOverdue(
      [makePayment({ startDate: '2020-01-15' })],
      range,
      today,
      neverPaid,
    );
    // С января 2020 по декабрь 2026: 7 лет ежемесячных долгов.
    const dates = dueDates(rows);
    expect(dates).toHaveLength(84);
    expect(dates[0]).toBe('2020-01-15');
    expect(dates.at(-1)).toBe('2026-12-15');
  });

  it('stays capped at the newest 1000 occurrences of a long schedule', () => {
    const monthly = scheduleOverdue(
      [makePayment({ startDate: '1900-01-15' })],
      range,
      today,
      neverPaid,
    );
    expect(monthly).toHaveLength(1000);
    expect(dueDates(monthly)[0]).toBe('1943-09-15');
    expect(dueDates(monthly).at(-1)).toBe('2026-12-15');

    const daily = scheduleOverdue(
      [
        makePayment({
          scheduleType: 'interval',
          intervalValue: 1,
          intervalUnit: 'day',
          dayOfMonth: null,
          startDate: '1900-01-01',
        }),
      ],
      range,
      today,
      neverPaid,
    );
    expect(daily).toHaveLength(1000);
    expect(dueDates(daily).at(-1)).toBe('2026-12-19');
  });

  it('still lists recent unpaid days while the period is ahead', () => {
    const rows = scheduleOverdue(
      [makePayment()],
      { start: '2027-01-05', end: '2027-02-04' },
      today,
      neverPaid,
    );
    // Хвост заканчивается вчера, поэтому никогда не заходит в тот будущий период.
    expect(dueDates(rows)).toEqual([
      '2026-08-15',
      '2026-09-15',
      '2026-10-15',
      '2026-11-15',
      '2026-12-15',
    ]);
  });

  it('keeps the unpaid history of a paused payment and marks it paused', () => {
    const rows = scheduleOverdue([makePayment({ isActive: false })], range, today, neverPaid);
    expect(dueDates(rows)).toEqual([
      '2026-08-15',
      '2026-09-15',
      '2026-10-15',
      '2026-11-15',
      '2026-12-15',
    ]);
    expect(rows.every((row) => row.payment.isActive === false)).toBe(true);
  });

  it('stops at the end date of a finished schedule', () => {
    const rows = scheduleOverdue(
      [makePayment({ endDate: '2026-10-15' })],
      range,
      today,
      neverPaid,
    );
    expect(dueDates(rows)).toEqual(['2026-08-15', '2026-09-15', '2026-10-15']);
  });

  it('summarizes paused debts only when asked explicitly', () => {
    const rows = scheduleOverdue([makePayment({ isActive: false })], range, today, neverPaid);
    expect(summarizeOccurrences(rows, today)).toMatchObject({
      totalCount: 0,
      overdueCount: 0,
      overdueTotal: 0,
    });
    expect(summarizeOccurrences(rows, today, { includeInactive: true })).toMatchObject({
      totalCount: 5,
      overdueCount: 5,
      overdueTotal: 150000,
    });
  });
});

describe('scheduleUpcoming', () => {
  const neverPaid = () => false;
  const today = '2026-12-20';

  it('looks past the end of a finished period', () => {
    const rows = scheduleUpcoming(
      [makePayment()],
      { start: '2026-11-20', end: '2026-12-19' },
      today,
      neverPaid,
    );
    expect(dueDates(rows)).toEqual(['2027-01-15', '2027-02-15']);
  });

  it('starts the day after the current period', () => {
    const rows = scheduleUpcoming(
      [makePayment()],
      { start: '2026-12-20', end: '2027-01-19' },
      today,
      neverPaid,
    );
    expect(dueDates(rows)).toEqual(['2027-02-15']);
  });

  it('ignores payments outside the horizon', () => {
    const once = makePayment({
      scheduleType: 'once',
      startDate: '2027-06-01',
      dayOfMonth: null,
    });
    const rows = scheduleUpcoming(
      [once],
      { start: '2026-12-20', end: '2027-01-19' },
      today,
      neverPaid,
    );
    expect(rows).toEqual([]);
  });

  it('drops days that are already paid', () => {
    const paid = occurrenceId('pay_rent', '2027-01-15');
    const rows = scheduleUpcoming(
      [makePayment()],
      { start: '2026-11-20', end: '2026-12-19' },
      today,
      (id) => id === paid,
    );
    expect(dueDates(rows)).toEqual(['2027-02-15']);
  });
});

describe('income occurrences around today', () => {
  const today = '2026-12-09';
  const income = (overrides: Partial<Payment> = {}) => makePayment({ kind: 'income', ...overrides });

  it('ignores expenses and inactive income', () => {
    expect(scheduleIncomeAroundToday([], today)).toEqual({ nextIncome: null, lastIncome: null });
    expect(scheduleIncomeAroundToday([makePayment(), income({ isActive: false })], today))
      .toEqual({ nextIncome: null, lastIncome: null });
  });

  it('selects the closest dates across unsorted entries and includes today only as next', () => {
    const once = (id: string, startDate: string) => income({ id, startDate, scheduleType: 'once' });
    const result = scheduleIncomeAroundToday([
      once('future', '2026-12-15'), once('old', '2026-11-01'),
      once('today', today), once('yesterday', '2026-12-08'),
    ], today);
    expect(result.nextIncome?.occurrence.dueDate).toBe(today);
    expect(result.nextIncome?.payment.id).toBe('today');
    expect(result.lastIncome?.occurrence.dueDate).toBe('2026-12-08');
  });

  it.each([
    ['2020-01-01', 'lastIncome', 'nextIncome'],
    ['2030-01-01', 'nextIncome', 'lastIncome'],
  ] as const)('finds a lone receipt on %s beyond the tail horizon', (startDate, present, absent) => {
    const result = scheduleIncomeAroundToday([income({ scheduleType: 'once', startDate, amount: null })], today);
    expect(result[present]?.occurrence.dueDate).toBe(startDate);
    expect(result[present]?.payment.amount).toBeNull();
    expect(result[absent]).toBeNull();
  });

  it('retains the final occurrence of an ended monthly schedule', () => {
    const result = scheduleIncomeAroundToday([income({ endDate: '2026-09-15' })], today);
    expect(result.nextIncome).toBeNull();
    expect(result.lastIncome?.occurrence.dueDate).toBe('2026-09-15');
  });

  it('does not invent occurrences before a future schedule starts', () => {
    const result = scheduleIncomeAroundToday([income({ startDate: '2030-12-20', dayOfMonth: 15 })], today);
    expect(result.nextIncome?.occurrence.dueDate).toBe('2031-01-15');
    expect(result.lastIncome).toBeNull();
  });

  it('finds recent daily income without hitting the history occurrence cap', () => {
    const result = scheduleIncomeAroundToday([income({
      scheduleType: 'interval', intervalUnit: 'day', startDate: '2000-01-01',
    })], today);
    expect(result.nextIncome?.occurrence.dueDate).toBe(today);
    expect(result.lastIncome?.occurrence.dueDate).toBe('2026-12-08');
  });

  it.each([
    ['day', 3, '2026-12-01', '2026-12-07', '2026-12-10'],
    ['week', 2, '2026-11-25', '2026-11-25', '2026-12-09'],
    ['month', 3, '2026-01-31', '2026-10-31', '2027-01-31'],
    ['year', 2, '2024-02-29', '2026-02-28', '2028-02-29'],
  ] as const)('honors %s interval anchors and long cycles', (intervalUnit, intervalValue, startDate, last, next) => {
    const result = scheduleIncomeAroundToday([income({
      scheduleType: 'interval', intervalUnit, intervalValue, startDate,
    })], today);
    expect(result.lastIncome?.occurrence.dueDate).toBe(last);
    expect(result.nextIncome?.occurrence.dueDate).toBe(next);
  });

  it.each(['monthly_date', 'interval'] as const)('keeps month-end clamping for %s', (scheduleType) => {
    const payment = income({ scheduleType, startDate: '2027-01-31', dayOfMonth: 31 });
    const onFebruary = scheduleIncomeAroundToday([payment], '2027-02-28');
    expect(onFebruary.lastIncome?.occurrence.dueDate).toBe('2027-01-31');
    expect(onFebruary.nextIncome?.occurrence.dueDate).toBe('2027-02-28');
    const onMarch = scheduleIncomeAroundToday([payment], '2027-03-01');
    expect(onMarch.lastIncome?.occurrence.dueDate).toBe('2027-02-28');
    expect(onMarch.nextIncome?.occurrence.dueDate).toBe('2027-03-31');
  });

  it('respects an interval stop date even when the final receipt is years ago', () => {
    const result = scheduleIncomeAroundToday([income({
      scheduleType: 'interval', intervalUnit: 'year', intervalValue: 2,
      startDate: '2020-02-29', endDate: '2024-02-28',
    })], today);
    expect(result.lastIncome?.occurrence.dueDate).toBe('2022-02-28');
    expect(result.nextIncome).toBeNull();
  });

  it('breaks same-day ties consistently regardless of input order', () => {
    const payments = [income({ id: 'b' }), income({ id: 'a' })];
    const result = scheduleIncomeAroundToday(payments, today);
    expect(result.nextIncome?.payment.id).toBe('a');
    expect(result.lastIncome?.payment.id).toBe('a');
    expect(scheduleIncomeAroundToday([...payments].reverse(), today)).toEqual(result);
  });
});

describe('income sequence ahead of today', () => {
  const today = '2026-12-09';
  const income = (overrides: Partial<Payment> = {}) => makePayment({ kind: 'income', ...overrides });
  const once = (id: string, startDate: string) => income({ id, startDate, scheduleType: 'once' });

  it('orders the nearest receipts across unsorted entries and caps the list', () => {
    const rows = scheduleIncomeSequence(
      [once('late', '2026-12-30'), once('today', today), once('soon', '2026-12-15')],
      today,
      2,
    );
    expect(dueDates(rows)).toEqual([today, '2026-12-15']);
    expect(rows.map((row) => row.payment.id)).toEqual(['today', 'soon']);
  });

  it('skips expenses, paused receipts and receipts already behind today', () => {
    const rows = scheduleIncomeSequence(
      [
        makePayment(),
        income({ isActive: false }),
        once('old', '2026-11-01'),
        income({ id: 'monthly', startDate: '2026-12-20', dayOfMonth: 20 }),
      ],
      today,
    );
    expect(dueDates(rows)).toEqual(['2026-12-20', '2027-01-20', '2027-02-20']);
  });

  it('returns an empty sequence when nothing is scheduled ahead', () => {
    expect(scheduleIncomeSequence([], today)).toEqual([]);
    expect(scheduleIncomeSequence([income({ endDate: '2026-09-15' })], today)).toEqual([]);
  });
});

describe('payment form schedule regressions', () => {
  it('offsets future selected dates, including repeated quick-chip taps', () => {
    const first = shiftISODate('2027-01-30', 7);
    expect(first).toBe('2027-02-06');
    expect(shiftISODate(first, 7)).toBe('2027-02-13');
    expect(shiftISODate('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('excludes paused definitions from the active period and monthly load', () => {
    const payment = makePayment({ isActive: false });
    expect(schedulePayments([payment], { start: '2026-12-01', end: '2026-12-31' })).toEqual([]);
    expect(monthlyEquivalent(payment)).toBeNull();
  });

  it('keeps the stop date inclusive and month-end binding stable', () => {
    const rows = schedulePayments(
      [makePayment({ dayOfMonth: 31, startDate: '2027-01-31', endDate: '2027-03-31' })],
      { start: '2027-01-01', end: '2027-05-01' },
    );
    expect(dueDates(rows)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
  });

  it('does not treat the expected rule amount as a confirmed charge amount', () => {
    const rows = schedulePayments([makePayment({ isApproximate: true, variance: 1000 })], {
      start: '2026-12-01',
      end: '2027-01-31',
    });
    expect(rows.map((row) => row.occurrence.actualAmount)).toEqual([null, null]);
    const firstId = rows[0]?.occurrence.id;
    const confirmed = rows.map((row) =>
      row.occurrence.id === firstId
        ? { ...row, occurrence: { ...row.occurrence, actualAmount: 31000 } }
        : row,
    );
    const summary = summarizeOccurrences(confirmed, '2026-12-01');
    expect(summary.remainingTotal).toBe(61000);
    expect(summary.remainingMin).toBe(60000);
    expect(summary.remainingMax).toBe(62000);
    expect(confirmed[1]?.occurrence.actualAmount).toBeNull();
    expect(confirmed[0]?.payment.amount).toBe(30000);
  });

  it('removes approximation and spread once the only charge is confirmed', () => {
    const rows = schedulePayments([makePayment({ isApproximate: true, variance: 1000 })], {
      start: '2026-12-01',
      end: '2026-12-31',
    });
    const first = rows[0];
    if (!first) throw new Error('Expected a December occurrence');
    first.occurrence.actualAmount = 32000;
    const summary = summarizeOccurrences(rows, '2026-12-01');
    expect(summary.hasApproximateAmounts).toBe(false);
    expect(summary.hasVariances).toBe(false);
    expect(summary.remainingMin).toBe(32000);
    expect(summary.remainingMax).toBe(32000);
    first.occurrence.actualAmount = null;
    expect(summarizeOccurrences(rows, '2026-12-01').remainingTotal).toBe(30000);
  });

  it('never counts a paused row as debt even if supplied directly', () => {
    const rows = schedulePayments([makePayment()], { start: '2026-12-01', end: '2026-12-31' });
    const paused = rows.map((row) => ({ ...row, payment: { ...row.payment, isActive: false } }));
    expect(summarizeOccurrences(paused, '2026-12-20')).toMatchObject({
      totalCount: 0,
      remainingCount: 0,
      remainingTotal: 0,
      overdueCount: 0,
      overdueTotal: 0,
    });
  });
});

describe('monthly estimates respect schedule end dates', () => {
  it.each(['monthly_date', 'interval'] as const)('excludes ended %s schedules without deleting their history', (scheduleType) => {
    const payment = makePayment({ scheduleType, endDate: '2026-12-15' });
    expect(monthlyEquivalent(payment, '2026-12-16')).toBeNull();
    expect(monthlyEquivalent(payment, '2026-12-15')).toBe(30000);
    expect(monthlyEquivalent(payment, '2026-12-14')).toBe(30000);
    expect(dueDates(schedulePayments([payment], { start: '2026-12-01', end: '2026-12-31' })))
      .toEqual(['2026-12-15']);
  });

  it.each([
    ['day', 2, 450000], ['week', 2, 65000], ['month', 3, 10000], ['year', 2, 1250],
  ] as const)('keeps ongoing %s interval estimates and excludes them once ended', (intervalUnit, intervalValue, expected) => {
    const payment = makePayment({ scheduleType: 'interval', intervalUnit, intervalValue });
    expect(monthlyEquivalent(payment, '2026-12-09')).toBe(expected);
    expect(monthlyEquivalent({ ...payment, endDate: '2026-12-08' }, '2026-12-09')).toBeNull();
  });

  it('keeps one-off and unpriced definitions outside recurring totals', () => {
    expect(monthlyEquivalent(makePayment({ scheduleType: 'once' }), '2026-12-09')).toBeNull();
    expect(monthlyEquivalent(makePayment({ amount: null }), '2026-12-09')).toBeNull();
  });
});

describe('overdueDays', () => {
  it('counts whole days and never drops below one', () => {
    expect(overdueDays('2026-12-07', '2026-12-08')).toBe(1);
    expect(overdueDays('2026-11-28', '2026-12-08')).toBe(10);
    expect(overdueDays('2026-12-08', '2026-12-08')).toBe(1);
  });
});

describe('month-end and leap-year roll', () => {
  it('clamps a 31st anchor to February and restores it in March', () => {
    const rows = schedulePayments(
      [makePayment({ dayOfMonth: 31, startDate: '2027-01-31' })],
      { start: '2027-02-01', end: '2027-03-31' },
    );
    expect(dueDates(rows)).toEqual(['2027-02-28', '2027-03-31']);
  });

  it('keeps a 31st anchor on the 29th of a leap February', () => {
    const rows = schedulePayments(
      [makePayment({ dayOfMonth: 31, startDate: '2028-01-31' })],
      { start: '2028-01-01', end: '2028-03-31' },
    );
    expect(dueDates(rows)).toEqual(['2028-01-31', '2028-02-29', '2028-03-31']);
  });

  it('does not chain the clamped day into later months of an interval', () => {
    const rows = schedulePayments(
      [
        makePayment({
          scheduleType: 'interval',
          intervalValue: 1,
          intervalUnit: 'month',
          dayOfMonth: null,
          startDate: '2026-01-31',
        }),
      ],
      { start: '2026-01-01', end: '2026-04-30' },
    );
    // 31 → 28 → 31 → 30: повторно используется якорный день, а не предыдущее прижатие.
    expect(dueDates(rows)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  });

  it('keeps a 29 February yearly anchor on the 28th and the 29th again', () => {
    const rows = schedulePayments(
      [
        makePayment({
          scheduleType: 'interval',
          intervalValue: 1,
          intervalUnit: 'year',
          dayOfMonth: null,
          startDate: '2028-02-29',
        }),
      ],
      { start: '2028-01-01', end: '2032-03-01' },
    );
    expect(dueDates(rows)).toEqual([
      '2028-02-29',
      '2029-02-28',
      '2030-02-28',
      '2031-02-28',
      '2032-02-29',
    ]);
  });
});

describe('inclusive period bounds', () => {
  it('counts both bounds of a period', () => {
    expect(inclusiveDays('2026-12-09', '2026-12-09')).toBe(1);
    expect(inclusiveDays('2026-12-09', '2026-12-22')).toBe(14);
    expect(inclusiveDays('2026-12-01', '2026-12-31')).toBe(31);
    expect(inclusiveDays('2028-02-01', '2028-02-29')).toBe(29);
    expect(inclusiveDays('2026-12-22', '2026-12-09')).toBe(1);
  });

  it('lands the last day of a window inside the counted span', () => {
    expect(periodEnd('2026-12-09', 14)).toBe('2026-12-22');
    expect(inclusiveDays('2026-12-09', periodEnd('2026-12-09', 14))).toBe(14);
    expect(periodEnd('2026-12-09', 1)).toBe('2026-12-09');
    expect(periodEnd('2028-02-20', 10)).toBe('2028-02-29');
  });

  it('includes occurrences exactly on both edges of the range', () => {
    const range = { start: '2026-12-09', end: '2026-12-22' };
    const onStart = makePayment({
      id: 'start',
      scheduleType: 'once',
      dayOfMonth: null,
      startDate: range.start,
    });
    const onEnd = makePayment({
      id: 'end',
      scheduleType: 'once',
      dayOfMonth: null,
      startDate: range.end,
    });
    const after = makePayment({
      id: 'after',
      scheduleType: 'once',
      dayOfMonth: null,
      startDate: '2026-12-23',
    });
    expect(dueDates(schedulePayments([onStart, onEnd, after], range))).toEqual([
      '2026-12-09',
      '2026-12-22',
    ]);
  });
});

describe('overdue tail versus the period itself', () => {
  const payment = makePayment({ dayOfMonth: 10, startDate: '2026-10-10' });
  const neverPaid = () => false;

  it('keeps the start day inside the period and never duplicates it', () => {
    const range = { start: '2026-12-10', end: '2026-12-24' };
    const overdue = scheduleOverdue([payment], range, range.start, neverPaid);
    const period = schedulePayments([payment], range);
    expect(dueDates(overdue)).toEqual(['2026-10-10', '2026-11-10']);
    expect(dueDates(period)).toEqual(['2026-12-10']);
    const ids = [...overdue, ...period].map((row) => row.occurrence.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('leaves the in-period past days to the period when its start is behind today', () => {
    const fifth = makePayment({ id: 'pay_fifth', dayOfMonth: 5, startDate: '2026-10-05' });
    const range = { start: '2026-12-01', end: '2026-12-24' };
    const today = '2026-12-10';
    const overdue = scheduleOverdue([fifth], range, today, neverPaid);
    const period = schedulePayments([fifth], range);
    // Хвост останавливается за день до периода…
    expect(dueDates(overdue)).toEqual(['2026-10-05', '2026-11-05']);
    // …а собственные дни декабря остаются в периоде, включая прошедшие.
    expect(dueDates(period)).toEqual(['2026-12-05']);
    expect(summarizeOccurrences(period, today).overdueCount).toBe(1);
  });
});
