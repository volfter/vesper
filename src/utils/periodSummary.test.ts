import { describe, expect, it } from '@jest/globals';

import type { Payment } from '@/types';
import type { CurrencyOccurrenceSummary, OccurrenceSummary, ScheduledPayment } from '@/utils/dateEngine';
import { summarizeOccurrences } from '@/utils/dateEngine';
import { CURRENCY_PRESETS, formatAmountLabel, formatCurrencyTotals, formatIncomeTotals, formatMoney, formatMoneyRange, formatPaymentAmount, normalizeCurrency } from '@/utils/format';
import { describePeriodSummary, unpricedAccessibilityLabel, unpricedCountLabel } from '@/utils/periodSummary';

function makeSummary(overrides: Partial<CurrencyOccurrenceSummary> = {}): OccurrenceSummary {
  const group: CurrencyOccurrenceSummary = {
    currency: 'RUB',
    totalCount: 1,
    paidCount: 0,
    remainingCount: 1,
    remainingTotal: 0,
    remainingMin: 0,
    remainingMax: 0,
    paidTotal: 0,
    hasApproximateAmounts: false,
    hasVariances: false,
    unpricedTitles: [],
    unpriced: [],
    overdueCount: 0,
    overdueTotal: 0,
    overdueUnpricedCount: 0,
    ...overrides,
  };
  return { ...group, byCurrency: [group] };
}

function makePayment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: 'pay',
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
    startDate: '2026-12-01',
    endDate: null,
    isActive: true,
    remindOnDate: false,
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeRow(
  overrides: Partial<Payment> & { dueDate: string; actualAmount?: number | null; isPaid?: boolean },
): ScheduledPayment {
  const { dueDate, actualAmount = null, isPaid = false, ...payment } = overrides;
  const scheduled = makePayment({ ...payment, startDate: dueDate });
  return {
    payment: scheduled,
    occurrence: {
      id: `${scheduled.id}@${dueDate}`,
      paymentId: scheduled.id,
      dueDate,
      actualAmount,
      isPaid,
      paidAt: isPaid ? '2026-12-01T10:00:00.000Z' : null,
    },
  };
}

describe('currency-aware formatting', () => {
  it.each(CURRENCY_PRESETS)('formats $value amounts, estimates, ranges and income', ({ value, symbol }) => {
    expect(formatMoney(1234, value)).toBe(`1\u00A0234\u00A0${symbol}`);
    expect(formatMoneyRange(100, 200, value)).toBe(`100\u00A0${symbol} — 200\u00A0${symbol}`);
    expect(formatAmountLabel(100, { currency: value, isApproximate: true, variance: 10 }))
      .toBe(`≈\u00A0100\u00A0${symbol}\u00A0±\u00A010`);
    expect(formatPaymentAmount(makePayment({ kind: 'income', amount: 100, currency: value })))
      .toBe(`+100\u00A0${symbol}`);
    expect(formatAmountLabel(null, { currency: value })).toBe('без суммы');
  });

  it('defaults legacy and unsupported currency values to RUB', () => {
    for (const value of [undefined, null, '', 'BTC', 123]) {
      expect(normalizeCurrency(value)).toBe('RUB');
    }
    expect(formatMoney(100)).toBe('100\u00A0₽');
  });

  it('keeps monthly totals in preset order without converting or summing units', () => {
    expect(formatCurrencyTotals({ KZT: 4000, EUR: 300, USD: 20, RUB: 1000 })).toBe(
      '1\u00A0000\u00A0₽ · 20\u00A0$ · 300\u00A0€ · 4\u00A0000\u00A0₸',
    );
  });

  it('marks period receipts with a plus and falls back to zero', () => {
    expect(formatIncomeTotals({ RUB: 488 })).toBe('+488\u00A0₽');
    expect(formatIncomeTotals({ RUB: 100, USD: 20 })).toBe('+100\u00A0₽ · +20\u00A0$');
    expect(formatIncomeTotals({})).toBe('0\u00A0₽');
  });
});

describe('mixed-currency period summaries', () => {
  it('groups amounts, overrides, variances and overdue totals without adding unlike units', () => {
    const rows = [
      makeRow({ id: 'rub', dueDate: '2026-12-01', amount: 1000, currency: 'RUB', variance: 100, isApproximate: true }),
      makeRow({ id: 'usd', dueDate: '2026-12-02', amount: 100, currency: 'USD', actualAmount: 120, variance: 10, isApproximate: true }),
      makeRow({ id: 'usd-paid', dueDate: '2026-12-03', amount: 50, currency: 'USD', actualAmount: 60, isPaid: true }),
      makeRow({ id: 'eur', dueDate: '2026-12-20', amount: 200, currency: 'EUR' }),
      makeRow({ id: 'kzt', dueDate: '2026-12-20', amount: 3000, currency: 'KZT' }),
      makeRow({ id: 'income', dueDate: '2026-12-01', amount: 10000, currency: 'USD', kind: 'income' }),
      makeRow({ id: 'paused', dueDate: '2026-12-01', amount: 20000, currency: 'USD', isActive: false }),
    ];
    const summary = summarizeOccurrences(rows, '2026-12-08');
    expect(summary).toMatchObject({
      totalCount: 5, paidCount: 1, remainingCount: 4, overdueCount: 2,
      remainingTotal: null, remainingMin: null, remainingMax: null, paidTotal: null, overdueTotal: null,
    });
    expect(summary.byCurrency).toMatchObject([
      { currency: 'RUB', remainingTotal: 1000, remainingMin: 900, remainingMax: 1100, overdueTotal: 1000 },
      { currency: 'USD', remainingTotal: 120, remainingMin: 120, remainingMax: 120, paidTotal: 60, overdueTotal: 120, hasApproximateAmounts: false },
      { currency: 'EUR', remainingTotal: 200 },
      { currency: 'KZT', remainingTotal: 3000 },
    ]);
    const labels = describePeriodSummary(summary, '\n');
    expect(labels.remainingLabel).toBe('≈\u00A01\u00A0000\u00A0₽\n120\u00A0$\n200\u00A0€\n3\u00A0000\u00A0₸');
    expect(labels.totalLabel).toContain('180\u00A0$');
    expect(labels.totalRangeLabel).toContain('900\u00A0₽ — 1\u00A0100\u00A0₽');
    expect(labels.totalRangeLabel).toContain('180\u00A0$ — 180\u00A0$');
    expect(labels.overdueAmountLabel).toBe('1\u00A0000\u00A0₽\n120\u00A0$');
    expect(labels.paidProgress).toBe(0.2);
  });

  it('retains non-RUB units for zero overrides and fully paid periods', () => {
    const summary = summarizeOccurrences([
      makeRow({ dueDate: '2026-12-01', amount: 100, currency: 'EUR', actualAmount: 0, isPaid: true }),
    ], '2026-12-08');
    expect(summary.paidTotal).toBe(0);
    expect(describePeriodSummary(summary)).toMatchObject({
      allPaid: true, remainingLabel: '0\u00A0€', paidTotalLabel: '0\u00A0€',
      spoken: 'Все платежи закрыты, осталось 0\u00A0€',
    });
  });

  it('keeps unpriced names without inventing a converted total', () => {
    const summary = summarizeOccurrences([
      makeRow({ dueDate: '2026-12-01', title: 'Unknown USD', currency: 'USD' }),
      makeRow({ dueDate: '2026-12-02', title: 'Unknown EUR', currency: 'EUR' }),
    ], '2026-12-08');
    expect(summary.remainingTotal).toBeNull();
    expect(describePeriodSummary(summary)).toMatchObject({
      totalLabel: '—', remainingLabel: 'Unknown USD, Unknown EUR',
      overdueLabel: 'Просрочено 2 платежа без суммы',
    });
  });

  it('keeps kopeck sums free of floating-point tails (#51)', () => {
    const summary = summarizeOccurrences([
      makeRow({ id: 'ten', dueDate: '2026-12-01', amount: 0.1 }),
      makeRow({ id: 'twenty', dueDate: '2026-12-02', amount: 0.2 }),
      makeRow({ id: 'paid', dueDate: '2026-12-03', amount: 0.1, isPaid: true }),
      makeRow({ id: 'paid2', dueDate: '2026-12-04', amount: 0.2, isPaid: true }),
    ], '2026-12-08');
    expect(summary.byCurrency[0]).toMatchObject({ remainingTotal: 0.3, paidTotal: 0.3 });
    const labels = describePeriodSummary(summary);
    expect(labels.remainingLabel).toBe('0,30\u00A0₽');
    expect(labels.paidTotalLabel).toBe('0,30\u00A0₽');
    expect(labels.totalLabel).toBe('0,60\u00A0₽');
    expect(labels.spoken).toBe('Осталось 0,30\u00A0₽');
  });
});

describe('unpriced list labels (#52)', () => {
  it('pluralises the sheet counter', () => {
    expect(unpricedCountLabel(0)).toBe('0 платежей');
    expect(unpricedCountLabel(1)).toBe('1 платёж');
    expect(unpricedCountLabel(3)).toBe('3 платежа');
    expect(unpricedCountLabel(5)).toBe('5 платежей');
    expect(unpricedCountLabel(21)).toBe('21 платёж');
  });

  it('keeps the spoken sentence on the same count as the anchor', () => {
    expect(unpricedAccessibilityLabel(4)).toBe('Показать 4 платежа без суммы');
    expect(unpricedAccessibilityLabel(1)).toBe('Показать 1 платёж без суммы');
  });
});

describe('describePeriodSummary overdue label', () => {
  it('keeps money when priced and unpriced charges are mixed', () => {
    const text = describePeriodSummary(
      makeSummary({ overdueCount: 2, overdueTotal: 1200, overdueUnpricedCount: 1 }),
    );
    expect(text.overdueLabel).toBe(
      `Просрочено ${formatMoney(1200)} · 1 платёж + 1 без суммы`,
    );
  });

  it('omits the money when only unpriced charges are overdue', () => {
    const text = describePeriodSummary(
      makeSummary({ overdueCount: 1, overdueUnpricedCount: 1 }),
    );
    expect(text.overdueLabel).toBe('Просрочено 1 платёж без суммы');
    expect(text.overdueLabel).not.toContain('₽');
  });

  it('keeps the old shape when every overdue charge is priced', () => {
    const text = describePeriodSummary(makeSummary({ overdueCount: 2, overdueTotal: 3000 }));
    expect(text.overdueLabel).toBe(`Просрочено ${formatMoney(3000)} · 2 платежа`);
  });

  it('stays quiet when nothing is overdue', () => {
    expect(describePeriodSummary(makeSummary()).overdueLabel).toBeNull();
  });

  it('counts unpriced overdue occurrences separately', () => {
    const rows = [
      makeRow({ id: 'rent', dueDate: '2026-12-01', amount: 100 }),
      makeRow({ id: 'utilities', dueDate: '2026-12-02' }),
      makeRow({ id: 'future', dueDate: '2026-12-20', amount: 500 }),
    ];
    const summary = summarizeOccurrences(rows, '2026-12-08');
    expect(summary.overdueCount).toBe(2);
    expect(summary.overdueUnpricedCount).toBe(1);
    expect(describePeriodSummary(summary).overdueLabel).toBe(
      `Просрочено ${formatMoney(100)} · 1 платёж + 1 без суммы`,
    );
  });
});
