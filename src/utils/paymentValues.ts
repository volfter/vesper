import dayjs from 'dayjs';

import type { IntervalUnit, Payment, PaymentDefaults, PaymentFormValues, RepeatMode } from '@/types';
import { normalizeCurrency, parseAmountInput, validateDateInput } from './format';

/** Отсутствующие легаси-поля наследуют известные значения; явные false/null остаются правками. */
export function paymentDefaults(
  value: { [K in keyof PaymentDefaults]?: unknown },
  fallback: Partial<PaymentDefaults> = {},
): Required<PaymentDefaults> {
  const lead = value.remindDaysBefore ?? fallback.remindDaysBefore;
  const end = value.endDate === undefined ? fallback.endDate : value.endDate;
  const windowStart = value.windowStartDate === undefined
    ? fallback.windowStartDate : value.windowStartDate;
  return {
    currency: normalizeCurrency(value.currency === undefined ? fallback.currency : value.currency),
    kind: value.kind === 'income' || value.kind === 'expense'
      ? value.kind
      : fallback.kind ?? 'expense',
    endDate: typeof end === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(end) ? end : null,
    // Открытое окно даты живёт, пока не подтверждено точной датой; легаси-записи получают `null`.
    windowStartDate: typeof windowStart === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(windowStart)
      ? windowStart : null,
    isActive: typeof value.isActive === 'boolean' ? value.isActive : fallback.isActive ?? true,
    remindOnDate: typeof value.remindOnDate === 'boolean'
      ? value.remindOnDate : fallback.remindOnDate ?? false,
    remindEnabled: typeof value.remindEnabled === 'boolean'
      ? value.remindEnabled : fallback.remindEnabled ?? false,
    // 0 валиден: такое напоминание срабатывает в сам день срока.
    remindDaysBefore: typeof lead === 'number' && Number.isInteger(lead) && lead >= 0 && lead <= 30
      ? lead : 3,
  };
}

/**
 * «YYYY-MM-DDTHH:mm» → локальный Date; `null` для кривого или невозможного
 * значения. Простой `new Date(string)` с радостью перекатывает «31.02» в
 * март, поэтому разобранные части сверяются обратно со входом.
 */
export function parseReminderMoment(value: string | null | undefined): Date | null {
  if (typeof value !== 'string') {
    return null;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const date = new Date(year, month - 1, day, hour, minute, 0, 0);
  const same =
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day &&
    date.getHours() === hour &&
    date.getMinutes() === minute;
  return same ? date : null;
}

/** Каноническая форма хранения выбранного момента; `null`, когда части переполняются. */
export function normalizeReminderMoment(raw: string | null | undefined): string | null {
  const date = parseReminderMoment(raw);
  return date === null ? null : dayjs(date).format('YYYY-MM-DDTHH:mm');
}

/** Сырые вводы держатся отдельно от сохранённых значений, чтобы не терять невалидные черновики. */
export interface PaymentDraft {
  title: string;
  amountText: string;
  varianceText: string;
  isApproximate: boolean;
  repeat: RepeatMode;
  unit: IntervalUnit;
  stepText: string;
  dayOfMonthText: string;
  startDateText: string;
  hasEndDate: boolean;
  endDateText: string;
}

export type PaymentFormErrors = Partial<
  Record<'title' | 'amount' | 'variance' | 'step' | 'dayOfMonth' | 'startDate' | 'endDate', string>
>;

/** Пустая или точная сумма никогда не хранит скрытую оценку/разброс. */
export function paymentAmountValues(
  draft: Pick<PaymentDraft, 'amountText' | 'varianceText' | 'isApproximate'>,
) {
  const amount = parseAmountInput(draft.amountText);
  const isApproximate = amount !== null && draft.isApproximate;
  return {
    amount,
    isApproximate,
    variance: isApproximate ? parseAmountInput(draft.varianceText) : null,
  };
}

/** Сохраняет легаси-привязки «месяц-день» при правке несвязанных полей. */
export function paymentScheduleValues(
  draft: Pick<PaymentDraft, 'repeat' | 'unit' | 'stepText' | 'dayOfMonthText'>,
  startDate: string,
): Pick<PaymentFormValues, 'scheduleType' | 'dayOfMonth' | 'intervalValue' | 'intervalUnit'> {
  const monthly =
    draft.repeat === 'recurring' && draft.unit === 'month' && Number(draft.stepText) === 1;
  return {
    scheduleType: draft.repeat === 'once' ? 'once' : monthly ? 'monthly_date' : 'interval',
    dayOfMonth: monthly ? Number(draft.dayOfMonthText || dayjs(startDate).date()) : null,
    intervalValue: draft.repeat === 'once' || monthly ? 1 : Number(draft.stepText),
    intervalUnit: draft.repeat === 'once' || monthly ? 'month' : draft.unit,
  };
}

/** Вызывается при отправке; возвращает сообщения в визуальном порядке полей. */
export function validatePaymentDraft(draft: PaymentDraft): PaymentFormErrors {
  const errors: PaymentFormErrors = {};
  const { amount, variance } = paymentAmountValues(draft);
  if (!draft.title.trim()) errors.title = 'Введи название платежа';
  if (draft.amountText.trim() && (amount === null || amount <= 0)) {
    errors.amount = 'Сумма должна быть больше нуля';
  }
  if (
    amount !== null &&
    draft.isApproximate &&
    draft.varianceText.trim() &&
    (variance === null || variance <= 0)
  ) {
    errors.variance = 'Вилка должна быть больше нуля';
  }
  if (draft.repeat === 'recurring') {
    const step = Number(draft.stepText);
    if (!Number.isInteger(step) || step < 1) errors.step = 'Шаг должен быть не меньше 1';
    if (draft.unit === 'month' && step === 1 && draft.dayOfMonthText !== '') {
      const day = Number(draft.dayOfMonthText);
      if (!Number.isInteger(day) || day < 1 || day > 31)
        errors.dayOfMonth = 'Введи день от 1 до 31';
    }
  }
  const start = validateDateInput(draft.startDateText);
  if (!start.ok) errors.startDate = 'Введи дату в формате ДД.ММ.ГГГГ';
  if (draft.repeat === 'recurring' && draft.hasEndDate) {
    const end = validateDateInput(draft.endDateText);
    if (!end.ok) errors.endDate = 'Введи дату в формате ДД.ММ.ГГГГ';
    else if (start.ok && end.iso < start.iso) errors.endDate = 'Дата начала не может быть позже даты окончания';
  }
  return errors;
}

/**
 * Точная дата из компактного пикера окна поступления. Разовая запись
 * подтверждает дату и снимает окно, а повторяющийся шаблон сохраняет
 * «Плавающую дату» (`windowStartDate`) нетронутой для следующих месяцев.
 */
export function confirmedIncomeDateValues(payment: Payment, iso: string): PaymentFormValues {
  const recurring = payment.scheduleType !== 'once';
  const values = toFormValues(payment);
  return {
    ...values,
    startDate: iso,
    windowStartDate: recurring ? payment.windowStartDate ?? null : null,
    dayOfMonth:
      payment.scheduleType === 'monthly_date' ? dayjs(iso).date() : values.dayOfMonth,
  };
}

/**
 * Переводит сохранённое определение обратно в значения формы, чтобы та же
 * форма могла редактировать его и с главного экрана, и из «Все платежи» (#16).
 */
export function toFormValues(payment: Payment): PaymentFormValues {
  return {
    kind: payment.kind,
    currency: normalizeCurrency(payment.currency),
    title: payment.title,
    category: payment.category,
    amount: payment.amount,
    variance: payment.variance,
    isApproximate: payment.isApproximate,
    scheduleType: payment.scheduleType,
    dayOfMonth: payment.dayOfMonth,
    intervalValue: payment.intervalValue,
    intervalUnit: payment.intervalUnit,
    startDate: payment.startDate,
    endDate: payment.endDate,
    isActive: payment.isActive,
    remindOnDate: payment.remindOnDate,
    remindEnabled: payment.remindEnabled,
    remindDaysBefore: payment.remindDaysBefore,
    remindTime: payment.remindTime,
    // Отсутствие и `null` оба значат «нет закреплённого момента»: решают пресеты.
    remindAt: payment.remindAt,
  };
}
