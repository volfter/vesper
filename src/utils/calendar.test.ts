import { describe, expect, it } from '@jest/globals';

import type { Payment } from '@/types';
import { formatIncomeWindow, incomeWindowLabel } from '@/utils/calendar';
import { clampDayOfMonth } from '@/utils/dateEngine';

function makeIncome(overrides: Partial<Payment> = {}): Payment {
  return {
    id: 'pay_salary',
    workspaceId: 'ws_local',
    userId: 'local',
    kind: 'income',
    title: 'Зарплата',
    amount: 50000,
    currency: 'RUB',
    variance: null,
    isApproximate: false,
    scheduleType: 'monthly_date',
    intervalValue: 1,
    intervalUnit: 'month',
    dayOfMonth: 30,
    startDate: '2026-12-30',
    endDate: null,
    isActive: true,
    remindOnDate: false,
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('formatIncomeWindow', () => {
  it('collapses a same-month range into one month suffix', () => {
    expect(formatIncomeWindow('2026-12-25', '2026-12-30')).toBe('25–30 дек');
  });

  it('keeps both months when the window crosses a month boundary', () => {
    expect(formatIncomeWindow('2026-11-28', '2026-12-03')).toBe('28 ноя – 3 дек');
  });

  it('keeps both months when the window crosses the new year', () => {
    expect(formatIncomeWindow('2026-12-29', '2027-01-02')).toBe('29 дек – 2 янв');
  });

  it('renders a single-day window as one date', () => {
    expect(formatIncomeWindow('2026-12-25', '2026-12-25')).toBe('25 дек');
  });

  it('softly orders a reversed range instead of failing', () => {
    expect(formatIncomeWindow('2026-12-30', '2026-12-25')).toBe('25–30 дек');
    expect(formatIncomeWindow('2027-01-02', '2026-12-29')).toBe('29 дек – 2 янв');
  });

  it('returns an empty string for invalid dates', () => {
    expect(formatIncomeWindow('not-a-date', '2026-12-30')).toBe('');
    expect(formatIncomeWindow('2026-12-25', '')).toBe('');
  });

  it('formats the clamped end of a short month for the 29–31 rule', () => {
    // День 31 прижимается к концу февраля; вилка форматирует уже прижатые даты.
    expect(clampDayOfMonth('2027-02-01', 31)).toBe(28);
    expect(formatIncomeWindow('2027-02-26', '2027-02-28')).toBe('26–28 фев');
    expect(clampDayOfMonth('2028-02-01', 31)).toBe(29);
    expect(formatIncomeWindow('2028-02-26', '2028-02-29')).toBe('26–29 фев');
    expect(formatIncomeWindow('2027-04-29', '2027-04-30')).toBe('29–30 апр');
  });
});

describe('incomeWindowLabel', () => {
  it('returns null for expenses even with a window field', () => {
    expect(incomeWindowLabel(makeIncome({ kind: 'expense', windowStartDate: '2026-12-25' })))
      .toBeNull();
  });

  it('returns null for an exact-date income', () => {
    expect(incomeWindowLabel(makeIncome())).toBeNull();
    expect(incomeWindowLabel(makeIncome({ windowStartDate: null }))).toBeNull();
  });

  it('labels a one-off window as a range', () => {
    expect(incomeWindowLabel(makeIncome({
      scheduleType: 'once', dayOfMonth: null, windowStartDate: '2026-12-25',
    }))).toBe('25–30 дек');
  });

  it('labels a recurring monthly window from its own anchor', () => {
    expect(incomeWindowLabel(makeIncome({
      dayOfMonth: 27, startDate: '2026-12-27', windowStartDate: '2026-12-23',
    }))).toBe('23–27 дек');
  });

  it('labels an interval window and a year-crossing window', () => {
    expect(incomeWindowLabel(makeIncome({
      scheduleType: 'interval', intervalValue: 2, intervalUnit: 'week', dayOfMonth: null,
      windowStartDate: '2026-12-25',
    }))).toBe('25–30 дек');
    expect(incomeWindowLabel(makeIncome({
      dayOfMonth: 2, startDate: '2027-01-02', windowStartDate: '2026-12-29',
    }))).toBe('29 дек – 2 янв');
  });

  it('labels the clamped February anchor of a 31st template', () => {
    expect(incomeWindowLabel(makeIncome({
      dayOfMonth: 31, startDate: '2027-02-28', windowStartDate: '2027-02-26',
    }))).toBe('26–28 фев');
  });
});
