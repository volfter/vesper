import { describe, expect, it } from '@jest/globals';

import type { Payment } from '@/types';
import { occurrenceId, scheduleOverdue, scheduleUpcoming } from '@/utils/dateEngine';

function makePayment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: 'pay_rent',
    workspaceId: 'ws_local',
    userId: 'local',
    kind: 'expense',
    title: 'Аренда',
    amount: 30000,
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
    expect(dueDates(rows)).toEqual(['2026-11-15', '2026-12-15']);
  });

  it('drops days that are already paid', () => {
    const paid = occurrenceId('pay_rent', '2026-11-15');
    const rows = scheduleOverdue([makePayment()], range, today, (id) => id === paid);
    expect(dueDates(rows)).toEqual(['2026-12-15']);
  });

  it('stops at the tail horizon instead of the whole history', () => {
    const rows = scheduleOverdue(
      [makePayment({ startDate: '2020-01-15' })],
      range,
      today,
      neverPaid,
    );
    expect(dueDates(rows)).toEqual(['2026-11-15', '2026-12-15']);
  });

  it('still lists recent unpaid days while the period is ahead', () => {
    const rows = scheduleOverdue(
      [makePayment()],
      { start: '2027-01-05', end: '2027-02-04' },
      today,
      neverPaid,
    );
    // The tail ends at yesterday, so it never reaches into that future period.
    expect(dueDates(rows)).toEqual(['2026-11-15', '2026-12-15']);
  });

  it('skips paused payments', () => {
    const rows = scheduleOverdue([makePayment({ isActive: false })], range, today, neverPaid);
    expect(rows).toEqual([]);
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
    const rows = scheduleUpcoming([once], { start: '2026-12-20', end: '2027-01-19' }, today, neverPaid);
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
