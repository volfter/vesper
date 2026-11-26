export type PaydayRuleType = 'monthly_date' | 'once';

/**
 * When money is expected to arrive (salary, advance, refund).
 * Used for reminders; it never affects payment totals.
 */
export interface PaydayRule {
  id: string;
  type: PaydayRuleType;
  /** 1–31 for `monthly_date`, clamped to the last day of short months. */
  dayOfMonth: number | null;
  /** ISO date (YYYY-MM-DD) for `once`. */
  exactDate: string | null;
  /** Local time of day, "HH:mm". */
  time: string;
  isEnabled: boolean;
}

/** A payday resolved onto a concrete date. */
export interface PaydayEvent {
  ruleId: string;
  /** ISO date (YYYY-MM-DD). */
  date: string;
  time: string;
}
