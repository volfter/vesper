import dayjs from 'dayjs';

import type { Payment } from '@/types';

const THIN_SPACE = '\u00A0';

const MONTHS_SHORT = [
  'янв',
  'фев',
  'мар',
  'апр',
  'мая',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
] as const;

const MONTHS_FULL = [
  'январь',
  'февраль',
  'март',
  'апрель',
  'май',
  'июнь',
  'июль',
  'август',
  'сентябрь',
  'октябрь',
  'ноябрь',
  'декабрь',
] as const;

/** Monday-first weekday labels. */
export const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

const WEEKDAYS_BY_DOW = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'] as const;

/** "14 500" — grouped digits without a currency sign. */
export function formatNumber(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded < 0 ? '−' : '';
  const grouped = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, THIN_SPACE);
  return `${sign}${grouped}`;
}

/** "14 500 ₽" */
export function formatMoney(value: number): string {
  return `${formatNumber(value)}\u00A0₽`;
}

/** "2 300 ₽ — 2 700 ₽" */
export function formatMoneyRange(min: number, max: number): string {
  return `${formatMoney(min)} — ${formatMoney(max)}`;
}

/** "± 500" */
export function formatVariance(variance: number): string {
  return `±\u00A0${formatNumber(variance)}`;
}

/**
 * Money label for any amount:
 * "42 000 ₽", "≈ 8 000 ₽ ± 500", "без суммы".
 */
export function formatAmountLabel(
  amount: number | null,
  options: { variance?: number | null; isApproximate?: boolean } = {},
): string {
  if (amount === null) {
    return 'без суммы';
  }
  const approx = options.isApproximate ? '≈\u00A0' : '';
  const varianceValue = options.variance ?? null;
  const variance =
    varianceValue !== null && varianceValue !== 0 ? `\u00A0${formatVariance(varianceValue)}` : '';
  return `${approx}${formatMoney(amount)}${variance}`;
}

/** Money label for a whole payment definition. */
export function formatPaymentAmount(payment: Payment): string {
  return formatAmountLabel(payment.amount, {
    variance: payment.variance,
    isApproximate: payment.isApproximate,
  });
}

/** "12 дек" */
export function formatDayMonth(iso: string): string {
  const date = dayjs(iso);
  return `${date.date()}\u00A0${MONTHS_SHORT[date.month()] ?? ''}`;
}

/** "чт" */
export function formatWeekday(iso: string): string {
  return WEEKDAYS_BY_DOW[dayjs(iso).day()] ?? '';
}

/** "12 дек, чт" */
export function formatDayWithWeekday(iso: string): string {
  return `${formatDayMonth(iso)}, ${formatWeekday(iso)}`;
}

/** "декабрь 2026" */
export function formatMonthTitle(iso: string): string {
  const date = dayjs(iso);
  return `${MONTHS_FULL[date.month()] ?? ''} ${date.year()}`;
}

/** Russian pluralisation: plural(3, ['день', 'дня', 'дней']) → "дня". */
export function pluralRu(count: number, forms: readonly [string, string, string]): string {
  const abs = Math.abs(count) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) {
    return forms[2];
  }
  if (last > 1 && last < 5) {
    return forms[1];
  }
  if (last === 1) {
    return forms[0];
  }
  return forms[2];
}

/** "14 дней", "1 день", "22 дня" */
export function formatDays(count: number): string {
  return `${count} ${pluralRu(count, ['день', 'дня', 'дней'])}`;
}

/** "21 дн." — the compact duration used by the period capsule. */
export function formatDaysShort(count: number): string {
  return `${count}\u00A0дн.`;
}

/** "26.11.2026" — the shape used by manual date inputs. */
export function formatDateInput(iso: string): string {
  return dayjs(iso).format('DD.MM.YYYY');
}

/**
 * Parses a manual date entry ("26.11.2026", "26/11/2026", "26 11 2026").
 * Returns an ISO date only for a real calendar day, otherwise `null`.
 */
export function parseDateInput(text: string): string | null {
  const match = /^(\d{1,2})[.\-/,\s](\d{1,2})[.\-/,\s](\d{4})$/.exec(text.trim());
  if (!match) {
    return null;
  }
  const [, dayPart, monthPart, yearPart] = match;
  if (!dayPart || !monthPart || !yearPart) {
    return null;
  }
  const day = Number(dayPart);
  const month = Number(monthPart);
  const year = Number(yearPart);
  const date = dayjs(new Date(year, month - 1, day));
  if (date.year() !== year || date.month() !== month - 1 || date.date() !== day) {
    return null;
  }
  return date.format('YYYY-MM-DD');
}

/** Digits from a money input, `null` when nothing was typed. */
export function parseAmountInput(text: string): number | null {
  const digits = text.replace(/[^\d]/g, '');
  if (digits.length === 0) {
    return null;
  }
  const value = Number(digits);
  return Number.isFinite(value) ? value : null;
}

/**
 * "Сегодня — 10 дек • 15 дней" while the period starts today,
 * "21 ноя — 5 дек • 15 дней" once it was shifted.
 * Duration is inclusive of both bounds (#11).
 */
export function formatPeriodLabel(start: string, end: string, today: string): string {
  const startLabel = start === today ? 'Сегодня' : formatDayMonth(start);
  if (start === end) {
    return `${startLabel} • 1 день`;
  }
  const days = Math.max(1, dayjs(end).diff(dayjs(start), 'day') + 1);
  return `${startLabel} — ${formatDayMonth(end)} • ${formatDays(days)}`;
}

/** "5 дек, сб" — the short today line for the header (#4). */
export function formatTodayLine(iso: string): string {
  return formatDayWithWeekday(iso);
}

/** Human schedule summary for the "Все платежи" list (#16). */
export function formatScheduleLabel(payment: Payment): string {
  const day = payment.dayOfMonth ?? dayjs(payment.startDate).date();
  switch (payment.scheduleType) {
    case 'once':
      return `разовый · ${formatDayMonth(payment.startDate)}`;
    case 'monthly_date':
      return `${day}-го числа`;
    case 'interval': {
      const step = Math.max(1, payment.intervalValue);
      if (step === 1) {
        return payment.intervalUnit === 'day'
          ? 'каждый день'
          : payment.intervalUnit === 'week'
            ? 'каждую неделю'
            : payment.intervalUnit === 'month'
              ? 'каждый месяц'
              : 'каждый год';
      }
      const unit =
        payment.intervalUnit === 'day'
          ? pluralRu(step, ['день', 'дня', 'дней'])
          : payment.intervalUnit === 'week'
            ? pluralRu(step, ['неделя', 'недели', 'недель'])
            : payment.intervalUnit === 'month'
              ? pluralRu(step, ['месяц', 'месяца', 'месяцев'])
              : pluralRu(step, ['год', 'года', 'лет']);
      return `каждые ${step} ${unit}`;
    }
    default:
      return '';
  }
}
