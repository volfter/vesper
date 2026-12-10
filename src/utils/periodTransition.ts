import { DEFAULT_PERIOD_DAYS, periodEnd, type DateRange, type ISODate } from './dateEngine';

/** Which next window the plate under the stats block offers. */
export type NewPeriodMode = 'start' | 'extend' | 'fresh';

/** One charge row of the feed: only its date and its paid mark matter here. */
export interface ChargeWindowRow {
  dueDate: ISODate;
  isPaid: boolean;
}

/** What the plate says and what one tap writes into the store. */
interface NewPeriodPlanBase {
  /** Bounds the tap stores, whatever the copy says. */
  targetStart: ISODate;
  targetEnd: ISODate;
  /** The closing day is unknown: the sheet opens on its end edge. */
  opensSheet: boolean;
}

export type NewPeriodPlan =
  | (NewPeriodPlanBase & {
      /** A receipt landed before the window start: open the window from it. */
      mode: 'start';
      incomeDate: ISODate;
      followingIncomeDate: ISODate | null;
    })
  | (NewPeriodPlanBase & {
      /** The window already starts on the receipt: stretch it to the next one. */
      mode: 'extend';
      incomeDate: ISODate;
      followingIncomeDate: ISODate;
    })
  | (NewPeriodPlanBase & {
      /** Everything is settled or the window ended: restart from today. */
      mode: 'fresh';
    });

export interface NewPeriodInput {
  today: ISODate;
  range: DateRange;
  /** Nearest receipt from today on, when the user receives money at all. */
  nextIncomeDate: ISODate | null;
  /** Receipt after it, when the schedule already knows one. */
  followingIncomeDate: ISODate | null;
  /**
   * Every charge row of the feed, overdue debts included. Only the rows inside
   * `[range.start .. range.end]` decide whether the window itself is settled.
   */
  charges: readonly ChargeWindowRow[];
}

/**
 * The plate under the stats block: the window has served its purpose.
 * A receipt landed — open the window from it or stretch it to the next one;
 * every charge of the window is settled or the window itself is over —
 * restart from today. Overdue debts from earlier periods never hold it back.
 */
export function resolveNewPeriodPlan({
  today,
  range,
  nextIncomeDate,
  followingIncomeDate,
  charges,
}: NewPeriodInput): NewPeriodPlan | null {
  if (nextIncomeDate !== null && today >= nextIncomeDate) {
    if (range.start < nextIncomeDate) {
      return {
        mode: 'start',
        incomeDate: nextIncomeDate,
        followingIncomeDate,
        targetStart: nextIncomeDate,
        targetEnd: followingIncomeDate ?? periodEnd(nextIncomeDate, DEFAULT_PERIOD_DAYS),
        opensSheet: followingIncomeDate === null,
      };
    }
    if (
      range.start === nextIncomeDate &&
      followingIncomeDate !== null &&
      range.end !== followingIncomeDate
    ) {
      return {
        mode: 'extend',
        incomeDate: nextIncomeDate,
        followingIncomeDate,
        targetStart: nextIncomeDate,
        targetEnd: followingIncomeDate,
        opensSheet: false,
      };
    }
  }

  const window = charges.filter(
    (charge) => charge.dueDate >= range.start && charge.dueDate <= range.end,
  );
  const windowSettled = window.length > 0 && window.every((charge) => charge.isPaid);
  if (windowSettled || today > range.end) {
    return {
      mode: 'fresh',
      targetStart: today,
      targetEnd: range.end >= today ? range.end : periodEnd(today, DEFAULT_PERIOD_DAYS),
      opensSheet: true,
    };
  }
  return null;
}
