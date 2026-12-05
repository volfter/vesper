import type { AmountRegistry, PaidRegistry } from '@/storage/localStore';
import type { Payment } from '@/types';
import { isUUID, randomUUID } from '@/utils/uuid';

export interface RekeyedPayments {
  payments: Payment[];
  paid: PaidRegistry;
  amounts: AmountRegistry;
  /** True when at least one id was replaced, so callers can persist/push. */
  changed: boolean;
}

/**
 * Supabase stores ids as `uuid`, but the local cache can still hold legacy
 * slug ids (`pay_rent` from the demo fixtures, or an older JSON export).
 * Pushing one of those fails with `22P02 invalid input syntax for type uuid`,
 * so every id is checked here and replaced by a fresh v4 uuid — with every
 * occurrence key (`${paymentId}@${dueDate}`) following its payment.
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
    return { payments: nextPayments, paid, amounts, changed: false };
  }

  const remapKey = (key: string): string => {
    const separator = key.lastIndexOf('@');
    if (separator <= 0) {
      return key;
    }
    const next = remap.get(key.slice(0, separator));
    return next === undefined ? key : `${next}${key.slice(separator)}`;
  };

  const nextPaid: PaidRegistry = {};
  for (const [key, value] of Object.entries(paid)) {
    nextPaid[remapKey(key)] = value;
  }
  const nextAmounts: AmountRegistry = {};
  for (const [key, value] of Object.entries(amounts)) {
    nextAmounts[remapKey(key)] = value;
  }

  return { payments: nextPayments, paid: nextPaid, amounts: nextAmounts, changed: true };
}
