/**
 * Schedule and reminder rules of the Telegram dispatcher.
 *
 * This file is deliberately dependency-free: it runs on Deno (Edge Functions)
 * and is imported by `src/utils/dateEngine.serverParity.test.ts`, which pins it
 * against `src/utils/dateEngine.ts`. If either side changes, the parity test
 * fails and the two engines can never drift apart silently.
 *
 * Calendar arithmetic runs on UTC day numbers, so daylight saving can never
 * shift a due date. Only the reminder clock is resolved against the user's
 * IANA time zone.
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

/** `YYYY-MM-DD` → parts; `null` for a malformed or impossible date. */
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

/** Month shift that keeps Feb 31 out of the calendar (bank end-of-month rule). */
export function addMonthsClamped(parts: CalendarDate, months: number): CalendarDate {
  const total = parts.year * 12 + (parts.month - 1) + months;
  const year = Math.floor(total / 12);
  const month = total - year * 12 + 1;
  return { year, month, day: Math.min(parts.day, daysInMonth(year, month)) };
}

/** Shifts an ISO date by whole days; an invalid input comes back untouched. */
export function shiftISO(value: string, days: number): string {
  const parts = parseISODate(value);
  return parts === null ? value : isoFromParts(addDays(parts, days));
}

function monthIndex(parts: CalendarDate): number {
  return parts.year * 12 + parts.month - 1;
}

/**
 * Everything the date engine needs from a payment row. `startDate` is the
 * anchor: no occurrence is generated before it.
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

/** First step worth inspecting: never start after the first occurrence in range. */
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
  // Two steps of headroom: a fractional estimate must never skip a date.
  return Math.max(0, Math.floor(distance / step) - 2);
}

/**
 * All due dates inside `[fromISO, toISO]`, both inclusive, mirroring
 * `scheduleDueDates()` of the app. Sorted and deduplicated.
 */
export function scheduleDueDates(spec: ScheduleSpec, fromISO: string, toISO: string): string[] {
  const from = parseISODate(fromISO);
  const to = parseISODate(toISO);
  const anchor = parseISODate(spec.startDate);
  if (from === null || to === null || anchor === null) {
    return [];
  }
  // "До даты" stops the schedule without deleting payment history.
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
// Time zones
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

/** Falls back to UTC when the stored zone is not a valid IANA name. */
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

/** Calendar day of `now` in the user's zone, `YYYY-MM-DD`. */
export function zonedTodayISO(now: number, timeZone: string): string {
  const { year, month, day } = partsInZone(now, timeZone);
  return isoFromParts({ year, month, day });
}

/** Offset of the zone at that instant: local wall clock minus UTC. */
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

/** Canonical "HH:mm"; anything unusable becomes 09:00. */
export function normalizeClock(value: string | null | undefined): string {
  const clock = parseClock(value);
  return clock === null ? '09:00' : `${pad(clock.hour)}:${pad(clock.minute)}`;
}

/** The UTC instant of a wall-clock moment in the user's zone. */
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
  // The offset at the guessed instant is usually right; one correction pass
  // covers the hours a DST switch moves.
  const guess = naive - timeZoneOffsetMs(naive, timeZone);
  const corrected = naive - timeZoneOffsetMs(guess, timeZone);
  return corrected === guess ? guess : corrected;
}

// --------------------------------------------------------------------------
// Reminder planning
// --------------------------------------------------------------------------

export interface ChannelSettings {
  timezone: string;
  globalRemindersEnabled: boolean;
  globalReminderTime: string;
  globalDaysBefore: number;
}

/** The reminder fields of a payment row, next to its schedule. */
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
  /** Moment the nudge was due, epoch milliseconds. */
  fireAt: number;
}

export interface PlanRemindersOptions {
  /** Current instant, epoch milliseconds. */
  now: number;
  /** How late a missed nudge may still be delivered. */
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

/** Mirrors `reminderIsEnabled()`: receipts keep their legacy due-day flag. */
export function reminderIsEnabled(payment: Pick<ReminderPayment, 'kind' | 'remindEnabled' | 'remindOnDate'>): boolean {
  return payment.kind === 'income'
    ? payment.remindOnDate || payment.remindEnabled
    : payment.remindEnabled;
}

/**
 * Mirrors `reminderLeadDays()`. A receipt keeps its due-day flag above any
 * stored lead time — that is what the app does, so the two must agree.
 * The channel lead time is the fallback of a record without its own.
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

/** "YYYY-MM-DDTHH:mm" → { date, clock }; `null` when the value is malformed. */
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
 * Every nudge that has come due inside the grace window and was not delivered
 * yet, sorted chronologically. Mirrors the rules of `planReminders()` in
 * `src/utils/reminders.ts`, with one addition: the channel settings decide the
 * default lead time and clock for records that carry none.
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
    // One day behind (a nudge can arrive after midnight) and the lead plus two
    // days ahead covers every trigger of this run.
    const dues = scheduleDueDates(payment, shiftISO(today, -1), shiftISO(today, lead + 2))
      .filter((dueDate) => !options.isPaid(payment.id, dueDate));
    const firstDue = dues[0];
    if (firstDue === undefined) {
      continue;
    }

    // «Своё» pins the nearest occurrence to one absolute moment.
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
