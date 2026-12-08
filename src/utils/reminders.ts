import dayjs from 'dayjs';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import { loadPaidRegistry } from '@/storage/localStore';
import { clampRemindDays, type AppSettings } from '@/storage/settingsStore';
import type { Payment } from '@/types';
import {
  occurrenceId,
  scheduleDueDates,
  shiftISODate,
  todayISO,
  toISODate,
} from '@/utils/dateEngine';
import { formatDayMonth, formatMoney } from '@/utils/format';

const CHANNEL_ID = 'payments';
/** How far ahead local reminders are scheduled (#15). */
const HORIZON_DAYS = 60;
/** Lead time used when a charge is created without an explicit one (#41). */
const DEFAULT_REMIND_DAYS = 3;
/** iOS keeps 64 pending requests at most; leave a little headroom. */
const IOS_PENDING_LIMIT = 60;

/**
 * "HH:mm" → hour/minute. `Number('00')` is 0, so midnight must not fall back
 * to 09:xx; only a missing, non-integer or out-of-range part does. An empty
 * part is invalid too — `Number('')` is also 0 and would fake midnight.
 */
export function parseReminderTime(value: string): { hour: number; minute: number } {
  const [rawHour, rawMinute] = value.split(':');
  return {
    hour: parsePart(rawHour, 23, 9),
    minute: parsePart(rawMinute, 59, 0),
  };
}

function parsePart(raw: string | undefined, max: number, fallback: number): number {
  const text = (raw ?? '').trim();
  if (text === '') {
    return fallback;
  }
  const part = Number(text);
  return Number.isInteger(part) && part >= 0 && part <= max ? part : fallback;
}

/**
 * Local payment reminders (#15). Everything is scheduled on the device with a
 * DATE trigger; the whole queue is rebuilt whenever payments or settings
 * change, so a deleted or paid charge never leaves a dangling notification.
 */
export function configureNotifications(): void {
  if (Platform.OS === 'web') {
    return;
  }
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldPlaySound: false,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
    if (Platform.OS === 'android') {
      void Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Напоминания',
        importance: AndroidImportance.DEFAULT,
      });
    }
  } catch {
    // A missing native module must never break the app.
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') {
    return false;
  }
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) {
      return true;
    }
    const next = await Notifications.requestPermissionsAsync();
    return next.granted;
  } catch {
    return false;
  }
}

export async function cancelReminders(): Promise<void> {
  if (Platform.OS === 'web') {
    return;
  }
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch {
    // Nothing to cancel.
  }
}

/**
 * Rebuilds the reminder queue from the payment definitions (#15, #41).
 * Charges are opt-in one by one (`remindEnabled`) and are announced
 * `remindDaysBefore` days early at the shared settings time; receipts keep
 * their own `remindOnDate` nudge. The queue is sorted chronologically and
 * capped on iOS, which only keeps 64 pending local requests.
 * Returns how many notifications were scheduled.
 */
export async function rescheduleReminders(
  payments: readonly Payment[],
  settings: AppSettings,
): Promise<number> {
  await cancelReminders();
  if (Platform.OS === 'web' || !settings.remindersEnabled) {
    return 0;
  }
  // Silent check only: the permission prompt belongs to the settings switch,
  // never to an automatic reschedule on launch (#15).
  let granted = false;
  try {
    granted = (await Notifications.getPermissionsAsync()).granted;
  } catch {
    granted = false;
  }
  if (!granted) {
    return 0;
  }

  // Paid marks live in storage; reading them keeps the queue honest even for
  // occurrences that were closed before the current period.
  const paid = await loadPaidRegistry();

  const today = todayISO();
  const range = { start: today, end: shiftISODate(today, HORIZON_DAYS) };
  const { hour, minute } = parseReminderTime(settings.reminderTime);
  const now = dayjs();

  interface PlannedReminder {
    at: Date;
    title: string;
    body: string;
    dueDate: string;
  }
  const planned: PlannedReminder[] = [];

  for (const payment of payments) {
    if (payment.isActive === false) {
      continue;
    }
    const isIncome = payment.kind === 'income';
    if (isIncome) {
      // Receipts stay opt-in per record, exactly as before (#15).
      if (!payment.remindOnDate) {
        continue;
      }
    } else if (payment.remindEnabled !== true) {
      // Charges are opt-in per payment now (#41); the global switch only gates
      // the queue itself.
      continue;
    }

    const leadDays = isIncome
      ? 0
      : clampRemindDays(payment.remindDaysBefore ?? DEFAULT_REMIND_DAYS);

    for (const due of scheduleDueDates(payment, range)) {
      const dueDate = toISODate(due);
      if (paid[occurrenceId(payment.id, dueDate)]?.isPaid) {
        continue;
      }
      const day = isIncome ? due : due.subtract(leadDays, 'day');
      // `startOf('minute')` drops seconds and milliseconds: a DATE trigger must
      // land exactly on the chosen minute, not a fragment after it.
      const notifyAt = day.hour(hour).minute(minute).startOf('minute');
      if (!notifyAt.isAfter(now)) {
        continue;
      }
      const amountLabel =
        payment.amount !== null
          ? ` · ${isIncome ? '+' : ''}${formatMoney(payment.amount)}`
          : '';
      planned.push({
        at: notifyAt.toDate(),
        title: isIncome ? 'Сегодня поступление' : 'Скоро платёж',
        body: `${payment.title} — ${formatDayMonth(dueDate)}${amountLabel}`,
        dueDate,
      });
    }
  }

  // Chronological order: when iOS trims the queue, the nearest reminders win.
  planned.sort((left, right) => left.at.getTime() - right.at.getTime());
  const limit = Platform.OS === 'ios' ? IOS_PENDING_LIMIT : planned.length;

  let scheduled = 0;
  for (const reminder of planned.slice(0, limit)) {
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: reminder.title,
          body: reminder.body,
          data: { dueDate: reminder.dueDate },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: reminder.at,
          channelId: CHANNEL_ID,
        },
      });
      scheduled += 1;
    } catch {
      // Stop on the first failure instead of retrying every occurrence.
      return scheduled;
    }
  }
  return scheduled;
}
