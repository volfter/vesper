/** How a payment repeats. */
export type ScheduleType = 'once' | 'interval' | 'monthly_date';

/** Step size for `interval` schedules. */
export type IntervalUnit = 'day' | 'week' | 'month' | 'year';

/** Money direction of an entry: a charge to pay or money coming in. */
export type PaymentKind = 'expense' | 'income';

/** Binary schedule switch shared by both entry forms. */
export type RepeatMode = 'once' | 'recurring';

/**
 * A scheduled money entry inside a workspace: an obligation to pay
 * ("Аренда", "Коммуналка") or money coming in ("Зарплата").
 * Amounts are stored in the smallest display unit — whole rubles.
 */
export interface Payment {
  id: string;
  workspaceId: string;
  userId: string;
  /** `expense` is a charge, `income` is a receipt ("поступление"). */
  kind: PaymentKind;
  title: string;
  /**
   * Optional feed grouping ("Кредиты", "Подписки", "Коммуналка").
   * `undefined` means the payment only lives in the "Платежи" tab.
   */
  category?: string;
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
  /** ISO date (YYYY-MM-DD). No occurrences are generated after it; `null` = open-ended (#12). */
  endDate: string | null;
  /** Paused payments produce no occurrences. */
  isActive: boolean;
  /**
   * Remind on the due day itself instead of `remindDaysBefore` days earlier.
   * Income receipts use it; expenses keep the global lead time.
   */
  remindOnDate: boolean;
  /** ISO datetime of the last edit — last-write-wins marker for sync (#7). */
  updatedAt: string;
}

/**
 * Values produced by the payment form. Ids, workspace and user are attached
 * by the store, so the form stays independent from persistence details.
 */
export interface PaymentFormValues {
  kind: PaymentKind;
  title: string;
  /** Optional category; omitted keeps the payment uncategorised. */
  category?: string;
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
  /** Optional stop date for recurring schedules (#12). */
  endDate: string | null;
  /** Pause switch state; editing a paused payment keeps it paused (#12). */
  isActive: boolean;
  /** Reminder on the due day itself, set by the income form. */
  remindOnDate: boolean;
}
