import AsyncStorage from '@react-native-async-storage/async-storage';

import type { IntervalUnit, Payment, ScheduleType } from '@/types';
import { normalizeReminderMoment, paymentDefaults } from '@/utils/paymentValues';
import { normalizeReminderTime } from './settingsStore';

/** Отметки оплаты хранятся по id вхождения, поэтому расписание всегда можно вывести. */
export interface PaidOverride {
  isPaid: boolean;
  paidAt: string | null;
}

export type PaidRegistry = Record<string, PaidOverride>;

/** Подтверждённые суммы вхождений: id вхождения → фактическая сумма в рублях. */
export type AmountRegistry = Record<string, number>;

/** Сохранённое окно периода. Начало `null` означает данные до того, как оно стало редактируемым. */
export interface StoredPeriod {
  start: string | null;
  end: string | null;
}

/** Одноразовые подсказки онбординга, уже показанные пользователю (#9, #3). */
export interface OnboardingFlags {
  rangeHintShown: boolean;
  rowEditHintShown: boolean;
}

/** Форма полезной нагрузки JSON-экспорта/импорта (#6). */
export interface ExportBundle {
  version: 1;
  payments: Payment[];
  paid: PaidRegistry;
  amounts: AmountRegistry;
  period: { start: string; end: string } | null;
}

const KEYS = {
  period: 'vesper/period/v2',
  legacyPeriodEnd: 'vesper/period-end/v1',
  paid: 'vesper/paid-occurrences/v1',
  amounts: 'vesper/occurrence-amounts/v1',
  payments: 'vesper/payments/v1',
  demo: 'vesper/demo/v1',
  onboarding: 'vesper/onboarding/v1',
} as const;

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const SCHEDULE_TYPES: readonly ScheduleType[] = ['once', 'interval', 'monthly_date'];
const INTERVAL_UNITS: readonly IntervalUnit[] = ['day', 'week', 'month', 'year'];

/** Записи, сохранённые до появления `updatedAt`, сортируются как «самые старые» при синхронизации. */
export const EPOCH_ISO = '1970-01-01T00:00:00.000Z';

async function readJSON(key: string): Promise<unknown> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as unknown);
  } catch {
    // Повреждённое или недоступное хранилище никогда не должно ломать экран.
    return null;
  }
}

async function writeJSON(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Игнорируем ошибки записи: состояние в памяти остаётся главным.
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isISODate(value: unknown): value is string {
  return typeof value === 'string' && ISO_DATE_PATTERN.test(value);
}

function toFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export async function loadPeriod(): Promise<StoredPeriod | null> {
  const stored = await readJSON(KEYS.period);
  if (isRecord(stored)) {
    const start = isISODate(stored.start) ? stored.start : null;
    const end = isISODate(stored.end) ? stored.end : null;
    if (start !== null || end !== null) {
      return { start, end };
    }
  }

  // Данные, записанные до редактируемости даты начала, хранили только конец.
  const legacyEnd = await readJSON(KEYS.legacyPeriodEnd);
  return isISODate(legacyEnd) ? { start: null, end: legacyEnd } : null;
}

export async function savePeriod(bounds: { start: string; end: string }): Promise<void> {
  await writeJSON(KEYS.period, bounds);
}

function isPaidOverride(value: unknown): value is PaidOverride {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Partial<PaidOverride>;
  return (
    typeof candidate.isPaid === 'boolean' &&
    (candidate.paidAt === null || typeof candidate.paidAt === 'string')
  );
}

export async function loadPaidRegistry(): Promise<PaidRegistry> {
  const raw = await readJSON(KEYS.paid);
  if (typeof raw !== 'object' || raw === null) {
    return {};
  }

  const registry: PaidRegistry = {};
  for (const [occurrenceId, value] of Object.entries(raw)) {
    if (isPaidOverride(value)) {
      registry[occurrenceId] = value;
    }
  }
  return registry;
}

export async function savePaidRegistry(registry: PaidRegistry): Promise<void> {
  await writeJSON(KEYS.paid, registry);
}

export async function loadOccurrenceAmounts(): Promise<AmountRegistry> {
  const raw = await readJSON(KEYS.amounts);
  if (!isRecord(raw)) {
    return {};
  }

  const registry: AmountRegistry = {};
  for (const [occurrenceId, value] of Object.entries(raw)) {
    const amount = toFiniteNumber(value);
    if (amount !== null && amount >= 0) {
      registry[occurrenceId] = amount;
    }
  }
  return registry;
}

export async function saveOccurrenceAmounts(registry: AmountRegistry): Promise<void> {
  await writeJSON(KEYS.amounts, registry);
}

/**
 * Строго проверяет основные поля и мягко — новые (#12): записи, сохранённые
 * до появления `endDate`/`updatedAt`, должны продолжать загружаться.
 */
function normalizePayment(value: unknown): Payment | null {
  if (!isRecord(value)) {
    return null;
  }
  const coreValid =
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.workspaceId === 'string' &&
    typeof value.userId === 'string' &&
    typeof value.title === 'string' &&
    (value.amount === null || toFiniteNumber(value.amount) !== null) &&
    (value.variance === null || toFiniteNumber(value.variance) !== null) &&
    typeof value.isApproximate === 'boolean' &&
    isISODate(value.startDate) &&
    SCHEDULE_TYPES.includes(value.scheduleType as ScheduleType) &&
    INTERVAL_UNITS.includes(value.intervalUnit as IntervalUnit) &&
    typeof value.intervalValue === 'number' &&
    (value.dayOfMonth === null || typeof value.dayOfMonth === 'number');
  if (!coreValid) {
    return null;
  }

  const candidate = value as unknown as Payment;
  return {
    ...candidate,
    ...paymentDefaults(value),
    category:
      typeof value.category === 'string' && value.category.trim() !== ''
        ? value.category.trim()
        : undefined,
    // Время и момент напоминания у записи остаются необязательными: `undefined` держит
    // запасное значение из настроек для записей, сохранённых до появления этих полей.
    remindTime:
      typeof value.remindTime === 'string'
        ? normalizeReminderTime(value.remindTime) ?? undefined
        : undefined,
    remindAt:
      typeof value.remindAt === 'string'
        ? normalizeReminderMoment(value.remindAt) ?? undefined
        : undefined,
    // Начало окна даты остаётся необязательным: валидная ISO-дата или `null`.
    windowStartDate:
      typeof value.windowStartDate === 'string' && isISODate(value.windowStartDate)
        ? value.windowStartDate
        : null,
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : EPOCH_ISO,
  };
}

/**
 * Сохранённые платежи или `null`, если ещё ничего не сохранялось (первый запуск) —
 * пустой массив это осознанное состояние, и его нужно сохранить.
 */
export async function loadPayments(): Promise<Payment[] | null> {
  const raw = await readJSON(KEYS.payments);
  if (!Array.isArray(raw)) {
    return null;
  }
  const result: Payment[] = [];
  for (const item of raw) {
    const payment = normalizePayment(item);
    if (payment) {
      result.push(payment);
    }
  }
  return result;
}

export async function savePayments(payments: readonly Payment[]): Promise<void> {
  await writeJSON(KEYS.payments, payments.map((payment) => ({
    ...payment,
    ...paymentDefaults(payment),
  })));
}

/** True, пока сохранённый список — это засеянный демо-workspace (#13). */
export async function loadDemoFlag(): Promise<boolean> {
  return (await readJSON(KEYS.demo)) === true;
}

export async function saveDemoFlag(value: boolean): Promise<void> {
  await writeJSON(KEYS.demo, value);
}

export async function loadOnboardingFlags(): Promise<OnboardingFlags> {
  const raw = await readJSON(KEYS.onboarding);
  if (!isRecord(raw)) {
    return { rangeHintShown: false, rowEditHintShown: false };
  }
  return {
    rangeHintShown: raw.rangeHintShown === true,
    rowEditHintShown: raw.rowEditHintShown === true,
  };
}

export async function saveOnboardingFlags(flags: OnboardingFlags): Promise<void> {
  await writeJSON(KEYS.onboarding, flags);
}

/** Стирает данные пользователя, но оставляет настройки и флаги онбординга (#6). */
export async function clearAllData(): Promise<void> {
  await AsyncStorage.multiRemove([
    KEYS.payments,
    KEYS.paid,
    KEYS.amounts,
    KEYS.period,
    KEYS.legacyPeriodEnd,
    KEYS.demo,
  ]);
}

export async function buildExportBundle(): Promise<ExportBundle> {
  const [payments, paid, amounts, period] = await Promise.all([
    loadPayments(),
    loadPaidRegistry(),
    loadOccurrenceAmounts(),
    loadPeriod(),
  ]);
  return {
    version: 1,
    payments: payments ?? [],
    paid,
    amounts,
    period:
      period?.start && period.end ? { start: period.start, end: period.end } : null,
  };
}

/** Разбирает и проверяет полезную нагрузку импорта; возвращает `null`, если она непригодна. */
export function parseImportBundle(text: string): ExportBundle | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || parsed.version !== 1 || !Array.isArray(parsed.payments)) {
    return null;
  }
  const payments: Payment[] = [];
  for (const item of parsed.payments) {
    const payment = normalizePayment(item);
    if (payment) {
      payments.push(payment);
    }
  }
  const paid: PaidRegistry = {};
  if (isRecord(parsed.paid)) {
    for (const [key, value] of Object.entries(parsed.paid)) {
      if (isPaidOverride(value)) {
        paid[key] = value;
      }
    }
  }
  const amounts: AmountRegistry = {};
  if (isRecord(parsed.amounts)) {
    for (const [key, value] of Object.entries(parsed.amounts)) {
      const amount = toFiniteNumber(value);
      if (amount !== null && amount >= 0) {
        amounts[key] = amount;
      }
    }
  }
  const period = isRecord(parsed.period) && isISODate(parsed.period.start) && isISODate(parsed.period.end)
    ? { start: parsed.period.start, end: parsed.period.end }
    : null;
  return { version: 1, payments, paid, amounts, period };
}
