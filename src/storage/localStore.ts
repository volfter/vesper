import AsyncStorage from '@react-native-async-storage/async-storage';

import type { IntervalUnit, Payment, ScheduleType } from '@/types';

/** Paid state is stored per occurrence id, so the schedule stays derivable. */
export interface PaidOverride {
  isPaid: boolean;
  paidAt: string | null;
}

export type PaidRegistry = Record<string, PaidOverride>;

/** Confirmed occurrence sums: occurrence id → actual amount in rubles. */
export type AmountRegistry = Record<string, number>;

/** Persisted period window. `null` start means data from before it was editable. */
export interface StoredPeriod {
  start: string | null;
  end: string | null;
}

const KEYS = {
  period: 'vesper/period/v2',
  legacyPeriodEnd: 'vesper/period-end/v1',
  paid: 'vesper/paid-occurrences/v1',
  amounts: 'vesper/occurrence-amounts/v1',
  payments: 'vesper/payments/v1',
} as const;

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const SCHEDULE_TYPES: readonly ScheduleType[] = ['once', 'interval', 'monthly_date'];
const INTERVAL_UNITS: readonly IntervalUnit[] = ['day', 'week', 'month', 'year'];

async function readJSON(key: string): Promise<unknown> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as unknown);
  } catch {
    // Corrupted or unavailable storage must never break the screen.
    return null;
  }
}

async function writeJSON(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore write failures: the in-memory state stays authoritative.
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

  // Data written before the start date became editable stored only the end.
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

function isPayment(value: unknown): value is Payment {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.workspaceId === 'string' &&
    typeof value.userId === 'string' &&
    typeof value.title === 'string' &&
    (value.amount === null || toFiniteNumber(value.amount) !== null) &&
    (value.variance === null || toFiniteNumber(value.variance) !== null) &&
    typeof value.isApproximate === 'boolean' &&
    typeof value.isActive === 'boolean' &&
    isISODate(value.startDate) &&
    SCHEDULE_TYPES.includes(value.scheduleType as ScheduleType) &&
    INTERVAL_UNITS.includes(value.intervalUnit as IntervalUnit) &&
    typeof value.intervalValue === 'number' &&
    (value.dayOfMonth === null || typeof value.dayOfMonth === 'number')
  );
}

/**
 * Stored payments, or `null` when nothing was saved yet (first launch) —
 * an empty array is a deliberate state and must be kept.
 */
export async function loadPayments(): Promise<Payment[] | null> {
  const raw = await readJSON(KEYS.payments);
  if (!Array.isArray(raw)) {
    return null;
  }
  return raw.filter(isPayment);
}

export async function savePayments(payments: readonly Payment[]): Promise<void> {
  await writeJSON(KEYS.payments, payments);
}
