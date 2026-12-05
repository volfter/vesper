import type { ScheduledPayment } from '@/utils/dateEngine';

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
