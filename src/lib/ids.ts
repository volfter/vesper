import type { AmountRegistry, PaidRegistry } from '@/storage/localStore';
import type { Payment } from '@/types';
import { isUUID, randomUUID } from '@/utils/uuid';

export interface RekeyedPayments {
  payments: Payment[];
  paid: PaidRegistry;
  amounts: AmountRegistry;
  /** `oldId → newId` для каждого заменённого id; пусто, если ничего не изменилось. */
  remap: ReadonlyMap<string, string>;
  /** True, если хотя бы один id заменён, чтобы вызывающий код мог сохранить/отправить. */
  changed: boolean;
}

/**
 * Supabase хранит id как `uuid`, но локальный кэш ещё может держать старые
 * slug-id (`pay_rent` из демо-фикстур или старого JSON-экспорта). Отправка
 * такого падает с `22P02 invalid input syntax for type uuid`, поэтому каждый id
 * здесь проверяется и заменяется свежим v4 uuid — вместе со всеми ключами
 * вхождений (`${paymentId}@${dueDate}`), которые следуют за своим платежом.
 *
 * Возвращаемый `remap` позволяет переписать очередь синхронизации за один раз:
 * грязные/могильные/удалённые записи всё ещё указывают на старые id, пока это
 * не сделано.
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
 * Часть платежа в локальном ключе вхождения (`${paymentId}@${dueDate}`),
 * переписанная через `remap`. Ключи нетронутых платежей (и простые id)
 * возвращаются как есть.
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
