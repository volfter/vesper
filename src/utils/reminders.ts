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
/** На сколько вперёд планируются локальные напоминания (#15). */
const HORIZON_DAYS = 60;
/** Срок по умолчанию, когда платёж создают без явного (#41). */
const DEFAULT_REMIND_DAYS = 3;
/** Поступления, сдвинутые с дня платежа, по умолчанию напоминают на день раньше. */
const DEFAULT_INCOME_REMIND_DAYS = 1;
/** iOS держит максимум 64 ожидающих запроса; оставляем небольшой запас. */
const IOS_PENDING_LIMIT = 60;

type ReminderSettings = Pick<AppSettings, 'remindersEnabled' | 'reminderTime'>;
let reminderQueue: Promise<void> = Promise.resolve();
let reminderGeneration = 0;

function enqueueReminderOperation<T>(run: (isCurrent: () => boolean) => Promise<T>): Promise<T> {
  // Активную работу сразу помечаем устаревшей, даже пока нативный запрос ещё в пути.
  const generation = ++reminderGeneration;
  const operation = reminderQueue.then(() => run(() => generation === reminderGeneration));
  // Неудачная операция не должна мешать последующей отмене или пересборке.
  reminderQueue = operation.then(() => undefined, () => undefined);
  return operation;
}

/**
 * На вебе нет планировщика уведомлений, поэтому страница держит таймеры для ближайших
 * напоминаний и показывает их через браузерный Notification API (#41). Закрытая
 * вкладка ничего не отправит; пачка пересобирается при каждом заходе и изменении данных.
 */
const WEB_HORIZON_MS = 24 * 60 * 60 * 1000;
let webTimers: ReturnType<typeof setTimeout>[] = [];
/** Держим ссылку: браузер может выбросить уведомление без JS-хэндла. */
let webShown: Notification[] = [];

/** `null`, когда у браузера нет Notification API (старый iOS Safari). */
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
    // Заблокированное уведомление никогда не должно ломать приложение.
  }
}

async function clearScheduledReminders(): Promise<boolean> {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    return true;
  } catch {
    // Никогда не добавляем новую пачку поверх очереди, которую не удалось очистить.
    return false;
  }
}

/**
 * "HH:mm" → часы/минуты. `Number('00')` равен 0, поэтому полночь не должна откатываться
 * к 09:xx; только отсутствующая, нецелая или выходящая за диапазон часть. Пустая
 * часть тоже неверна — `Number('')` тоже 0 и сымитировал бы полночь.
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
 * Дней между напоминанием и сроком. Расходы держат свой срок для записи; поступления
 * напоминают в день платежа, если форма не сдвинула их на день раньше.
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

/** Повторяет правило включения из планировщика для обеих форм записей. */
export function reminderIsEnabled(value: {
  kind: Payment['kind'];
  remindOnDate: boolean;
  remindEnabled?: boolean;
  windowStartDate?: string | null;
}): boolean {
  // Пока окно даты поступления не подтверждено, не срабатывает ни один флаг напоминания.
  if (value.kind === 'income' && Boolean(value.windowStartDate)) {
    return false;
  }
  // Поступления пришли только с `remindOnDate`, поэтому там считается любой из флагов.
  return value.kind === 'income'
    ? value.remindOnDate === true || value.remindEnabled === true
    : value.remindEnabled === true;
}

/** Всё, что нужно формам, чтобы предсказать напоминание до сохранения. */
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
  /** Момент, когда сработает уведомление; `null`, если ничего не запланировано. */
  at: Date | null;
  /** Срок, к которому относится это напоминание, `YYYY-MM-DD`. */
  dueDate: string | null;
  /** Выбранный момент «Своё» уже прошёл, и очередь его игнорирует. */
  customPast: boolean;
  /** Относительное напоминание падает раньше `now`, поэтому никогда не сработает. */
  past: boolean;
}

/** Минимальная заглушка расписания, чтобы превью использовало настоящий движок дат. */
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
 * Предсказывает следующее напоминание по точным правилам `rebuildReminders`, чтобы
 * форма могла показать реальную дату и предупредить до сохранения прошедшего момента.
 * `reminderTime` — глобальное время из настроек для записей без своего.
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

/** «07.12.2026 в 09:00» — формулировка общая для форм и настроек. */
export function describeReminderMoment(at: Date): string {
  return `${formatDateInput(toISODate(at))} в ${dayjs(at).format('HH:mm')}`;
}

/**
 * Момент, который читают две кнопки формы: закреплённый день берёт время из строки
 * времени, запись без закрепления держит относительное напоминание. Закрепление,
 * которое уже позади, всё равно побеждает — очередь может его пропустить, но подпись
 * под кнопками должна описывать ровно те день и время, что они показывают.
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
 * Держит закреплённый день на той же дистанции от даты платежа, когда она сдвигается,
 * чтобы напоминание, поставленное на пару дней раньше, следовало за платежом, а не
 * указывало на старый день. Запись без закрепления остаётся относительной: превью
 * пересчитывает её по сохранённому сроку.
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
 * Напоминание в тот же день, чьё время уже прошло, сработать не может, поэтому формы
 * сдвигают его на следующий целый час вместо открытия переключателя с красной заметкой.
 * Возвращает замену "HH:mm" или `null`, когда момент менять не нужно (ещё впереди,
 * другой день или до полуночи часов не осталось).
 */
export function sameDayReminderClock(at: Date | null, now: Date = new Date()): string | null {
  if (at === null || at.getTime() > now.getTime()) {
    return null;
  }
  if (dayjs(at).format('YYYY-MM-DD') !== dayjs(now).format('YYYY-MM-DD')) {
    return null;
  }
  // Следующий целый час даёт запас, чтобы браузерный таймер успел зарегистрировать напоминание.
  const next = now.getHours() + 1;
  return next > 23 ? null : `${String(next).padStart(2, '0')}:00`;
}

/** Напоминание, выпадающее на сам день платежа, читается иначе. */
function reminderTitle(kind: Payment['kind'], dueDate: string, at: Date): string {
  const onDueDay = toISODate(at) === dueDate;
  if (kind === 'income') {
    return onDueDay ? 'Поступление сегодня' : 'Скоро поступление';
  }
  return onDueDay ? 'Платёж сегодня' : 'Скоро платёж';
}

/**
 * В Expo Go есть менеджер каналов уведомлений, но его нативная часть на Android
 * не подключена: каждый `setNotificationChannelAsync` заканчивается NullPointerException.
 * Автономные сборки и dev-клиенты сообщают `bare` или `standalone`, так что канал
 * там всё же создаётся.
 */
function isExpoGo(): boolean {
  return Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
}

/**
 * Отказ асинхронный, поэтому ему нужен собственный `await`/`catch`: голый `void`
 * внутри синхронного `try` всё равно всплыл бы как необработанный rejection.
 * Планирование напоминаний работает и без канала, так что ошибку просто гасим
 * и не перебрасываем.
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
    // Сбой нативного менеджера каналов никогда не должен ронять приложение.
  }
}

/**
 * Локальные напоминания о платежах (#15). Всё планируется на устройстве с триггером
 * DATE; вся очередь пересобирается при изменениях платежей или настроек, так что
 * удалённый или оплаченный платёж не оставит висящее уведомление.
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
    // Отсутствующий нативный модуль никогда не должен ломать приложение.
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
 * Браузер показывает свой запрос только внутри жеста пользователя, поэтому обработчики
 * переключателя ждут его напрямую; вызов из эффекта был бы проигнорирован.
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
 * Пересобирает очередь напоминаний из определений платежей (#15, #41).
 * Расходы включаются по одному (`remindEnabled`); поступления включаются так же
 * либо держат старый флаг `remindOnDate`. Каждая запись срабатывает в своё
 * `remindTime` (время из настроек, если своего нет), за `remindDaysBefore` дней
 * до срока, а будущий `remindAt` привязывает ближайшее неоплаченное вхождение
 * к этому точному моменту. Очередь отсортирована по времени и ограничена на iOS,
 * которая держит только 64 локальных запроса.
 * Возвращает, сколько уведомлений запланировано.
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
  // Только тихая проверка: запрос разрешения принадлежит переключателю в настройках,
  // а не автоматическому перепланированию при запуске (#15).
  let granted = false;
  try {
    granted = (await Notifications.getPermissionsAsync()).granted;
  } catch {
    granted = false;
  }
  if (!isCurrent() || !granted) {
    return 0;
  }

  // Отметки оплаты лежат в хранилище; их чтение держит очередь честной даже для
  // вхождений, закрытых до текущего периода.
  // Живой снимок провайдера важнее, пока его сохранение ещё не завершено.
  const paid = paidSnapshot ?? await loadPaidRegistry();
  if (!isCurrent()) {
    return 0;
  }

  const planned = planReminders(payments, settings, paid);
  // Хронологический порядок: когда iOS обрезает очередь, ближайшие напоминания выживают.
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
      // Нативный add в пути нельзя прервать. Следующая операция в очереди
      // сбрасывает его перед добавлением, так что поколения не перемешиваются.
      if (!isCurrent()) {
        return 0;
      }
      scheduled += 1;
    } catch {
      // Останавливаемся на первой ошибке вместо повтора для каждого вхождения.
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
 * Решает, когда сработает каждое напоминание (#15, #41), не трогая платформенный
 * слой уведомлений, так что нативная очередь и веб-таймеры делят один набор правил.
 * Результат отсортирован по времени.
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
    // Сначала время записи: у старых строк его нет, и они держат глобальное.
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

    // «Своё» привязывает один абсолютный момент к ближайшему неоплаченному вхождению;
    // остальное расписание сохраняет относительный срок.
    const custom = parseReminderMoment(payment.remindAt);
    const customFuture = custom !== null && custom.getTime() > now.valueOf();
    if (customFuture) {
      announce(custom, first.dueDate);
    }
    for (const { due, dueDate } of customFuture ? dues.slice(1) : dues) {
      const day = due.subtract(leadDays, 'day');
      // `startOf('minute')` отбрасывает секунды и миллисекунды: триггер DATE должен
      // попасть ровно в выбранную минуту, а не на её обрывок.
      const notifyAt = day.hour(hour).minute(minute).startOf('minute');
      if (!notifyAt.isAfter(now)) {
        continue;
      }
      announce(notifyAt.toDate(), dueDate);
    }
  }

  // Хронологический порядок: когда очередь обрезают, ближайшие напоминания выживают.
  planned.sort((left, right) => left.at.getTime() - right.at.getTime());
  return planned;
}

/**
 * Веб-замена нативной очереди: страница сама показывает ближайшие напоминания
 * через браузерный Notification API. Таймеры покрывают сутки вперёд — столько
 * реально живёт открытая вкладка; каждое изменение данных пересобирает пачку,
 * так что более поздние напоминания подхватятся при следующем заходе.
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
