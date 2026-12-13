import { describe, expect, it } from '@jest/globals';

import type { Payment } from '@/types';
import type { ScheduledPayment } from '@/utils/dateEngine';
import {
  UNCATEGORIZED,
  balanceLabel,
  buildStats,
  compareExpenses,
  describeComparison,
  describeLoad,
  expenseLoad,
  expenseStructure,
  signedMoney,
  totalsByCurrency,
  type StatsSlice,
  type StretchRange,
  type StretchSide,
} from '@/utils/stats';

interface RowOverrides extends Partial<Payment> {
  dueDate: string;
  actualAmount?: number | null;
  isPaid?: boolean;
}

function makeRow({
  dueDate,
  actualAmount = null,
  isPaid = false,
  ...payment
}: RowOverrides): ScheduledPayment {
  const base: Payment = {
    id: `${payment.title ?? 'record'}@${dueDate}`,
    workspaceId: 'ws_local',
    userId: 'local',
    kind: 'expense',
    title: 'Платёж',
    amount: null,
    currency: 'RUB',
    variance: null,
    isApproximate: false,
    scheduleType: 'once',
    intervalValue: 1,
    intervalUnit: 'month',
    dayOfMonth: null,
    startDate: dueDate,
    endDate: null,
    isActive: true,
    remindOnDate: false,
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...payment,
  };
  return {
    payment: base,
    occurrence: {
      id: `${base.id}@${dueDate}`,
      paymentId: base.id,
      dueDate,
      actualAmount,
      isPaid,
      paidAt: isPaid ? '2026-12-02T10:00:00.000Z' : null,
    },
  };
}

describe('buildStats', () => {
  it('rates categories by sum with shares of the priced charges', () => {
    const stats = buildStats([
      makeRow({ title: 'Аренда', category: 'Аренда', amount: 25000, dueDate: '2026-12-10' }),
      makeRow({ title: 'Свет', category: 'Коммуналка', amount: 3200, dueDate: '2026-12-12' }),
      makeRow({ title: 'Вода', category: 'Коммуналка', amount: 1800, dueDate: '2026-12-05' }),
      makeRow({ title: 'Мобильный', category: 'Связь', amount: 800, dueDate: '2026-12-14' }),
    ]);

    expect(stats.categories.map((slice) => slice.category)).toEqual([
      'Аренда',
      'Коммуналка',
      'Связь',
    ]);
    expect(stats.categories[0]?.total).toBe(25000);
    expect(stats.categories[1]?.total).toBe(5000);
    expect(stats.categories[1]?.rows.map((row) => row.occurrence.dueDate)).toEqual([
      '2026-12-05',
      '2026-12-12',
    ]);
    expect(stats.expense).toBe(30800);
    // Shares always add up to the whole of the priced charges.
    const shareSum = stats.categories.reduce((sum, slice) => sum + slice.share, 0);
    expect(shareSum).toBeCloseTo(1, 10);
  });

  it('files charges without a category under «Без категории»', () => {
    const stats = buildStats([
      makeRow({ title: 'Наличные', amount: 1000, dueDate: '2026-12-08' }),
      makeRow({ title: 'Прочее', category: '   ', amount: 500, dueDate: '2026-12-09' }),
    ]);

    expect(stats.categories).toHaveLength(1);
    expect(stats.categories[0]?.category).toBe(UNCATEGORIZED);
    expect(stats.categories[0]?.total).toBe(1500);
  });

  it('keeps amountless rows out of the sums but counts them', () => {
    const stats = buildStats([
      makeRow({ title: 'Аренда', category: 'Аренда', amount: 1000, dueDate: '2026-12-10' }),
      makeRow({ title: 'Без суммы', category: 'Аренда', dueDate: '2026-12-11' }),
    ]);

    expect(stats.expense).toBe(1000);
    expect(stats.expenseCount).toBe(2);
    expect(stats.unpricedCount).toBe(1);
    expect(stats.categories[0]?.rows).toHaveLength(1);
  });

  it('never counts a paused record', () => {
    const stats = buildStats([
      makeRow({ title: 'Аренда', category: 'Аренда', amount: 1000, dueDate: '2026-12-10' }),
      makeRow({
        title: 'Пауза',
        category: 'Аренда',
        amount: 5000,
        isActive: false,
        dueDate: '2026-12-11',
      }),
    ]);

    expect(stats.expense).toBe(1000);
    expect(stats.categories[0]?.total).toBe(1000);
  });

  it('splits receipts and charges and reports the balance and its paid share', () => {
    const stats = buildStats([
      makeRow({
        title: 'Зарплата',
        kind: 'income',
        amount: 65000,
        dueDate: '2026-12-05',
      }),
      makeRow({
        title: 'Аренда',
        category: 'Аренда',
        amount: 25000,
        isPaid: true,
        dueDate: '2026-12-10',
      }),
      makeRow({ title: 'Свет', category: 'Коммуналка', amount: 17300, dueDate: '2026-12-12' }),
    ]);

    expect(stats.income).toBe(65000);
    expect(stats.expense).toBe(42300);
    expect(stats.paid).toBe(25000);
    expect(stats.balance).toBe(22700);
    expect(balanceLabel(stats)).toBe('+22\u00A0700\u00A0₽');
    expect(totalsByCurrency(stats, 'income')).toEqual({ RUB: 65000 });
  });

  it('stays scalar-free while two currencies share the stretch', () => {
    const stats = buildStats([
      makeRow({ title: 'Зарплата', kind: 'income', amount: 1000, dueDate: '2026-12-05' }),
      makeRow({ title: 'Подписка', amount: 100, currency: 'USD', dueDate: '2026-12-06' }),
    ]);

    expect(stats.flows).toHaveLength(2);
    expect(stats.balance).toBeNull();
    expect(stats.income).toBeNull();
    expect(stats.expense).toBeNull();
    expect(expenseLoad(stats)).toBeNull();
    expect(balanceLabel(stats)).toBe('+1\u00A0000\u00A0₽ · −100\u00A0$');
  });

  it('reports an empty stretch as zero, never as NaN', () => {
    const stats = buildStats([]);

    expect(stats.flows).toEqual([]);
    expect(stats.categories).toEqual([]);
    expect(stats.balance).toBeNull();
    expect(balanceLabel(stats)).toBe('0\u00A0₽');
    expect(expenseLoad(stats)).toBeNull();
  });
});

describe('expenseLoad', () => {
  it('measures the share of the receipts taken by charges', () => {
    const stats = buildStats([
      makeRow({ title: 'Зарплата', kind: 'income', amount: 10000, dueDate: '2026-12-05' }),
      makeRow({ title: 'Аренда', amount: 6500, dueDate: '2026-12-10' }),
    ]);
    const load = expenseLoad(stats);

    expect(load).not.toBeNull();
    expect(load?.overBy).toBe(0);
    expect(load?.share).toBeCloseTo(0.65, 10);
    expect(describeLoad(load!)).toBe('Обязательные платежи занимают 65% поступлений');
  });

  it('caps the bar and names the overrun when charges outrun receipts', () => {
    const stats = buildStats([
      makeRow({ title: 'Зарплата', kind: 'income', amount: 10000, dueDate: '2026-12-05' }),
      makeRow({ title: 'Аренда', amount: 13200, dueDate: '2026-12-10' }),
    ]);
    const load = expenseLoad(stats);

    expect(load?.share).toBe(1);
    expect(load?.overBy).toBe(3200);
    expect(describeLoad(load!)).toBe('Расходы превышают поступления на 3\u00A0200\u00A0₽');
  });
});

describe('signedMoney', () => {
  it('signs money in and keeps the minus of a loss', () => {
    expect(signedMoney(0)).toBe('0\u00A0₽');
    expect(signedMoney(-3200)).toBe('−3\u00A0200\u00A0₽');
    expect(signedMoney(22700, 'EUR')).toBe('+22\u00A0700\u00A0€');
  });
});

describe('category paid state', () => {
  it('reports the settled part and the open remainder of a group', () => {
    const stats = buildStats([
      makeRow({
        title: 'Аренда',
        category: 'Аренда',
        amount: 25000,
        isPaid: true,
        dueDate: '2026-12-10',
      }),
      makeRow({ title: 'Довесок', category: 'Аренда', amount: 5000, dueDate: '2026-12-11' }),
    ]);
    const slice = stats.categories[0];

    expect(slice?.paidAmount).toBe(25000);
    expect(slice?.remainingAmount).toBe(5000);
  });

  it('leads a fully settled group to a zero remainder', () => {
    const stats = buildStats([
      makeRow({ title: 'Связь', category: 'Связь', amount: 800, isPaid: true, dueDate: '2026-12-14' }),
    ]);
    const slice = stats.categories[0];

    expect(slice?.paidAmount).toBe(800);
    expect(slice?.remainingAmount).toBe(0);
  });

  it('keeps the remainder at the whole sum while nothing is paid', () => {
    const stats = buildStats([
      makeRow({ title: 'Свет', category: 'Коммуналка', amount: 3200, dueDate: '2026-12-12' }),
    ]);
    const slice = stats.categories[0];

    expect(slice?.paidAmount).toBe(0);
    expect(slice?.remainingAmount).toBe(3200);
  });
});

describe('expenseStructure', () => {
  it('splits repeating and one-off charges of one currency', () => {
    const stats = buildStats([
      makeRow({
        title: 'Аренда',
        amount: 52000,
        scheduleType: 'monthly_date',
        dueDate: '2026-12-01',
      }),
      makeRow({ title: 'Ремонт', amount: 18173, scheduleType: 'once', dueDate: '2026-12-09' }),
    ]);
    const structure = expenseStructure(stats);

    expect(structure).not.toBeNull();
    expect(structure?.recurring).toBe(52000);
    expect(structure?.oneOff).toBe(18173);
    expect(structure?.total).toBe(70173);
    expect(structure?.recurringShare).toBeCloseTo(52000 / 70173, 10);
  });

  it('counts every repeating schedule, not only the monthly one', () => {
    const stats = buildStats([
      makeRow({
        title: 'Корма',
        amount: 1000,
        scheduleType: 'interval',
        intervalValue: 2,
        intervalUnit: 'week',
        dueDate: '2026-12-03',
      }),
    ]);
    const structure = expenseStructure(stats);

    expect(structure?.recurring).toBe(1000);
    expect(structure?.oneOff).toBe(0);
    expect(structure?.recurringShare).toBe(1);
  });

  it('steps aside for an empty stretch and for two currencies', () => {
    expect(expenseStructure(buildStats([]))).toBeNull();

    const mixed = buildStats([
      makeRow({ title: 'Аренда', amount: 1000, dueDate: '2026-12-05' }),
      makeRow({ title: 'Подписка', amount: 100, currency: 'USD', dueDate: '2026-12-06' }),
    ]);

    expect(expenseStructure(mixed)).toBeNull();
  });
});

describe('compareExpenses', () => {
  const october = buildStats([
    makeRow({ title: 'Октябрь', amount: 30000, dueDate: '2026-10-10' }),
  ]);
  const november = buildStats([
    makeRow({ title: 'Ноябрь', amount: 50000, dueDate: '2026-11-10' }),
  ]);
  const december = buildStats([
    makeRow({ title: 'Декабрь', amount: 42300, dueDate: '2026-12-10' }),
  ]);
  const decemberBefore = buildStats([
    makeRow({ title: 'Декабрь 2025', amount: 38000, dueDate: '2025-12-10' }),
  ]);
  const empty = buildStats([]);

  const side = (range: StretchRange, stats: StatsSlice): StretchSide => ({ range, stats });

  const decemberRange: StretchRange = {
    start: '2026-12-01',
    end: '2026-12-31',
    label: 'в декабре 2026',
  };
  const novemberRange: StretchRange = {
    start: '2026-11-01',
    end: '2026-11-30',
    label: 'в прошлом месяце',
  };

  it('names a drop against the previous month', () => {
    const comparison = compareExpenses(
      side(decemberRange, december),
      side(novemberRange, november),
    );

    expect(comparison).not.toBeNull();
    expect(comparison?.delta).toBe(-7700);
    expect(comparison?.ratio).toBeCloseTo(0.154, 10);
    expect(comparison?.isEmptyBase).toBe(false);
    expect(describeComparison(comparison!)).toBe(
      'На 7\u00A0700\u00A0₽ (−15%) меньше, чем в прошлом месяце',
    );
  });

  it('names growth against any chosen month, not only the previous one', () => {
    const comparison = compareExpenses(
      side(decemberRange, december),
      side({ start: '2026-10-01', end: '2026-10-31', label: 'в октябре 2026' }, october),
    );

    expect(comparison?.delta).toBe(12300);
    expect(comparison?.ratio).toBeCloseTo(0.41, 10);
    expect(describeComparison(comparison!)).toBe(
      'На 12\u00A0300\u00A0₽ (+41%) больше, чем в октябре 2026',
    );
  });

  it('compares a month with the same month a year back', () => {
    const comparison = compareExpenses(
      side(decemberRange, december),
      side({ start: '2025-12-01', end: '2025-12-31', label: 'в декабре 2025' }, decemberBefore),
    );

    expect(comparison?.delta).toBe(4300);
    expect(describeComparison(comparison!)).toBe(
      'На 4\u00A0300\u00A0₽ (+11%) больше, чем в декабре 2025',
    );
  });

  it('explains a base without charges instead of hiding it', () => {
    const comparison = compareExpenses(
      side(decemberRange, december),
      side({ start: '2026-11-01', end: '2026-11-15', label: 'за 1 ноя — 15 ноя' }, empty),
    );

    expect(comparison?.isEmptyBase).toBe(true);
    expect(comparison?.ratio).toBe(0);
    expect(describeComparison(comparison!)).toBe(
      'В выбранном периоде (за 1 ноя — 15 ноя) расходов не было',
    );
  });

  it('reads equal charges as the same level', () => {
    const comparison = compareExpenses(
      side(decemberRange, december),
      side(novemberRange, december),
    );

    expect(comparison?.delta).toBe(0);
    expect(describeComparison(comparison!)).toBe(
      'Расходы на том же уровне, что и в прошлом месяце',
    );
  });

  it('reads a silent stretch as a full drop, never as a broken ratio', () => {
    const comparison = compareExpenses(side(decemberRange, empty), side(novemberRange, november));

    expect(comparison?.delta).toBe(-50000);
    expect(comparison?.ratio).toBe(1);
    expect(describeComparison(comparison!)).toBe(
      'На 50\u00A0000\u00A0₽ (−100%) меньше, чем в прошлом месяце',
    );
  });

  it('stays silent without a shared currency', () => {
    const mixed = buildStats([
      makeRow({ title: 'Ноябрь', amount: 1000, dueDate: '2026-11-05' }),
      makeRow({ title: 'Доллар', amount: 100, currency: 'USD', dueDate: '2026-11-06' }),
    ]);

    expect(compareExpenses(side(decemberRange, december), side(novemberRange, mixed))).toBeNull();
  });
});
