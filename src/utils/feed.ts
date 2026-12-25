import type { Payment } from '@/types';
import type { ScheduledPayment } from '@/utils/dateEngine';
import { roundMoney } from '@/utils/format';

/**
 * Порядок ленты: открытые траты сверху, ближайший срок первым; оплаченные
 * уходят вниз, тоже по дате, чтобы история читалась хронологически.
 */
export function sortFeedRows(rows: readonly ScheduledPayment[]): ScheduledPayment[] {
  return [...rows].sort((left, right) => {
    if (left.occurrence.isPaid !== right.occurrence.isPaid) {
      return left.occurrence.isPaid ? 1 : -1;
    }
    const byDate = left.occurrence.dueDate.localeCompare(right.occurrence.dueDate);
    if (byDate !== 0) {
      return byDate;
    }
    return left.payment.title.localeCompare(right.payment.title, 'ru');
  });
}

/** Один платёж и все его вхождения в ленте, сначала самый старый долг. */
export interface PaymentRowGroup {
  payment: Payment;
  rows: ScheduledPayment[];
}

/** Итог сгруппированной карточки: сумма с ценой плюс хвост без цены. */
export interface GroupAmountSummary {
  /** Сумма вхождений с ценой; `null`, когда ни у одного нет суммы. */
  knownTotal: number | null;
  unpricedCount: number;
  /** `true`, когда вхождение с ценой всё ещё опирается на примерную сумму по правилу. */
  isApproximate: boolean;
}

/**
 * Группирует строки ленты по платежу, чтобы несколько просроченных месяцев
 * одного счёта читались как одна карточка. Группы сортируются по самому
 * раннему сроку, затем по названию.
 */
export function groupRowsByPayment(rows: readonly ScheduledPayment[]): PaymentRowGroup[] {
  const groups = new Map<string, PaymentRowGroup>();
  for (const row of rows) {
    const existing = groups.get(row.payment.id);
    if (existing) {
      existing.rows.push(row);
    } else {
      groups.set(row.payment.id, { payment: row.payment, rows: [row] });
    }
  }
  const result = [...groups.values()];
  for (const group of result) {
    group.rows.sort(
      (a, b) =>
        a.occurrence.dueDate.localeCompare(b.occurrence.dueDate) ||
        a.occurrence.id.localeCompare(b.occurrence.id),
    );
  }
  return result.sort((a, b) => {
    const aFirst = a.rows[0]?.occurrence.dueDate ?? '';
    const bFirst = b.rows[0]?.occurrence.dueDate ?? '';
    return aFirst.localeCompare(bFirst) || a.payment.title.localeCompare(b.payment.title, 'ru');
  });
}

/** Суммирует вхождения одной сгруппированной карточки, оставляя строки без цены видимыми. */
export function summarizeGroupAmounts(
  payment: Payment,
  rows: readonly ScheduledPayment[],
): GroupAmountSummary {
  let known = 0;
  let hasKnown = false;
  let unpricedCount = 0;
  let isApproximate = false;
  for (const { occurrence } of rows) {
    const amount = occurrence.actualAmount ?? payment.amount;
    if (amount === null) {
      unpricedCount += 1;
      continue;
    }
    hasKnown = true;
    known += amount;
    if (payment.isApproximate && occurrence.actualAmount === null) {
      isApproximate = true;
    }
  }
  return {
    knownTotal: hasKnown ? roundMoney(known) : null,
    unpricedCount,
    isApproximate,
  };
}

