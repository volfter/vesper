/**
 * Правила расписания и напоминаний для диспетчера Telegram.
 *
 * Этот файл намеренно без зависимостей: он работает на Deno (Edge Functions)
 * и импортируется в `src/utils/dateEngine.serverParity.test.ts`, который держит
 * его в согласии с `src/utils/dateEngine.ts`. Если одна сторона изменится, тест
 * паритета упадёт, и два движка никогда не разойдутся молча.
 *
 * Календарная арифметика работает на UTC-номерах дней, так что летнее время
 * никогда не сдвинет срок. С часовым поясом пользователя IANA сверяется только
 * время напоминания.
 */

export type ScheduleType = 'once' | 'interval' | 'monthly_date';
export type IntervalUnit = 'day' | 'week' | 'month' | 'year';
export type ReminderTriggerKey = 'relative' | 'custom';

const DAY_MS = 86_400_000;
const MAX_OCCURRENCES = 1000;
const MAX_INTERVAL_STEPS = 4000;

export interface CalendarDate {
  year: number;
  month: number;
  day: number;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** `YYYY-MM-DD` → части; `null` для некорректной или невозможной даты. */
export function parseISODate(value: string | null | undefined): CalendarDate | null {
  if (typeof value !== 'string') {
    return null;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    return null;
  }
  return { year, month, day };
}

function pad(value: number, size = 2): string {
  return String(value).padStart(size, '0');
}

export function isoFromParts(parts: CalendarDate): string {
  return `${pad(parts.year, 4)}-${pad(parts.month)}-${pad(parts.day)}`;
}

function utcFromParts(parts: CalendarDate): number {
  return Date.UTC(parts.year, parts.month - 1, parts.day);
}

function partsFromUtc(ms: number): CalendarDate {
  const date = new Date(ms);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

export function addDays(parts: CalendarDate, days: number): CalendarDate {
  return partsFromUtc(utcFromParts(parts) + days * DAY_MS);
}

/** Сдвиг месяца, не пускающий 31 февраля в календарь (банковское правило конца месяца). */
export function addMonthsClamped(parts: CalendarDate, months: number): CalendarDate {
  const total = parts.year * 12 + (parts.month - 1) + months;
  const year = Math.floor(total / 12);
  const month = total - year * 12 + 1;
  return { year, month, day: Math.min(parts.day, daysInMonth(year, month)) };
}

/** Сдвигает ISO-дату на целые дни; неверный ввод возвращается нетронутым. */
export function shiftISO(value: string, days: number): string {
  const parts = parseISODate(value);
  return parts === null ? value : isoFromParts(addDays(parts, days));
}

function monthIndex(parts: CalendarDate): number {
  return parts.year * 12 + parts.month - 1;
}

/**
 * Всё, что движку дат нужно из строки платежа. `startDate` — якорь:
 * до него вхождения не генерируются.
 */
export interface ScheduleSpec {
  scheduleType: ScheduleType;
  intervalValue: number;
  intervalUnit: IntervalUnit;
  dayOfMonth: number | null;
  startDate: string;
  endDate: string | null;
}

function addUnits(anchor: CalendarDate, amount: number, unit: IntervalUnit): CalendarDate {
  switch (unit) {
    case 'day':
      return addDays(anchor, amount);
    case 'week':
      return addDays(anchor, amount * 7);
    case 'month':
      return addMonthsClamped(anchor, amount);
    case 'year':
      return addMonthsClamped(anchor, amount * 12);
  }
}

/** Первый шаг, который стоит проверить: никогда не стартуем после первого вхождения в диапазоне. */
function estimateStep(anchor: CalendarDate, from: CalendarDate, step: number, unit: IntervalUnit): number {
  const days = Math.floor((utcFromParts(from) - utcFromParts(anchor)) / DAY_MS);
  let distance: number;
  switch (unit) {
    case 'day':
      distance = days;
      break;
    case 'week':
      distance = Math.floor(days / 7);
      break;
    case 'month':
      distance = monthIndex(from) - monthIndex(anchor);
      break;
    case 'year':
      distance = Math.floor((monthIndex(from) - monthIndex(anchor)) / 12);
      break;
  }
  // Два шага запаса: дробная оценка никогда не должна перепрыгнуть дату.
  return Math.max(0, Math.floor(distance / step) - 2);
}

/**
 * Все сроки внутри `[fromISO, toISO]`, включительно, повторяющие
 * `scheduleDueDates()` приложения. Отсортированы и без дублей.
 */
export function scheduleDueDates(spec: ScheduleSpec, fromISO: string, toISO: string): string[] {
  const from = parseISODate(fromISO);
  const to = parseISODate(toISO);
  const anchor = parseISODate(spec.startDate);
  if (from === null || to === null || anchor === null) {
    return [];
  }
  // «До даты» останавливает расписание, не удаляя историю платежей.
  const endISO = spec.endDate !== null && spec.endDate < toISO ? spec.endDate : toISO;
  const end = parseISODate(endISO);
  if (end === null || endISO < fromISO) {
    return [];
  }

  const dates: string[] = [];
  switch (spec.scheduleType) {
    case 'once': {
      if (spec.startDate >= fromISO && spec.startDate <= endISO) {
        dates.push(spec.startDate);
      }
      break;
    }
    case 'monthly_date': {
      const day = spec.dayOfMonth ?? anchor.day;
      const first = Math.max(monthIndex(anchor), monthIndex(from));
      for (let index = first; index - first < MAX_OCCURRENCES; index += 1) {
        const year = Math.floor(index / 12);
        const month = (index - year * 12) + 1;
        const dueISO = isoFromParts({ year, month, day: Math.min(day, daysInMonth(year, month)) });
        if (dueISO > endISO) {
          break;
        }
        if (dueISO >= fromISO && dueISO >= spec.startDate) {
          dates.push(dueISO);
        }
      }
      break;
    }
    case 'interval': {
      const step = Math.max(1, Math.trunc(spec.intervalValue) || 1);
      const first = estimateStep(anchor, from, step, spec.intervalUnit);
      for (let index = first; index - first < MAX_INTERVAL_STEPS; index += 1) {
        const dueISO = isoFromParts(addUnits(anchor, index * step, spec.intervalUnit));
        if (dueISO > endISO) {
          break;
        }
        if (dueISO >= fromISO && dueISO >= spec.startDate) {
          dates.push(dueISO);
          if (dates.length >= MAX_OCCURRENCES) {
            break;
          }
        }
      }
      break;
    }
  }

  return [...new Set(dates)].sort();
}

// --------------------------------------------------------------------------
// Часовые пояса
// --------------------------------------------------------------------------

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const cached = formatters.get(timeZone);
  if (cached !== undefined) {
    return cached;
  }
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  formatters.set(timeZone, formatter);
  return formatter;
}

/** Если сохранённая зона не валидное имя IANA, берётся UTC. */
export function safeTimeZone(value: string | null | undefined): string {
  const candidate = typeof value === 'string' && value.trim() !== '' ? value.trim() : 'UTC';
  try {
    formatterFor(candidate);
    return candidate;
  } catch {
    return 'UTC';
  }
}

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function partsInZone(ms: number, timeZone: string): ZonedParts {
  const parts = formatterFor(timeZone).formatToParts(new Date(ms));
  const read = (type: string): number => {
    const found = parts.find((part) => part.type === type);
    return found === undefined ? 0 : Number(found.value);
  };
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour'),
    minute: read('minute'),
    second: read('second'),
  };
}

/** Календарный день `now` в зоне пользователя, `YYYY-MM-DD`. */
export function zonedTodayISO(now: number, timeZone: string): string {
  const { year, month, day } = partsInZone(now, timeZone);
  return isoFromParts({ year, month, day });
}

/** Смещение зоны в этот момент: локальные часы минус UTC. */
export function timeZoneOffsetMs(ms: number, timeZone: string): number {
  const whole = Math.floor(ms / 1000) * 1000;
  const parts = partsInZone(whole, timeZone);
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - whole;
}

export function parseClock(value: string | null | undefined): { hour: number; minute: number } | null {
  if (typeof value !== 'string') {
    return null;
  }
  const match = /^(\d{1,2}):(\d{1,2})$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    return null;
  }
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) {
    return null;
  }
  return { hour, minute };
}

/** Каноническое "HH:mm"; всё непригодное становится 09:00. */
export function normalizeClock(value: string | null | undefined): string {
  const clock = parseClock(value);
  return clock === null ? '09:00' : `${pad(clock.hour)}:${pad(clock.minute)}`;
}

/** UTC-момент для настенного времени в зоне пользователя. */
export function zonedWallTimeToMs(
  dateISO: string,
  clock: string,
  timeZone: string,
): number | null {
  const date = parseISODate(dateISO);
  const time = parseClock(clock);
  if (date === null || time === null) {
    return null;
  }
  const naive = Date.UTC(date.year, date.month - 1, date.day, time.hour, time.minute);
  // Смещение в угаданный момент обычно верное; одного прохода коррекции
  // хватает на часы, которые сдвигает переход на летнее время.
  const guess = naive - timeZoneOffsetMs(naive, timeZone);
  const corrected = naive - timeZoneOffsetMs(guess, timeZone);
  return corrected === guess ? guess : corrected;
}

// --------------------------------------------------------------------------
// Планирование напоминаний
// --------------------------------------------------------------------------

export interface ChannelSettings {
  timezone: string;
  globalRemindersEnabled: boolean;
  globalReminderTime: string;
  globalDaysBefore: number;
}

/** Поля напоминания строки платежа рядом с его расписанием. */
export interface ReminderPayment extends ScheduleSpec {
  id: string;
  kind: 'expense' | 'income';
  remindEnabled: boolean;
  remindOnDate: boolean;
  remindDaysBefore: number | null;
  remindTime: string | null;
  remindAt: string | null;
}

export interface ReminderCandidate {
  paymentId: string;
  dueDate: string;
  triggerKey: ReminderTriggerKey;
  /** Момент, к которому было приурочено напоминание, эпоха в миллисекундах. */
  fireAt: number;
}

export interface PlanRemindersOptions {
  /** Текущий момент, эпоха в миллисекундах. */
  now: number;
  /** Насколько поздно ещё можно доставить пропущенное напоминание. */
  graceMs: number;
  channel: ChannelSettings;
  isPaid: (paymentId: string, dueDate: string) => boolean;
  wasSent: (paymentId: string, dueDate: string, triggerKey: ReminderTriggerKey) => boolean;
}

const MAX_LEAD_DAYS = 30;
const DEFAULT_EXPENSE_LEAD = 3;
const DEFAULT_INCOME_LEAD = 1;

function clampLeadDays(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_EXPENSE_LEAD;
  }
  return Math.min(MAX_LEAD_DAYS, Math.max(0, Math.trunc(value)));
}

/** Повторяет `reminderIsEnabled()`: поступления держат старый флаг дня платежа. */
export function reminderIsEnabled(payment: Pick<ReminderPayment, 'kind' | 'remindEnabled' | 'remindOnDate'>): boolean {
  return payment.kind === 'income'
    ? payment.remindOnDate || payment.remindEnabled
    : payment.remindEnabled;
}

/**
 * Повторяет `reminderLeadDays()`. Поступление ставит свой флаг дня платежа выше
 * любого сохранённого срока — так делает приложение, и эти два места должны совпадать.
 * Срок канала — запасное значение для записи без своего.
 */
export function reminderLeadDays(
  payment: Pick<ReminderPayment, 'kind' | 'remindOnDate' | 'remindDaysBefore'>,
  globalDaysBefore: number,
): number {
  if (payment.kind === 'income' && payment.remindOnDate) {
    return 0;
  }
  const fallback = payment.kind === 'income'
    ? DEFAULT_INCOME_LEAD
    : clampLeadDays(globalDaysBefore);
  return payment.remindDaysBefore === null
    ? fallback
    : clampLeadDays(payment.remindDaysBefore);
}

/** "YYYY-MM-DDTHH:mm" → { date, clock }; `null`, если значение некорректно. */
function splitReminderMoment(value: string | null): { date: string; clock: string } | null {
  if (typeof value !== 'string') {
    return null;
  }
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(value.trim());
  return match?.[1] !== undefined && match[2] !== undefined
    ? { date: match[1], clock: match[2] }
    : null;
}

/**
 * Все напоминания, срок которых наступил внутри окна отсрочки и которые ещё не
 * доставлены, по порядку времени. Повторяет правила `planReminders()` из
 * `src/utils/reminders.ts`, с одним дополнением: настройки канала задают срок
 * по умолчанию и время для записей без своих.
 */
export function planReminders(
  payments: readonly ReminderPayment[],
  options: PlanRemindersOptions,
): ReminderCandidate[] {
  const { channel, now, graceMs } = options;
  if (!channel.globalRemindersEnabled) {
    return [];
  }
  const timeZone = safeTimeZone(channel.timezone);
  const today = zonedTodayISO(now, timeZone);
  const candidates: ReminderCandidate[] = [];

  for (const payment of payments) {
    if (!reminderIsEnabled(payment)) {
      continue;
    }
    const lead = reminderLeadDays(payment, channel.globalDaysBefore);
    const clock = normalizeClock(payment.remindTime ?? channel.globalReminderTime);
    // День назад (напоминание может прийти после полуночи) и срок плюс два
    // дня вперёд покрывают каждый триггер этого запуска.
    const dues = scheduleDueDates(payment, shiftISO(today, -1), shiftISO(today, lead + 2))
      .filter((dueDate) => !options.isPaid(payment.id, dueDate));
    const firstDue = dues[0];
    if (firstDue === undefined) {
      continue;
    }

    // «Своё» привязывает ближайшее вхождение к одному абсолютному моменту.
    const moment = splitReminderMoment(payment.remindAt);
    const customAt = moment === null
      ? null
      : zonedWallTimeToMs(moment.date, moment.clock, timeZone);
    const customRelevant = customAt !== null && customAt > now - graceMs;
    if (customAt !== null && customRelevant && customAt <= now) {
      candidates.push({
        paymentId: payment.id,
        dueDate: firstDue,
        triggerKey: 'custom',
        fireAt: customAt,
      });
    }

    const relativeDues = customRelevant ? dues.slice(1) : dues;
    for (const dueDate of relativeDues) {
      const fireAt = zonedWallTimeToMs(shiftISO(dueDate, -lead), clock, timeZone);
      if (fireAt === null || fireAt > now || now - fireAt > graceMs) {
        continue;
      }
      candidates.push({ paymentId: payment.id, dueDate, triggerKey: 'relative', fireAt });
    }
  }

  return candidates
    .filter((candidate) => !options.wasSent(candidate.paymentId, candidate.dueDate, candidate.triggerKey))
    .sort((left, right) => left.fireAt - right.fireAt || left.paymentId.localeCompare(right.paymentId));
}
