import dayjs, { type Dayjs } from 'dayjs';

import type {
  Currency,
  IntervalUnit,
  Payment,
  PaymentOccurrence,
} from '@/types';
import { CURRENCY_PRESETS, DEFAULT_CURRENCY, normalizeCurrency, roundMoney } from './format';

/** Canonical storage format for a calendar day. */
export const ISO_DATE = 'YYYY-MM-DD';

/** Safety valve for pathological ranges (e.g. a daily bill over decades). */
const MAX_OCCURRENCES = 1000;

/**
 * How far ahead of today upcoming unpaid charges are inspected (#23): next
 * occurrences after `range.end`. Overdue history has no horizon — a debt stays
 * visible until the user settles, deletes or ends it.
 */
export const UPCOMING_HORIZON_DAYS = 60;

/** Default window: 14 days from today, both bounds counted (#11). */
export const DEFAULT_PERIOD_DAYS = 14;

export type ISODate = string;

export interface DateRange {
  /** Inclusive lower bound, ISO date. */
  start: ISODate;
  /** Inclusive upper bound, ISO date. */
  end: ISODate;
}

/** An occurrence joined with the payment that produced it. */
export interface ScheduledPayment {
  payment: Payment;
  occurrence: PaymentOccurrence;
}

/** One unpaid occurrence without an amount, dated by its own due date (#52). */
export interface UnpricedOccurrence {
  title: string;
  dueDate: ISODate;
}

export interface CurrencyOccurrenceSummary {
  currency: Currency;
  totalCount: number;
  paidCount: number;
  remainingCount: number;
  /** Sum of unpaid occurrences with a known amount. */
  remainingTotal: number;
  /** Lower bound of `remainingTotal` once ± variances are applied. */
  remainingMin: number;
  /** Upper bound of `remainingTotal` once ± variances are applied. */
  remainingMax: number;
  /** Sum of already paid occurrences with a known amount. */
  paidTotal: number;
  /** True when a remaining payment is approximate or has a variance. */
  hasApproximateAmounts: boolean;
  /** True when at least one unpaid payment carries a ± variance. */
  hasVariances: boolean;
  /** Titles of unpaid payments without an amount ("+ коммуналка"). */
  unpricedTitles: string[];
  /**
   * Every unpaid occurrence without an amount, one entry per due date (#52).
   * Unlike `unpricedTitles` it is not deduplicated: the same name on two dates
   * is two rows of the opened list.
   */
  unpriced: UnpricedOccurrence[];
  /** Unpaid occurrences due before `today` (#14). */
  overdueCount: number;
  /** Sum of overdue occurrences with a known amount (#14). */
  overdueTotal: number;
  /** Overdue occurrences without an amount (#53). */
  overdueUnpricedCount: number;
}

type MonetaryTotal = 'remainingTotal' | 'remainingMin' | 'remainingMax' | 'paidTotal' | 'overdueTotal';

/** Scalar amounts are unavailable for mixed currencies; use the separate groups. */
export type OccurrenceSummary = Omit<CurrencyOccurrenceSummary, 'currency' | MonetaryTotal> & {
  [K in MonetaryTotal]: number | null;
} & { byCurrency: CurrencyOccurrenceSummary[] };

export function toDay(value: string | number | Date | Dayjs): Dayjs {
  return dayjs(value).startOf('day');
}

export function toISODate(value: string | number | Date | Dayjs): ISODate {
  return dayjs(value).format(ISO_DATE);
}

export function todayISO(): ISODate {
  return toISODate(new Date());
}

export function daysInMonth(reference: string | number | Date | Dayjs): number {
  return dayjs(reference).daysInMonth();
}

/**
 * Bank end-of-month rule: a payment anchored to the 31st lands on the 30th
 * in a 30-day month and on the 28th/29th in February.
 */
export function clampDayOfMonth(
  reference: string | number | Date | Dayjs,
  dayOfMonth: number,
): number {
  const upper = daysInMonth(reference);
  const normalized = Math.trunc(dayOfMonth);
  return Math.min(Math.max(Number.isFinite(normalized) ? normalized : 1, 1), upper);
}

/** The due date inside the month of `reference`, clamped to its last day. */
export function dueDateForDay(
  reference: string | number | Date | Dayjs,
  dayOfMonth: number,
): Dayjs {
  const month = dayjs(reference);
  return month.date(clampDayOfMonth(month, dayOfMonth)).startOf('day');
}

/** Anchor day of the month: explicit `dayOfMonth` or the start date's day. */
export function resolveScheduleDay(payment: Payment): number {
  if (payment.scheduleType === 'monthly_date') {
    return payment.dayOfMonth ?? toDay(payment.startDate).date();
  }
  return toDay(payment.startDate).date();
}

export function occurrenceId(paymentId: string, dueDate: ISODate): string {
  return `${paymentId}@${dueDate}`;
}

/** Whole days between two ISO dates (end − start). */
export function daysBetween(start: ISODate, end: ISODate): number {
  return toDay(end).diff(toDay(start), 'day');
}

/**
 * Inclusive length of a period: both bounds count, so 01.12…31.12 is 31 days.
 * Headers, presets and totals must all use this single rule (#11).
 */
export function inclusiveDays(start: ISODate, end: ISODate): number {
  return Math.max(1, daysBetween(start, end) + 1);
}

/** Last day of a window that holds `days` days inclusively from `start` (#11). */
export function periodEnd(start: ISODate, days: number): ISODate {
  const span = Number.isFinite(days) ? Math.max(1, Math.trunc(days)) : 1;
  return shiftISODate(start, span - 1);
}

/** Whole days a due date is overdue, at least one (#44). */
export function overdueDays(dueDate: ISODate, today: ISODate): number {
  return Math.max(1, daysBetween(dueDate, today));
}

/** Shifts an ISO date by whole days; negative values go back in time. */
export function shiftISODate(iso: ISODate, days: number): ISODate {
  return toISODate(toDay(iso).add(days, 'day'));
}

export function createOccurrence(payment: Payment, due: Dayjs): PaymentOccurrence {
  const dueDate = toISODate(due);
  return {
    id: occurrenceId(payment.id, dueDate),
    paymentId: payment.id,
    dueDate,
    actualAmount: null,
    isPaid: false,
    paidAt: null,
  };
}

function addMonthsClamped(anchor: Dayjs, months: number): Dayjs {
  const target = anchor.add(months, 'month');
  // `add` already clamps Feb from the 31st; clamping again keeps longer
  // chains (Jan 31 → Mar 31) honest.
  return target.date(Math.min(anchor.date(), target.daysInMonth())).startOf('day');
}

function addUnits(anchor: Dayjs, amount: number, unit: IntervalUnit): Dayjs {
  switch (unit) {
    case 'day':
      return anchor.add(amount, 'day');
    case 'week':
      return anchor.add(amount, 'week');
    case 'month':
      return addMonthsClamped(anchor, amount);
    case 'year':
      return addMonthsClamped(anchor, amount * 12);
    default:
      return anchor;
  }
}

function unitDiff(from: Dayjs, anchor: Dayjs, unit: IntervalUnit): number {
  switch (unit) {
    case 'day':
      return from.diff(anchor, 'day');
    case 'week':
      return from.diff(anchor, 'week');
    case 'month':
      return from.diff(anchor, 'month');
    case 'year':
      return from.diff(anchor, 'year');
    default:
      return 0;
  }
}

function collectMonthlyDates(payment: Payment, anchor: Dayjs, from: Dayjs, to: Dayjs): Dayjs[] {
  const day = resolveScheduleDay(payment);
  const firstMonth = anchor.startOf('month').isBefore(from.startOf('month'))
    ? from.startOf('month')
    : anchor.startOf('month');
  const lastMonth = to.startOf('month');
  if (lastMonth.isBefore(firstMonth, 'month')) {
    return [];
  }
  const span = lastMonth.diff(firstMonth, 'month') + 1;
  // The cap keeps the newest months: an old unpaid charge must stay visible.
  let cursor = span > MAX_OCCURRENCES
    ? lastMonth.subtract(MAX_OCCURRENCES, 'month')
    : firstMonth;
  const dates: Dayjs[] = [];

  while (!cursor.isAfter(to, 'day')) {
    const due = dueDateForDay(cursor, day);
    if (!due.isBefore(from, 'day') && !due.isBefore(anchor, 'day') && !due.isAfter(to, 'day')) {
      dates.push(due);
    }
    cursor = cursor.add(1, 'month');
  }

  return dates.slice(-MAX_OCCURRENCES);
}

function collectIntervalDates(payment: Payment, anchor: Dayjs, from: Dayjs, to: Dayjs): Dayjs[] {
  const step = Math.max(1, Math.trunc(payment.intervalValue) || 1);
  const unit = payment.intervalUnit;
  const first = Math.max(0, Math.floor(unitDiff(from, anchor, unit) / step) - 1);
  const approxLast = Math.max(first, Math.floor(unitDiff(to, anchor, unit) / step) + 1);
  // The cap keeps the newest occurrences: an old unpaid charge must stay visible.
  let index = approxLast - first > MAX_OCCURRENCES
    ? approxLast - MAX_OCCURRENCES
    : first;

  const dates: Dayjs[] = [];
  // A couple of extra steps cover rounding of `unitDiff` around month ends.
  while (dates.length < MAX_OCCURRENCES + 2) {
    const due = addUnits(anchor, index * step, unit);
    if (due.isAfter(to, 'day')) {
      break;
    }
    if (!due.isBefore(from, 'day') && !due.isBefore(anchor, 'day')) {
      dates.push(due);
    }
    index += 1;
  }

  return dates.slice(-MAX_OCCURRENCES);
}

/**
 * All due dates of a payment inside `[range.start, range.end]`, both inclusive.
 * Pure: depends only on the payment definition and the range.
 */
export function scheduleDueDates(payment: Payment, range: DateRange): Dayjs[] {
  if (!payment.isActive) {
    return [];
  }

  const from = toDay(range.start);
  let to = toDay(range.end);
  // "До даты" stops the schedule without deleting payment history (#12).
  if (payment.endDate !== null) {
    const stop = toDay(payment.endDate);
    if (stop.isBefore(to, 'day')) {
      to = stop;
    }
  }
  if (to.isBefore(from, 'day')) {
    return [];
  }

  const anchor = toDay(payment.startDate);
  let dates: Dayjs[];

  switch (payment.scheduleType) {
    case 'once':
      dates =
        !anchor.isBefore(from, 'day') && !anchor.isAfter(to, 'day') ? [anchor] : [];
      break;
    case 'monthly_date':
      dates = collectMonthlyDates(payment, anchor, from, to);
      break;
    case 'interval':
      dates = collectIntervalDates(payment, anchor, from, to);
      break;
    default:
      dates = [];
  }

  const seen = new Set<ISODate>();
  return dates
    .filter((date) => {
      const iso = toISODate(date);
      if (seen.has(iso)) {
        return false;
      }
      seen.add(iso);
      return true;
    })
    .sort((a, b) => a.valueOf() - b.valueOf());
}

/**
 * Occurrences for a whole workspace, sorted by due date.
 * Paid state is not known here — it lives in storage and is merged by the UI.
 */
export function collectOccurrences(
  payments: readonly Payment[],
  range: DateRange,
): PaymentOccurrence[] {
  const occurrences: PaymentOccurrence[] = [];

  for (const payment of payments) {
    for (const due of scheduleDueDates(payment, range)) {
      occurrences.push(createOccurrence(payment, due));
    }
  }

  return occurrences.sort(
    (a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id),
  );
}

/** Joins occurrences with their payments and keeps the schedule order. */
export function schedulePayments(
  payments: readonly Payment[],
  range: DateRange,
): ScheduledPayment[] {
  const byId = new Map(payments.map((payment) => [payment.id, payment]));
  const result: ScheduledPayment[] = [];

  for (const occurrence of collectOccurrences(payments, range)) {
    const payment = byId.get(occurrence.paymentId);
    if (payment) {
      result.push({ payment, occurrence });
    }
  }

  return result;
}

/**
 * Unpaid occurrences due before the period starts (#21). There is no horizon:
 * a debt stays in the list until the user settles, deletes or ends it. The
 * period itself keeps its meaning: these rows are an extra selection appended
 * to the feed, so a debt never silently drops out of sight when the default
 * window slides to today.
 *
 * Pause stops future charges only, so a paused record still reports its past
 * unpaid occurrences while keeping its original `payment` in the result.
 */
export function scheduleOverdue(
  payments: readonly Payment[],
  range: DateRange,
  today: ISODate,
  isPaid: (occurrenceId: string) => boolean,
): ScheduledPayment[] {
  const periodEnd = shiftISODate(range.start, -1);
  // The tail stops at the day before the period, or at yesterday when the
  // period is still ahead: either way it never overlaps the feed itself.
  const last = periodEnd < today ? periodEnd : shiftISODate(today, -1);
  const result: ScheduledPayment[] = [];
  for (const payment of payments) {
    if (payment.startDate > last) {
      continue;
    }
    const schedule = payment.isActive ? payment : { ...payment, isActive: true };
    for (const due of scheduleDueDates(schedule, { start: payment.startDate, end: last })) {
      const occurrence = createOccurrence(payment, due);
      if (!isPaid(occurrence.id)) {
        result.push({ payment, occurrence });
      }
    }
  }
  return result.sort(
    (a, b) =>
      a.occurrence.dueDate.localeCompare(b.occurrence.dueDate) ||
      a.occurrence.id.localeCompare(b.occurrence.id),
  );
}

/**
 * Nearest unpaid occurrences after the period ends, inside the horizon (#23).
 * Paused payments are excluded by `scheduleDueDates`, paid ones here.
 */
export function scheduleUpcoming(
  payments: readonly Payment[],
  range: DateRange,
  today: ISODate,
  isPaid: (occurrenceId: string) => boolean,
): ScheduledPayment[] {
  // A period that already ended: everything from today on is "next up".
  const start = range.end < today ? today : shiftISODate(range.end, 1);
  const end = shiftISODate(today, UPCOMING_HORIZON_DAYS);
  if (end < start) {
    return [];
  }
  return schedulePayments(payments, { start, end }).filter(
    (row) => !isPaid(row.occurrence.id),
  );
}

/** Income neighbors of today, independent of the selected period and paid state. */
export function scheduleIncomeAroundToday(
  payments: readonly Payment[],
  today: ISODate,
): { nextIncome: ScheduledPayment | null; lastIncome: ScheduledPayment | null } {
  let nextIncome: ScheduledPayment | null = null;
  let lastIncome: ScheduledPayment | null = null;

  for (const payment of payments) {
    if (payment.kind !== 'income' || !payment.isActive) continue;
    const anchor = toDay(payment.startDate);
    const reference = toDay(
      today < payment.startDate ? payment.startDate
        : payment.endDate !== null && today > payment.endDate ? payment.endDate : today,
    );
    let range: DateRange = { start: payment.startDate, end: payment.startDate };
    if (payment.scheduleType === 'monthly_date') {
      range = {
        start: toISODate(reference.subtract(1, 'month').startOf('month')),
        end: toISODate(reference.add(1, 'month').endOf('month')),
      };
    } else if (payment.scheduleType === 'interval') {
      const step = Math.max(1, Math.trunc(payment.intervalValue) || 1);
      const unit = payment.intervalUnit;
      const index = Math.max(0, Math.floor(unitDiff(reference, anchor, unit) / step) - 1);
      // Inspect neighboring cycles, not the whole history or a fixed-day horizon.
      range = {
        start: toISODate(addUnits(anchor, index * step, unit)),
        end: toISODate(addUnits(anchor, (index + 3) * step, unit)),
      };
    }

    for (const row of schedulePayments([payment], range)) {
      const date = row.occurrence.dueDate;
      if (date >= today && (!nextIncome || date < nextIncome.occurrence.dueDate ||
        (date === nextIncome.occurrence.dueDate && row.occurrence.id < nextIncome.occurrence.id))) {
        nextIncome = row;
      } else if (date < today && (!lastIncome || date > lastIncome.occurrence.dueDate ||
        (date === lastIncome.occurrence.dueDate && row.occurrence.id < lastIncome.occurrence.id))) {
        lastIncome = row;
      }
    }
  }
  return { nextIncome, lastIncome };
}

/**
 * Up to `count` nearest receipt dates from `today`, soonest first. The stats
 * plate and the smart presets of the period sheet read the same sequence, so
 * money in never has to be re-scheduled inside a component.
 */
export function scheduleIncomeSequence(
  payments: readonly Payment[],
  today: ISODate,
  count = 3,
): ScheduledPayment[] {
  if (count <= 0) {
    return [];
  }
  const horizon = shiftISODate(today, 366);
  const rows: ScheduledPayment[] = [];
  for (const payment of payments) {
    if (payment.kind !== 'income' || !payment.isActive) continue;
    const start = payment.startDate > today ? payment.startDate : today;
    if (start > horizon) continue;
    // Every receipt lands exactly once: neighbors share the same schedule.
    rows.push(...schedulePayments([payment], { start, end: horizon }).slice(0, count));
  }
  return rows
    .sort(
      (a, b) =>
        a.occurrence.dueDate.localeCompare(b.occurrence.dueDate) ||
        a.occurrence.id.localeCompare(b.occurrence.id),
    )
    .slice(0, count);
}

export interface SummarizeOptions {
  /** Include paused records, e.g. the tail of debts that survived a pause. */
  includeInactive?: boolean;
}

export function summarizeOccurrences(
  rows: readonly ScheduledPayment[],
  today: string,
  options: SummarizeOptions = {},
): OccurrenceSummary {
  const includeInactive = options.includeInactive === true;
  const groups = new Map<Currency, ScheduledPayment[]>();
  for (const row of rows) {
    if ((!includeInactive && !row.payment.isActive) || row.payment.kind === 'income') continue;
    const currency = normalizeCurrency(row.payment.currency);
    const group = groups.get(currency) ?? [];
    group.push(row);
    groups.set(currency, group);
  }
  const byCurrency = CURRENCY_PRESETS.flatMap(({ value }) => {
    const group = groups.get(value);
    return group ? [summarizeCurrencyOccurrences(group, today, value, includeInactive)] : [];
  });
  const { currency: _currency, ...single } = byCurrency[0] ??
    summarizeCurrencyOccurrences([], today, DEFAULT_CURRENCY, includeInactive);
  if (byCurrency.length <= 1) return { ...single, byCurrency };
  return {
    totalCount: byCurrency.reduce((sum, group) => sum + group.totalCount, 0),
    paidCount: byCurrency.reduce((sum, group) => sum + group.paidCount, 0),
    remainingCount: byCurrency.reduce((sum, group) => sum + group.remainingCount, 0),
    overdueCount: byCurrency.reduce((sum, group) => sum + group.overdueCount, 0),
    overdueUnpricedCount: byCurrency.reduce((sum, group) => sum + group.overdueUnpricedCount, 0),
    remainingTotal: null,
    remainingMin: null,
    remainingMax: null,
    paidTotal: null,
    overdueTotal: null,
    hasApproximateAmounts: byCurrency.some((group) => group.hasApproximateAmounts),
    hasVariances: byCurrency.some((group) => group.hasVariances),
    unpricedTitles: [...new Set(byCurrency.flatMap((group) => group.unpricedTitles))],
    // Units never mix here: the list carries names and dates, not money (#52).
    unpriced: byCurrency.flatMap((group) => group.unpriced).sort(byDueDate),
    byCurrency,
  };
}

/** Oldest due date first; same-day rows keep a stable title order (#52). */
function byDueDate(a: UnpricedOccurrence, b: UnpricedOccurrence): number {
  return a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title);
}

function summarizeCurrencyOccurrences(
  rows: readonly ScheduledPayment[],
  today: string,
  currency: Currency,
  includeInactive: boolean,
): CurrencyOccurrenceSummary {
  let totalCount = 0;
  let paidCount = 0;
  let knownRemaining = 0;
  let remainingMin = 0;
  let remainingMax = 0;
  let knownPaid = 0;
  let overdueCount = 0;
  let overdueTotal = 0;
  let overdueUnpricedCount = 0;
  let hasApproximateAmounts = false;
  let hasVariances = false;
  const unpricedTitles = new Set<string>();
  const unpriced: UnpricedOccurrence[] = [];

  for (const { payment, occurrence } of rows) {
    if (!includeInactive && !payment.isActive) continue;
    totalCount += 1;
    const amount = occurrence.actualAmount ?? payment.amount;

    if (occurrence.isPaid) {
      paidCount += 1;
      if (amount !== null) {
        knownPaid += amount;
      }
      continue;
    }

    if (occurrence.dueDate < today) {
      overdueCount += 1;
      if (amount !== null) {
        overdueTotal += amount;
      } else {
        overdueUnpricedCount += 1;
      }
    }

    if (amount === null) {
      unpricedTitles.add(payment.title);
      unpriced.push({ title: payment.title, dueDate: occurrence.dueDate });
      continue;
    }

    const isConfirmed = occurrence.actualAmount !== null;
    const variance = isConfirmed ? 0 : Math.max(0, payment.variance ?? 0);
    knownRemaining += amount;
    remainingMin += Math.max(0, amount - variance);
    remainingMax += amount + variance;
    if (variance > 0) {
      hasVariances = true;
    }
    if ((!isConfirmed && payment.isApproximate) || variance > 0) {
      hasApproximateAmounts = true;
    }
  }

  return {
    currency,
    totalCount,
    paidCount,
    remainingCount: totalCount - paidCount,
    // Kopecks at every accumulation boundary: 0,10 + 0,20 stays 0,30 (#51).
    remainingTotal: roundMoney(knownRemaining),
    remainingMin: roundMoney(remainingMin),
    remainingMax: roundMoney(remainingMax),
    paidTotal: roundMoney(knownPaid),
    hasApproximateAmounts,
    hasVariances,
    unpricedTitles: [...unpricedTitles],
    unpriced: unpriced.sort(byDueDate),
    overdueCount,
    overdueTotal: roundMoney(overdueTotal),
    overdueUnpricedCount,
  };
}

/**
 * Next due date at or after `from`, looking a year ahead.
 * Paused payments are inspected too so "Все платежи" can show their schedule (#16).
 */
export function nextDueDate(payment: Payment, from: ISODate): ISODate | null {
  const range: DateRange = { start: from, end: shiftISODate(from, 366) };
  const dates = scheduleDueDates({ ...payment, isActive: true }, range);
  const first = dates[0];
  return first ? toISODate(first) : null;
}

/**
 * Rough monthly load of a payment definition for the "Все платежи" header.
 * `null` for unpriced payments; one-off payments contribute nothing recurring.
 */
export function monthlyEquivalent(payment: Payment, from: ISODate = todayISO()): number | null {
  if (payment.amount === null || !payment.isActive || payment.scheduleType === 'once' ||
    (payment.endDate !== null && payment.endDate < from)) {
    return null;
  }
  const step = Math.max(1, payment.intervalValue);
  switch (payment.scheduleType === 'monthly_date' ? 'month' : payment.intervalUnit) {
    case 'day':
      return roundMoney((payment.amount * 30) / step);
    case 'week':
      return roundMoney((payment.amount * 52) / 12 / step);
    case 'month':
      return roundMoney(payment.amount / step);
    case 'year':
      return roundMoney(payment.amount / 12 / step);
    default:
      return null;
  }
}
