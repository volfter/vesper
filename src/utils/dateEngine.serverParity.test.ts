import { describe, expect, it } from '@jest/globals';

import type { Payment } from '@/types';
import { scheduleDueDates as appScheduleDueDates } from '@/utils/dateEngine';
import {
  normalizeClock,
  parseClock,
  safeTimeZone,
  scheduleDueDates as serverScheduleDueDates,
  zonedTodayISO,
  zonedWallTimeToMs,
  type ScheduleSpec,
} from '../../supabase/functions/_shared/schedule';

/**
 * Диспетчер Telegram работает без онлайн-устройства, поэтому несёт свою копию
 * правил расписания. Эти тесты фиксируют оба движка на одинаковых ответах:
 * изменение с одной стороны без другой упадёт здесь, а не отправит напоминание
 * на дату, которой приложение не показывает.
 */

const HOUR = 3_600_000;

function spec(
  overrides: Partial<ScheduleSpec> & Pick<ScheduleSpec, 'scheduleType' | 'startDate'>,
): ScheduleSpec {
  return {
    intervalValue: 1,
    intervalUnit: 'month',
    dayOfMonth: null,
    endDate: null,
    ...overrides,
  };
}

/** Приложение читает весь платёж; здесь важна только половина с расписанием. */
function payment(schedule: ScheduleSpec): Payment {
  return {
    id: 'pay_parity',
    workspaceId: 'ws_parity',
    userId: 'user_parity',
    kind: 'expense',
    title: 'Parity',
    amount: null,
    currency: 'RUB',
    variance: null,
    isApproximate: false,
    isActive: true,
    remindOnDate: false,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...schedule,
  };
}

function appDates(schedule: ScheduleSpec, start: string, end: string): string[] {
  return appScheduleDueDates(payment(schedule), { start, end }).map((date) => date.format('YYYY-MM-DD'));
}

type DateRangeCase = readonly [string, string];
type ScheduleCase = readonly [string, ScheduleSpec];

const RANGES: readonly DateRangeCase[] = [
  ['2026-01-01', '2026-12-31'],
  ['2026-02-01', '2026-03-31'],
  ['2026-06-15', '2026-08-02'],
  ['2025-11-20', '2026-02-10'],
  ['2026-05-01', '2026-05-01'],
];

const CASES: readonly ScheduleCase[] = [
  ['a one-off entry', spec({ scheduleType: 'once', startDate: '2026-03-10' })],
  [
    'a monthly entry on the 31st',
    spec({ scheduleType: 'monthly_date', startDate: '2026-01-31', dayOfMonth: 31 }),
  ],
  [
    'a monthly entry that derives its day from the start',
    spec({ scheduleType: 'monthly_date', startDate: '2026-01-15' }),
  ],
  [
    'a monthly entry that stops mid-year',
    spec({
      scheduleType: 'monthly_date',
      startDate: '2026-01-05',
      dayOfMonth: 20,
      endDate: '2026-07-31',
    }),
  ],
  [
    'an every-3-days entry',
    spec({
      scheduleType: 'interval',
      startDate: '2026-01-05',
      intervalValue: 3,
      intervalUnit: 'day',
    }),
  ],
  [
    'an every-2-weeks entry',
    spec({
      scheduleType: 'interval',
      startDate: '2026-01-05',
      intervalValue: 2,
      intervalUnit: 'week',
    }),
  ],
  [
    'a monthly interval anchored to the 31st',
    spec({ scheduleType: 'interval', startDate: '2026-01-31', intervalUnit: 'month' }),
  ],
  [
    'a yearly interval that starts on a leap day',
    spec({ scheduleType: 'interval', startDate: '2024-02-29', intervalUnit: 'year' }),
  ],
  [
    'an interval that stops in June',
    spec({
      scheduleType: 'interval',
      startDate: '2026-01-10',
      intervalUnit: 'month',
      endDate: '2026-06-30',
    }),
  ],
];

describe('schedule parity between the app and the dispatcher', () => {
  for (const [name, schedule] of CASES) {
    it(`keeps the same due dates for ${name}`, () => {
      for (const [start, end] of RANGES) {
        expect(serverScheduleDueDates(schedule, start, end)).toEqual(appDates(schedule, start, end));
      }
    });
  }

  it('clamps the month end to the last day on both sides', () => {
    const monthly = spec({ scheduleType: 'monthly_date', startDate: '2026-01-31', dayOfMonth: 31 });
    const expected = ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30'];

    expect(serverScheduleDueDates(monthly, '2026-01-01', '2026-04-30')).toEqual(expected);
    expect(appDates(monthly, '2026-01-01', '2026-04-30')).toEqual(expected);
  });

  it('stops at the end date on both sides', () => {
    const monthly = spec({
      scheduleType: 'monthly_date',
      startDate: '2026-01-31',
      dayOfMonth: 31,
      endDate: '2026-02-28',
    });

    expect(serverScheduleDueDates(monthly, '2026-01-01', '2026-12-31')).toEqual([
      '2026-01-31',
      '2026-02-28',
    ]);
    expect(appDates(monthly, '2026-01-01', '2026-12-31')).toEqual(['2026-01-31', '2026-02-28']);
  });

  it('returns nothing for a reversed or pre-anchor range on both sides', () => {
    const once = spec({ scheduleType: 'once', startDate: '2026-05-20' });

    expect(serverScheduleDueDates(once, '2026-06-01', '2026-05-01')).toEqual([]);
    expect(appDates(once, '2026-06-01', '2026-05-01')).toEqual([]);
    expect(serverScheduleDueDates(once, '2026-01-01', '2026-05-19')).toEqual([]);
    expect(appDates(once, '2026-01-01', '2026-05-19')).toEqual([]);
  });
});

describe('dispatcher time zone helpers', () => {
  it('resolves a wall clock to the right instant, DST included', () => {
    // Москва держит UTC+3 весь год; Берлин переходит между +1 и +2.
    expect(zonedWallTimeToMs('2026-12-15', '09:00', 'Europe/Moscow')).toBe(
      Date.UTC(2026, 11, 15, 6, 0),
    );
    expect(zonedWallTimeToMs('2026-07-01', '09:00', 'Europe/Berlin')).toBe(
      Date.UTC(2026, 6, 1, 7, 0),
    );
    expect(zonedWallTimeToMs('2026-01-15', '09:00', 'Europe/Berlin')).toBe(
      Date.UTC(2026, 0, 15, 8, 0),
    );
  });

  it('reads the calendar day of the user, not of the server', () => {
    // 22:30 UTC в Москве уже следующий день, а в Нью-Йорке всё ещё тот же.
    expect(zonedTodayISO(Date.UTC(2026, 11, 14, 22, 30), 'Europe/Moscow')).toBe('2026-12-15');
    expect(zonedTodayISO(Date.UTC(2026, 11, 15, 2, 30), 'Europe/Moscow')).toBe('2026-12-15');
    expect(zonedTodayISO(Date.UTC(2026, 11, 14, 22, 30), 'America/New_York')).toBe('2026-12-14');
    expect(zonedTodayISO(Date.UTC(2026, 11, 15) + HOUR, 'UTC')).toBe('2026-12-15');
  });

  it('falls back to UTC for an unknown zone and to 09:00 for a broken clock', () => {
    expect(safeTimeZone('Mars/Olympus')).toBe('UTC');
    expect(safeTimeZone(null)).toBe('UTC');
    expect(safeTimeZone('Europe/Moscow')).toBe('Europe/Moscow');
    expect(parseClock('24:00')).toBeNull();
    expect(parseClock('9:5')).toEqual({ hour: 9, minute: 5 });
    expect(normalizeClock('')).toBe('09:00');
    expect(normalizeClock('7:05')).toBe('07:05');
  });

  it('rejects an impossible wall clock instead of guessing', () => {
    expect(zonedWallTimeToMs('2026-02-30', '09:00', 'UTC')).toBeNull();
    expect(zonedWallTimeToMs('2026-12-15', '9:00:00', 'UTC')).toBeNull();
  });
});
