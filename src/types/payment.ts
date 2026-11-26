/** How a payment repeats. */
export type ScheduleType = 'once' | 'interval' | 'monthly_date';

/** Step size for `interval` schedules. */
export type IntervalUnit = 'day' | 'week' | 'month' | 'year';

/**
 * A recurring obligation inside a workspace ("Аренда", "Коммуналка").
 * Amounts are stored in the smallest display unit — whole rubles.
 */
export interface Payment {
  id: string;
  workspaceId: string;
  userId: string;
  title: string;
  /** `null` means the exact sum is unknown ("без суммы"). */
  amount: number | null;
  /** Expected spread around `amount`, e.g. `500` renders as "± 500". */
  variance: number | null;
  /** True when the amount is an estimate and should render with "≈". */
  isApproximate: boolean;
  scheduleType: ScheduleType;
  /** Positive step for `interval` schedules, ignored otherwise. */
  intervalValue: number;
  intervalUnit: IntervalUnit;
  /**
   * Anchor day of the month for `monthly_date` (1–31).
   * `null` derives the day from `startDate`. Values above the length of a
   * month are clamped to its last day (bank end-of-month rule).
   */
  dayOfMonth: number | null;
  /** ISO date (YYYY-MM-DD). First possible occurrence, used as schedule anchor. */
  startDate: string;
  /** Paused payments produce no occurrences. */
  isActive: boolean;
}

/**
 * Values produced by the payment form. Ids, workspace and user are attached
 * by the store, so the form stays independent from persistence details.
 */
export interface PaymentFormValues {
  title: string;
  /** `null` for "без суммы". */
  amount: number | null;
  /** Optional ± spread around `amount`, in rubles. */
  variance: number | null;
  isApproximate: boolean;
  scheduleType: ScheduleType;
  dayOfMonth: number | null;
  intervalValue: number;
  intervalUnit: IntervalUnit;
  startDate: string;
  /** Confirmed sum for the occurrence being edited, `null` to clear it. */
  actualAmount: number | null;
}
