import type { AmountRegistry, PaidOverride, PaidRegistry } from '@/storage/localStore';
import { normalizeReminderTime } from '@/storage/settingsStore';
import type { OccurrenceVersions } from '@/storage/syncStore';
import type { CompatiblePayment, Currency, IntervalUnit, Payment, PaymentKind, ScheduleType } from '@/types';
import { normalizeCurrency } from '@/utils/format';
import { normalizeReminderMoment, paymentDefaults } from '@/utils/paymentValues';
import { isUUID, uuidFromString } from '@/utils/uuid';

/** Форма строки `public.payments` (snake_case, принадлежит серверу). */
export interface PaymentRow {
  id: string;
  workspace_id: string;
  user_id: string | null;
  kind: PaymentKind;
  title: string;
  category: string | null;
  amount: number | null;
  currency: Currency;
  variance: number | null;
  is_approximate: boolean;
  schedule_type: ScheduleType;
  interval_value: number;
  interval_unit: IntervalUnit;
  day_of_month: number | null;
  start_date: string;
  end_date: string | null;
  /** Начало неподтверждённого окна даты поступления; у строк из старых релизов отсутствует. */
  window_start_date?: string | null;
  is_active: boolean;
  remind_on_date: boolean;
  remind_enabled: boolean;
  remind_days_before: number | null;
  /** Часы записи и абсолютное напоминание; у строк из старых релизов отсутствуют. */
  remind_time?: string | null;
  remind_at?: string | null;
  updated_at: string;
  deleted_at?: string | null;
}

/** Форма строки `public.payment_occurrences`. */
export interface OccurrenceRow {
  id: string;
  payment_id: string;
  workspace_id: string;
  due_date: string;
  is_paid: boolean;
  paid_at: string | null;
  actual_amount: number | null;
  updated_at: string;
  paid_updated_at?: string | null;
  amount_updated_at?: string | null;
}

const SCHEDULE_TYPES: readonly ScheduleType[] = ['once', 'interval', 'monthly_date'];
const INTERVAL_UNITS: readonly IntervalUnit[] = ['day', 'week', 'month', 'year'];

function toNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** Серверные даты приходят как `YYYY-MM-DD` или как ISO-таймстамп для timestamptz. */
function toISODate(value: unknown): string | null {
  if (typeof value !== 'string' || value.length < 10) {
    return null;
  }
  const date = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}

/** Локальный id вхождения: `${paymentId}@${dueDate}`. */
export function occurrenceLocalId(paymentId: string, dueDate: string): string {
  return `${paymentId}@${dueDate}`;
}

export function splitOccurrenceId(id: string): { paymentId: string; dueDate: string } | null {
  const separator = id.lastIndexOf('@');
  if (separator <= 0) {
    return null;
  }
  const dueDate = id.slice(separator + 1);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
    return null;
  }
  return { paymentId: id.slice(0, separator), dueDate };
}

/** Строкам occurrences нужен uuid-ключ; стабильный хэш делает upsert идемпотентным. */
function occurrenceRowId(localId: string): string {
  return uuidFromString(`vesper:occurrence:${localId}`);
}

export function buildPaymentRow(
  payment: Payment,
  workspaceId: string,
  userId: string | null,
  deletedAt: string | null = null,
): PaymentRow {
  const defaults = paymentDefaults(payment);
  return {
    id: payment.id,
    workspace_id: workspaceId,
    user_id: payment.userId || userId,
    kind: defaults.kind,
    title: payment.title,
    category: payment.category ?? null,
    amount: payment.amount,
    currency: defaults.currency,
    variance: payment.variance,
    is_approximate: payment.isApproximate,
    schedule_type: payment.scheduleType,
    interval_value: payment.intervalValue,
    interval_unit: payment.intervalUnit,
    day_of_month: payment.dayOfMonth,
    start_date: payment.startDate,
    end_date: defaults.endDate,
    window_start_date: defaults.windowStartDate ?? null,
    is_active: defaults.isActive,
    remind_on_date: defaults.remindOnDate,
    remind_enabled: defaults.remindEnabled,
    remind_days_before: defaults.remindDaysBefore,
    remind_time: payment.remindTime ?? null,
    remind_at: payment.remindAt ?? null,
    updated_at: payment.updatedAt,
    deleted_at: deletedAt,
  };
}

export function rowToPayment(row: PaymentRow): CompatiblePayment | null {
  if (typeof row.id !== 'string' || row.id === '' || !isUUID(row.id)) {
    return null;
  }
  if (typeof row.title !== 'string' || typeof row.workspace_id !== 'string') {
    return null;
  }
  const startDate = toISODate(row.start_date);
  if (startDate === null) {
    return null;
  }
  const scheduleType = SCHEDULE_TYPES.includes(row.schedule_type)
    ? row.schedule_type
    : 'monthly_date';
  const intervalUnit = INTERVAL_UNITS.includes(row.interval_unit) ? row.interval_unit : 'month';

  return {
    id: row.id,
    workspaceId: row.workspace_id,
    userId: row.user_id ?? '',
    kind: row.kind === 'income' || row.kind === 'expense' ? row.kind : undefined,
    title: row.title,
    category: typeof row.category === 'string' && row.category !== '' ? row.category : undefined,
    amount: toNumber(row.amount),
    currency: row.currency === undefined ? undefined : normalizeCurrency(row.currency),
    variance: toNumber(row.variance),
    isApproximate: row.is_approximate === true,
    scheduleType,
    intervalValue: Math.max(1, Math.trunc(toNumber(row.interval_value) ?? 1)),
    intervalUnit,
    dayOfMonth: toNumber(row.day_of_month),
    startDate,
    // Не превращаем отсутствующие легаси-колонки в правки, затирающие локальный выбор.
    endDate: row.end_date === undefined ? undefined : toISODate(row.end_date),
    windowStartDate: row.window_start_date === undefined
      ? undefined : toISODate(row.window_start_date),
    isActive: typeof row.is_active === 'boolean' ? row.is_active : undefined,
    remindOnDate: typeof row.remind_on_date === 'boolean' ? row.remind_on_date : undefined,
    remindEnabled: typeof row.remind_enabled === 'boolean' ? row.remind_enabled : undefined,
    remindDaysBefore: row.remind_days_before === undefined
      ? undefined : paymentDefaults({ remindDaysBefore: toNumber(row.remind_days_before) }).remindDaysBefore,
    remindTime: typeof row.remind_time === 'string'
      ? normalizeReminderTime(row.remind_time) ?? undefined : undefined,
    remindAt: typeof row.remind_at === 'string'
      ? normalizeReminderMoment(row.remind_at) ?? undefined : undefined,
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : new Date(0).toISOString(),
  };
}

/**
 * Строки occurrences существуют только для решений пользователя (флаг оплаты,
 * подтверждённая сумма): неоплаченные вхождения без переопределений остаются
 * выводимыми из расписания. `clearedIds` перечисляет строки, которые облако
 * ещё держит, а пользователь только что сбросил локально; они отправляются
 * обратно с пустыми значениями, чтобы сброс дошёл до других устройств.
 */
export function buildOccurrenceRows(
  paid: PaidRegistry,
  amounts: AmountRegistry,
  payments: ReadonlyMap<string, Payment>,
  workspaceId: string,
  clearedIds: readonly string[] = [],
  changes?: OccurrenceVersions,
): OccurrenceRow[] {
  const now = new Date().toISOString();
  const ids = new Set(changes ? Object.keys(changes) : [...Object.keys(paid), ...Object.keys(amounts), ...clearedIds]);
  const rows: OccurrenceRow[] = [];

  for (const localId of ids) {
    const parts = splitOccurrenceId(localId);
    if (!parts || !payments.has(parts.paymentId) || !isUUID(parts.paymentId)) {
      // Платёж неизвестен локально (или всё ещё несёт легаси slug-id):
      // никогда не отправляем сирот, Postgres отклонит строку с 22P02.
      continue;
    }
    const override = paid[localId];
    const amount = amounts[localId];
    rows.push({
      id: occurrenceRowId(localId),
      payment_id: parts.paymentId,
      workspace_id: workspaceId,
      due_date: parts.dueDate,
      is_paid: override?.isPaid ?? false,
      paid_at: override?.paidAt ?? null,
      actual_amount: amount ?? null,
      updated_at: now,
      ...(changes ? {
        paid_updated_at: changes[localId]?.paid ?? null,
        amount_updated_at: changes[localId]?.amount ?? null,
      } : {}),
    });
  }

  return rows;
}

/** Локальные id всех строк occurrences, которые облако держит для этих платежей. */
export function occurrenceLocalIds(
  rows: readonly OccurrenceRow[],
  paymentIds: ReadonlySet<string>,
): string[] {
  const ids: string[] = [];
  for (const row of rows) {
    if (!paymentIds.has(row.payment_id)) {
      continue;
    }
    const dueDate = toISODate(row.due_date);
    if (dueDate !== null) {
      ids.push(occurrenceLocalId(row.payment_id, dueDate));
    }
  }
  return ids;
}

export function registriesFromRows(
  rows: readonly OccurrenceRow[],
  paymentIds: ReadonlySet<string>,
): { paid: PaidRegistry; amounts: AmountRegistry; occurrenceVersions: OccurrenceVersions } {
  const paid: PaidRegistry = {};
  const amounts: AmountRegistry = {};
  const occurrenceVersions: OccurrenceVersions = {};

  for (const row of rows) {
    if (!paymentIds.has(row.payment_id)) {
      continue;
    }
    const dueDate = toISODate(row.due_date);
    if (dueDate === null) {
      continue;
    }
    const localId = occurrenceLocalId(row.payment_id, dueDate);
    const normalizeStamp = (value: string | null | undefined) => {
      const parsed = Date.parse(value ?? row.updated_at);
      return new Date(Number.isFinite(parsed) ? parsed : 0).toISOString();
    };
    occurrenceVersions[localId] = {
      paid: normalizeStamp(row.paid_updated_at),
      amount: normalizeStamp(row.amount_updated_at),
    };
    if (row.is_paid || row.paid_at !== null) {
      const override: PaidOverride = {
        isPaid: row.is_paid === true,
        paidAt: typeof row.paid_at === 'string' ? row.paid_at : null,
      };
      paid[localId] = override;
    }
    const amount = toNumber(row.actual_amount);
    if (amount !== null && amount >= 0) {
      amounts[localId] = amount;
    }
  }

  return { paid, amounts, occurrenceVersions };
}
