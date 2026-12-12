import dayjs from 'dayjs';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import { loadPaidRegistry, type PaidRegistry } from '@/storage/localStore';
import { clampRemindDays, type AppSettings } from '@/storage/settingsStore';
import type { Payment } from '@/types';
import {
  nextDueDate,
  occurrenceId,
  scheduleDueDates,
  shiftISODate,
  todayISO,
  toISODate,
} from '@/utils/dateEngine';
import { formatDateInput, formatDayMonth, formatMoney } from '@/utils/format';
import { parseReminderMoment } from '@/utils/paymentValues';

const CHANNEL_ID = 'payments';
/** How far ahead local reminders are scheduled (#15). */
const HORIZON_DAYS = 60;
/** Lead time used when a charge is created without an explicit one (#41). */
const DEFAULT_REMIND_DAYS = 3;
/** Receipts moved off the due day nudge one day early by default. */
const DEFAULT_INCOME_REMIND_DAYS = 1;
/** iOS keeps 64 pending requests at most; leave a little headroom. */
const IOS_PENDING_LIMIT = 60;

type ReminderSettings = Pick<AppSettings, 'remindersEnabled' | 'reminderTime'>;
let reminderQueue: Promise<void> = Promise.resolve();
let reminderGeneration = 0;

function enqueueReminderOperation<T>(run: (isCurrent: () => boolean) => Promise<T>): Promise<T> {
  // Invalidate active work immediately, even while a native request is pending.
  const generation = ++reminderGeneration;
  const operation = reminderQueue.then(() => run(() => generation === reminderGeneration));
  // A failed operation must not prevent later cancellation or rebuilding.
  reminderQueue = operation.then(() => undefined, () => undefined);
  return operation;
}

/**
 * Web has no notification scheduler, so the page keeps timers for the nearest
 * nudges and shows them through the browser Notification API (#41). A closed
 * tab fires nothing; the batch is rebuilt on every visit and data change.
 */
const WEB_HORIZON_MS = 24 * 60 * 60 * 1000;
let webTimers: ReturnType<typeof setTimeout>[] = [];
/** Kept referenced: a browser may drop a notification without a JS handle. */
let webShown: Notification[] = [];

/** `null` when the browser has no Notification API (old iOS Safari). */
function webNotificationApi(): typeof Notification | null {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return null;
  }
  return window.Notification;
}

function clearWebReminders(): void {
  for (const timer of webTimers) {
    clearTimeout(timer);
  }
  webTimers = [];
}

function showWebNotification(api: typeof Notification, title: string, body: string): void {
  try {
    webShown = [...webShown.slice(-9), new api(title, { body })];
  } catch {
    // A blocked notification must never break the app.
  }
}

async function clearScheduledReminders(): Promise<boolean> {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    return true;
  } catch {
    // Never append a new batch over a queue that could not be cleared.
    return false;
  }
}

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
 * Days between the nudge and the due date. Charges keep their per-record lead
 * time; receipts nudge on the due day unless the form moved them a day early.
 */
function reminderLeadDays(value: {
  kind: Payment['kind'];
  remindOnDate: boolean;
  remindDaysBefore?: number;
}): number {
  if (value.kind === 'income') {
    return value.remindOnDate
      ? 0
      : clampRemindDays(value.remindDaysBefore ?? DEFAULT_INCOME_REMIND_DAYS);
  }
  return clampRemindDays(value.remindDaysBefore ?? DEFAULT_REMIND_DAYS);
}

/** Mirrors the scheduler's opt-in rule for both entry forms. */
export function reminderIsEnabled(value: {
  kind: Payment['kind'];
  remindOnDate: boolean;
  remindEnabled?: boolean;
}): boolean {
  // Receipts shipped with `remindOnDate` only, so either flag counts there.
  return value.kind === 'income'
    ? value.remindOnDate === true || value.remindEnabled === true
    : value.remindEnabled === true;
}

/** Everything the forms need to predict the nudge before it is saved. */
export interface ReminderPreviewInput {
  kind: Payment['kind'];
  remindOnDate: boolean;
  remindEnabled?: boolean;
  remindDaysBefore?: number;
  remindTime?: string;
  remindAt?: string | null;
  scheduleType: Payment['scheduleType'];
  intervalValue: number;
  intervalUnit: Payment['intervalUnit'];
  dayOfMonth: number | null;
  startDate: string;
  endDate?: string | null;
}

export interface ReminderPreview {
  /** Moment the notification will fire; `null` when nothing is scheduled. */
  at: Date | null;
  /** Due date this nudge belongs to, `YYYY-MM-DD`. */
  dueDate: string | null;
  /** The picked «Своё» moment is already past and is ignored by the queue. */
  customPast: boolean;
  /** A relative nudge falls before `now`, so it will never fire. */
  past: boolean;
}

/** Minimal schedule stub so the preview reuses the real date engine. */
function previewSchedule(input: ReminderPreviewInput): Payment {
  return {
    id: 'preview',
    workspaceId: '',
    userId: '',
    kind: input.kind,
    title: '',
    amount: null,
    currency: 'RUB',
    variance: null,
    isApproximate: false,
    scheduleType: input.scheduleType,
    intervalValue: input.intervalValue,
    intervalUnit: input.intervalUnit,
    dayOfMonth: input.dayOfMonth,
    startDate: input.startDate,
    endDate: input.endDate ?? null,
    isActive: true,
    remindOnDate: input.remindOnDate,
    remindEnabled: input.remindEnabled,
    remindDaysBefore: input.remindDaysBefore,
    updatedAt: '',
  };
}

/**
 * Predicts the next nudge with the exact rules of `rebuildReminders`, so a
 * form can show the real date and warn before saving a moment that is past.
 * `reminderTime` is the global settings clock, used by records without one.
 */
export function previewReminder(
  input: ReminderPreviewInput,
  reminderTime: string,
  now: Date = new Date(),
): ReminderPreview {
  const empty: ReminderPreview = { at: null, dueDate: null, customPast: false, past: false };
  if (!reminderIsEnabled(input)) {
    return empty;
  }
  const dueDate = nextDueDate(previewSchedule(input), todayISO());
  if (dueDate === null) {
    return empty;
  }
  const custom = parseReminderMoment(input.remindAt);
  if (custom !== null && custom.getTime() > now.getTime()) {
    return { at: custom, dueDate, customPast: false, past: false };
  }
  const { hour, minute } = parseReminderTime(input.remindTime ?? reminderTime);
  const at = dayjs(dueDate)
    .subtract(reminderLeadDays(input), 'day')
    .hour(hour)
    .minute(minute)
    .startOf('minute')
    .toDate();
  return { at, dueDate, customPast: custom !== null, past: at.getTime() <= now.getTime() };
}

/** "07.12.2026 в 09:00" — wording shared by the forms and the settings. */
export function describeReminderMoment(at: Date): string {
  return `${formatDateInput(toISODate(at))} в ${dayjs(at).format('HH:mm')}`;
}

/**
 * The moment the two form pills read: the pinned day takes the clock of the
 * time row, a record without a pin keeps the relative nudge. A pin that is
 * already behind still wins — the queue may skip it, but the note under the
 * pills must describe exactly the day and the clock they show.
 */
export function reminderPillMoment(
  input: ReminderPreviewInput,
  clock: string,
  preview: ReminderPreview,
): Date | null {
  const pinned = parseReminderMoment(input.remindAt);
  if (pinned === null) {
    return preview.at;
  }
  return parseReminderMoment(`${toISODate(pinned)}T${clock}`) ?? pinned;
}

/**
 * Keeps a pinned day the same distance from the payment date when that date
 * moves, so a nudge set a few days early follows its payment instead of
 * pointing at the old day. A record without a pin stays relative: the preview
 * recomputes it from the stored lead time.
 */
export function shiftPinnedReminder(
  remindAt: string | null,
  clock: string,
  fromDate: string,
  toDate: string,
): string | null {
  const pinned = parseReminderMoment(remindAt);
  if (pinned === null || fromDate === '' || toDate === '' || fromDate === toDate) {
    return remindAt;
  }
  const days = dayjs(fromDate).startOf('day').diff(dayjs(pinned).startOf('day'), 'day');
  return `${shiftISODate(toDate, -days)}T${clock}`;
}

/**
 * A same-day nudge whose clock has already passed cannot fire, so the forms
 * pull it to the next whole hour instead of opening the switch on a red note.
 * Returns the replacement "HH:mm", or `null` when the moment needs no change
 * (still ahead, another day, or no hour left before midnight).
 */
export function sameDayReminderClock(at: Date | null, now: Date = new Date()): string | null {
  if (at === null || at.getTime() > now.getTime()) {
    return null;
  }
  if (dayjs(at).format('YYYY-MM-DD') !== dayjs(now).format('YYYY-MM-DD')) {
    return null;
  }
  // The next full hour leaves room for the browser timer to register the nudge.
  const next = now.getHours() + 1;
  return next > 23 ? null : `${String(next).padStart(2, '0')}:00`;
}

/** A nudge that lands on the due day itself reads differently. */
function reminderTitle(kind: Payment['kind'], dueDate: string, at: Date): string {
  const onDueDay = toISODate(at) === dueDate;
  if (kind === 'income') {
    return onDueDay ? 'Сегодня поступление' : 'Скоро поступление';
  }
  return onDueDay ? 'Сегодня платёж' : 'Скоро платёж';
}

/**
 * Expo Go ships a notification channel manager whose native side is not wired
 * up on Android: every `setNotificationChannelAsync` ends in a
 * NullPointerException. Standalone builds and dev clients report `bare` or
 * `standalone`, so the channel is still created there.
 */
function isExpoGo(): boolean {
  return Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
}

/**
 * The rejection is asynchronous, so it needs its own `await`/`catch`: a bare
 * `void` call inside the synchronous `try` would still surface as an
 * unhandled promise rejection. Reminder scheduling keeps working without the
 * channel, so a failure is only swallowed, never rethrown.
 */
async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android' || isExpoGo()) {
    return;
  }
  try {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Напоминания',
      importance: AndroidImportance.DEFAULT,
    });
  } catch {
    // A native channel manager failure must never crash the app.
  }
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
  } catch {
    // A missing native module must never break the app.
  }
  void ensureAndroidChannel();
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') {
    return requestWebPermission();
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

/**
 * The browser only shows its prompt inside a user gesture, so the switch
 * handlers await this directly; an effect-triggered call would be ignored.
 */
async function requestWebPermission(): Promise<boolean> {
  const api = webNotificationApi();
  if (api === null) {
    return false;
  }
  if (api.permission === 'granted') {
    return true;
  }
  if (api.permission === 'denied') {
    return false;
  }
  try {
    return (await api.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

export function cancelReminders(): Promise<void> {
  return enqueueReminderOperation(async (isCurrent) => {
    if (!isCurrent()) {
      return;
    }
    if (Platform.OS === 'web') {
      clearWebReminders();
      return;
    }
    await clearScheduledReminders();
  });
}

/**
 * Rebuilds the reminder queue from the payment definitions (#15, #41).
 * Charges are opt-in one by one (`remindEnabled`); receipts either opt in the
 * same way or keep their legacy `remindOnDate` nudge. Every record fires at
 * its own `remindTime` (settings time when it has none), `remindDaysBefore`
 * days early, while a future `remindAt` pins the nearest unpaid occurrence to
 * that exact moment. The queue is sorted chronologically and capped on iOS,
 * which only keeps 64 pending local requests.
 * Returns how many notifications were scheduled.
 */
export function rescheduleReminders(
  payments: readonly Payment[],
  settings: ReminderSettings,
  paidSnapshot?: PaidRegistry,
): Promise<number> {
  return enqueueReminderOperation((isCurrent) =>
    rebuildReminders(payments, settings, paidSnapshot, isCurrent));
}

async function rebuildReminders(
  payments: readonly Payment[],
  settings: ReminderSettings,
  paidSnapshot: PaidRegistry | undefined,
  isCurrent: () => boolean,
): Promise<number> {
  if (!isCurrent()) {
    return 0;
  }
  if (Platform.OS === 'web') {
    return rebuildWebReminders(payments, settings, paidSnapshot, isCurrent);
  }
  const cleared = await clearScheduledReminders();
  if (!isCurrent() || !cleared || !settings.remindersEnabled) {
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
  if (!isCurrent() || !granted) {
    return 0;
  }

  // Paid marks live in storage; reading them keeps the queue honest even for
  // occurrences that were closed before the current period.
  // A live provider snapshot takes precedence while its persistence is pending.
  const paid = paidSnapshot ?? await loadPaidRegistry();
  if (!isCurrent()) {
    return 0;
  }

  const planned = planReminders(payments, settings, paid);
  // Chronological order: when iOS trims the queue, the nearest reminders win.
  const limit = Platform.OS === 'ios' ? IOS_PENDING_LIMIT : planned.length;

  let scheduled = 0;
  for (const reminder of planned.slice(0, limit)) {
    if (!isCurrent()) {
      return 0;
    }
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
      // An in-flight native add cannot be interrupted. The next queued operation
      // clears it before adding anything, so generations never interleave.
      if (!isCurrent()) {
        return 0;
      }
      scheduled += 1;
    } catch {
      // Stop on the first failure instead of retrying every occurrence.
      return isCurrent() ? scheduled : 0;
    }
  }
  return scheduled;
}

interface PlannedReminder {
  at: Date;
  title: string;
  body: string;
  dueDate: string;
}

/**
 * Decides when every nudge fires (#15, #41) without touching the platform
 * notification layer, so the native queue and the web timers share one rule
 * set. The result is sorted chronologically.
 */
function planReminders(
  payments: readonly Payment[],
  settings: ReminderSettings,
  paid: PaidRegistry,
): PlannedReminder[] {
  const today = todayISO();
  const range = { start: today, end: shiftISODate(today, HORIZON_DAYS) };
  const now = dayjs();
  const planned: PlannedReminder[] = [];

  for (const payment of payments) {
    if (payment.isActive === false || !reminderIsEnabled(payment)) {
      continue;
    }
    const isIncome = payment.kind === 'income';
    // Per-record clock first: older rows have none and keep the global time.
    const { hour, minute } = parseReminderTime(payment.remindTime ?? settings.reminderTime);
    const leadDays = reminderLeadDays(payment);
    const dues = scheduleDueDates(payment, range)
      .map((due) => ({ due, dueDate: toISODate(due) }))
      .filter(({ dueDate }) => !paid[occurrenceId(payment.id, dueDate)]?.isPaid);
    const first = dues[0];
    if (first === undefined) {
      continue;
    }
    const amountLabel =
      payment.amount !== null
        ? ` · ${isIncome ? '+' : ''}${formatMoney(payment.amount, payment.currency)}`
        : '';
    const announce = (at: Date, dueDate: string): void => {
      planned.push({
        at,
        title: reminderTitle(payment.kind, dueDate, at),
        body: `${payment.title} — ${formatDayMonth(dueDate)}${amountLabel}`,
        dueDate,
      });
    };

    // «Своё» pins one absolute moment to the nearest unpaid occurrence; the
    // rest of the schedule keeps the relative lead time.
    const custom = parseReminderMoment(payment.remindAt);
    const customFuture = custom !== null && custom.getTime() > now.valueOf();
    if (customFuture) {
      announce(custom, first.dueDate);
    }
    for (const { due, dueDate } of customFuture ? dues.slice(1) : dues) {
      const day = due.subtract(leadDays, 'day');
      // `startOf('minute')` drops seconds and milliseconds: a DATE trigger must
      // land exactly on the chosen minute, not a fragment after it.
      const notifyAt = day.hour(hour).minute(minute).startOf('minute');
      if (!notifyAt.isAfter(now)) {
        continue;
      }
      announce(notifyAt.toDate(), dueDate);
    }
  }

  // Chronological order: when the queue is trimmed, the nearest reminders win.
  planned.sort((left, right) => left.at.getTime() - right.at.getTime());
  return planned;
}

/**
 * Web replacement for the native queue: the page itself shows the nearest
 * nudges through the browser Notification API. Timers cover one day ahead,
 * which is as far as an open tab realistically lives; every data change
 * rebuilds the batch, so later nudges are picked up on the next visit.
 */
async function rebuildWebReminders(
  payments: readonly Payment[],
  settings: ReminderSettings,
  paidSnapshot: PaidRegistry | undefined,
  isCurrent: () => boolean,
): Promise<number> {
  clearWebReminders();
  const api = webNotificationApi();
  if (
    !isCurrent()
    || !settings.remindersEnabled
    || api === null
    || api.permission !== 'granted'
  ) {
    return 0;
  }
  const paid = paidSnapshot ?? await loadPaidRegistry();
  if (!isCurrent()) {
    return 0;
  }

  const now = Date.now();
  let scheduled = 0;
  for (const reminder of planReminders(payments, settings, paid)) {
    const delay = reminder.at.getTime() - now;
    if (delay <= 0 || delay > WEB_HORIZON_MS) {
      continue;
    }
    webTimers.push(
      setTimeout(() => showWebNotification(api, reminder.title, reminder.body), delay),
    );
    scheduled += 1;
  }
  return scheduled;
}
