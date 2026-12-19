import dayjs from 'dayjs';

import type { Theme } from '@/theme';
import type { Currency, Payment } from '@/types';

import { paymentCategory } from './categories';
import { shiftISODate, toISODate, type ScheduledPayment } from './dateEngine';
import {
  CURRENCY_PRESETS,
  DEFAULT_CURRENCY,
  MONTHS_GENITIVE,
  MONTHS_PICKER,
  MONTHS_SHORT,
  formatDayMonthLong,
  formatMoney,
  formatMonthTitle,
  normalizeCurrency,
  roundMoney,
} from './format';

/** Group of charges filed under no category tab. */
export const UNCATEGORIZED = 'Без категории';

/** Tail of the donut chart: everything past the loudest slices merges here. */
export const OTHER_SLICE = 'Другое';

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

/** Scale of the dashboard: one to four calendar weeks, months or years. */
export type StatsScale =
  | 'week'
  | 'twoWeeks'
  | 'threeWeeks'
  | 'fourWeeks'
  | 'month'
  | 'year';

/** Top-level period scales offered by the stats switcher. */
export type StatsPeriodScale = 'week' | 'month' | 'year';

/** Week-mode span picked in the chart header: one to four weeks per column. */
export type WeekSpan = 'week' | 'twoWeeks' | 'threeWeeks' | 'fourWeeks';

/** Effective chart scale: week mode applies its picked span, others pass through. */
export function resolveStatsScale(period: StatsPeriodScale, weekSpan: WeekSpan): StatsScale {
  return period === 'week' ? weekSpan : period;
}

/** One stretch a chart column and a breakdown speak for. */
export interface ChartStretch {
  /** Stable id: the first day of the stretch, so a pick survives a rebuild. */
  key: string;
  /** Inclusive lower bound, ISO date. */
  start: string;
  /** Inclusive upper bound, ISO date. */
  end: string;
  /** Full spoken name: «Декабрь 2026», «8 — 14 декабря», «2025 год». */
  label: string;
  /** Caption under a column of the bar chart: «Дек», «8–14», «30.11», «2025». */
  shortLabel: string;
}

/** Money of one flow inside one currency; other currencies stay out. */
export interface StretchMoney {
  income: number;
  expense: number;
  /** `income − expense`. */
  balance: number;
}

/** Lowercase start of a sentence turned into a standalone caption. */
function capitalize(text: string): string {
  return text.length > 0 ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

/** Monday of the calendar week holding `iso` (weeks run Пн–Вс). */
function mondayOf(iso: string): string {
  const date = dayjs(iso);
  return toISODate(date.subtract((date.day() + 6) % 7, 'day'));
}

/** Spoken range of two days inside one month: «7 — 20 декабря». */
function dayRangeLabel(first: string, last: string): string {
  const start = dayjs(first);
  const end = dayjs(last);
  return start.month() === end.month()
    ? `${start.date()} — ${end.date()} ${MONTHS_GENITIVE[start.month()] ?? ''}`
    : `${formatDayMonthLong(first)} — ${formatDayMonthLong(last)}`;
}

/**
 * Column caption of two days: bare numbers inside one month («7–13»); a range
 * crossing the border names the start day with its month («30.11»), so the
 * caption never needs an ellipsis under a narrow column.
 */
function dayRangeCaption(first: string, last: string): string {
  const start = dayjs(first);
  const end = dayjs(last);
  return start.month() === end.month()
    ? `${start.date()}–${end.date()}`
    : `${start.date()}.${String(start.month() + 1).padStart(2, '0')}`;
}

/** Monday-first weeks a week scale covers, or `null` for month and year. */
function weekScaleCount(scale: StatsScale): number | null {
  switch (scale) {
    case 'week':
      return 1;
    case 'twoWeeks':
      return 2;
    case 'threeWeeks':
      return 3;
    case 'fourWeeks':
      return 4;
    default:
      return null;
  }
}

/** A stretch of `length` days: one calendar week or a multi-week block. */
function dayRangeStretch(start: string, length: number): ChartStretch {
  const end = shiftISODate(start, length - 1);
  return {
    key: start,
    start,
    end,
    label: dayRangeLabel(start, end),
    shortLabel: dayRangeCaption(start, end),
  };
}

function monthStretch(start: string): ChartStretch {
  const date = dayjs(start);
  return {
    key: start,
    start,
    end: toISODate(date.endOf('month')),
    label: capitalize(formatMonthTitle(start)),
    shortLabel: MONTHS_PICKER[date.month()] ?? '',
  };
}

function yearStretch(start: string): ChartStretch {
  const year = dayjs(start).year();
  return {
    key: start,
    start,
    end: `${year}-12-31`,
    label: `${year} год`,
    shortLabel: String(year),
  };
}

/** Payroll start day stays inside 1..28 so every month owns that date. */
function normalizeCycleDay(day: number): number {
  if (!Number.isFinite(day)) {
    return 1;
  }
  return Math.min(28, Math.max(1, Math.trunc(day)));
}

/** First day of the payroll month that holds `iso`. */
function cycleStartFor(iso: string, day: number): string {
  const date = dayjs(iso);
  const start =
    date.date() >= day ? date.date(day) : date.subtract(1, 'month').date(day);
  return toISODate(start.startOf('day'));
}

/** Day 1..28 is safe in every month, so month steps never clamp. */
function addCycleMonths(start: string, months: number): string {
  return toISODate(dayjs(start).add(months, 'month'));
}

/** Absolute month index of a payroll cycle start, for counting history. */
function cycleOrdinal(start: string): number {
  const date = dayjs(start);
  return date.year() * 12 + date.month();
}

/** Payroll month: `15 дек — 14 янв`, captioned by the month it starts in. */
function cycleMonthStretch(start: string): ChartStretch {
  const end = shiftISODate(addCycleMonths(start, 1), -1);
  const startDate = dayjs(start);
  const endDate = dayjs(end);
  return {
    key: start,
    start,
    end,
    label:
      `${startDate.date()} ${MONTHS_SHORT[startDate.month()] ?? ''} — ` +
      `${endDate.date()} ${MONTHS_SHORT[endDate.month()] ?? ''}`,
    shortLabel: MONTHS_PICKER[startDate.month()] ?? '',
  };
}

/** Which half of the payroll month holds `iso` (0 or 1). */
function cycleHalfOf(iso: string, day: number): { start: string; half: 0 | 1 } {
  const start = cycleStartFor(iso, day);
  return { start, half: iso <= shiftISODate(start, 13) ? 0 : 1 };
}

/**
 * Payroll half-period: the first half is always 14 days from the anchor, the
 * second runs from day 15 to the eve of the next payroll month.
 */
function cycleHalfStretch(cycleStart: string, half: 0 | 1): ChartStretch {
  if (half === 0) {
    return dayRangeStretch(cycleStart, 14);
  }
  const start = shiftISODate(cycleStart, 14);
  const end = shiftISODate(addCycleMonths(cycleStart, 1), -1);
  return {
    key: start,
    start,
    end,
    label: dayRangeLabel(start, end),
    shortLabel: dayRangeCaption(start, end),
  };
}

/**
 * Stretches of the chosen scale, oldest first, the last one holding `today`:
 * week blocks of one to four calendar weeks ending with the current week,
 * calendar months or calendar years. With
 * `cycleStartDay > 1` the month and two-week scales follow the payroll month
 * instead; single weeks, three/four-week blocks and years stay calendar-bound.
 * `count` is the number of columns.
 */
export function buildStretches(
  scale: StatsScale,
  today: string,
  count = 6,
  cycleStartDay = 1,
): ChartStretch[] {
  const limit = Math.max(1, Math.trunc(count));
  const ago = (index: number) => limit - 1 - index;
  const cycleDay = normalizeCycleDay(cycleStartDay);

  if (scale === 'year') {
    const current = dayjs(today).startOf('year');
    return Array.from({ length: limit }, (_, index) =>
      yearStretch(toISODate(current.subtract(ago(index), 'year'))),
    );
  }
  if (scale === 'month') {
    if (cycleDay > 1) {
      const current = cycleStartFor(today, cycleDay);
      return Array.from({ length: limit }, (_, index) =>
        cycleMonthStretch(addCycleMonths(current, -ago(index))),
      );
    }
    const current = dayjs(today).startOf('month');
    return Array.from({ length: limit }, (_, index) =>
      monthStretch(toISODate(current.subtract(ago(index), 'month'))),
    );
  }
  if (scale === 'twoWeeks' && cycleDay > 1) {
    const current = cycleHalfOf(today, cycleDay);
    return Array.from({ length: limit }, (_, index) => {
      const stepsBack = ago(index);
      const shift = current.half - stepsBack;
      const delta = Math.floor(shift / 2);
      const half = (((shift % 2) + 2) % 2) === 0 ? 0 : 1;
      return cycleHalfStretch(addCycleMonths(current.start, delta), half);
    });
  }
  // The block ends with the current week, so it never reaches into the future.
  const weeks = weekScaleCount(scale) ?? 1;
  const span = weeks * 7;
  const anchor = shiftISODate(mondayOf(today), -7 * (weeks - 1));
  return Array.from({ length: limit }, (_, index) =>
    dayRangeStretch(shiftISODate(anchor, -span * ago(index)), span),
  );
}

/** Fewest stretches a history keeps, so a young book still reads a full chart. */
export const MIN_STRETCHES: Record<StatsScale, number> = {
  week: 12,
  twoWeeks: 12,
  threeWeeks: 12,
  fourWeeks: 12,
  month: 12,
  year: 5,
};

/** Earliest start among active records; `null` when nothing is planned. */
export function earliestActiveDate(payments: readonly Payment[]): string | null {
  let earliest: string | null = null;
  for (const payment of payments) {
    if (!payment.isActive) {
      continue;
    }
    if (earliest === null || payment.startDate < earliest) {
      earliest = payment.startDate;
    }
  }
  return earliest;
}

/**
 * Stretches of the chart from the earliest record up to today, inclusive,
 * never fewer than the scale floor. The count speaks the same calendar grid
 * `buildStretches` walks, so the history ends exactly on the current stretch.
 */
export function historyCount(
  scale: StatsScale,
  today: string,
  earliest: string | null,
  cycleStartDay = 1,
): number {
  const floor = MIN_STRETCHES[scale];
  if (earliest === null || earliest >= today) {
    return floor;
  }
  const cycleDay = normalizeCycleDay(cycleStartDay);
  if (cycleDay > 1 && scale === 'month') {
    const current = cycleOrdinal(cycleStartFor(today, cycleDay));
    const first = cycleOrdinal(cycleStartFor(earliest, cycleDay));
    return Math.max(floor, current - first + 1);
  }
  if (cycleDay > 1 && scale === 'twoWeeks') {
    const todayCycle = cycleHalfOf(today, cycleDay);
    const earliestCycle = cycleHalfOf(earliest, cycleDay);
    const current = cycleOrdinal(todayCycle.start) * 2 + todayCycle.half;
    const first = cycleOrdinal(earliestCycle.start) * 2 + earliestCycle.half;
    return Math.max(floor, current - first + 1);
  }
  const start = dayjs(earliest);
  const end = dayjs(today);
  if (scale === 'year') {
    return Math.max(floor, end.year() - start.year() + 1);
  }
  if (scale === 'month') {
    return Math.max(
      floor,
      (end.year() - start.year()) * 12 + end.month() - start.month() + 1,
    );
  }
  // Weeks run Пн–Вс, so the span counts whole weeks from the earliest Monday.
  const weeks = Math.floor(dayjs(mondayOf(today)).diff(dayjs(mondayOf(earliest)), 'day') / 7) + 1;
  return Math.max(floor, Math.ceil(weeks / (weekScaleCount(scale) ?? 1)));
}

/** Money of the chosen flow inside one currency. */
export function stretchMoney(stats: StatsSlice, currency: Currency): StretchMoney {
  const flow = stats.flows.find((candidate) => candidate.currency === currency);
  const income = flow?.income ?? 0;
  const expense = flow?.expense ?? 0;
  return { income, expense, balance: roundMoney(income - expense) };
}

/** Settled part of the charges of one currency inside the stretch. */
export function stretchPaid(stats: StatsSlice, currency: Currency): number {
  return stats.flows.find((candidate) => candidate.currency === currency)?.paid ?? 0;
}

/**
 * The currency the charts speak: the one carrying the most money across the
 * stretches. A tie follows the preset order, so one render never flips it.
 */
export function primaryCurrency(statsList: readonly StatsSlice[]): Currency | null {
  const totals = new Map<Currency, number>();
  for (const stats of statsList) {
    for (const flow of stats.flows) {
      totals.set(
        flow.currency,
        roundMoney((totals.get(flow.currency) ?? 0) + flow.income + flow.expense),
      );
    }
  }
  let best: Currency | null = null;
  for (const { value } of CURRENCY_PRESETS) {
    const total = totals.get(value) ?? 0;
    if (total > 0 && (best === null || total > (totals.get(best) ?? 0))) {
      best = value;
    }
  }
  return best;
}

/** Currencies other than the picked one that carry priced money. */
export function otherCurrencies(
  statsList: readonly StatsSlice[],
  currency: Currency,
): Currency[] {
  const others = new Set<Currency>();
  for (const stats of statsList) {
    for (const flow of stats.flows) {
      if (flow.currency !== currency) {
        others.add(flow.currency);
      }
    }
  }
  return CURRENCY_PRESETS.flatMap(({ value }) => (others.has(value) ? [value] : []));
}

/** Categories of one flow (charges or receipts) inside one currency. */
export interface FlowCategory {
  category: string;
  currency: Currency;
  total: number;
  /** Charges: settled part. Receipts: money already received. */
  paidAmount: number;
  /** Charges: open rest. Receipts: money still expected. */
  remainingAmount: number;
  /** Share of this flow's priced money in the currency, 0…1. */
  share: number;
  /** Occurrences of the group, oldest first. */
  rows: ScheduledPayment[];
}

/** Flow the breakdown speaks: planned charges, settled charges or receipts. */
export type FlowKind = 'expense' | 'actual' | 'income';

export interface FlowBreakdown {
  currency: Currency;
  /** All priced money of the flow in the currency; zero while nothing landed. */
  total: number;
  /** Lines, largest first. */
  categories: FlowCategory[];
  /** Occurrences of the flow without an amount, oldest first: facts, not sums. */
  unpricedRows: ScheduledPayment[];
  /** Count twin of `unpricedRows`, ready for a plain sentence. */
  unpriced: number;
}

/**
 * Grouping of one flow by category inside one currency, feeding the donut and
 * the accordion of the breakdown card. `actual` keeps only settled charges
 * («оплачено»); amountless rows are carried for the quiet note, never summed;
 * records of the other currency stay out of the sums.
 */
export function categoryTotals(
  rows: readonly ScheduledPayment[],
  flow: FlowKind,
  currency: Currency,
): FlowBreakdown {
  const groups = new Map<string, FlowCategory>();
  const unpricedRows: ScheduledPayment[] = [];
  let total = 0;

  for (const row of rows) {
    const { payment, occurrence } = row;
    if (!payment.isActive) {
      continue;
    }
    const kind = flow === 'income' ? 'income' : 'expense';
    if (payment.kind !== kind) {
      continue;
    }
    if (flow === 'actual' && !occurrence.isPaid) {
      continue;
    }
    const amount = occurrence.actualAmount ?? payment.amount;
    if (amount === null) {
      unpricedRows.push(row);
      continue;
    }
    if (normalizeCurrency(payment.currency) !== currency) {
      continue;
    }
    const category = paymentCategory(payment) ?? UNCATEGORIZED;
    let group = groups.get(category);
    if (!group) {
      group = {
        category,
        currency,
        total: 0,
        paidAmount: 0,
        remainingAmount: 0,
        share: 0,
        rows: [],
      };
      groups.set(category, group);
    }
    group.total = roundMoney(group.total + amount);
    if (occurrence.isPaid) {
      group.paidAmount = roundMoney(group.paidAmount + amount);
    }
    group.rows.push({ payment, occurrence });
    total = roundMoney(total + amount);
  }

  const categories = [...groups.values()].map((group) => ({
    ...group,
    remainingAmount: roundMoney(group.total - group.paidAmount),
    share: total > 0 ? group.total / total : 0,
    rows: [...group.rows].sort((left, right) =>
      left.occurrence.dueDate.localeCompare(right.occurrence.dueDate),
    ),
  }));
  categories.sort(
    (left, right) =>
      right.total - left.total || left.category.localeCompare(right.category, 'ru'),
  );

  const sortedUnpriced = [...unpricedRows].sort((left, right) =>
    left.occurrence.dueDate.localeCompare(right.occurrence.dueDate),
  );

  return {
    currency,
    total,
    categories,
    unpricedRows: sortedUnpriced,
    unpriced: sortedUnpriced.length,
  };
}

/**
 * Display label of a category share: tiny non-zero shares read «<1%» and
 * rounding to 100 while another category still holds money reads «>99%».
 */
export function formatSharePercent(amount: number, total: number): string {
  if (total <= 0 || amount <= 0) {
    return '0%';
  }
  const percent = Math.round((amount / total) * 100);
  if (percent <= 0) {
    return '<1%';
  }
  if (percent >= 100 && amount < total) {
    return '>99%';
  }
  return `${percent}%`;
}

/** One sector of the donut chart. */
export interface DonutSlice {
  category: string;
  total: number;
  /** Share of the whole, 0…1. */
  share: number;
}

/**
 * Sectors of the donut: the loudest `limit` categories, everything else merged
 * into one quiet «Другое», so a long tail never turns the ring into confetti.
 */
export function donutSlices(categories: readonly FlowCategory[], limit = 5): DonutSlice[] {
  const whole = categories.reduce((sum, category) => sum + category.total, 0);
  if (whole <= 0) {
    return [];
  }
  const top = categories.slice(0, Math.max(1, Math.trunc(limit)));
  const rest = roundMoney(
    categories.slice(top.length).reduce((sum, category) => sum + category.total, 0),
  );
  const slices: DonutSlice[] = top.map((category) => ({
    category: category.category,
    total: category.total,
    share: category.total / whole,
  }));
  if (rest > 0) {
    slices.push({ category: OTHER_SLICE, total: rest, share: rest / whole });
  }
  return slices;
}

/**
 * Spending motion of the selected stretch against the previous one:
 * «На 3 200 ₽ меньше» / «больше» / «На том же уровне».
 */
export function compareExpenseLabel(delta: number, currency: Currency): string {
  const rounded = roundMoney(delta);
  if (rounded === 0) {
    return 'На том же уровне';
  }
  const amount = formatMoney(Math.abs(rounded), currency);
  return rounded < 0 ? `На ${amount} меньше` : `На ${amount} больше`;
}

/** FNV-1a hash of a category name; stable across runs and platforms. */
function hashName(name: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < name.length; index += 1) {
    hash ^= name.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/**
 * Fixed chart colour of a category: the same name always lands on the same
 * shade of the active theme, so one category keeps one colour on every chart.
 * Mono and BWR palettes carry greys and their brand ink instead of a rainbow.
 */
export function getCategoryChartColor(
  categoryName: string,
  theme: Pick<Theme, 'chartPalette' | 'colors'>,
): string {
  const palette = theme.chartPalette;
  const name = categoryName.trim();
  if (palette.length === 0 || name === '') {
    return theme.colors.accent;
  }
  return palette[hashName(name) % palette.length] ?? theme.colors.accent;
}
