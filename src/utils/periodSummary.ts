import type { OccurrenceSummary } from './dateEngine';
import { formatMoney, formatMoneyRange, pluralRu, roundMoney } from './format';

/**
 * Heading of the unfolded list, shared by the card and the stats screen (#36).
 */
export const UNPRICED_TITLE = 'Платежи без суммы';

/** Quiet stand-in for the amount of an unpriced occurrence, never «0 ₽». */
export const UNPRICED_AMOUNT = 'без суммы';

/** Empty state of the unfolded list. */
export const UNPRICED_EMPTY = 'В периоде нет платежей без суммы';

/** "7 платежей" — counter of the card anchor and the sheet heading (#52). */
export function unpricedCountLabel(count: number): string {
  return `${count} ${pluralRu(count, ['платёж', 'платежа', 'платежей'])}`;
}

/** Screen-reader sentence of the card trigger. */
export function unpricedAccessibilityLabel(count: number): string {
  return `Показать ${unpricedCountLabel(count)} без суммы`;
}

/** Labels of a period summary, shared by the collapsed bar and the wide stats card. */
export interface PeriodSummaryText {
  isEmpty: boolean;
  allPaid: boolean;
  /** Money of the whole period, "—" while not a single priced charge exists. */
  totalLabel: string;
  /** ± bounds of the period total, only when a variance makes it fuzzy. */
  totalRangeLabel: string | null;
  /** Money left to pay; unpriced names when only they remain. */
  remainingLabel: string;
  /** "3 платежа" — how many charges are still open. */
  remainingCountLabel: string;
  /** "+ Коммуналка" while priced money remains next to unpriced names. */
  extrasTag: string | null;
  /** Unpriced names without the plus sign, empty when there are none. */
  extras: string;
  paidTotalLabel: string;
  paidCountLabel: string;
  /** "Просрочено 1 200 ₽ · 2 платежа" or `null` when nothing is overdue. */
  overdueLabel: string | null;
  overdueAmountLabel: string;
  /** 0…1 share of paid occurrences for the thin progress rule. */
  paidProgress: number;
  /** Screen-reader sentence for the whole block. */
  spoken: string;
}

/**
 * Turns an `OccurrenceSummary` into display strings. A single place keeps the
 * compact bar and the wide column telling exactly the same story.
 */
export function describePeriodSummary(summary: OccurrenceSummary, separator = ' · '): PeriodSummaryText {
  const isEmpty = summary.totalCount === 0;
  const allPaid = summary.totalCount > 0 && summary.paidCount === summary.totalCount;

  const groups = summary.byCurrency.map((group) => ({
    ...group,
    // Summation happens here too: keep every boundary at kopecks (#51).
    paidTotal: roundMoney(group.paidTotal),
    remainingTotal: roundMoney(group.remainingTotal),
    remainingMin: roundMoney(group.remainingMin),
    remainingMax: roundMoney(group.remainingMax),
    overdueTotal: roundMoney(group.overdueTotal),
  }));
  const totalLabel = groups
    .filter((group) => roundMoney(group.paidTotal + group.remainingTotal) > 0)
    .map((group) => `${group.hasApproximateAmounts ? '≈\u00A0' : ''}${formatMoney(
      roundMoney(group.paidTotal + group.remainingTotal), group.currency,
    )}`).join(separator) || '—';
  const totalRangeLabel = summary.hasVariances
    ? groups.map((group) => formatMoneyRange(
        roundMoney(group.paidTotal + group.remainingMin),
        roundMoney(group.paidTotal + group.remainingMax),
        group.currency,
      )).join(separator)
    : null;
  const zeroLabel = groups.map((group) => formatMoney(0, group.currency)).join(separator) || formatMoney(0);
  const paidTotalLabel = groups.map((group) => formatMoney(group.paidTotal, group.currency))
    .join(separator) || formatMoney(0);
  const overdueAmountLabel = groups.filter((group) => group.overdueCount > group.overdueUnpricedCount)
    .map((group) => formatMoney(group.overdueTotal, group.currency)).join(separator);

  const extras = summary.unpricedTitles.join(', ');
  const hasRemainingSum = groups.some((group) => group.remainingTotal > 0);
  /** "+" marks unpriced names only while priced money remains next to them. */
  const extrasTag = hasRemainingSum && extras !== '' ? `+ ${extras}` : null;
  const remainingLabel = isEmpty
    ? '—'
    : hasRemainingSum
      ? groups.filter((group) => group.remainingTotal > 0)
        .map((group) => `${group.hasApproximateAmounts ? '≈\u00A0' : ''}${formatMoney(roundMoney(group.remainingTotal), group.currency)}`)
        .join(separator)
      : extras !== ''
        ? extras
        : zeroLabel;

  const overduePricedCount = summary.overdueCount - summary.overdueUnpricedCount;
  const overduePlural = (count: number) =>
    `${count} ${pluralRu(count, ['платёж', 'платежа', 'платежей'])}`;
  const overdueLabel =
    summary.overdueCount > 0
      ? overduePricedCount > 0
        ? `Просрочено ${overdueAmountLabel} · ${overduePlural(overduePricedCount)}${
            summary.overdueUnpricedCount > 0 ? ` + ${summary.overdueUnpricedCount} без суммы` : ''
          }`
        : `Просрочено ${overduePlural(summary.overdueCount)} без суммы`
      : null;

  const spoken = isEmpty
    ? 'В периоде нет платежей'
    : allPaid
      ? `Все платежи закрыты, осталось ${zeroLabel}`
      : `Осталось ${remainingLabel}${extrasTag ? ` и ${extras}` : ''}`;

  return {
    isEmpty,
    allPaid,
    totalLabel,
    totalRangeLabel,
    remainingLabel,
    remainingCountLabel: `${summary.remainingCount} ${pluralRu(
      summary.remainingCount,
      ['платёж', 'платежа', 'платежей'],
    )}`,
    extrasTag,
    extras,
    paidTotalLabel,
    paidCountLabel: `${summary.paidCount} ${pluralRu(
      summary.paidCount,
      ['платёж', 'платежа', 'платежей'],
    )}`,
    overdueLabel,
    overdueAmountLabel,
    paidProgress: summary.totalCount > 0 ? summary.paidCount / summary.totalCount : 0,
    spoken,
  };
}
