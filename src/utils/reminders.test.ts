import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import dayjs from 'dayjs';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { DEFAULT_SETTINGS, type AppSettings } from '@/storage/settingsStore';
import { savePaidRegistry } from '@/storage/localStore';
import type { Payment } from '@/types';
import { occurrenceId, shiftISODate, todayISO } from '@/utils/dateEngine';
import { formatDayMonth, formatMoney } from '@/utils/format';
import { cancelReminders, parseReminderTime, rescheduleReminders } from '@/utils/reminders';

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
const cancelNotifications = jest.mocked(Notifications.cancelAllScheduledNotificationsAsync);
const getPermissions = jest.mocked(Notifications.getPermissionsAsync);
const grantedPermission = { granted: true } as Notifications.NotificationPermissionsStatus;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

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
    currency: 'RUB',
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
  scheduleNotification.mockReset().mockResolvedValue('notification-id');
  cancelNotifications.mockReset().mockResolvedValue(undefined);
  getPermissions.mockReset().mockResolvedValue(grantedPermission);
  await savePaidRegistry({});
});
afterEach(async () => {
  await cancelReminders();
  jest.restoreAllMocks();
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

  it('keeps expense and income currencies in notification amounts', async () => {
    await rescheduleReminders([
      charge('rent', shiftISODate(today, 10), { amount: 100, currency: 'EUR' }),
      receipt('salary', shiftISODate(today, 5), { amount: 1000, currency: 'USD' }),
    ], SETTINGS);
    const [income, expense] = scheduleNotification.mock.calls.map(([request]) => request.content);
    expect(income?.body).toContain(`+${formatMoney(1000, 'USD')}`);
    expect(expense?.body).toContain(formatMoney(100, 'EUR'));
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

  it('uses live paid and unpaid snapshots instead of stale persisted marks', async () => {
    const due = shiftISODate(today, 10);
    const entry = charge('rent', due);
    const paid = { [occurrenceId(entry.id, due)]: { isPaid: true, paidAt: null } };
    expect(await rescheduleReminders([entry], SETTINGS, paid)).toBe(0);
    expect(scheduleNotification).not.toHaveBeenCalled();
    await savePaidRegistry(paid);
    expect(await rescheduleReminders([entry], SETTINGS, {})).toBe(1);
    expect(scheduleNotification).toHaveBeenCalledTimes(1);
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

describe('serialized reminder rebuilds', () => {
  const due = shiftISODate(todayISO(), 10);

  it.each(['cancellation', 'permission', 'storage'] as const)('discards stale work after delayed %s and coalesces queued requests', async (stage) => {
    const entered = deferred<void>();
    const release = deferred<void>();
    const wait = async () => { entered.resolve(); await release.promise; };
    if (stage === 'cancellation') {
      cancelNotifications.mockImplementationOnce(wait);
    } else if (stage === 'permission') {
      getPermissions.mockImplementationOnce(async () => { await wait(); return grantedPermission; });
    } else {
      const getItem = AsyncStorage.getItem;
      jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key) => {
        if (key === 'vesper/paid-occurrences/v1') await wait();
        return getItem(key);
      });
    }
    const old = rescheduleReminders([charge('old', due)], SETTINGS);
    await entered.promise;
    const skipped = rescheduleReminders([charge('skipped', due)], SETTINGS, {});
    const latest = rescheduleReminders([charge('latest', due)], SETTINGS, {});
    await Promise.resolve();
    const cancelsWhileBlocked = cancelNotifications.mock.calls.length;
    release.resolve();
    expect(await Promise.all([old, skipped, latest])).toEqual([0, 0, 1]);
    expect(cancelsWhileBlocked).toBe(1);
    expect(cancelNotifications).toHaveBeenCalledTimes(2);
    expect(scheduleNotification).toHaveBeenCalledTimes(1);
    expect(scheduleNotification.mock.calls[0]![0].content.body).toContain('latest');
  });

  it('never interleaves native additions or exceeds the iOS limit during overlapping rebuilds', async () => {
    const entered = deferred<void>();
    const release = deferred<void>();
    let pending: Notifications.NotificationRequestInput[] = [];
    let maximumPending = 0;
    cancelNotifications.mockImplementation(async () => { pending = []; });
    scheduleNotification.mockImplementation(async (request) => {
      if (request.content.body?.startsWith('old')) {
        entered.resolve();
        await release.promise;
      }
      pending.push(request);
      maximumPending = Math.max(maximumPending, pending.length);
      return `notification-${pending.length}`;
    });
    const daily = (id: string) => charge(id, shiftISODate(todayISO(), 2), {
      scheduleType: 'interval', intervalValue: 1, intervalUnit: 'day', remindDaysBefore: 1,
    });
    const old = rescheduleReminders([daily('old-a'), daily('old-b')], SETTINGS, {});
    await entered.promise;
    const skipped = rescheduleReminders([daily('skipped')], SETTINGS, {});
    const latest = rescheduleReminders([daily('latest-a'), daily('latest-b')], SETTINGS, {});
    await Promise.resolve();
    const cancelsWhileBlocked = cancelNotifications.mock.calls.length;
    release.resolve();
    expect(await Promise.all([old, skipped, latest])).toEqual([0, 0, IOS_PENDING_LIMIT]);
    expect(cancelsWhileBlocked).toBe(1);
    expect(cancelNotifications).toHaveBeenCalledTimes(2);
    expect(scheduleNotification).toHaveBeenCalledTimes(IOS_PENDING_LIMIT + 1);
    expect(maximumPending).toBe(IOS_PENDING_LIMIT);
    expect(pending).toHaveLength(IOS_PENDING_LIMIT);
    expect(pending.every((request) => request.content.body?.startsWith('latest'))).toBe(true);
  });

  it.each(['cancel', 'disable', 'paid'] as const)('clears an in-flight native addition when the latest operation is %s', async (action) => {
    const entered = deferred<void>();
    const release = deferred<void>();
    let pending = 0;
    cancelNotifications.mockImplementation(async () => { pending = 0; });
    scheduleNotification.mockImplementation(async () => {
      entered.resolve();
      await release.promise;
      pending += 1;
      return 'old';
    });
    const entry = charge('rent', due);
    const old = rescheduleReminders([entry], SETTINGS, {});
    await entered.promise;
    const latest = action === 'cancel' ? cancelReminders()
      : action === 'disable' ? rescheduleReminders([entry], { ...SETTINGS, remindersEnabled: false }, {})
        : rescheduleReminders([entry], SETTINGS, { [occurrenceId(entry.id, due)]: { isPaid: true, paidAt: null } });
    release.resolve();
    await Promise.all([old, latest]);
    expect(await old).toBe(0);
    expect(pending).toBe(0);
    expect(cancelNotifications).toHaveBeenCalledTimes(2);
    expect(scheduleNotification).toHaveBeenCalledTimes(1);
  });

  it('does not append after a failed cancellation and allows the next rebuild to recover', async () => {
    cancelNotifications.mockRejectedValueOnce(new Error('Native cancellation failed'));
    expect(await rescheduleReminders([charge('rent', due)], SETTINGS, {})).toBe(0);
    expect(scheduleNotification).not.toHaveBeenCalled();
    expect(await rescheduleReminders([charge('rent', due)], SETTINGS, {})).toBe(1);
  });

  it('stops on a native scheduling failure without poisoning the next rebuild', async () => {
    const entries = [charge('rent', due), charge('bill', due)];
    scheduleNotification.mockRejectedValueOnce(new Error('Native scheduling failed'));
    expect(await rescheduleReminders(entries, SETTINGS, {})).toBe(0);
    expect(scheduleNotification).toHaveBeenCalledTimes(1);
    expect(await rescheduleReminders(entries, SETTINGS, {})).toBe(2);
  });
});
