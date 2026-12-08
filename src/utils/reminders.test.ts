import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import dayjs from 'dayjs';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { DEFAULT_SETTINGS, type AppSettings } from '@/storage/settingsStore';
import { savePaidRegistry } from '@/storage/localStore';
import type { Payment } from '@/types';
import { occurrenceId, shiftISODate, todayISO } from '@/utils/dateEngine';
import { formatDayMonth, formatMoney } from '@/utils/format';
import { parseReminderTime, rescheduleReminders } from '@/utils/reminders';

/** In-memory AsyncStorage: the paid registry is read by the scheduler. */
jest.mock('@react-native-async-storage/async-storage', () => {
  const storage = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: (key: string): Promise<string | null> => Promise.resolve(storage.get(key) ?? null),
      setItem: (key: string, value: string): Promise<void> => {
        storage.set(key, value);
        return Promise.resolve();
      },
      removeItem: (key: string): Promise<void> => {
        storage.delete(key);
        return Promise.resolve();
      },
      multiRemove: (keys: string[]): Promise<void> => {
        for (const key of keys) {
          storage.delete(key);
        }
        return Promise.resolve();
      },
    },
  };
});

jest.mock('expo-notifications', () => ({
  __esModule: true,
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  scheduleNotificationAsync: jest.fn(async () => 'notification-id'),
}));

const scheduleNotification = jest.mocked(Notifications.scheduleNotificationAsync);

/** iOS keeps 64 pending requests; the queue leaves a little headroom. */
const IOS_PENDING_LIMIT = 60;

const SETTINGS: AppSettings = {
  ...DEFAULT_SETTINGS,
  remindersEnabled: true,
  reminderTime: '09:00',
};

function makePayment(overrides: Partial<Payment> & { id: string }): Payment {
  return {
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
    startDate: todayISO(),
    endDate: null,
    isActive: true,
    remindOnDate: false,
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

/** Charges are opt-in: without `remindEnabled` they never remind (#41). */
function charge(id: string, startDate: string, overrides: Partial<Payment> = {}): Payment {
  return makePayment({
    id,
    title: id,
    scheduleType: 'once',
    startDate,
    remindEnabled: true,
    remindDaysBefore: 3,
    ...overrides,
  });
}

function receipt(id: string, startDate: string, overrides: Partial<Payment> = {}): Payment {
  return makePayment({
    id,
    title: id,
    kind: 'income',
    scheduleType: 'once',
    startDate,
    remindOnDate: true,
    ...overrides,
  });
}

function scheduledTimes(): string[] {
  return scheduleNotification.mock.calls.map(([request]) => {
    const trigger = request.trigger as unknown as { date: Date };
    return dayjs(trigger.date).format('YYYY-MM-DD HH:mm');
  });
}

beforeEach(async () => {
  jest.clearAllMocks();
  await savePaidRegistry({});
});

describe('parseReminderTime', () => {
  it('keeps midnight instead of falling back to 09:xx', () => {
    expect(parseReminderTime('00:30')).toEqual({ hour: 0, minute: 30 });
    expect(parseReminderTime('00:00')).toEqual({ hour: 0, minute: 0 });
  });

  it('reads a regular or short time', () => {
    expect(parseReminderTime('09:00')).toEqual({ hour: 9, minute: 0 });
    expect(parseReminderTime('23:59')).toEqual({ hour: 23, minute: 59 });
    expect(parseReminderTime('9:5')).toEqual({ hour: 9, minute: 5 });
  });

  it('falls back only for a broken value', () => {
    // An empty string is not midnight: `Number('')` is 0 as well.
    expect(parseReminderTime('')).toEqual({ hour: 9, minute: 0 });
    expect(parseReminderTime('24:00')).toEqual({ hour: 9, minute: 0 });
    expect(parseReminderTime('12:60')).toEqual({ hour: 12, minute: 0 });
    expect(parseReminderTime('noon')).toEqual({ hour: 9, minute: 0 });
  });
});

describe('rescheduleReminders', () => {
  const today = todayISO();
  const at = (offset: number) => `${shiftISODate(today, offset)} 09:00`;

  it('queues the nearest reminder first and drops the past one', async () => {
    const scheduled = await rescheduleReminders(
      [
        charge('pay_late', shiftISODate(today, 10)),
        receipt('pay_salary', shiftISODate(today, 2)),
        // Due today with a 3-day lead: its moment has already passed.
        charge('pay_today', today, { remindDaysBefore: 3 }),
      ],
      SETTINGS,
    );

    expect(scheduled).toBe(2);
    expect(scheduledTimes()).toEqual([at(2), at(7)]);
  });

  it('announces a receipt on its own day and never a charge lead early', async () => {
    await rescheduleReminders(
      [
        charge('pay_rent', shiftISODate(today, 10)),
        receipt('pay_salary', shiftISODate(today, 5), { amount: 1000 }),
      ],
      SETTINGS,
    );

    const [first, second] = scheduleNotification.mock.calls.map(([request]) => request.content);
    expect(first?.title).toBe('Сегодня поступление');
    expect(first?.body).toBe(
      `pay_salary — ${formatDayMonth(shiftISODate(today, 5))} · +${formatMoney(1000)}`,
    );
    expect(second?.title).toBe('Скоро платёж');
    expect(second?.body).toBe(`pay_rent — ${formatDayMonth(shiftISODate(today, 10))}`);
  });

  it('skips paused records, charges without opt-in and receipts without a nudge', async () => {
    const scheduled = await rescheduleReminders(
      [
        charge('pay_paused', shiftISODate(today, 5), { isActive: false }),
        receipt('pay_quiet', shiftISODate(today, 5), { isActive: false }),
        charge('pay_off', shiftISODate(today, 5), { remindEnabled: false }),
        receipt('pay_silent', shiftISODate(today, 5), { remindOnDate: false }),
      ],
      SETTINGS,
    );

    expect(scheduled).toBe(0);
    expect(scheduleNotification).not.toHaveBeenCalled();
  });

  it('never reminds about an occurrence that is already paid', async () => {
    const due = shiftISODate(today, 10);
    await savePaidRegistry({
      [occurrenceId('pay_rent', due)]: { isPaid: true, paidAt: '2026-12-01T10:00:00.000Z' },
    });

    const scheduled = await rescheduleReminders([charge('pay_rent', due)], SETTINGS);

    expect(scheduled).toBe(0);
    expect(scheduleNotification).not.toHaveBeenCalled();
  });

  it('keeps the iOS budget for the nearest repeats, not the farthest ones', async () => {
    // Two daily charges inside the 60-day horizon: far more than one queue holds.
    const daily = (id: string, offset: number): Payment =>
      makePayment({
        id,
        title: id,
        scheduleType: 'interval',
        intervalValue: 1,
        intervalUnit: 'day',
        startDate: shiftISODate(today, offset),
        remindEnabled: true,
        remindDaysBefore: 1,
      });

    const scheduled = await rescheduleReminders(
      [daily('pay_a', 2), daily('pay_b', 3)],
      SETTINGS,
    );

    // 59 + 58 occurrences, each announced one day early.
    const offsets = [
      ...Array.from({ length: 59 }, (_, index) => index + 1),
      ...Array.from({ length: 58 }, (_, index) => index + 2),
    ].sort((left, right) => left - right);
    const expected = offsets.map((offset) => at(offset));
    const limit = Platform.OS === 'ios' ? IOS_PENDING_LIMIT : expected.length;

    expect(limit).toBeLessThan(expected.length);
    expect(scheduled).toBe(limit);
    expect(scheduledTimes()).toEqual(expected.slice(0, limit));
    // The farthest repeat is the one that got cut.
    expect(scheduledTimes()).not.toContain(at(59));
  });
});
