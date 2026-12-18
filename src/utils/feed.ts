import type { Payment } from '@/types';
import type { ScheduledPayment } from '@/utils/dateEngine';
import { roundMoney } from '@/utils/format';

/**
 * Feed order: open charges first, nearest due date on top; paid charges sink
 * to the bottom, still sorted by date so the history reads chronologically.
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

/** One payment and all of its occurrences in the feed, oldest debt first. */
export interface PaymentRowGroup {
  payment: Payment;
  rows: ScheduledPayment[];
}

/** Greedy total of a grouped card: priced sum plus the unpriced tail. */
export interface GroupAmountSummary {
  /** Sum of priced occurrences; `null` when none carries an amount. */
  knownTotal: number | null;
  unpricedCount: number;
  /** True when a priced occurrence still relies on an approximate rule sum. */
  isApproximate: boolean;
}

/**
 * Groups feed rows by payment so several overdue months of one bill read as
 * one card. Groups are ordered by the earliest due date, then by title.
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

/** Sums the occurrences of one grouped card, keeping unpriced rows visible. */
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

