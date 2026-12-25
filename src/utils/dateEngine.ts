import dayjs, { type Dayjs } from 'dayjs';

import type {
  Currency,
  IntervalUnit,
  Payment,
  PaymentOccurrence,
} from '@/types';
import { CURRENCY_PRESETS, DEFAULT_CURRENCY, normalizeCurrency, roundMoney } from './format';

/** Канонический формат хранения календарного дня. */
export const ISO_DATE = 'YYYY-MM-DD';

/** Предохранитель от патологических диапазонов (например, ежедневный платёж на десятилетия). */
const MAX_OCCURRENCES = 1000;

/**
 * На сколько вперёд от сегодня проверяются будущие неоплаченные траты (#23):
 * следующие вхождения после `range.end`. У истории просрочек горизонта нет —
 * долг остаётся виден, пока пользователь его не оплатит, не удалит или не завершит.
 */
export const UPCOMING_HORIZON_DAYS = 60;

/** Окно по умолчанию: 14 дней от сегодня, обе границы включительно (#11). */
export const DEFAULT_PERIOD_DAYS = 14;

export type ISODate = string;

export interface DateRange {
  /** Включительная нижняя граница, ISO-дата. */
  start: ISODate;
  /** Включительная верхняя граница, ISO-дата. */
  end: ISODate;
}

/** Вхождение вместе с платежом, который его породил. */
export interface ScheduledPayment {
  payment: Payment;
  occurrence: PaymentOccurrence;
}

/** Одно неоплаченное вхождение без суммы, датированное своим сроком (#52). */
export interface UnpricedOccurrence {
  title: string;
  dueDate: ISODate;
}

export interface CurrencyOccurrenceSummary {
  currency: Currency;
  totalCount: number;
  paidCount: number;
  remainingCount: number;
  /** Сумма неоплаченных вхождений с известной суммой. */
  remainingTotal: number;
  /** Нижняя граница `remainingTotal` после применения ± отклонений. */
  remainingMin: number;
  /** Верхняя граница `remainingTotal` после применения ± отклонений. */
  remainingMax: number;
  /** Сумма уже оплаченных вхождений с известной суммой. */
  paidTotal: number;
  /** `true`, когда оставшийся платёж примерный или с отклонением. */
  hasApproximateAmounts: boolean;
  /** `true`, когда хотя бы один неоплаченный платёж имеет отклонение ±. */
  hasVariances: boolean;
  /** Названия неоплаченных платежей без суммы («+ коммуналка»). */
  unpricedTitles: string[];
  /**
   * Все неоплаченные вхождения без суммы, по одной записи на дату (#52).
   * В отличие от `unpricedTitles` не дедуплицируется: одно имя на двух датах —
   * это две строки в раскрытом списке.
   */
  unpriced: UnpricedOccurrence[];
  /** Неоплаченные вхождения со сроком раньше `today` (#14). */
  overdueCount: number;
  /** Сумма просроченных вхождений с известной суммой (#14). */
  overdueTotal: number;
  /** Просроченные вхождения без суммы (#53). */
  overdueUnpricedCount: number;
}

type MonetaryTotal = 'remainingTotal' | 'remainingMin' | 'remainingMax' | 'paidTotal' | 'overdueTotal';

/** Скалярные суммы недоступны для смешанных валют; используй отдельные группы. */
export type OccurrenceSummary = Omit<CurrencyOccurrenceSummary, 'currency' | MonetaryTotal> & {
  [K in MonetaryTotal]: number | null;
} & { byCurrency: CurrencyOccurrenceSummary[] };

export function toDay(value: string | number | Date | Dayjs): Dayjs {
  return dayjs(value).startOf('day');
}

export function toISODate(value: string | number | Date | Dayjs): ISODate {
  return dayjs(value).format(ISO_DATE);
}

export function todayISO(): ISODate {
  return toISODate(new Date());
}

export function daysInMonth(reference: string | number | Date | Dayjs): number {
  return dayjs(reference).daysInMonth();
}

/**
 * Банковское правило конца месяца: платёж, привязанный к 31-му, попадает на
 * 30-е в 30-дневном месяце и на 28/29-е в феврале.
 */
export function clampDayOfMonth(
  reference: string | number | Date | Dayjs,
  dayOfMonth: number,
): number {
  const upper = daysInMonth(reference);
  const normalized = Math.trunc(dayOfMonth);
  return Math.min(Math.max(Number.isFinite(normalized) ? normalized : 1, 1), upper);
}

/** Срок оплаты в месяце `reference`, прижатый к последнему дню. */
export function dueDateForDay(
  reference: string | number | Date | Dayjs,
  dayOfMonth: number,
): Dayjs {
  const month = dayjs(reference);
  return month.date(clampDayOfMonth(month, dayOfMonth)).startOf('day');
}

/** Опорный день месяца: явный `dayOfMonth` или день даты начала. */
export function resolveScheduleDay(payment: Payment): number {
  if (payment.scheduleType === 'monthly_date') {
    return payment.dayOfMonth ?? toDay(payment.startDate).date();
  }
  return toDay(payment.startDate).date();
}

export function occurrenceId(paymentId: string, dueDate: ISODate): string {
  return `${paymentId}@${dueDate}`;
}

/** Целые дни между двумя ISO-датами (конец − начало). */
export function daysBetween(start: ISODate, end: ISODate): number {
  return toDay(end).diff(toDay(start), 'day');
}

/**
 * Длина периода включительно: считаются обе границы, так что 01.12…31.12 — это
 * 31 день. Шапки, пресеты и итоги должны использовать одно это правило (#11).
 */
export function inclusiveDays(start: ISODate, end: ISODate): number {
  return Math.max(1, daysBetween(start, end) + 1);
}

/** Последний день окна, в котором от `start` включительно `days` дней (#11). */
export function periodEnd(start: ISODate, days: number): ISODate {
  const span = Number.isFinite(days) ? Math.max(1, Math.trunc(days)) : 1;
  return shiftISODate(start, span - 1);
}

/** На сколько целых дней срок уже просрочен, минимум один (#44). */
export function overdueDays(dueDate: ISODate, today: ISODate): number {
  return Math.max(1, daysBetween(dueDate, today));
}

/** Сдвигает ISO-дату на целые дни; отрицательные значения уходят в прошлое. */
export function shiftISODate(iso: ISODate, days: number): ISODate {
  return toISODate(toDay(iso).add(days, 'day'));
}

export function createOccurrence(payment: Payment, due: Dayjs): PaymentOccurrence {
  const dueDate = toISODate(due);
  return {
    id: occurrenceId(payment.id, dueDate),
    paymentId: payment.id,
    dueDate,
    actualAmount: null,
    isPaid: false,
    paidAt: null,
  };
}

function addMonthsClamped(anchor: Dayjs, months: number): Dayjs {
  const target = anchor.add(months, 'month');
  // `add` уже прижимает февраль для 31-го; повторное прижатие держит
  // честными длинные цепочки (31 янв → 31 мар).
  return target.date(Math.min(anchor.date(), target.daysInMonth())).startOf('day');
}

function addUnits(anchor: Dayjs, amount: number, unit: IntervalUnit): Dayjs {
  switch (unit) {
    case 'day':
      return anchor.add(amount, 'day');
    case 'week':
      return anchor.add(amount, 'week');
    case 'month':
      return addMonthsClamped(anchor, amount);
    case 'year':
      return addMonthsClamped(anchor, amount * 12);
    default:
      return anchor;
  }
}

function unitDiff(from: Dayjs, anchor: Dayjs, unit: IntervalUnit): number {
  switch (unit) {
    case 'day':
      return from.diff(anchor, 'day');
    case 'week':
      return from.diff(anchor, 'week');
    case 'month':
      return from.diff(anchor, 'month');
    case 'year':
      return from.diff(anchor, 'year');
    default:
      return 0;
  }
}

function collectMonthlyDates(payment: Payment, anchor: Dayjs, from: Dayjs, to: Dayjs): Dayjs[] {
  const day = resolveScheduleDay(payment);
  const firstMonth = anchor.startOf('month').isBefore(from.startOf('month'))
    ? from.startOf('month')
    : anchor.startOf('month');
  const lastMonth = to.startOf('month');
  if (lastMonth.isBefore(firstMonth, 'month')) {
    return [];
  }
  const span = lastMonth.diff(firstMonth, 'month') + 1;
  // Ограничение оставляет самые новые месяцы: старый неоплаченный платёж должен оставаться виден.
  let cursor = span > MAX_OCCURRENCES
    ? lastMonth.subtract(MAX_OCCURRENCES, 'month')
    : firstMonth;
  const dates: Dayjs[] = [];

  while (!cursor.isAfter(to, 'day')) {
    const due = dueDateForDay(cursor, day);
    if (!due.isBefore(from, 'day') && !due.isBefore(anchor, 'day') && !due.isAfter(to, 'day')) {
      dates.push(due);
    }
    cursor = cursor.add(1, 'month');
  }

  return dates.slice(-MAX_OCCURRENCES);
}

function collectIntervalDates(payment: Payment, anchor: Dayjs, from: Dayjs, to: Dayjs): Dayjs[] {
  const step = Math.max(1, Math.trunc(payment.intervalValue) || 1);
  const unit = payment.intervalUnit;
  const first = Math.max(0, Math.floor(unitDiff(from, anchor, unit) / step) - 1);
  const approxLast = Math.max(first, Math.floor(unitDiff(to, anchor, unit) / step) + 1);
  // Ограничение оставляет самые новые вхождения: старая неоплаченная трата должна оставаться видна.
  let index = approxLast - first > MAX_OCCURRENCES
    ? approxLast - MAX_OCCURRENCES
    : first;

  const dates: Dayjs[] = [];
  // Пары лишних шагов хватает на округление `unitDiff` у границ месяцев.
  while (dates.length < MAX_OCCURRENCES + 2) {
    const due = addUnits(anchor, index * step, unit);
    if (due.isAfter(to, 'day')) {
      break;
    }
    if (!due.isBefore(from, 'day') && !due.isBefore(anchor, 'day')) {
      dates.push(due);
    }
    index += 1;
  }

  return dates.slice(-MAX_OCCURRENCES);
}

/**
 * Все сроки платежа внутри `[range.start, range.end]`, обе границы
 * включительно. Чистая: зависит только от определения платежа и диапазона.
 */
export function scheduleDueDates(payment: Payment, range: DateRange): Dayjs[] {
  if (!payment.isActive) {
    return [];
  }

  const from = toDay(range.start);
  let to = toDay(range.end);
  // «До даты» останавливает расписание, не удаляя историю платежа (#12).
  if (payment.endDate !== null) {
    const stop = toDay(payment.endDate);
    if (stop.isBefore(to, 'day')) {
      to = stop;
    }
  }
  if (to.isBefore(from, 'day')) {
    return [];
  }

  const anchor = toDay(payment.startDate);
  let dates: Dayjs[];

  switch (payment.scheduleType) {
    case 'once':
      dates =
        !anchor.isBefore(from, 'day') && !anchor.isAfter(to, 'day') ? [anchor] : [];
      break;
    case 'monthly_date':
      dates = collectMonthlyDates(payment, anchor, from, to);
      break;
    case 'interval':
      dates = collectIntervalDates(payment, anchor, from, to);
      break;
    default:
      dates = [];
  }

  const seen = new Set<ISODate>();
  return dates
    .filter((date) => {
      const iso = toISODate(date);
      if (seen.has(iso)) {
        return false;
      }
      seen.add(iso);
      return true;
    })
    .sort((a, b) => a.valueOf() - b.valueOf());
}

/**
 * Вхождения для всего воркспейса, отсортированные по сроку.
 * Статус оплаты здесь неизвестен — он живёт в хранилище и подмешивается UI.
 */
export function collectOccurrences(
  payments: readonly Payment[],
  range: DateRange,
): PaymentOccurrence[] {
  const occurrences: PaymentOccurrence[] = [];

  for (const payment of payments) {
    for (const due of scheduleDueDates(payment, range)) {
      occurrences.push(createOccurrence(payment, due));
    }
  }

  return occurrences.sort(
    (a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id),
  );
}

/** Соединяет вхождения с их платежами и сохраняет порядок расписания. */
export function schedulePayments(
  payments: readonly Payment[],
  range: DateRange,
): ScheduledPayment[] {
  const byId = new Map(payments.map((payment) => [payment.id, payment]));
  const result: ScheduledPayment[] = [];

  for (const occurrence of collectOccurrences(payments, range)) {
    const payment = byId.get(occurrence.paymentId);
    if (payment) {
      result.push({ payment, occurrence });
    }
  }

  return result;
}

/**
 * Неоплаченные вхождения со сроком раньше начала периода (#21). Горизонта
 * нет: долг остаётся в списке, пока пользователь его не оплатит, не удалит
 * или не завершит. Сам период сохраняет смысл: эти строки — отдельная
 * выборка, дописанная в ленту, так что долг не пропадает из вида, когда
 * окно по умолчанию сдвигается к сегодня.
 *
 * Пауза останавливает только будущие траты, поэтому приостановленная запись
 * всё равно отдаёт свои прошлые неоплаченные вхождения, сохраняя исходный
 * `payment` в результате.
 */
export function scheduleOverdue(
  payments: readonly Payment[],
  range: DateRange,
  today: ISODate,
  isPaid: (occurrenceId: string) => boolean,
): ScheduledPayment[] {
  const periodEnd = shiftISODate(range.start, -1);
  // Хвост заканчивается днём перед периодом или вчерашним днём, если
  // период ещё впереди: так он никогда не пересекается с самой лентой.
  const last = periodEnd < today ? periodEnd : shiftISODate(today, -1);
  const result: ScheduledPayment[] = [];
  for (const payment of payments) {
    if (payment.startDate > last) {
      continue;
    }
    const schedule = payment.isActive ? payment : { ...payment, isActive: true };
    for (const due of scheduleDueDates(schedule, { start: payment.startDate, end: last })) {
      const occurrence = createOccurrence(payment, due);
      if (!isPaid(occurrence.id)) {
        result.push({ payment, occurrence });
      }
    }
  }
  return result.sort(
    (a, b) =>
      a.occurrence.dueDate.localeCompare(b.occurrence.dueDate) ||
      a.occurrence.id.localeCompare(b.occurrence.id),
  );
}

/**
 * Ближайшие неоплаченные вхождения после конца периода, внутри горизонта (#23).
 * Приостановленные платежи отсекает `scheduleDueDates`, оплаченные — уже здесь.
 */
export function scheduleUpcoming(
  payments: readonly Payment[],
  range: DateRange,
  today: ISODate,
  isPaid: (occurrenceId: string) => boolean,
): ScheduledPayment[] {
  // Период уже закончился: всё начиная с сегодня — «следующее».
  const start = range.end < today ? today : shiftISODate(range.end, 1);
  const end = shiftISODate(today, UPCOMING_HORIZON_DAYS);
  if (end < start) {
    return [];
  }
  return schedulePayments(payments, { start, end }).filter(
    (row) => !isPaid(row.occurrence.id),
  );
}

/** Соседи поступлений вокруг сегодня, независимо от выбранного периода и оплаты. */
export function scheduleIncomeAroundToday(
  payments: readonly Payment[],
  today: ISODate,
): { nextIncome: ScheduledPayment | null; lastIncome: ScheduledPayment | null } {
  let nextIncome: ScheduledPayment | null = null;
  let lastIncome: ScheduledPayment | null = null;

  for (const payment of payments) {
    if (payment.kind !== 'income' || !payment.isActive) continue;
    const anchor = toDay(payment.startDate);
    const reference = toDay(
      today < payment.startDate ? payment.startDate
        : payment.endDate !== null && today > payment.endDate ? payment.endDate : today,
    );
    let range: DateRange = { start: payment.startDate, end: payment.startDate };
    if (payment.scheduleType === 'monthly_date') {
      range = {
        start: toISODate(reference.subtract(1, 'month').startOf('month')),
        end: toISODate(reference.add(1, 'month').endOf('month')),
      };
    } else if (payment.scheduleType === 'interval') {
      const step = Math.max(1, Math.trunc(payment.intervalValue) || 1);
      const unit = payment.intervalUnit;
      const index = Math.max(0, Math.floor(unitDiff(reference, anchor, unit) / step) - 1);
      // Смотрим соседние циклы, а не всю историю и не фиксированный горизонт в днях.
      range = {
        start: toISODate(addUnits(anchor, index * step, unit)),
        end: toISODate(addUnits(anchor, (index + 3) * step, unit)),
      };
    }

    for (const row of schedulePayments([payment], range)) {
      const date = row.occurrence.dueDate;
      if (date >= today && (!nextIncome || date < nextIncome.occurrence.dueDate ||
        (date === nextIncome.occurrence.dueDate && row.occurrence.id < nextIncome.occurrence.id))) {
        nextIncome = row;
      } else if (date < today && (!lastIncome || date > lastIncome.occurrence.dueDate ||
        (date === lastIncome.occurrence.dueDate && row.occurrence.id < lastIncome.occurrence.id))) {
        lastIncome = row;
      }
    }
  }
  return { nextIncome, lastIncome };
}

/**
 * До `count` ближайших дат поступлений от `today`, сначала самые ранние.
 * Плашка статистики и умные пресеты шита периода читают одну и ту же
 * последовательность, так что пришедшие деньги не приходится пересчитывать
 * внутри компонента.
 */
export function scheduleIncomeSequence(
  payments: readonly Payment[],
  today: ISODate,
  count = 3,
): ScheduledPayment[] {
  if (count <= 0) {
    return [];
  }
  const horizon = shiftISODate(today, 366);
  const rows: ScheduledPayment[] = [];
  for (const payment of payments) {
    if (payment.kind !== 'income' || !payment.isActive) continue;
    // Неподтверждённое окно даты не может быть якорем пресетов и автоперехода периода.
    if (Boolean(payment.windowStartDate)) continue;
    const start = payment.startDate > today ? payment.startDate : today;
    if (start > horizon) continue;
    // Каждое поступление попадает ровно один раз: соседи делят одно расписание.
    rows.push(...schedulePayments([payment], { start, end: horizon }).slice(0, count));
  }
  return rows
    .sort(
      (a, b) =>
        a.occurrence.dueDate.localeCompare(b.occurrence.dueDate) ||
        a.occurrence.id.localeCompare(b.occurrence.id),
    )
    .slice(0, count);
}

export interface SummarizeOptions {
  /** Включать приостановленные записи, например хвост долгов, переживших паузу. */
  includeInactive?: boolean;
}

export function summarizeOccurrences(
  rows: readonly ScheduledPayment[],
  today: string,
  options: SummarizeOptions = {},
): OccurrenceSummary {
  const includeInactive = options.includeInactive === true;
  const groups = new Map<Currency, ScheduledPayment[]>();
  for (const row of rows) {
    if ((!includeInactive && !row.payment.isActive) || row.payment.kind === 'income') continue;
    const currency = normalizeCurrency(row.payment.currency);
    const group = groups.get(currency) ?? [];
    group.push(row);
    groups.set(currency, group);
  }
  const byCurrency = CURRENCY_PRESETS.flatMap(({ value }) => {
    const group = groups.get(value);
    return group ? [summarizeCurrencyOccurrences(group, today, value, includeInactive)] : [];
  });
  const { currency: _currency, ...single } = byCurrency[0] ??
    summarizeCurrencyOccurrences([], today, DEFAULT_CURRENCY, includeInactive);
  if (byCurrency.length <= 1) return { ...single, byCurrency };
  return {
    totalCount: byCurrency.reduce((sum, group) => sum + group.totalCount, 0),
    paidCount: byCurrency.reduce((sum, group) => sum + group.paidCount, 0),
    remainingCount: byCurrency.reduce((sum, group) => sum + group.remainingCount, 0),
    overdueCount: byCurrency.reduce((sum, group) => sum + group.overdueCount, 0),
    overdueUnpricedCount: byCurrency.reduce((sum, group) => sum + group.overdueUnpricedCount, 0),
    remainingTotal: null,
    remainingMin: null,
    remainingMax: null,
    paidTotal: null,
    overdueTotal: null,
    hasApproximateAmounts: byCurrency.some((group) => group.hasApproximateAmounts),
    hasVariances: byCurrency.some((group) => group.hasVariances),
    unpricedTitles: [...new Set(byCurrency.flatMap((group) => group.unpricedTitles))],
    // Валюты здесь никогда не смешиваются: список несёт имена и даты, а не деньги (#52).
    unpriced: byCurrency.flatMap((group) => group.unpriced).sort(byDueDate),
    byCurrency,
  };
}

/** Сначала самый старый срок; строки одного дня держат стабильный порядок по названию (#52). */
function byDueDate(a: UnpricedOccurrence, b: UnpricedOccurrence): number {
  return a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title);
}

function summarizeCurrencyOccurrences(
  rows: readonly ScheduledPayment[],
  today: string,
  currency: Currency,
  includeInactive: boolean,
): CurrencyOccurrenceSummary {
  let totalCount = 0;
  let paidCount = 0;
  let knownRemaining = 0;
  let remainingMin = 0;
  let remainingMax = 0;
  let knownPaid = 0;
  let overdueCount = 0;
  let overdueTotal = 0;
  let overdueUnpricedCount = 0;
  let hasApproximateAmounts = false;
  let hasVariances = false;
  const unpricedTitles = new Set<string>();
  const unpriced: UnpricedOccurrence[] = [];

  for (const { payment, occurrence } of rows) {
    if (!includeInactive && !payment.isActive) continue;
    totalCount += 1;
    const amount = occurrence.actualAmount ?? payment.amount;

    if (occurrence.isPaid) {
      paidCount += 1;
      if (amount !== null) {
        knownPaid += amount;
      }
      continue;
    }

    if (occurrence.dueDate < today) {
      overdueCount += 1;
      if (amount !== null) {
        overdueTotal += amount;
      } else {
        overdueUnpricedCount += 1;
      }
    }

    if (amount === null) {
      unpricedTitles.add(payment.title);
      unpriced.push({ title: payment.title, dueDate: occurrence.dueDate });
      continue;
    }

    const isConfirmed = occurrence.actualAmount !== null;
    const variance = isConfirmed ? 0 : Math.max(0, payment.variance ?? 0);
    knownRemaining += amount;
    remainingMin += Math.max(0, amount - variance);
    remainingMax += amount + variance;
    if (variance > 0) {
      hasVariances = true;
    }
    if ((!isConfirmed && payment.isApproximate) || variance > 0) {
      hasApproximateAmounts = true;
    }
  }

  return {
    currency,
    totalCount,
    paidCount,
    remainingCount: totalCount - paidCount,
    // Копейки на каждой границе накопления: 0,10 + 0,20 остаётся 0,30 (#51).
    remainingTotal: roundMoney(knownRemaining),
    remainingMin: roundMoney(remainingMin),
    remainingMax: roundMoney(remainingMax),
    paidTotal: roundMoney(knownPaid),
    hasApproximateAmounts,
    hasVariances,
    unpricedTitles: [...unpricedTitles],
    unpriced: unpriced.sort(byDueDate),
    overdueCount,
    overdueTotal: roundMoney(overdueTotal),
    overdueUnpricedCount,
  };
}

/**
 * Следующий срок в `from` или позже, с заглядыванием на год вперёд.
 * Приостановленные платежи тоже осматриваются, чтобы «Все платежи» могли
 * показать их расписание (#16).
 */
export function nextDueDate(payment: Payment, from: ISODate): ISODate | null {
  const range: DateRange = { start: from, end: shiftISODate(from, 366) };
  const dates = scheduleDueDates({ ...payment, isActive: true }, range);
  const first = dates[0];
  return first ? toISODate(first) : null;
}

/**
 * Грубая месячная нагрузка определения платежа для шапки «Все платежи».
 * `null` для платежей без суммы; разовые платежи ничего повторяющегося не дают.
 */
export function monthlyEquivalent(payment: Payment, from: ISODate = todayISO()): number | null {
  if (payment.amount === null || !payment.isActive || payment.scheduleType === 'once' ||
    (payment.endDate !== null && payment.endDate < from)) {
    return null;
  }
  const step = Math.max(1, payment.intervalValue);
  switch (payment.scheduleType === 'monthly_date' ? 'month' : payment.intervalUnit) {
    case 'day':
      return roundMoney((payment.amount * 30) / step);
    case 'week':
      return roundMoney((payment.amount * 52) / 12 / step);
    case 'month':
      return roundMoney(payment.amount / step);
    case 'year':
      return roundMoney(payment.amount / 12 / step);
    default:
      return null;
  }
}
