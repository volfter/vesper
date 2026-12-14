import dayjs from 'dayjs';

import type { IntervalUnit, Payment, PaymentDefaults, PaymentFormValues, RepeatMode } from '@/types';
import { normalizeCurrency, parseAmountInput, validateDateInput } from './format';

/** Missing legacy fields inherit known values; explicit false/null remain edits. */
export function paymentDefaults(
  value: { [K in keyof PaymentDefaults]?: unknown },
  fallback: Partial<PaymentDefaults> = {},
): Required<PaymentDefaults> {
  const lead = value.remindDaysBefore ?? fallback.remindDaysBefore;
  const end = value.endDate === undefined ? fallback.endDate : value.endDate;
  return {
    currency: normalizeCurrency(value.currency === undefined ? fallback.currency : value.currency),
    kind: value.kind === 'income' || value.kind === 'expense'
      ? value.kind
      : fallback.kind ?? 'expense',
    endDate: typeof end === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(end) ? end : null,
    isActive: typeof value.isActive === 'boolean' ? value.isActive : fallback.isActive ?? true,
    remindOnDate: typeof value.remindOnDate === 'boolean'
      ? value.remindOnDate : fallback.remindOnDate ?? false,
    remindEnabled: typeof value.remindEnabled === 'boolean'
      ? value.remindEnabled : fallback.remindEnabled ?? false,
    // 0 is valid: such a nudge fires on the due day itself.
    remindDaysBefore: typeof lead === 'number' && Number.isInteger(lead) && lead >= 0 && lead <= 30
      ? lead : 3,
  };
}

/**
 * "YYYY-MM-DDTHH:mm" → local Date; `null` for a malformed or impossible
 * value. Plain `new Date(string)` happily rolls "31.02" over to March, so the
 * parsed parts are compared back to the input.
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

/** Canonical storage form of a picked moment; `null` when the parts overflow. */
export function normalizeReminderMoment(raw: string | null | undefined): string | null {
  const date = parseReminderMoment(raw);
  return date === null ? null : dayjs(date).format('YYYY-MM-DDTHH:mm');
}

/** Raw inputs stay separate from saved values so invalid drafts are not lost. */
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

/** Empty or exact amounts never retain a hidden estimate/spread. */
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

/** Keeps legacy month-day anchors when unrelated fields are edited. */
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

/** Called on submit; returns messages in visual field order. */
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
 * Maps a stored definition back to form values so the same form can edit it
 * from the main screen and from "Все платежи" (#16).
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
    // Absent and `null` both mean "no pinned moment": the presets decide.
    remindAt: payment.remindAt,
  };
}
