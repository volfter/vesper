import type { Dayjs } from 'dayjs';

import { toISODate, type DateRange, type ScheduledPayment } from './dateEngine';

export interface CalendarDay {
  /** ISO date (YYYY-MM-DD). */
  iso: string;
  /** Day of month, 1–31. */
  day: number;
}

/** Monday-first week: 7 slots, empty leading/trailing cells are `null`. */
export type CalendarWeek = readonly (CalendarDay | null)[];

/**
 * Builds the month grid as whole weeks so the view can render a stable
 * 7-column layout without extra offset math.
 */
export function buildMonthWeeks(month: Dayjs): CalendarWeek[] {
  const first = month.startOf('month');
  const leadingBlanks = (first.day() + 6) % 7; // Sunday (0) → 6, Monday (1) → 0
  const totalDays = month.daysInMonth();
  const cellCount = Math.ceil((leadingBlanks + totalDays) / 7) * 7;

  const cells: (CalendarDay | null)[] = [];
  for (let index = 0; index < cellCount; index += 1) {
    const dayOfMonth = index - leadingBlanks + 1;
    if (dayOfMonth < 1 || dayOfMonth > totalDays) {
      cells.push(null);
      continue;
    }
    const date = first.date(dayOfMonth);
    cells.push({ iso: toISODate(date), day: dayOfMonth });
  }

  const weeks: CalendarWeek[] = [];
  for (let index = 0; index < cells.length; index += 7) {
    weeks.push(cells.slice(index, index + 7));
  }
  return weeks;
}

/** Per-day event marks behind the dots of one month grid. */
export interface DateMark {
  /** Charges due that day; receipts are counted apart. */
  total: number;
  paid: number;
  /** Unpaid occurrences due before today (#14). */
  overdue: number;
  /** Receipts landing that day — money in, never a debt. */
  income: number;
}

/** Inclusive boundaries of the month that owns `month`. */
export function monthRange(month: Dayjs): DateRange {
  return {
    start: toISODate(month.startOf('month')),
    end: toISODate(month.endOf('month')),
  };
}

/** Folds scheduled rows into one mark per calendar day. */
export function buildDateMarks(
  rows: readonly ScheduledPayment[],
  today: string,
): ReadonlyMap<string, DateMark> {
  const result = new Map<string, DateMark>();
  for (const { payment, occurrence } of rows) {
    const current =
      result.get(occurrence.dueDate) ?? { total: 0, paid: 0, overdue: 0, income: 0 };
    if (payment.kind === 'income') {
      // Receipts get their own marker and never turn a day red.
      result.set(occurrence.dueDate, { ...current, income: current.income + 1 });
      continue;
    }
    const isOverdue = !occurrence.isPaid && occurrence.dueDate < today;
    result.set(occurrence.dueDate, {
      total: current.total + 1,
      paid: current.paid + (occurrence.isPaid ? 1 : 0),
      overdue: current.overdue + (isOverdue ? 1 : 0),
      income: current.income,
    });
  }
  return result;
}
