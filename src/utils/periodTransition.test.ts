import { describe, expect, it } from '@jest/globals';

import {
  resolveNewPeriodPlan,
  type ChargeWindowRow,
  type NewPeriodInput,
} from '@/utils/periodTransition';

const TODAY = '2026-12-10';
const RANGE = { start: '2026-12-05', end: '2026-12-18' };

const charge = (dueDate: string, isPaid: boolean): ChargeWindowRow => ({ dueDate, isPaid });

const plan = (overrides: Partial<NewPeriodInput> = {}) =>
  resolveNewPeriodPlan({
    today: TODAY,
    range: RANGE,
    nextIncomeDate: null,
    followingIncomeDate: null,
    charges: [],
    ...overrides,
  });

describe('new period plate: receipt scenarios', () => {
  it('opens the window from a landed receipt and closes it on the next one', () => {
    expect(plan({ nextIncomeDate: '2026-12-10', followingIncomeDate: '2026-12-25' })).toEqual({
      mode: 'start',
      incomeDate: '2026-12-10',
      followingIncomeDate: '2026-12-25',
      targetStart: '2026-12-10',
      targetEnd: '2026-12-25',
      opensSheet: false,
    });
  });

  it('falls back to the default window and opens the sheet without a next receipt', () => {
    expect(plan({ nextIncomeDate: '2026-12-10' })).toEqual({
      mode: 'start',
      incomeDate: '2026-12-10',
      followingIncomeDate: null,
      targetStart: '2026-12-10',
      targetEnd: '2026-12-23',
      opensSheet: true,
    });
  });

  it('stretches a window that already starts on the receipt', () => {
    expect(
      plan({
        range: { start: '2026-12-10', end: '2026-12-18' },
        nextIncomeDate: '2026-12-10',
        followingIncomeDate: '2026-12-25',
      }),
    ).toEqual({
      mode: 'extend',
      incomeDate: '2026-12-10',
      followingIncomeDate: '2026-12-25',
      targetStart: '2026-12-10',
      targetEnd: '2026-12-25',
      opensSheet: false,
    });
  });

  it('stays quiet while the receipt day is still ahead', () => {
    expect(
      plan({
        nextIncomeDate: '2026-12-20',
        followingIncomeDate: '2027-01-05',
        charges: [charge('2026-12-12', false)],
      }),
    ).toBeNull();
  });

  it('stays quiet when the window already runs from one receipt to the next', () => {
    expect(
      plan({
        range: { start: '2026-12-10', end: '2026-12-25' },
        nextIncomeDate: '2026-12-10',
        followingIncomeDate: '2026-12-25',
        charges: [charge('2026-12-12', false)],
      }),
    ).toBeNull();
  });

  it('prefers the receipt window over a settled one', () => {
    const settled = plan({
      nextIncomeDate: '2026-12-10',
      followingIncomeDate: '2026-12-25',
      charges: [charge('2026-12-08', true)],
    });
    expect(settled?.mode).toBe('start');
  });
});

describe('new period plate: settled and expired windows', () => {
  it('offers a fresh window when only the window charges are settled', () => {
    expect(
      plan({
        charges: [
          charge('2026-12-01', false),
          charge('2026-12-07', true),
          charge('2026-12-15', true),
        ],
      }),
    ).toEqual({
      mode: 'fresh',
      targetStart: TODAY,
      targetEnd: '2026-12-18',
      opensSheet: true,
    });
  });

  it('counts the bounds themselves and ignores debts on both sides of the window', () => {
    const started = plan({
      charges: [
        charge('2026-12-04', false),
        charge('2026-12-05', true),
        charge('2026-12-18', true),
        charge('2026-12-19', false),
      ],
    });
    expect(started?.mode).toBe('fresh');
  });

  it('restarts from today once the window itself is over', () => {
    expect(
      plan({
        today: '2026-12-19',
        charges: [charge('2026-12-07', false)],
      }),
    ).toEqual({
      mode: 'fresh',
      targetStart: '2026-12-19',
      targetEnd: '2027-01-01',
      opensSheet: true,
    });
  });

  it('keeps the current end while it is still ahead on the last day', () => {
    const last = plan({ today: '2026-12-18', charges: [charge('2026-12-18', true)] });
    expect(last).toMatchObject({ mode: 'fresh', targetStart: '2026-12-18', targetEnd: '2026-12-18' });
  });

  it('stays quiet while the window has no charges', () => {
    expect(plan()).toBeNull();
  });

  it('does not treat overdue debts as window charges', () => {
    expect(plan({ charges: [charge('2026-12-01', false)] })).toBeNull();
  });

  it('stays quiet while a window charge is still unpaid', () => {
    expect(
      plan({
        charges: [
          charge('2026-12-01', false),
          charge('2026-12-08', true),
          charge('2026-12-16', false),
        ],
      }),
    ).toBeNull();
  });
});
