import type { OccurrenceSummary } from './dateEngine';
import { formatMoney, formatMoneyRange, pluralRu } from './format';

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
  /** 0…1 share of paid occurrences for the thin progress rule. */
  paidProgress: number;
  /** Screen-reader sentence for the whole block. */
  spoken: string;
}

/**
 * Turns an `OccurrenceSummary` into display strings. A single place keeps the
 * compact bar and the wide column telling exactly the same story.
 */
export function describePeriodSummary(summary: OccurrenceSummary): PeriodSummaryText {
  const isEmpty = summary.totalCount === 0;
  const allPaid = summary.totalCount > 0 && summary.paidCount === summary.totalCount;

  const totalKnown = summary.paidTotal + summary.remainingTotal;
  const totalLabel =
    totalKnown > 0
      ? `${summary.hasApproximateAmounts ? '≈\u00A0' : ''}${formatMoney(totalKnown)}`
      : '—';
  const totalRangeLabel = summary.hasVariances
    ? formatMoneyRange(
        summary.paidTotal + summary.remainingMin,
        summary.paidTotal + summary.remainingMax,
      )
    : null;

  const extras = summary.unpricedTitles.join(', ');
  const hasRemainingSum = summary.remainingTotal > 0;
  /** "+" marks unpriced names only while priced money remains next to them. */
  const extrasTag = hasRemainingSum && extras !== '' ? `+ ${extras}` : null;
  const remainingLabel = isEmpty
    ? '—'
    : hasRemainingSum
      ? `${summary.hasApproximateAmounts ? '≈\u00A0' : ''}${formatMoney(summary.remainingTotal)}`
      : extras !== ''
        ? extras
        : formatMoney(0);

  const overduePricedCount = summary.overdueCount - summary.overdueUnpricedCount;
  const overduePlural = (count: number) =>
    `${count} ${pluralRu(count, ['платёж', 'платежа', 'платежей'])}`;
  const overdueLabel =
    summary.overdueCount > 0
      ? overduePricedCount > 0
        ? `Просрочено ${formatMoney(summary.overdueTotal)} · ${overduePlural(overduePricedCount)}${
            summary.overdueUnpricedCount > 0 ? ` + ${summary.overdueUnpricedCount} без суммы` : ''
          }`
        : `Просрочено ${overduePlural(summary.overdueCount)} без суммы`
      : null;

  const spoken = isEmpty
    ? 'В периоде нет платежей'
    : allPaid
      ? 'Все платежи закрыты, осталось 0 ₽'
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
    paidTotalLabel: formatMoney(summary.paidTotal),
    paidCountLabel: `${summary.paidCount} ${pluralRu(
      summary.paidCount,
      ['платёж', 'платежа', 'платежей'],
    )}`,
    overdueLabel,
    paidProgress: summary.totalCount > 0 ? summary.paidCount / summary.totalCount : 0,
    spoken,
  };
}
