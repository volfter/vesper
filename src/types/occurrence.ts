/**
 * A single expected charge of a `Payment` on a concrete date.
 * Occurrences are derived from the payment schedule for a date range.
 */
export interface PaymentOccurrence {
  /** Stable identity: `${paymentId}@${dueDate}`. */
  id: string;
  paymentId: string;
  /** ISO date (YYYY-MM-DD). */
  dueDate: string;
  /** Confirmed sum, e.g. the actual utility bill. Falls back to `Payment.amount`. */
  actualAmount: number | null;
  isPaid: boolean;
  /** ISO datetime when the mark was set, `null` while unpaid. */
  paidAt: string | null;
}
