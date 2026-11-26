import type { Dayjs } from 'dayjs';

import { toISODate } from './dateEngine';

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
