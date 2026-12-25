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

/** Группа платежей, не попавших ни под одну вкладку категорий. */
export const UNCATEGORIZED = 'Без категории';

/** Хвост кольцевой диаграммы: всё, что дальше самых крупных кусков, сливается сюда. */
export const OTHER_SLICE = 'Другое';

/** Денежный поток одной валюты внутри выбранного отрезка. */
export interface StatsCurrencyFlow {
  currency: Currency;
  /** Поступления с ценой за отрезок. */
  income: number;
  /** Расходы с ценой за отрезок. */
  expense: number;
  /** Уже закрытые расходы. */
  paid: number;
  /** `income − expense`. */
  balance: number;
}

/** Одна строка рейтинга расходов. */
export interface CategorySlice {
  category: string;
  currency: Currency;
  total: number;
  /** Уже закрытые платежи группы. */
  paidAmount: number;
  /** Платежи группы, которые ещё предстоит закрыть; `total − paidAmount`. */
  remainingAmount: number;
  /** Вхождения группы, от старых к новым. */
  rows: ScheduledPayment[];
  /** Доля расходов с ценой в этой валюте, 0…1. */
  share: number;
}

export interface StatsSlice {
  /** Валюты, в которых есть суммы с ценой, в порядке пресетов. */
  flows: StatsCurrencyFlow[];
  /** `null`, пока в игре две валюты: их суммы несравнимы. */
  balance: number | null;
  income: number | null;
  expense: number | null;
  paid: number | null;
  /** Рейтинг расходов, от крупных к мелким. */
  categories: CategorySlice[];
  incomeCount: number;
  expenseCount: number;
  paidCount: number;
  /** Вхождения без суммы, и поступления, и расходы. */
  unpricedCount: number;
}

/** Названия категорий — свободный текст, поэтому ключу группы нужен невозможный разделитель. */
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
 * Денежная картина одного отрезка: поступления против расходов по валютам плюс
 * рейтинг расходов по категориям. Суммируются только вхождения с ценой — строка
 * без суммы это факт, а не сумма — и записи на паузе никогда не считаются.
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

  // Порядок пресетов держит потоки стабильными между рендерами и отрезками.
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

/** Суммы одного поля потока по валютам, готовые для общих форматтеров. */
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

/** "+22 700 ₽" для прихода, "−3 200 ₽" для убытка, "0 ₽" при нуле. */
export function signedMoney(value: number, currency: Currency = DEFAULT_CURRENCY): string {
  const rounded = roundMoney(value);
  return rounded > 0 ? `+${formatMoney(rounded, currency)}` : formatMoney(rounded, currency);
}

/** Громкая цифра карточки баланса: одна подпись со знаком на валюту. */
export function balanceLabel(stats: StatsSlice): string {
  const labels = stats.flows.map((flow) => signedMoney(flow.balance, flow.currency));
  return labels.length > 0 ? labels.join(' · ') : formatMoney(0);
}

/** Масштаб дашборда: от одной до четырёх календарных недель, месяцев или лет. */
export type StatsScale =
  | 'week'
  | 'twoWeeks'
  | 'threeWeeks'
  | 'fourWeeks'
  | 'month'
  | 'year';

/** Верхние масштабы периода, предлагаемые переключателем статистики. */
export type StatsPeriodScale = 'week' | 'month' | 'year';

/** Размах недельного режима из шапки графика: от одной до четырёх недель на колонку. */
export type WeekSpan = 'week' | 'twoWeeks' | 'threeWeeks' | 'fourWeeks';

/** Действующий масштаб графика: недельный режим применяет выбранный размах, остальные передаются как есть. */
export function resolveStatsScale(period: StatsPeriodScale, weekSpan: WeekSpan): StatsScale {
  return period === 'week' ? weekSpan : period;
}

/** Один отрезок, за который говорят колонка графика и разбивка. */
export interface ChartStretch {
  /** Стабильный id: первый день отрезка, чтобы выбор пережил пересборку. */
  key: string;
  /** Включённая нижняя граница, ISO-дата. */
  start: string;
  /** Включённая верхняя граница, ISO-дата. */
  end: string;
  /** Полное название словами: «Декабрь 2026», «8 — 14 декабря», «2025 год». */
  label: string;
  /** Подпись под колонкой столбчатого графика: «Дек», «8–14», «30.11», «2025». */
  shortLabel: string;
}

/** Деньги одного потока внутри одной валюты; другие валюты не участвуют. */
export interface StretchMoney {
  income: number;
  expense: number;
  /** `income − expense`. */
  balance: number;
}

/** Начало предложения со строчной, превращённое в отдельную подпись. */
function capitalize(text: string): string {
  return text.length > 0 ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

/** Понедельник календарной недели, содержащей `iso` (недели идут Пн–Вс). */
function mondayOf(iso: string): string {
  const date = dayjs(iso);
  return toISODate(date.subtract((date.day() + 6) % 7, 'day'));
}

/** Диапазон двух дней внутри одного месяца словами: «7 — 20 декабря». */
function dayRangeLabel(first: string, last: string): string {
  const start = dayjs(first);
  const end = dayjs(last);
  return start.month() === end.month()
    ? `${start.date()} — ${end.date()} ${MONTHS_GENITIVE[start.month()] ?? ''}`
    : `${formatDayMonthLong(first)} — ${formatDayMonthLong(last)}`;
}

/**
 * Подпись колонки из двух дней: голые числа внутри одного месяца («7–13»); диапазон
 * через границу называет день начала с месяцем («30.11»), чтобы подписи не нужно
 * было многоточие под узкой колонкой.
 */
function dayRangeCaption(first: string, last: string): string {
  const start = dayjs(first);
  const end = dayjs(last);
  return start.month() === end.month()
    ? `${start.date()}–${end.date()}`
    : `${start.date()}.${String(start.month() + 1).padStart(2, '0')}`;
}

/** Недели с понедельника, которые покрывает недельный масштаб, или `null` для месяца и года. */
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

/** Отрезок в `length` дней: одна календарная неделя или блок из нескольких недель. */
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

/** День начала зарплатного месяца держится в 1..28, чтобы эта дата была в любом месяце. */
function normalizeCycleDay(day: number): number {
  if (!Number.isFinite(day)) {
    return 1;
  }
  return Math.min(28, Math.max(1, Math.trunc(day)));
}

/** Первый день зарплатного месяца, которому принадлежит `iso`. */
function cycleStartFor(iso: string, day: number): string {
  const date = dayjs(iso);
  const start =
    date.date() >= day ? date.date(day) : date.subtract(1, 'month').date(day);
  return toISODate(start.startOf('day'));
}

/** День 1..28 безопасен в любом месяце, так что шаги по месяцам никогда не прижимаются. */
function addCycleMonths(start: string, months: number): string {
  return toISODate(dayjs(start).add(months, 'month'));
}

/** Абсолютный индекс месяца начала зарплатного цикла, для подсчёта истории. */
function cycleOrdinal(start: string): number {
  const date = dayjs(start);
  return date.year() * 12 + date.month();
}

/** Зарплатный месяц: `15 дек — 14 янв`, подписывается месяцем, с которого начинается. */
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

/** Какая половина зарплатного месяца содержит `iso` (0 или 1). */
function cycleHalfOf(iso: string, day: number): { start: string; half: 0 | 1 } {
  const start = cycleStartFor(iso, day);
  return { start, half: iso <= shiftISODate(start, 13) ? 0 : 1 };
}

/**
 * Половина зарплатного месяца: первая всегда 14 дней от якоря, вторая идёт
 * с 15-го до кануна следующего зарплатного месяца.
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
 * Отрезки выбранного масштаба, от старых к новым, последний содержит `today`:
 * недельные блоки от одной до четырёх календарных недель с окончанием на текущей
 * неделе, календарные месяцы или календарные годы. При `cycleStartDay > 1` месяцы
 * и двухнедельные отрезки следуют зарплатному месяцу; одиночные недели,
 * трёх/четырёхнедельные блоки и годы остаются календарными. `count` — число колонок.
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
  // Блок заканчивается текущей неделей, поэтому никогда не уходит в будущее.
  const weeks = weekScaleCount(scale) ?? 1;
  const span = weeks * 7;
  const anchor = shiftISODate(mondayOf(today), -7 * (weeks - 1));
  return Array.from({ length: limit }, (_, index) =>
    dayRangeStretch(shiftISODate(anchor, -span * ago(index)), span),
  );
}

/** Минимум отрезков, который держит история, чтобы молодой журнал всё равно читался полным графиком. */
export const MIN_STRETCHES: Record<StatsScale, number> = {
  week: 12,
  twoWeeks: 12,
  threeWeeks: 12,
  fourWeeks: 12,
  month: 12,
  year: 5,
};

/** Самый ранний старт среди активных записей; `null`, если ничего не запланировано. */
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
 * Отрезки графика от самой ранней записи до сегодня включительно, не меньше минимума
 * масштаба. Счёт идёт по той же календарной сетке, что обходит `buildStretches`,
 * поэтому история заканчивается ровно на текущем отрезке.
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
  // Недели идут Пн–Вс, поэтому отрезок считает целые недели от самого раннего понедельника.
  const weeks = Math.floor(dayjs(mondayOf(today)).diff(dayjs(mondayOf(earliest)), 'day') / 7) + 1;
  return Math.max(floor, Math.ceil(weeks / (weekScaleCount(scale) ?? 1)));
}

/** Деньги выбранного потока внутри одной валюты. */
export function stretchMoney(stats: StatsSlice, currency: Currency): StretchMoney {
  const flow = stats.flows.find((candidate) => candidate.currency === currency);
  const income = flow?.income ?? 0;
  const expense = flow?.expense ?? 0;
  return { income, expense, balance: roundMoney(income - expense) };
}

/** Закрытая часть расходов одной валюты внутри отрезка. */
export function stretchPaid(stats: StatsSlice, currency: Currency): number {
  return stats.flows.find((candidate) => candidate.currency === currency)?.paid ?? 0;
}

/**
 * Валюта, о которой говорят графики: та, где больше всего денег по отрезкам.
 * При равенстве решает порядок пресетов, так что один рендер никогда не переключит её.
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

/** Валюты, кроме выбранной, в которых есть суммы с ценой. */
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

/** Категории одного потока (расходы или поступления) внутри одной валюты. */
export interface FlowCategory {
  category: string;
  currency: Currency;
  total: number;
  /** Расходы: закрытая часть. Поступления: уже полученные деньги. */
  paidAmount: number;
  /** Расходы: открытый остаток. Поступления: деньги, которые ещё ждут. */
  remainingAmount: number;
  /** Доля денег с ценой этого потока в валюте, 0…1. */
  share: number;
  /** Вхождения группы, от старых к новым. */
  rows: ScheduledPayment[];
}

/** Поток, о котором говорит разбивка: плановые расходы, закрытые расходы или поступления. */
export type FlowKind = 'expense' | 'actual' | 'income';

export interface FlowBreakdown {
  currency: Currency;
  /** Все деньги с ценой этого потока в валюте; ноль, пока ничего не пришло. */
  total: number;
  /** Строки, от крупных к мелким. */
  categories: FlowCategory[];
  /** Вхождения потока без суммы, от старых к новым: факты, а не суммы. */
  unpricedRows: ScheduledPayment[];
  /** Счётчик-двойник `unpricedRows`, готовый для обычного предложения. */
  unpriced: number;
}

/**
 * Группировка одного потока по категориям внутри одной валюты — для кольцевой
 * диаграммы и аккордеона карточки разбивки. `actual` оставляет только закрытые
 * расходы («оплачено»); строки без суммы идут в тихую сноску и не суммируются;
 * записи другой валюты в суммы не попадают.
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
 * Подпись доли категории на экране: крошечные ненулевые доли читаются как «<1%»,
 * а округление до 100, пока у другой категории ещё есть деньги, — как «>99%».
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

/** Один сектор кольцевой диаграммы. */
export interface DonutSlice {
  category: string;
  total: number;
  /** Доля целого, 0…1. */
  share: number;
}

/**
 * Секторы кольцевой диаграммы: самые громкие `limit` категорий, всё остальное
 * сливается в тихое «Другое», чтобы длинный хвост не превращал кольцо в конфетти.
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
 * Динамика трат выбранного отрезка относительно предыдущего:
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

/** Хеш FNV-1a имени категории; стабилен между запусками и платформами. */
function hashName(name: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < name.length; index += 1) {
    hash ^= name.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/**
 * Фиксированный цвет категории на графике: одно имя всегда даёт один и тот же
 * оттенок активной темы, так что категория держит один цвет на всех графиках.
 * Палитры Mono и BWR несут серые и свой брендовый цвет вместо радуги.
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
