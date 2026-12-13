import type { Currency } from '@/types';

import { paymentCategory } from './categories';
import type { ScheduledPayment } from './dateEngine';
import {
  CURRENCY_PRESETS,
  DEFAULT_CURRENCY,
  formatMoney,
  normalizeCurrency,
  roundMoney,
} from './format';

/** Group of charges filed under no category tab. */
export const UNCATEGORIZED = 'Без категории';

/** Money flow of one currency inside the chosen stretch. */
export interface StatsCurrencyFlow {
  currency: Currency;
  /** Priced receipts of the stretch. */
  income: number;
  /** Priced charges of the stretch. */
  expense: number;
  /** Charges already settled. */
  paid: number;
  /** `income − expense`. */
  balance: number;
}

/** One line of the expense rating. */
export interface CategorySlice {
  category: string;
  currency: Currency;
  total: number;
  /** Charges of the group already settled. */
  paidAmount: number;
  /** Charges of the group still to settle; `total − paidAmount`. */
  remainingAmount: number;
  /** Occurrences of the group, oldest first. */
  rows: ScheduledPayment[];
  /** Share of the currency's priced charges, 0…1. */
  share: number;
}

export interface StatsSlice {
  /** Currencies carrying priced money, in the preset order. */
  flows: StatsCurrencyFlow[];
  /** `null` while two currencies are in play: their sums are not comparable. */
  balance: number | null;
  income: number | null;
  expense: number | null;
  paid: number | null;
  /** Expense rating, largest first. */
  categories: CategorySlice[];
  incomeCount: number;
  expenseCount: number;
  paidCount: number;
  /** Occurrences without an amount, receipts and charges alike. */
  unpricedCount: number;
}

/** Charge load of a single-currency stretch. */
export interface ExpenseLoad {
  /** Share of the receipts already taken by charges, 0…1, clamped at 1. */
  share: number;
  /** Charges beyond the receipts, `0` while money in still covers them. */
  overBy: number;
  currency: Currency;
}

/** Category names are free text, so the group key needs an impossible separator. */
const GROUP_SEPARATOR = '\u0000';

function groupKey(currency: Currency, category: string): string {
  return `${currency}${GROUP_SEPARATOR}${category}`;
}

function emptyFlow(currency: Currency): StatsCurrencyFlow {
  return { currency, income: 0, expense: 0, paid: 0, balance: 0 };
}

function emptyGroup(currency: Currency, category: string): CategorySlice {
  return {
    category,
    currency,
    total: 0,
    paidAmount: 0,
    remainingAmount: 0,
    rows: [],
    share: 0,
  };
}

/**
 * Money picture of one stretch: receipts against charges per currency plus the
 * expense rating by category. Only priced occurrences are summed — an
 * amountless row is a fact, not a sum — and paused records never count.
 */
export function buildStats(rows: readonly ScheduledPayment[]): StatsSlice {
  const flowMap = new Map<Currency, StatsCurrencyFlow>();
  const groupMap = new Map<string, CategorySlice>();
  let incomeCount = 0;
  let expenseCount = 0;
  let paidCount = 0;
  let unpricedCount = 0;

  const flowFor = (currency: Currency): StatsCurrencyFlow => {
    const existing = flowMap.get(currency);
    if (existing) {
      return existing;
    }
    const created = emptyFlow(currency);
    flowMap.set(currency, created);
    return created;
  };

  for (const row of rows) {
    const { payment, occurrence } = row;
    if (!payment.isActive) {
      continue;
    }
    const currency = normalizeCurrency(payment.currency);
    const amount = occurrence.actualAmount ?? payment.amount;

    if (payment.kind === 'income') {
      incomeCount += 1;
      if (amount === null) {
        unpricedCount += 1;
        continue;
      }
      const flow = flowFor(currency);
      flow.income = roundMoney(flow.income + amount);
      continue;
    }

    expenseCount += 1;
    if (occurrence.isPaid) {
      paidCount += 1;
    }
    if (amount === null) {
      unpricedCount += 1;
      continue;
    }

    const flow = flowFor(currency);
    flow.expense = roundMoney(flow.expense + amount);
    if (occurrence.isPaid) {
      flow.paid = roundMoney(flow.paid + amount);
    }

    const category = paymentCategory(payment) ?? UNCATEGORIZED;
    const key = groupKey(currency, category);
    const group = groupMap.get(key) ?? emptyGroup(currency, category);
    group.total = roundMoney(group.total + amount);
    if (occurrence.isPaid) {
      group.paidAmount = roundMoney(group.paidAmount + amount);
    }
    group.rows.push({ payment, occurrence });
    groupMap.set(key, group);
  }

  // Preset order keeps the flows stable between renders and stretches.
  const flows = CURRENCY_PRESETS.flatMap(({ value }) => {
    const flow = flowMap.get(value);
    if (!flow || (flow.income <= 0 && flow.expense <= 0)) {
      return [];
    }
    return [{ ...flow, balance: roundMoney(flow.income - flow.expense) }];
  });

  const categories = [...groupMap.values()].map((group) => {
    const expense = flows.find((flow) => flow.currency === group.currency)?.expense ?? 0;
    return {
      ...group,
      remainingAmount: roundMoney(group.total - group.paidAmount),
      rows: [...group.rows].sort((left, right) =>
        left.occurrence.dueDate.localeCompare(right.occurrence.dueDate),
      ),
      share: expense > 0 ? group.total / expense : 0,
    };
  });
  categories.sort(
    (left, right) =>
      right.total - left.total || left.category.localeCompare(right.category, 'ru'),
  );

  const single = flows.length === 1 ? (flows[0] ?? null) : null;

  return {
    flows,
    balance: single ? single.balance : null,
    income: single ? single.income : null,
    expense: single ? single.expense : null,
    paid: single ? single.paid : null,
    categories,
    incomeCount,
    expenseCount,
    paidCount,
    unpricedCount,
  };
}

/** Per-currency sums of one flow field, ready for the shared formatters. */
export function totalsByCurrency(
  stats: StatsSlice,
  field: 'income' | 'expense' | 'paid',
): Partial<Record<Currency, number>> {
  const totals: Partial<Record<Currency, number>> = {};
  for (const flow of stats.flows) {
    if (flow[field] > 0) {
      totals[flow.currency] = flow[field];
    }
  }
  return totals;
}

/** "+22 700 ₽" for money in, "−3 200 ₽" for a loss, "0 ₽" at zero. */
export function signedMoney(value: number, currency: Currency = DEFAULT_CURRENCY): string {
  const rounded = roundMoney(value);
  return rounded > 0 ? `+${formatMoney(rounded, currency)}` : formatMoney(rounded, currency);
}

/** The loud figure of the balance card: one signed label per currency. */
export function balanceLabel(stats: StatsSlice): string {
  const labels = stats.flows.map((flow) => signedMoney(flow.balance, flow.currency));
  return labels.length > 0 ? labels.join(' · ') : formatMoney(0);
}

/**
 * Share of the receipts taken by charges. Two currencies in one stretch leave
 * nothing to divide, so the bar steps aside instead of lying.
 */
export function expenseLoad(stats: StatsSlice): ExpenseLoad | null {
  const flow = stats.flows.length === 1 ? (stats.flows[0] ?? null) : null;
  if (!flow || flow.income <= 0) {
    return null;
  }
  return {
    share: Math.min(1, flow.expense / flow.income),
    overBy: roundMoney(Math.max(0, flow.expense - flow.income)),
    currency: flow.currency,
  };
}

/** Sentence under the charge bar; the numbers stay per currency. */
export function describeLoad(load: ExpenseLoad): string {
  if (load.overBy > 0) {
    return `Расходы превышают поступления на ${formatMoney(load.overBy, load.currency)}`;
  }
  return `Обязательные платежи занимают ${Math.round(load.share * 100)}% поступлений`;
}

/** Charges of one stretch split by how they repeat. */
export interface ExpenseStructure {
  currency: Currency;
  /** Charges of repeating schedules, `once` excluded. */
  recurring: number;
  /** One-off charges. */
  oneOff: number;
  /** All priced charges of the stretch; `recurring + oneOff`. */
  total: number;
  /** Share taken by the repeating charges, 0…1. */
  recurringShare: number;
}

/**
 * Recurring against one-off charges. Like the load bar, the split needs one
 * currency: two of them leave no honest denominator for the shares.
 */
export function expenseStructure(stats: StatsSlice): ExpenseStructure | null {
  const flow = stats.flows.length === 1 ? (stats.flows[0] ?? null) : null;
  if (!flow || flow.expense <= 0) {
    return null;
  }

  let recurring = 0;
  let oneOff = 0;
  for (const slice of stats.categories) {
    if (slice.currency !== flow.currency) {
      continue;
    }
    for (const row of slice.rows) {
      const amount = row.occurrence.actualAmount ?? row.payment.amount;
      if (amount === null) {
        continue;
      }
      if (row.payment.scheduleType === 'once') {
        oneOff = roundMoney(oneOff + amount);
      } else {
        recurring = roundMoney(recurring + amount);
      }
    }
  }

  return {
    currency: flow.currency,
    recurring,
    oneOff,
    total: flow.expense,
    recurringShare: flow.expense > 0 ? recurring / flow.expense : 0,
  };
}

/** A stretch of the feed, named the way the comparison line speaks of it. */
export interface StretchRange {
  /** Inclusive lower bound, ISO date. */
  start: string;
  /** Inclusive upper bound, ISO date. */
  end: string;
  /** Sentence tail: "в прошлом месяце", "в октябре 2026", "за 1 ноя — 15 ноя". */
  label: string;
}

/** One side of the comparison: its bounds and its money picture. */
export interface StretchSide {
  range: StretchRange;
  stats: StatsSlice;
}

/** Manual base of the comparison picked on the stats screen. */
export type CompareTarget =
  | { kind: 'month'; month: string }
  | { kind: 'range'; start: string; end: string };

/** Expense motion of the active stretch against a chosen base. */
export interface ExpenseComparison {
  /** The active stretch the numbers speak for. */
  current: StretchRange;
  /** The stretch it is measured against. */
  base: StretchRange;
  /** `current − base`; a negative sign means the charges went down. */
  delta: number;
  /** Absolute motion relative to the base, 0…1; `0` while the base is empty. */
  ratio: number;
  currency: Currency;
  /** The base carries no priced charges, so there is nothing to divide by. */
  isEmptyBase: boolean;
}

/** The only currency both stretches speak; a mixed pair has no single rate. */
function sharedCurrency(current: StatsSlice, base: StatsSlice): Currency | null {
  const currencies = new Set<Currency>();
  for (const flow of current.flows) {
    currencies.add(flow.currency);
  }
  for (const flow of base.flows) {
    currencies.add(flow.currency);
  }
  return currencies.size === 1 ? ([...currencies][0] ?? null) : null;
}

/**
 * How the charges of the active stretch moved against a chosen base. Two
 * currencies on either side leave no single rate, so the pair stays silent;
 * an empty base is reported instead of dropped, because the screen has to
 * explain a manual pick that carries no charges at all.
 */
export function compareExpenses(current: StretchSide, base: StretchSide): ExpenseComparison | null {
  const currency = sharedCurrency(current.stats, base.stats);
  if (!currency) {
    return null;
  }
  const before = base.stats.flows.find((flow) => flow.currency === currency)?.expense ?? 0;
  const now = current.stats.flows.find((flow) => flow.currency === currency)?.expense ?? 0;
  const delta = roundMoney(now - before);

  return {
    current: current.range,
    base: base.range,
    delta,
    ratio: before > 0 ? Math.abs(delta) / before : 0,
    currency,
    isEmptyBase: before <= 0,
  };
}

/** "На 3 200 ₽ (−12%) меньше, чем в прошлом месяце". */
export function describeComparison(comparison: ExpenseComparison): string {
  const { base, delta } = comparison;
  if (comparison.isEmptyBase) {
    return `В выбранном периоде (${base.label}) расходов не было`;
  }
  if (delta === 0) {
    return `Расходы на том же уровне, что и ${base.label}`;
  }
  const amount = formatMoney(Math.abs(delta), comparison.currency);
  /** A real move never reads as 0 %: sub-percent steps round up to one. */
  const percent = Math.max(1, Math.round(comparison.ratio * 100));
  return delta < 0
    ? `На ${amount} (−${percent}%) меньше, чем ${base.label}`
    : `На ${amount} (+${percent}%) больше, чем ${base.label}`;
}
