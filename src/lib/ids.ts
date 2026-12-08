import type { AmountRegistry, PaidRegistry } from '@/storage/localStore';
import type { Payment } from '@/types';
import { isUUID, randomUUID } from '@/utils/uuid';

export interface RekeyedPayments {
  payments: Payment[];
  paid: PaidRegistry;
  amounts: AmountRegistry;
  /** `oldId → newId` for every replaced id; empty when nothing changed. */
  remap: ReadonlyMap<string, string>;
  /** True when at least one id was replaced, so callers can persist/push. */
  changed: boolean;
}

/**
 * Supabase stores ids as `uuid`, but the local cache can still hold legacy
 * slug ids (`pay_rent` from the demo fixtures, or an older JSON export).
 * Pushing one of those fails with `22P02 invalid input syntax for type uuid`,
 * so every id is checked here and replaced by a fresh v4 uuid — with every
 * occurrence key (`${paymentId}@${dueDate}`) following its payment.
 *
 * The returned `remap` lets callers rewrite the sync queue in one go: the
 * dirty/tombstone/remote entries still point at the old ids until they do.
 */
export function rekeyPaymentIds(
  payments: readonly Payment[],
  paid: PaidRegistry,
  amounts: AmountRegistry,
): RekeyedPayments {
  const remap = new Map<string, string>();
  const nextPayments = payments.map((payment) => {
    if (isUUID(payment.id)) {
      return payment;
    }
    const id = randomUUID();
    remap.set(payment.id, id);
    return { ...payment, id };
  });

  if (remap.size === 0) {
    return { payments: nextPayments, paid, amounts, remap, changed: false };
  }

  const nextPaid: PaidRegistry = {};
  for (const [key, value] of Object.entries(paid)) {
    nextPaid[rekeyOccurrenceKey(key, remap)] = value;
  }
  const nextAmounts: AmountRegistry = {};
  for (const [key, value] of Object.entries(amounts)) {
    nextAmounts[rekeyOccurrenceKey(key, remap)] = value;
  }

  return {
    payments: nextPayments,
    paid: nextPaid,
    amounts: nextAmounts,
    remap,
    changed: true,
  };
}

/**
 * Payment part of a local occurrence key (`${paymentId}@${dueDate}`), rewritten
 * through `remap`. Keys of untouched payments (and plain ids) come back as-is.
 */
export function rekeyOccurrenceKey(key: string, remap: ReadonlyMap<string, string>): string {
  if (remap.size === 0) {
    return key;
  }
  const separator = key.lastIndexOf('@');
  if (separator <= 0) {
    return remap.get(key) ?? key;
  }
  const next = remap.get(key.slice(0, separator));
  return next === undefined ? key : `${next}${key.slice(separator)}`;
}
