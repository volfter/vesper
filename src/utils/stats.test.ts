import { describe, expect, it } from '@jest/globals';

import { THEME_IDS, chartPaletteFor, paletteFor } from '@/theme/colors';
import type { Payment } from '@/types';
import type { ScheduledPayment } from '@/utils/dateEngine';
import {
  MIN_STRETCHES,
  OTHER_SLICE,
  UNCATEGORIZED,
  balanceLabel,
  buildStats,
  buildStretches,
  categoryTotals,
  compareExpenseLabel,
  donutSlices,
  earliestActiveDate,
  formatSharePercent,
  getCategoryChartColor,
  historyCount,
  otherCurrencies,
  primaryCurrency,
  signedMoney,
  stretchMoney,
  stretchPaid,
  totalsByCurrency,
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

/** Четверг, 17 декабря 2026 — внутри недели 14–20 декабря. */
const TODAY = '2026-12-17';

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
    // Доли всегда складываются в целое по платежам с ценой.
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
    expect(balanceLabel(stats)).toBe('+1\u00A0000\u00A0₽ · −100\u00A0$');
  });

  it('reports an empty stretch as zero, never as NaN', () => {
    const stats = buildStats([]);

    expect(stats.flows).toEqual([]);
    expect(stats.categories).toEqual([]);
    expect(stats.balance).toBeNull();
    expect(balanceLabel(stats)).toBe('0\u00A0₽');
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

describe('buildStretches', () => {
  it('walks Monday-first calendar weeks up to the week of today', () => {
    const weeks = buildStretches('week', TODAY, 6);

    expect(weeks).toHaveLength(6);
    expect(weeks.map((week) => week.start)).toEqual([
      '2026-11-09',
      '2026-11-16',
      '2026-11-23',
      '2026-11-30',
      '2026-12-07',
      '2026-12-14',
    ]);
    expect(weeks[5]?.end).toBe('2026-12-20');
    expect(weeks[5]?.shortLabel).toBe('14–20');
    expect(weeks[5]?.label).toBe('14 — 20 декабря');
  });

  it('reads a week across a month border by the start day with its month', () => {
    const weeks = buildStretches('week', TODAY, 7);

    expect(weeks[4]?.start).toBe('2026-11-30');
    expect(weeks[4]?.label).toBe('30\u00A0ноября — 6\u00A0декабря');
    // Короткой подписи никогда не нужно многоточие под узкой колонкой.
    expect(weeks[4]?.shortLabel).toBe('30.11');
  });

  it('pairs two weeks into one block that ends with the current week', () => {
    const blocks = buildStretches('twoWeeks', TODAY, 6);

    expect(blocks.map((block) => block.start)).toEqual([
      '2026-09-28',
      '2026-10-12',
      '2026-10-26',
      '2026-11-09',
      '2026-11-23',
      '2026-12-07',
    ]);
    expect(blocks[5]).toMatchObject({
      end: '2026-12-20',
      label: '7 — 20 декабря',
      shortLabel: '7–20',
    });
    // Блок, пересекающий границу месяца, называет день начала вместе с месяцем.
    expect(blocks[2]?.end).toBe('2026-11-08');
    expect(blocks[2]?.shortLabel).toBe('26.10');
  });

  it('walks calendar months up to the month of today', () => {
    const months = buildStretches('month', TODAY, 6);

    expect(months.map((month) => month.start)).toEqual([
      '2026-07-01',
      '2026-08-01',
      '2026-09-01',
      '2026-10-01',
      '2026-11-01',
      '2026-12-01',
    ]);
    expect(months[5]).toMatchObject({
      end: '2026-12-31',
      label: 'Декабрь 2026',
      shortLabel: 'Дек',
    });
  });

  it('walks calendar years up to the year of today', () => {
    const years = buildStretches('year', TODAY, 3);

    expect(years.map((year) => year.start)).toEqual([
      '2024-01-01',
      '2025-01-01',
      '2026-01-01',
    ]);
    expect(years[2]).toMatchObject({
      end: '2026-12-31',
      label: '2026 год',
      shortLabel: '2026',
    });
  });
});

describe('payroll cycle stretches', () => {
  it('walks payroll months from the anchor with compact range labels', () => {
    const months = buildStretches('month', TODAY, 6, 15);

    expect(months.map((month) => month.start)).toEqual([
      '2026-07-15',
      '2026-08-15',
      '2026-09-15',
      '2026-10-15',
      '2026-11-15',
      '2026-12-15',
    ]);
    expect(months[5]).toMatchObject({
      end: '2027-01-14',
      label: '15 дек — 14 янв',
      shortLabel: 'Дек',
    });
    expect(months[0]).toMatchObject({
      end: '2026-08-14',
      label: '15 июл — 14 авг',
    });
  });

  it('crosses February cleanly for a payroll anchor', () => {
    const months = buildStretches('month', '2027-03-02', 4, 15);

    expect(months.map((month) => [month.start, month.end])).toEqual([
      ['2026-11-15', '2026-12-14'],
      ['2026-12-15', '2027-01-14'],
      ['2027-01-15', '2027-02-14'],
      ['2027-02-15', '2027-03-14'],
    ]);

    const late = buildStretches('month', '2027-03-05', 4, 28);
    expect(late.map((month) => [month.start, month.end])).toEqual([
      ['2026-11-28', '2026-12-27'],
      ['2026-12-28', '2027-01-27'],
      ['2027-01-28', '2027-02-27'],
      ['2027-02-28', '2027-03-27'],
    ]);
  });

  it('splits each payroll month into a 14-day first half and the remainder', () => {
    const halves = buildStretches('twoWeeks', TODAY, 4, 15);

    expect(halves.map((half) => [half.start, half.end])).toEqual([
      ['2026-10-29', '2026-11-14'],
      ['2026-11-15', '2026-11-28'],
      ['2026-11-29', '2026-12-14'],
      ['2026-12-15', '2026-12-28'],
    ]);
    expect(halves[3]).toMatchObject({
      label: '15 — 28 декабря',
      shortLabel: '15–28',
    });
    expect(halves[2]).toMatchObject({
      label: '29\u00A0ноября — 14\u00A0декабря',
      shortLabel: '29.11',
    });
  });

  it('starts the second payroll half on the 29th of the anchor month', () => {
    const halves = buildStretches('twoWeeks', '2026-12-29', 2, 15);

    expect(halves[0]).toMatchObject({ start: '2026-12-15', end: '2026-12-28' });
    expect(halves[1]).toMatchObject({
      start: '2026-12-29',
      end: '2027-01-14',
      label: '29\u00A0декабря — 14\u00A0января',
      shortLabel: '29.12',
    });
  });

  it('crosses Feb 28 in the first payroll half without drifting', () => {
    const halves = buildStretches('twoWeeks', '2027-03-02', 2, 15);

    expect(halves.map((half) => [half.start, half.end])).toEqual([
      ['2027-02-15', '2027-02-28'],
      ['2027-03-01', '2027-03-14'],
    ]);
    expect(halves[0]?.label).toBe('15 — 28 февраля');
  });

  it('keeps weeks and years on the plain calendar grid', () => {
    expect(buildStretches('week', TODAY, 4, 15)).toEqual(buildStretches('week', TODAY, 4));
    expect(buildStretches('year', TODAY, 3, 15)).toEqual(buildStretches('year', TODAY, 3));
  });

  it('counts payroll months and halves of history up to today', () => {
    // Цикл с декабря 2024 по декабрь 2026: 25 зарплатных месяцев.
    expect(historyCount('month', TODAY, '2025-01-10', 15)).toBe(25);
    // Вторая половина 29 мая – вторая половина 15 декабря: 14 зарплатных полупериодов.
    expect(historyCount('twoWeeks', TODAY, '2026-06-01', 15)).toBe(14);
    expect(historyCount('twoWeeks', TODAY, '2026-12-01', 15)).toBe(MIN_STRETCHES.twoWeeks);

    const count = historyCount('month', TODAY, '2025-03-15', 15);
    const months = buildStretches('month', TODAY, count, 15);
    expect(months).toHaveLength(22);
    expect(months[0]?.start).toBe('2025-03-15');
    expect(months[21]?.end).toBe('2027-01-14');
  });
});

describe('history of stretches', () => {
  it('reaches back to the start of the oldest active record', () => {
    const active = makeRow({ title: 'Аренда', amount: 1000, dueDate: '2026-02-10' }).payment;
    const paused = makeRow({
      title: 'Старое',
      amount: 500,
      isActive: false,
      dueDate: '2024-01-10',
    }).payment;
    const later = makeRow({ title: 'Свет', amount: 300, dueDate: '2026-05-04' }).payment;

    expect(earliestActiveDate([active, paused, later])).toBe('2026-02-10');
    expect(earliestActiveDate([paused])).toBeNull();
    expect(earliestActiveDate([])).toBeNull();
  });

  it('counts months from the first record, never below the floor', () => {
    expect(historyCount('month', TODAY, '2025-01-10')).toBe(24);
    expect(historyCount('month', TODAY, '2026-12-01')).toBe(MIN_STRETCHES.month);
    expect(historyCount('month', TODAY, null)).toBe(MIN_STRETCHES.month);
    expect(historyCount('month', TODAY, '2027-03-01')).toBe(MIN_STRETCHES.month);
  });

  it('counts calendar years from the first record, never below the floor', () => {
    expect(historyCount('year', TODAY, '2020-05-04')).toBe(7);
    expect(historyCount('year', TODAY, '2025-03-01')).toBe(MIN_STRETCHES.year);
  });

  it('counts whole weeks and two-week blocks from the first record', () => {
    // 19 августа попадает в неделю с 17-го: 18 недель до недели сегодня.
    expect(historyCount('week', TODAY, '2026-08-19')).toBe(18);
    expect(historyCount('week', TODAY, '2026-12-01')).toBe(MIN_STRETCHES.week);
    // Двухнедельные блоки группируют недели: 31 неделя складывается в 16 блоков.
    expect(historyCount('twoWeeks', TODAY, '2026-08-19')).toBe(MIN_STRETCHES.twoWeeks);
    expect(historyCount('twoWeeks', TODAY, '2026-05-20')).toBe(16);
  });

  it('builds one continuous run from the first record up to today', () => {
    const count = historyCount('month', TODAY, '2025-03-15');
    const months = buildStretches('month', TODAY, count);

    expect(months).toHaveLength(22);
    expect(months[0]?.start).toBe('2025-03-01');
    expect(months[21]?.start).toBe('2026-12-01');
    expect(months[21]?.end).toBe('2026-12-31');
  });
});

describe('getCategoryChartColor', () => {
  it('picks one fixed shade per category name in every theme palette', () => {
    for (const id of THEME_IDS) {
      const theme = { colors: paletteFor(id), chartPalette: chartPaletteFor(id) };
      const palette = theme.chartPalette;
      expect(palette).toHaveLength(7);

      const color = getCategoryChartColor('Аренда', theme);
      expect(palette).toContain(color);
      // Одна категория всегда даёт один и тот же оттенок, в отличие от случайного выбора.
      expect(getCategoryChartColor('Аренда', theme)).toBe(color);
    }
  });

  it('spreads different names across several shades of one palette', () => {
    const theme = { colors: paletteFor('vesper'), chartPalette: chartPaletteFor('vesper') };
    const names = ['Аренда', 'Свет', 'Связь', 'Подписки', 'Кредиты', 'Обучение', 'Страховка'];
    const used = new Set(names.map((name) => getCategoryChartColor(name, theme)));

    expect(used.size).toBeGreaterThan(1);
  });

  it('keeps the monochrome palettes achromatic', () => {
    const isGrey = (hex: string) =>
      hex.length === 7 && hex.slice(1, 3) === hex.slice(3, 5) && hex.slice(3, 5) === hex.slice(5, 7);

    for (const id of ['dark-mono', 'light-mono'] as const) {
      for (const color of chartPaletteFor(id)) {
        expect(isGrey(color)).toBe(true);
      }
    }
  });
});

describe('stretchMoney and currency picks', () => {
  it('reads the chosen flow of one currency, untouched by the other', () => {
    const stats = buildStats([
      makeRow({ title: 'Зарплата', kind: 'income', amount: 65000, dueDate: '2026-12-05' }),
      makeRow({ title: 'Аренда', category: 'Аренда', amount: 25000, dueDate: '2026-12-10' }),
      makeRow({ title: 'Подписка', amount: 100, currency: 'USD', dueDate: '2026-12-06' }),
    ]);

    expect(stretchMoney(stats, 'RUB')).toEqual({
      income: 65000,
      expense: 25000,
      balance: 40000,
    });
    expect(stretchMoney(stats, 'USD')).toEqual({ income: 0, expense: 100, balance: -100 });
    expect(stretchMoney(buildStats([]), 'RUB')).toEqual({ income: 0, expense: 0, balance: 0 });
  });

  it('reads the settled part of the charges of one currency', () => {
    const stats = buildStats([
      makeRow({ title: 'Аренда', amount: 25000, isPaid: true, dueDate: '2026-12-10' }),
      makeRow({ title: 'Свет', amount: 3200, dueDate: '2026-12-12' }),
    ]);

    expect(stretchPaid(stats, 'RUB')).toBe(25000);
    expect(stretchPaid(stats, 'USD')).toBe(0);
    expect(stretchPaid(buildStats([]), 'RUB')).toBe(0);
  });

  it('picks the loudest currency and honours the preset order on a tie', () => {
    const rub = buildStats([
      makeRow({ title: 'Аренда', amount: 4000, dueDate: '2026-12-05' }),
      makeRow({ title: 'Подписка', amount: 100, currency: 'USD', dueDate: '2026-12-06' }),
    ]);
    expect(primaryCurrency([rub])).toBe('RUB');

    const tie = buildStats([
      makeRow({ title: 'Доллар', amount: 100, currency: 'USD', dueDate: '2026-12-05' }),
      makeRow({ title: 'Рубль', amount: 100, dueDate: '2026-12-06' }),
    ]);
    expect(primaryCurrency([tie])).toBe('RUB');
    expect(primaryCurrency([])).toBeNull();
  });

  it('names the currencies left outside the chart', () => {
    const stats = buildStats([
      makeRow({ title: 'Аренда', amount: 4000, dueDate: '2026-12-05' }),
      makeRow({ title: 'Подписка', amount: 100, currency: 'USD', dueDate: '2026-12-06' }),
      makeRow({ title: 'Отель', amount: 50, currency: 'EUR', dueDate: '2026-12-07' }),
    ]);

    expect(otherCurrencies([stats], 'RUB')).toEqual(['USD', 'EUR']);
    expect(otherCurrencies([stats], 'USD')).toEqual(['RUB', 'EUR']);
    expect(otherCurrencies([buildStats([])], 'RUB')).toEqual([]);
  });
});

describe('categoryTotals', () => {
  const rows = [
    makeRow({
      title: 'Аренда',
      category: 'Аренда',
      amount: 25000,
      isPaid: true,
      dueDate: '2026-12-10',
    }),
    makeRow({ title: 'Свет', category: 'Коммуналка', amount: 3200, dueDate: '2026-12-12' }),
    makeRow({ title: 'Вода', category: 'Коммуналка', amount: 800, dueDate: '2026-12-05' }),
    makeRow({ title: 'Зарплата', kind: 'income', amount: 65000, dueDate: '2026-12-05' }),
    makeRow({ title: 'Без суммы', category: 'Аренда', dueDate: '2026-12-11' }),
    makeRow({ title: 'Доллар', category: 'Аренда', amount: 100, currency: 'USD', dueDate: '2026-12-06' }),
  ];

  it('groups charges by category with settled halves and shares', () => {
    const expense = categoryTotals(rows, 'expense', 'RUB');

    expect(expense.total).toBe(29000);
    expect(expense.categories.map((slice) => slice.category)).toEqual(['Аренда', 'Коммуналка']);
    expect(expense.categories[0]).toMatchObject({
      total: 25000,
      paidAmount: 25000,
      remainingAmount: 0,
    });
    expect(expense.categories[1]?.rows.map((row) => row.occurrence.dueDate)).toEqual([
      '2026-12-05',
      '2026-12-12',
    ]);
    const shareSum = expense.categories.reduce((sum, slice) => sum + slice.share, 0);
    expect(shareSum).toBeCloseTo(1, 10);
    // Один платёж без суммы — факт для тихой сноски, а не сумма.
    expect(expense.unpriced).toBe(1);
  });

  it('carries the amountless occurrences of the flow, oldest first', () => {
    const expense = categoryTotals(rows, 'expense', 'RUB');

    expect(expense.unpricedRows.map((row) => row.payment.title)).toEqual(['Без суммы']);
    expect(expense.unpricedRows[0]?.occurrence.dueDate).toBe('2026-12-11');

    const unordered = [
      makeRow({ title: 'Интернет', dueDate: '2026-12-09' }),
      makeRow({ title: 'Коммуналка', dueDate: '2026-12-02' }),
    ];
    expect(
      categoryTotals(unordered, 'expense', 'RUB').unpricedRows.map((row) => row.payment.title),
    ).toEqual(['Коммуналка', 'Интернет']);
  });

  it('keeps only settled charges in the actual slice, at their real amounts', () => {
    const actualRows = [
      makeRow({
        title: 'Аренда',
        category: 'Аренда',
        amount: 25000,
        actualAmount: 24000,
        isPaid: true,
        dueDate: '2026-12-10',
      }),
      makeRow({ title: 'Свет', category: 'Коммуналка', amount: 3200, dueDate: '2026-12-12' }),
      makeRow({
        title: 'Вода',
        category: 'Коммуналка',
        amount: 800,
        actualAmount: 900,
        isPaid: true,
        dueDate: '2026-12-05',
      }),
      makeRow({ title: 'Без суммы', category: 'Аренда', dueDate: '2026-12-11' }),
    ];
    const actual = categoryTotals(actualRows, 'actual', 'RUB');

    expect(actual.total).toBe(24900);
    expect(actual.categories.map((slice) => slice.category)).toEqual(['Аренда', 'Коммуналка']);
    expect(actual.categories[0]).toMatchObject({
      total: 24000,
      paidAmount: 24000,
      remainingAmount: 0,
    });
    expect(actual.categories[1]?.total).toBe(900);
    // Неоплаченный платёж без суммы относится только к плановому чтению.
    expect(actual.unpricedRows).toEqual([]);
  });

  it('reports an empty actual slice while nothing is paid', () => {
    const actual = categoryTotals(
      [makeRow({ title: 'Свет', category: 'Коммуналка', amount: 3200, dueDate: '2026-12-12' })],
      'actual',
      'RUB',
    );

    expect(actual.total).toBe(0);
    expect(actual.categories).toEqual([]);
    expect(donutSlices(actual.categories)).toEqual([]);
  });

  it('groups receipts on their own and leaves other currencies out', () => {
    const income = categoryTotals(rows, 'income', 'RUB');

    expect(income.total).toBe(65000);
    expect(income.categories).toHaveLength(1);
    expect(income.categories[0]?.category).toBe(UNCATEGORIZED);
    expect(income.unpriced).toBe(0);
  });

  it('reports an empty flow as zero', () => {
    const empty = categoryTotals([], 'expense', 'RUB');

    expect(empty.total).toBe(0);
    expect(empty.categories).toEqual([]);
    expect(empty.unpriced).toBe(0);
    expect(donutSlices(empty.categories)).toEqual([]);
  });
});

describe('donutSlices', () => {
  const rows = [
    makeRow({ title: 'Аренда', category: 'Аренда', amount: 25000, dueDate: '2026-12-10' }),
    makeRow({ title: 'Свет', category: 'Коммуналка', amount: 3200, dueDate: '2026-12-12' }),
    makeRow({ title: 'Вода', category: 'Коммуналка', amount: 800, dueDate: '2026-12-05' }),
  ];

  it('keeps every sector while the ring stays readable', () => {
    const slices = donutSlices(categoryTotals(rows, 'expense', 'RUB').categories, 5);

    expect(slices.map((slice) => slice.category)).toEqual(['Аренда', 'Коммуналка']);
    expect(slices[0]?.share).toBeCloseTo(25000 / 29000, 10);
  });

  it('merges the quiet tail into one «Другое» sector', () => {
    const slices = donutSlices(categoryTotals(rows, 'expense', 'RUB').categories, 1);

    expect(slices.map((slice) => slice.category)).toEqual(['Аренда', OTHER_SLICE]);
    expect(slices[1]?.total).toBe(4000);
    const shareSum = slices.reduce((sum, slice) => sum + slice.share, 0);
    expect(shareSum).toBeCloseTo(1, 10);
  });
});

describe('compareExpenseLabel', () => {
  it('names the direction of the spending motion', () => {
    expect(compareExpenseLabel(-7700, 'RUB')).toBe('На 7\u00A0700\u00A0₽ меньше');
    expect(compareExpenseLabel(3200, 'RUB')).toBe('На 3\u00A0200\u00A0₽ больше');
    expect(compareExpenseLabel(0, 'RUB')).toBe('На том же уровне');
  });
});

describe('formatSharePercent', () => {
  it('labels tiny non-zero shares as «<1%» instead of zero', () => {
    expect(formatSharePercent(4, 1000)).toBe('<1%');
    expect(formatSharePercent(1, 300)).toBe('<1%');
  });

  it('labels a dominant share as «>99%» while another category holds money', () => {
    expect(formatSharePercent(999, 1000)).toBe('>99%');
    expect(formatSharePercent(1999, 2000)).toBe('>99%');
  });

  it('keeps «100%» only when the category owns the whole total', () => {
    expect(formatSharePercent(1000, 1000)).toBe('100%');
  });

  it('prints ordinary shares and empty values plainly', () => {
    expect(formatSharePercent(250, 1000)).toBe('25%');
    expect(formatSharePercent(0, 1000)).toBe('0%');
    expect(formatSharePercent(500, 0)).toBe('0%');
  });
});
