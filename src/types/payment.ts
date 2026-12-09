/** How a payment repeats. */
export type ScheduleType = 'once' | 'interval' | 'monthly_date';

/** Step size for `interval` schedules. */
export type IntervalUnit = 'day' | 'week' | 'month' | 'year';

/** Money direction of an entry: a charge to pay or money coming in. */
export type PaymentKind = 'expense' | 'income';

export type Currency = 'RUB' | 'USD' | 'EUR' | 'KZT';

/** Binary schedule switch shared by both entry forms. */
export type RepeatMode = 'once' | 'recurring';

/**
 * A scheduled money entry inside a workspace: an obligation to pay
 * ("Аренда", "Коммуналка") or money coming in ("Зарплата").
 * Amounts are stored in whole units of the record's currency, not minor units.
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
  /** Empty form input saves `null`, with no approximate flag or variance. */
  amount: number | null;
  currency: Currency;
  /** Optional spread for an approximate amount; exact/empty form inputs save `null`. */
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
   * Income receipts use it; expenses keep their per-payment lead time.
   */
  remindOnDate: boolean;
  /**
   * Per-payment reminder (#41). Off by default: a charge is announced only
   * when the global switch is on and this flag is true.
   */
  remindEnabled?: boolean;
  /** Lead time in days (1–30); `3` when the reminder is switched on. */
  remindDaysBefore?: number;
  /**
   * Local clock of this record's reminder, "HH:mm". `undefined` keeps the
   * global settings time, so older records need no migration.
   */
  remindTime?: string;
  /**
   * Absolute local reminder moment, "YYYY-MM-DDTHH:mm". When it is still in
   * the future, the nearest upcoming occurrence is announced at this moment
   * instead of its relative lead time; presets clear it.
   */
  remindAt?: string | null;
  /** ISO datetime of the last edit — last-write-wins marker for sync (#7). */
  updatedAt: string;
}

/** Fields absent in exports and cloud rows from older releases. */
export type PaymentDefaults = Pick<
  Payment,
  'kind' | 'currency' | 'endDate' | 'isActive' | 'remindOnDate' | 'remindEnabled' | 'remindDaysBefore'
>;

/** Missing fields stay distinguishable from explicit false/null until merging. */
export type CompatiblePayment = Omit<Payment, keyof PaymentDefaults> & Partial<PaymentDefaults>;

/**
 * Values produced by the payment form. Ids, workspace and user are attached
 * by the store, so the form stays independent from persistence details.
 */
export interface PaymentFormValues {
  kind: PaymentKind;
  title: string;
  /** Optional category; omitted keeps the payment uncategorised. */
  category?: string;
  /** `null` for an empty amount input; otherwise a positive whole-unit amount. */
  amount: number | null;
  currency: Currency;
  /** Optional ± spread in the record's currency; `null` when empty or not approximate. */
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
  /** Per-payment reminder switch; omitted means `false`. */
  remindEnabled?: boolean;
  /** Lead time in days (1–30); omitted means `3`. */
  remindDaysBefore?: number;
  /** Record clock "HH:mm"; omitted keeps the settings time. */
  remindTime?: string;
  /** Absolute "YYYY-MM-DDTHH:mm" nudge picked with «Своё»; `null` = presets. */
  remindAt?: string | null;
}
