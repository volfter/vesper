import dayjs from 'dayjs';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import { loadPaidRegistry } from '@/storage/localStore';
import type { AppSettings } from '@/storage/settingsStore';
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
 * Rebuilds the reminder queue for unpaid charges in the next 60 days and for
 * receipts that asked for a nudge. Charges are announced `remindDaysBefore`
 * days before the due date; income is announced on the receipt day itself.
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
  const [rawHour, rawMinute] = settings.reminderTime.split(':');
  const hour = Number(rawHour ?? '9') || 9;
  const minute = Number(rawMinute ?? '0') || 0;

  let scheduled = 0;
  for (const payment of payments) {
    if (!payment.isActive) {
      continue;
    }
    const isIncome = payment.kind === 'income';
    // Income is opt-in per receipt; charges follow the global switch only.
    if (isIncome && !payment.remindOnDate) {
      continue;
    }
    for (const due of scheduleDueDates(payment, range)) {
      const dueDate = toISODate(due);
      if (paid[occurrenceId(payment.id, dueDate)]?.isPaid) {
        continue;
      }
      const day = isIncome ? due : due.subtract(settings.remindDaysBefore, 'day');
      const notifyAt = day.hour(hour).minute(minute).second(0);
      if (!notifyAt.isAfter(dayjs())) {
        continue;
      }
      const amountLabel =
        payment.amount !== null
          ? ` · ${isIncome ? '+' : ''}${formatMoney(payment.amount)}`
          : '';
      try {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: isIncome ? 'Сегодня поступление' : 'Скоро платёж',
            body: `${payment.title} — ${formatDayMonth(dueDate)}${amountLabel}`,
            data: { dueDate },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: notifyAt.toDate(),
            channelId: CHANNEL_ID,
          },
        });
        scheduled += 1;
      } catch {
        // Stop on the first failure instead of retrying every occurrence.
        return scheduled;
      }
    }
  }
  return scheduled;
}
