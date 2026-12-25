import dayjs from 'dayjs';

import type { NextIncome, PeriodIncome } from '@/hooks/usePeriodPayments';
import type { Currency, Payment, PaymentKind } from '@/types';
import {
  schedulePayments,
  summarizeOccurrences,
  toISODate,
  type DateRange,
  type OccurrenceSummary,
  type ScheduledPayment,
} from '@/utils/dateEngine';
import { normalizeCurrency, roundMoney } from '@/utils/format';

/**
 * Метка каждой демо-записи: ранняя фиксированная дата, чтобы этот набор
 * никогда не победил в слиянии last-write-wins, даже если куда-то утечёт.
 */
const DEMO_STAMP = '2000-01-01T00:00:00.000Z';
/** Чужой workspace и пользователь: демо никогда не спутать с реальными данными. */
const DEMO_WORKSPACE_ID = 'ws_vesper_hint_demo';
const DEMO_USER_ID = 'user_vesper_hint_demo';

interface DemoRecord {
  id: string;
  kind: PaymentKind;
  title: string;
  category?: string;
  amount: number | null;
  dueDate: string;
  remindOnDate?: boolean;
}

/** Одна простая разовая запись демо-периода. */
function record({ id, kind, title, category, amount, dueDate, remindOnDate }: DemoRecord): Payment {
  return {
    id,
    workspaceId: DEMO_WORKSPACE_ID,
    userId: DEMO_USER_ID,
    kind,
    title,
    category,
    amount,
    currency: 'RUB',
    variance: null,
    isApproximate: false,
    scheduleType: 'once',
    intervalValue: 1,
    intervalUnit: 'day',
    dayOfMonth: null,
    startDate: dueDate,
    endDate: null,
    isActive: true,
    remindOnDate: remindOnDate ?? false,
    updatedAt: DEMO_STAMP,
  };
}

/** Готовое представление демо-периода: главный экран читает его как свои строки. */
export interface HintDemo {
  /** Записи за представлением. Живут только в памяти и никогда не попадают в хранилище. */
  payments: Payment[];
  /** Платежи ленты, ровно как выглядели бы настоящие строки. */
  rows: ScheduledPayment[];
  summary: OccurrenceSummary;
  nextIncome: NextIncome | null;
  periodIncome: PeriodIncome;
}

/**
 * Период только для чтения для режима подсказок на пустом аккаунте: бейджам
 * нужны плашки, поэтому лента наряжена тремя категориями, парой поступлений
 * и одним счётом без суммы. Даты остаются внутри реального окна и сдвигаются
 * от сегодня, так что статистика под ними читается как собственный период
 * пользователя. Сюда ничего не пишется: представление исчезает с последней «?».
 */
export function buildHintDemo(range: DateRange, today: string): HintDemo {
  /** Окно пользователя, который его не двигал, начинается сегодня; прошедшее сохраняет своё начало. */
  const base = today >= range.start && today <= range.end ? today : range.start;
  const span = Math.max(dayjs(range.end).diff(dayjs(base), 'day'), 0);
  /** День окна, отсчитанный от его живой границы и никогда не дальше конца. */
  const dayAt = (offset: number) => toISODate(dayjs(base).add(Math.min(offset, span), 'day'));

  const payments: Payment[] = [
    record({
      id: 'hint_demo_rent',
      kind: 'expense',
      title: 'Аренда квартиры',
      category: 'Дом',
      amount: 42_000,
      dueDate: dayAt(1),
    }),
    record({
      id: 'hint_demo_plus',
      kind: 'expense',
      title: 'Яндекс Плюс',
      category: 'Подписки',
      amount: 399,
      dueDate: dayAt(2),
    }),
    record({
      id: 'hint_demo_utilities',
      kind: 'expense',
      title: 'Коммуналка по счётчикам',
      category: 'Дом',
      amount: null,
      dueDate: dayAt(3),
    }),
    record({
      id: 'hint_demo_transport',
      kind: 'expense',
      title: 'Проездной на месяц',
      category: 'Транспорт',
      amount: 1_900,
      dueDate: dayAt(4),
    }),
    record({
      id: 'hint_demo_cashback',
      kind: 'income',
      title: 'Кэшбэк за покупки',
      amount: 1_200,
      dueDate: dayAt(2),
    }),
    record({
      id: 'hint_demo_salary',
      kind: 'income',
      title: 'Зарплата',
      amount: 85_000,
      dueDate: dayAt(5),
      remindOnDate: true,
    }),
  ];

  const scheduled = schedulePayments(payments, range);
  const rows = scheduled.filter(({ payment }) => payment.kind !== 'income');
  const incomes = scheduled.filter(({ payment }) => payment.kind === 'income');

  const totals: Partial<Record<Currency, number>> = {};
  for (const { payment, occurrence } of incomes) {
    const amount = occurrence.actualAmount ?? payment.amount;
    if (amount === null) {
      continue;
    }
    const currency = normalizeCurrency(payment.currency);
    totals[currency] = roundMoney((totals[currency] ?? 0) + amount);
  }

  const nearest = incomes.find(({ occurrence }) => occurrence.dueDate >= today) ?? null;

  return {
    payments,
    rows,
    summary: summarizeOccurrences(rows, today),
    nextIncome:
      nearest === null
        ? null
        : {
            payment: nearest.payment,
            currency: normalizeCurrency(nearest.payment.currency),
            dueDate: nearest.occurrence.dueDate,
            amount: nearest.occurrence.actualAmount ?? nearest.payment.amount,
          },
    periodIncome: { totals },
  };
}
