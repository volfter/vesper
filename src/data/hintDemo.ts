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
 * Stamp of every demo record: an early fixed date, so nothing of this set can
 * win a last-write-wins merge even if it ever leaked somewhere.
 */
const DEMO_STAMP = '2000-01-01T00:00:00.000Z';
/** Foreign workspace and user: the demo can never be mistaken for real data. */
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

/** One plain one-off record of the demo period. */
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

/** Ready view of the demo period: the home screen reads it like its own rows. */
export interface HintDemo {
  /** Records behind the view. They live in memory only and never reach storage. */
  payments: Payment[];
  /** Charges of the feed, exactly as the real rows would look. */
  rows: ScheduledPayment[];
  summary: OccurrenceSummary;
  nextIncome: NextIncome | null;
  periodIncome: PeriodIncome;
}

/**
 * Read-only period for the hint mode on an empty account: the badges need
 * plates to sit on, so the feed is dressed with three categories, a couple of
 * receipts and one bill without a sum. The dates stay inside the real window
 * and slide from today, so the stats under them read as the user's own period.
 * Nothing here is ever written: the view disappears with the last «?».
 */
export function buildHintDemo(range: DateRange, today: string): HintDemo {
  /** The window of a user who never moved it starts today; a past one keeps its start. */
  const base = today >= range.start && today <= range.end ? today : range.start;
  const span = Math.max(dayjs(range.end).diff(dayjs(base), 'day'), 0);
  /** Day of the window, counted from its live edge and never past its end. */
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
