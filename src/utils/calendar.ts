import dayjs, { type Dayjs } from 'dayjs';

import type { Payment } from '@/types';

import { toISODate, type DateRange, type ScheduledPayment } from './dateEngine';
import { MONTHS_SHORT } from './format';

export interface CalendarDay {
  /** ISO-дата (YYYY-MM-DD). */
  iso: string;
  /** День месяца, 1–31. */
  day: number;
}

/** Неделя с понедельника: 7 слотов, пустые ячейки в начале и конце — `null`. */
export type CalendarWeek = readonly (CalendarDay | null)[];

/**
 * Собирает сетку месяца целыми неделями, чтобы вид рендерил стабильную
 * раскладку в 7 колонок без лишней математики смещений.
 */
export function buildMonthWeeks(month: Dayjs): CalendarWeek[] {
  const first = month.startOf('month');
  const leadingBlanks = (first.day() + 6) % 7; // Воскресенье (0) → 6, понедельник (1) → 0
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

/** Метки событий по дням под точками одной сетки месяца. */
export interface DateMark {
  /** Платежи к оплате в этот день; поступления считаются отдельно. */
  total: number;
  paid: number;
  /** Неоплаченные вхождения со сроком до сегодня (#14). */
  overdue: number;
  /** Поступления в этот день — деньги пришли, а не долг. */
  income: number;
}

/** Границы месяца, которому принадлежит `month`, включительно. */
export function monthRange(month: Dayjs): DateRange {
  return {
    start: toISODate(month.startOf('month')),
    end: toISODate(month.endOf('month')),
  };
}

/**
 * Короткий диапазон неподтверждённого окна поступления: «23–27 дек»,
 * «30 дек – 2 янв». Обратный порядок дат мягко упорядочивается.
 */
export function formatIncomeWindow(startIso: string, endIso: string): string {
  const start = dayjs(startIso);
  const end = dayjs(endIso);
  if (!start.isValid() || !end.isValid()) {
    return '';
  }
  const from = start.isAfter(end, 'day') ? end : start;
  const to = start.isAfter(end, 'day') ? start : end;
  const fromMonth = MONTHS_SHORT[from.month()] ?? '';
  const toMonth = MONTHS_SHORT[to.month()] ?? '';
  if (from.isSame(to, 'day')) {
    return `${to.date()} ${toMonth}`;
  }
  if (from.year() === to.year() && from.month() === to.month()) {
    return `${from.date()}–${to.date()} ${toMonth}`;
  }
  return `${from.date()} ${fromMonth} – ${to.date()} ${toMonth}`;
}

/**
 * Подпись окна для календаря: возвращает диапазон только у поступления с
 * открытым окном; точная дата и расходы остаются `null`.
 */
export function incomeWindowLabel(
  payment: Pick<Payment, 'kind' | 'windowStartDate' | 'startDate'>,
): string | null {
  if (payment.kind !== 'income' || !payment.windowStartDate) {
    return null;
  }
  return formatIncomeWindow(payment.windowStartDate, payment.startDate) || null;
}

/** Сворачивает запланированные строки в одну метку на календарный день. */
export function buildDateMarks(
  rows: readonly ScheduledPayment[],
  today: string,
): ReadonlyMap<string, DateMark> {
  const result = new Map<string, DateMark>();
  for (const { payment, occurrence } of rows) {
    const current =
      result.get(occurrence.dueDate) ?? { total: 0, paid: 0, overdue: 0, income: 0 };
    if (payment.kind === 'income') {
      // Поступления получают свою метку и никогда не делают день красным.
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
