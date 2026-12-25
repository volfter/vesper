import type { OccurrenceSummary } from './dateEngine';
import { formatMoney, formatMoneyRange, pluralRu, roundMoney } from './format';

/**
 * Заголовок раскрытого списка, общий для карточки и экрана статистики (#36).
 */
export const UNPRICED_TITLE = 'Платежи без суммы';

/** Тихая заглушка вместо суммы для вхождения без цены, никогда не «0 ₽». */
export const UNPRICED_AMOUNT = 'без суммы';

/** Пустое состояние раскрытого списка. */
export const UNPRICED_EMPTY = 'В периоде нет платежей без суммы';

/** «7 платежей» — счётчик у якоря карточки и в заголовке шита (#52). */
export function unpricedCountLabel(count: number): string {
  return `${count} ${pluralRu(count, ['платёж', 'платежа', 'платежей'])}`;
}

/** Фраза для скринридера у триггера карточки. */
export function unpricedAccessibilityLabel(count: number): string {
  return `Показать ${unpricedCountLabel(count)} без суммы`;
}

/** Подписи сводки периода, общие для свёрнутой полосы и широкой карточки статистики. */
export interface PeriodSummaryText {
  isEmpty: boolean;
  allPaid: boolean;
  /** Деньги за весь период, «—», пока нет ни одной траты с ценой. */
  totalLabel: string;
  /** ± границы итога периода, только когда отклонение делает его размытым. */
  totalRangeLabel: string | null;
  /** Деньги, которые осталось заплатить; названия без цены, когда остались только они. */
  remainingLabel: string;
  /** «3 платежа» — сколько трат ещё открыто. */
  remainingCountLabel: string;
  /** «+ Коммуналка», пока рядом с названиями без цены остаются деньги с ценой. */
  extrasTag: string | null;
  /** Названия без цены без плюса, пусто, когда их нет. */
  extras: string;
  paidTotalLabel: string;
  paidCountLabel: string;
  /** «Просрочено 1 200 ₽ · 2 платежа» или `null`, когда ничего не просрочено. */
  overdueLabel: string | null;
  overdueAmountLabel: string;
  /** Доля оплаченных вхождений 0…1 для тонкой полосы прогресса. */
  paidProgress: number;
  /** Фраза для скринридера по всему блоку. */
  spoken: string;
}

/**
 * Превращает `OccurrenceSummary` в строки для показа. Одно место держит
 * компактную полосу и широкую колонку рассказывающими ровно одну историю.
 */
export function describePeriodSummary(summary: OccurrenceSummary, separator = ' · '): PeriodSummaryText {
  const isEmpty = summary.totalCount === 0;
  const allPaid = summary.totalCount > 0 && summary.paidCount === summary.totalCount;

  const groups = summary.byCurrency.map((group) => ({
    ...group,
    // Суммирование идёт и здесь: держим каждую границу в копейках (#51).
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
  /** «+» помечает названия без цены только пока рядом остаются деньги с ценой. */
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
