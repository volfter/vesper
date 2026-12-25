import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import dayjs from 'dayjs';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { DEFAULT_SETTINGS, type AppSettings } from '@/storage/settingsStore';
import { savePaidRegistry } from '@/storage/localStore';
import type { Payment } from '@/types';
import { occurrenceId, shiftISODate, todayISO } from '@/utils/dateEngine';
import { formatDateInput, formatDayMonth, formatMoney } from '@/utils/format';
import {
  cancelReminders,
  configureNotifications,
  describeReminderMoment,
  parseReminderTime,
  previewReminder,
  reminderIsEnabled,
  reminderPillMoment,
  requestNotificationPermission,
  rescheduleReminders,
  sameDayReminderClock,
  shiftPinnedReminder,
} from '@/utils/reminders';

/** AsyncStorage в памяти: планировщик читает реестр оплат. */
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

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { executionEnvironment: 'bare' },
  ExecutionEnvironment: { Bare: 'bare', Standalone: 'standalone', StoreClient: 'storeClient' },
}));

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
const setChannel = jest.mocked(Notifications.setNotificationChannelAsync);
const setHandler = jest.mocked(Notifications.setNotificationHandler);
const grantedPermission = { granted: true } as Notifications.NotificationPermissionsStatus;
/** Замоканный объект констант — простые данные, так что тесты переписывают его под каждый случай. */
const constants = Constants as unknown as { executionEnvironment: string };
const flush = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

/** iOS держит 64 ожидающих запроса; очередь оставляет небольшой запас. */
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

/** Траты включаются вручную: без `remindEnabled` они не напоминают (#41). */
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
  constants.executionEnvironment = ExecutionEnvironment.Bare;
  scheduleNotification.mockReset().mockResolvedValue('notification-id');
  cancelNotifications.mockReset().mockResolvedValue(undefined);
  getPermissions.mockReset().mockResolvedValue(grantedPermission);
  setChannel.mockReset().mockResolvedValue(null);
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
    // Пустая строка — не полночь: `Number('')` тоже 0.
    expect(parseReminderTime('')).toEqual({ hour: 9, minute: 0 });
    expect(parseReminderTime('24:00')).toEqual({ hour: 9, minute: 0 });
    expect(parseReminderTime('12:60')).toEqual({ hour: 12, minute: 0 });
    expect(parseReminderTime('noon')).toEqual({ hour: 9, minute: 0 });
  });
});

describe('reminderIsEnabled', () => {
  it('suppresses income reminders while the date window is unconfirmed', () => {
    expect(reminderIsEnabled({
      kind: 'income',
      remindOnDate: true,
      remindEnabled: true,
      windowStartDate: '2026-12-01',
    })).toBe(false);
  });

  it('keeps legacy and explicit income flags after the window is cleared', () => {
    expect(reminderIsEnabled({
      kind: 'income', remindOnDate: true, windowStartDate: null,
    })).toBe(true);
    expect(reminderIsEnabled({
      kind: 'income', remindOnDate: false, remindEnabled: true, windowStartDate: null,
    })).toBe(true);
  });
});

describe('sameDayReminderClock', () => {
  const now = new Date(2026, 11, 9, 14, 30, 0, 0);

  it('moves a spent same-day clock to the next full hour', () => {
    expect(sameDayReminderClock(new Date(2026, 11, 9, 9, 0, 0, 0), now)).toBe('15:00');
    // Момент, равный «сейчас», тоже не может сработать.
    expect(sameDayReminderClock(new Date(2026, 11, 9, 14, 30, 0, 0), now)).toBe('15:00');
  });

  it('leaves a moment that is still ahead untouched', () => {
    expect(sameDayReminderClock(new Date(2026, 11, 9, 20, 0, 0, 0), now)).toBeNull();
  });

  it('ignores other days and a day with no hour left', () => {
    expect(sameDayReminderClock(new Date(2026, 11, 8, 9, 0, 0, 0), now)).toBeNull();
    const late = new Date(2026, 11, 9, 23, 10, 0, 0);
    expect(sameDayReminderClock(new Date(2026, 11, 9, 9, 0, 0, 0), late)).toBeNull();
    expect(sameDayReminderClock(null, now)).toBeNull();
  });
});

describe('configureNotifications', () => {
  it('creates the Android channel outside Expo Go', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    constants.executionEnvironment = ExecutionEnvironment.Standalone;

    configureNotifications();
    await flush();

    expect(setChannel).toHaveBeenCalledTimes(1);
    expect(setChannel.mock.calls[0]![0]).toBe('payments');
    expect(setHandler).toHaveBeenCalledTimes(1);
  });

  it('skips the channel inside Expo Go but keeps the handler', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    constants.executionEnvironment = ExecutionEnvironment.StoreClient;

    configureNotifications();
    await flush();

    // Нативный менеджер каналов в Expo Go бросает NullPointerException на Android.
    expect(setChannel).not.toHaveBeenCalled();
    expect(setHandler).toHaveBeenCalledTimes(1);
  });

  it('swallows a rejected native channel manager', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    setChannel.mockRejectedValueOnce(new Error('ExpoNotificationChannelManager.setNotificationChannelAsync'));

    expect(() => configureNotifications()).not.toThrow();
    await flush();

    expect(setChannel).toHaveBeenCalledTimes(1);
    expect(setHandler).toHaveBeenCalledTimes(1);
  });

  it('never touches the channel on iOS', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');

    configureNotifications();
    await flush();

    expect(setChannel).not.toHaveBeenCalled();
  });
});

describe('web reminders', () => {
  interface ShownNotification {
    title: string;
    body?: string;
  }
  const shownNotifications: ShownNotification[] = [];

  class FakeNotification {
    static permission: NotificationPermission = 'default';
    static requestPermission = jest.fn(async (): Promise<NotificationPermission> => 'granted');
    constructor(title: string, options?: { body?: string }) {
      shownNotifications.push({ title, body: options?.body });
    }
  }

  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');

  function withBrowser(): void {
    Object.defineProperty(globalThis, 'window', {
      value: { Notification: FakeNotification },
      configurable: true,
      writable: true,
    });
  }

  beforeEach(() => {
    shownNotifications.length = 0;
    FakeNotification.permission = 'default';
    FakeNotification.requestPermission.mockClear();
    jest.replaceProperty(Platform, 'OS', 'web');
  });

  afterEach(() => {
    jest.useRealTimers();
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      Object.defineProperty(globalThis, 'window', originalWindow);
    }
  });

  it('asks the browser for permission instead of reporting a failure', async () => {
    withBrowser();

    expect(await requestNotificationPermission()).toBe(true);
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1);
  });

  it('reuses a granted browser permission without a second prompt', async () => {
    FakeNotification.permission = 'granted';
    withBrowser();

    expect(await requestNotificationPermission()).toBe(true);
    expect(FakeNotification.requestPermission).not.toHaveBeenCalled();
  });

  it('reports a missing Notification API as no permission', async () => {
    expect(await requestNotificationPermission()).toBe(false);
  });

  it('keeps the nearest nudge in a page timer instead of the native queue', async () => {
    FakeNotification.permission = 'granted';
    withBrowser();
    jest.useFakeTimers();
    const moment = dayjs().add(2, 'minute').format('YYYY-MM-DDTHH:mm');

    const scheduled = await rescheduleReminders(
      [charge('rent', shiftISODate(todayISO(), 5), { remindAt: moment })],
      SETTINGS,
      {},
    );

    jest.advanceTimersByTime(3 * 60 * 1000);
    expect(scheduled).toBe(1);
    expect(scheduleNotification).not.toHaveBeenCalled();
    expect(shownNotifications).toHaveLength(1);
    expect(shownNotifications[0]!.body).toContain('rent');
  });

  it('schedules nothing in a page without browser permission', async () => {
    FakeNotification.permission = 'denied';
    withBrowser();

    expect(
      await rescheduleReminders([charge('rent', shiftISODate(todayISO(), 5))], SETTINGS, {}),
    ).toBe(0);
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
        // Срок сегодня с запасом в 3 дня: его момент уже прошёл.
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
    expect(first?.title).toBe('Поступление сегодня');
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

  it('fires at the record clock instead of the settings time', async () => {
    const scheduled = await rescheduleReminders(
      [
        charge('pay_evening', shiftISODate(today, 10), { remindTime: '21:15' }),
        charge('pay_midnight', shiftISODate(today, 10), { remindTime: '00:05' }),
        charge('pay_default', shiftISODate(today, 10)),
      ],
      SETTINGS,
    );

    expect(scheduled).toBe(3);
    // Полночь должна остаться 00:05, а запись без времени — 09:00.
    expect(scheduledTimes()).toEqual([
      `${shiftISODate(today, 7)} 00:05`,
      `${shiftISODate(today, 7)} 09:00`,
      `${shiftISODate(today, 7)} 21:15`,
    ]);
  });

  it('announces a receipt a day early when the form moved it', async () => {
    const scheduled = await rescheduleReminders(
      [receipt('salary', shiftISODate(today, 5), {
        remindOnDate: false, remindEnabled: true, remindDaysBefore: 1,
      })],
      SETTINGS,
    );

    expect(scheduled).toBe(1);
    expect(scheduledTimes()).toEqual([at(4)]);
  });

  it('pins «Своё» to the nearest occurrence and ignores a past moment', async () => {
    const due = shiftISODate(today, 10);
    const custom = `${shiftISODate(today, 6)}T18:30`;

    expect(await rescheduleReminders(
      [charge('pay_rent', due, { remindAt: custom })],
      SETTINGS,
    )).toBe(1);
    expect(scheduledTimes()).toEqual([`${shiftISODate(today, 6)} 18:30`]);

    // Уже прошедший момент никогда не планируется; берёт верх пресетный запас.
    await rescheduleReminders(
      [charge('pay_rent', due, { remindAt: `${shiftISODate(today, -1)}T18:30` })],
      SETTINGS,
    );
    expect(scheduledTimes().at(-1)).toBe(at(7));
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
    // Две ежедневные траты внутри горизонта 60 дней: куда больше, чем вмещает одна очередь.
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

    // 59 + 58 вхождений, каждое объявлено за день.
    const offsets = [
      ...Array.from({ length: 59 }, (_, index) => index + 1),
      ...Array.from({ length: 58 }, (_, index) => index + 2),
    ].sort((left, right) => left - right);
    const expected = offsets.map((offset) => at(offset));
    const limit = Platform.OS === 'ios' ? IOS_PENDING_LIMIT : expected.length;

    expect(limit).toBeLessThan(expected.length);
    expect(scheduled).toBe(limit);
    expect(scheduledTimes()).toEqual(expected.slice(0, limit));
    // Дальний повтор — тот, который обрезали.
    expect(scheduledTimes()).not.toContain(at(59));
  });
});

describe('reminder preview', () => {
  const today = todayISO();
  const base = {
    kind: 'expense' as const,
    remindOnDate: false,
    remindEnabled: true,
    remindDaysBefore: 3,
    remindTime: '08:15',
    remindAt: null,
    scheduleType: 'once' as const,
    intervalValue: 1,
    intervalUnit: 'month' as const,
    dayOfMonth: null,
    startDate: shiftISODate(today, 10),
    endDate: null,
  };

  it('predicts the preset moment with the record clock', () => {
    const preview = previewReminder(base, '09:00');
    expect(preview.dueDate).toBe(shiftISODate(today, 10));
    expect(preview.at).not.toBeNull();
    expect(describeReminderMoment(preview.at!)).toBe(
      `${formatDateInput(shiftISODate(today, 7))} в 08:15`,
    );
    expect(preview.past).toBe(false);
  });

  it('falls back to the settings clock for older records', () => {
    const preview = previewReminder({ ...base, remindTime: undefined }, '09:00');
    expect(describeReminderMoment(preview.at!)).toBe(
      `${formatDateInput(shiftISODate(today, 7))} в 09:00`,
    );
  });

  it('warns about a relative moment that is already past', () => {
    // Срок завтра с запасом в 3 дня: напоминание было два дня назад.
    const preview = previewReminder({ ...base, startDate: shiftISODate(today, 1) }, '09:00');
    expect(preview.past).toBe(true);
    expect(preview.at).not.toBeNull();
  });

  it('falls back to the preset when the picked moment has passed', () => {
    const preview = previewReminder({ ...base, remindAt: `${shiftISODate(today, -1)}T18:00` }, '09:00');
    expect(preview.customPast).toBe(true);
    expect(preview.past).toBe(false);
    expect(describeReminderMoment(preview.at!)).toBe(
      `${formatDateInput(shiftISODate(today, 7))} в 08:15`,
    );
  });

  it('prefers a future custom moment and stays silent when disabled', () => {
    const preview = previewReminder({ ...base, remindAt: `${shiftISODate(today, 4)}T18:30` }, '09:00');
    expect(preview.customPast).toBe(false);
    expect(describeReminderMoment(preview.at!)).toBe(
      `${formatDateInput(shiftISODate(today, 4))} в 18:30`,
    );
    const off = previewReminder({ ...base, remindEnabled: false }, '09:00');
    expect(off).toEqual({ at: null, dueDate: null, customPast: false, past: false });
  });
});

describe('form reminder pills', () => {
  const today = todayISO();
  const base = {
    kind: 'expense' as const,
    remindOnDate: false,
    remindEnabled: true,
    remindDaysBefore: 3,
    remindTime: '08:15',
    remindAt: null,
    scheduleType: 'once' as const,
    intervalValue: 1,
    intervalUnit: 'month' as const,
    dayOfMonth: null,
    startDate: shiftISODate(today, 10),
    endDate: null,
  };
  // Достаточно поздно, чтобы любое время в этот день было потрачено, так что закреплённый день позади.
  const now = dayjs(`${today}T23:59`).toDate();

  it('keeps the pinned day the note beneath the pills reads', () => {
    // Выбранный момент уже позади, так что очередь падает обратно на
    // запас; пилюли продолжают показывать выбранный день, а заметка следует за ними.
    const remindAt = `${today}T08:15`;
    const input = { ...base, remindAt };
    const preview = previewReminder(input, '09:00', now);
    expect(preview.customPast).toBe(true);
    expect(describeReminderMoment(preview.at!)).toBe(
      `${formatDateInput(shiftISODate(today, 7))} в 08:15`,
    );
    expect(describeReminderMoment(reminderPillMoment(input, '08:15', preview)!)).toBe(
      `${formatDateInput(today)} в 08:15`,
    );
  });

  it('reads the relative nudge while no day is pinned', () => {
    const preview = previewReminder(base, '09:00', now);
    expect(reminderPillMoment(base, '08:15', preview)).toEqual(preview.at);
  });

  it('drags a pinned day along with the payment date', () => {
    const from = shiftISODate(today, 10);
    const pinned = `${shiftISODate(from, -3)}T08:15`;
    const moved = shiftPinnedReminder(pinned, '08:15', from, shiftISODate(from, 5));
    expect(moved).toBe(`${shiftISODate(from, 2)}T08:15`);
    // Запас остаётся три дня, так что закреплённый день держит свою дистанцию.
    expect(dayjs(moved!.slice(0, 10)).diff(shiftISODate(from, 5), 'day')).toBe(-3);
  });

  it('leaves an unpinned reminder and a same date alone', () => {
    const date = shiftISODate(today, 10);
    expect(shiftPinnedReminder(null, '08:15', date, shiftISODate(date, 2))).toBeNull();
    expect(shiftPinnedReminder('broken', '08:15', date, shiftISODate(date, 2))).toBe('broken');
    const pinned = `${shiftISODate(date, -1)}T08:15`;
    expect(shiftPinnedReminder(pinned, '08:15', date, date)).toBe(pinned);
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
