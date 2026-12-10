import { ChevronRight } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import type { NextIncome, PeriodIncome } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import {
  MOTION_DURATION,
  MOTION_EASING_PROGRESS,
  radius,
  spacing,
  surfaceChrome,
  typography,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { OccurrenceSummary } from '@/utils/dateEngine';
import { formatDayMonth, formatIncomeTotals, formatMoney } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';
import {
  describePeriodSummary,
  unpricedAccessibilityLabel,
  unpricedCountLabel,
} from '@/utils/periodSummary';

import { GlassBackdrop } from './GlassSurface';
import { PeriodSummaryBar } from './PeriodSummaryBar';

interface PeriodStatsCardProps {
  startDate: string;
  endDate: string;
  /** Inclusive day count of the period. */
  days: number;
  /** A day filter is active, so the calendar button reads as pressed. */
  isDayFiltered: boolean;
  /** Opens `PeriodSheet` — the only place the window is edited. */
  onEditPeriod: () => void;
  /** Opens the month grid that filters the feed by day. */
  onOpenCalendar: () => void;
  /** Opens `CalculatorSheet` over the screen. */
  onOpenCalculator: () => void;
  summary: OccurrenceSummary;
  /** Money in over the active period, already summed by the store. */
  periodIncome: PeriodIncome;
  /** Nearest receipt still ahead, resolved by the store from today on. */
  nextIncome: NextIncome | null;
  lastIncome: NextIncome | null;
  /** Opens `IncomeFormSheet` from the empty receipt plate. */
  onAddIncome: () => void;
  onViewIncomes: () => void;
  /** Opens `UnpricedSheet`: every unpaid occurrence without an amount (#52). */
  onOpenUnpriced: () => void;
}

/**
 * Bento of the period block: three standalone plates instead of one framed
 * box. The first card owns the editable period header and the full-width
 * "Всего за период" row with its paid bar; two equal cards under it close the
 * block — money left and money in. Every sum keeps one line and scales down
 * instead of being cut on a 360 px screen.
 */
export function PeriodStatsCard({
  startDate,
  endDate,
  days,
  isDayFiltered,
  onEditPeriod,
  onOpenCalendar,
  onOpenCalculator,
  summary,
  periodIncome,
  nextIncome,
  lastIncome,
  onAddIncome,
  onViewIncomes,
  onOpenUnpriced,
}: PeriodStatsCardProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  const labels = describePeriodSummary(summary);
  const isMixed = summary.byCurrency.length > 1;

  // The bar reads the paid share of everything priced in the period.
  const pricedTotal = (summary.paidTotal ?? 0) + (summary.remainingTotal ?? 0);
  const paidPercent = isMixed ? labels.paidProgress * 100
    : pricedTotal > 0 ? ((summary.paidTotal ?? 0) / pricedTotal) * 100 : 0;
  const paidShare = Math.max(0, Math.min(100, Math.round(paidPercent)));

  // The fill travels by transform alone, so a changing share never re-lays out
  // the card. It starts at rest and only moves when the share itself changes.
  const [paidBar] = useState(() => new Animated.Value(paidShare / 100));

  useEffect(() => {
    const animation = Animated.timing(paidBar, {
      toValue: paidShare / 100,
      duration: MOTION_DURATION.progress,
      easing: MOTION_EASING_PROGRESS,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [paidBar, paidShare]);

  // Bottom anchor of "Осталось": one fact line, one figure line. Overdue money
  // only exists for priced charges: unpriced overdue rows live in the list.
  const overdueAmount = labels.overdueAmountLabel !== '' ? labels.overdueAmountLabel : null;
  /** Occurrences, not unique names: the sheet lists exactly these (#52). */
  const unpricedOccurrences = summary.unpriced.length;
  const hasUnpriced = unpricedOccurrences > 0;
  const remainingSpoken = [
    `Осталось ${labels.remainingLabel}`,
    overdueAmount !== null ? `Просрочено ${overdueAmount}` : null,
    hasUnpriced ? `Без суммы ${unpricedCountLabel(unpricedOccurrences)}` : null,
  ]
    .filter((part): part is string => part !== null)
    .join(', ');

  const incomeValue = formatIncomeTotals(periodIncome.totals);
  // One quiet anchor: the nearest receipt wins, the last one is a fallback.
  const incomeNeighbor = nextIncome ?? lastIncome;
  const incomeWhenLabel = nextIncome ? 'Ближайшее' : lastIncome ? 'Последнее' : null;
  // The date lives on its own line: a combined caption gets ellipsized in a
  // half-width plate, and a clipped date is worse than a missing one.
  const incomeDate = incomeNeighbor ? formatDayMonth(incomeNeighbor.dueDate) : null;
  // A lone receipt equal to the big total above is already on screen: repeating
  // the same sum under the date is noise, so only the date stays.
  const totalEntries = Object.entries(periodIncome.totals).filter(
    (entry): entry is [string, number] => typeof entry[1] === 'number',
  );
  const singleTotal = totalEntries.length === 1 ? (totalEntries[0] ?? null) : null;
  const isSingleReceipt =
    singleTotal !== null &&
    incomeNeighbor !== null &&
    incomeNeighbor.amount !== null &&
    incomeNeighbor.currency === singleTotal[0] &&
    incomeNeighbor.amount === singleTotal[1];
  const incomeAmount = incomeNeighbor
    ? incomeNeighbor.amount !== null
      ? `+${formatMoney(incomeNeighbor.amount, incomeNeighbor.currency)}`
      : 'Зачисление'
    : null;
  const showIncomeAmount = incomeAmount !== null && !isSingleReceipt;

  /** Second line of the left plate opens the dated unpriced list (#52). */
  const openUnpriced = () => {
    hapticSelection();
    onOpenUnpriced();
  };

  return (
    <View style={styles.stack}>
      {/* Card 1: the editable period and the money it sums up. */}
      <View style={styles.card}>
        <GlassBackdrop tone="card" radius={radius.card} corners="all" />
        <PeriodSummaryBar
          startDate={startDate}
          endDate={endDate}
          days={days}
          isDayFiltered={isDayFiltered}
          onEditPeriod={onEditPeriod}
          onOpenCalendar={onOpenCalendar}
          onOpenCalculator={onOpenCalculator}
        />

        <View style={styles.rule} />

        {/* Full-width total: the one figure that owns the card. */}
        <View
          style={styles.totalBlock}
          accessible
          accessibilityLabel={`Всего за период ${labels.totalLabel}, оплачено ${labels.paidTotalLabel}`}
        >
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel} numberOfLines={1}>
              Всего за период
            </Text>
            <Text
              style={styles.totalValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {labels.totalLabel}
            </Text>
          </View>
          <View
            style={styles.progressTrack}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Animated.View
              style={[styles.progressFill, { transform: [{ scaleX: paidBar }] }]}
            />
          </View>
          <Text
            style={[styles.paidNote, isMono && styles.paidNoteMono]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
          >
            Оплачено {labels.paidTotalLabel}
          </Text>
        </View>
      </View>

      {/* Two standalone plates under it: charge facts left, money in right. */}
      <View style={styles.miniRow}>
        <View
          style={styles.miniCard}
          /* The opener below is its own button: a merged plate would swallow it. */
          accessible={!hasUnpriced}
          accessibilityLabel={hasUnpriced ? undefined : remainingSpoken}
        >
          <GlassBackdrop tone="card" radius={radius.card} corners="all" />
          <View
            style={styles.miniHead}
            accessible={hasUnpriced}
            accessibilityLabel={hasUnpriced ? `Осталось ${labels.remainingLabel}` : undefined}
          >
            <Text style={styles.miniLabel} numberOfLines={1}>
              Осталось
            </Text>
            <Text
              style={styles.miniValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {labels.remainingLabel}
            </Text>
          </View>
          {/* Two lines, never four: an overdue sum and the unpriced tail share
              one clickable figure line, so both plates keep the same floor. */}
          <View style={styles.miniBottom}>
            {overdueAmount !== null ? (
              <>
                <Text style={styles.bottomKicker} numberOfLines={1}>
                  Просрочено
                </Text>
                {hasUnpriced ? (
                  <Pressable
                    onPress={openUnpriced}
                    accessibilityRole="button"
                    accessibilityLabel={`Просрочено ${overdueAmount}. ${unpricedAccessibilityLabel(unpricedOccurrences)}`}
                    accessibilityHint="Открыть полный список с датами"
                    hitSlop={spacing.xs}
                    style={({ pressed }) => [styles.anchorButton, pressed && styles.pressed]}
                  >
                    <Text
                      style={styles.anchorValue}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      <Text style={styles.overdueValue}>{overdueAmount}</Text>
                      <Text style={styles.unpricedTail}>{`  + ${unpricedOccurrences} без суммы`}</Text>
                    </Text>
                    <ChevronRight
                      size={12}
                      color={theme.colors.textSecondary}
                      strokeWidth={2.6}
                    />
                  </Pressable>
                ) : (
                  <Text
                    style={[styles.bottomValue, styles.overdueValue]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {overdueAmount}
                  </Text>
                )}
              </>
            ) : hasUnpriced ? (
              <>
                <Text style={styles.bottomKicker} numberOfLines={1}>
                  Без суммы
                </Text>
                <Pressable
                  onPress={openUnpriced}
                  accessibilityRole="button"
                  accessibilityLabel={unpricedAccessibilityLabel(unpricedOccurrences)}
                  accessibilityHint="Открыть полный список с датами"
                  hitSlop={spacing.xs}
                  style={({ pressed }) => [styles.anchorButton, pressed && styles.pressed]}
                >
                  <Text
                    style={styles.anchorValue}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {unpricedCountLabel(unpricedOccurrences)}
                  </Text>
                  <ChevronRight
                    size={12}
                    color={theme.colors.textSecondary}
                    strokeWidth={2.6}
                  />
                </Pressable>
              </>
            ) : (
              <Text style={styles.miniCaption} numberOfLines={1}>
                к оплате
              </Text>
            )}
          </View>
        </View>

        <Pressable
          onPress={onViewIncomes}
          accessibilityRole="button"
          accessibilityLabel="Поступления"
          accessibilityHint="Открыть список поступлений"
          style={({ pressed }) => [styles.miniCard, pressed && styles.pressed]}
        >
          <GlassBackdrop tone="card" radius={radius.card} corners="all" />
          <View style={styles.miniHead}>
            <View style={styles.incomeHeader}>
              <Text style={styles.incomeHeaderText} numberOfLines={1}>
                Поступления
              </Text>
              <ChevronRight size={typography.label.fontSize} color={theme.colors.textSecondary} />
            </View>
            <Text
              style={styles.miniValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {incomeValue}
            </Text>
          </View>
          <View style={styles.miniBottom}>
            {incomeNeighbor ? (
              <View style={styles.bottomStack}>
                {/* Label and date share a wrapping row: the date moves to its
                    own line on a narrow plate instead of being ellipsized. */}
                <View style={styles.bottomLine}>
                  <Text
                    style={[styles.bottomKicker, nextIncome ? styles.kickerNext : styles.kickerLast]}
                    numberOfLines={1}
                  >
                    {incomeWhenLabel}
                  </Text>
                  <Text style={styles.bottomDate} numberOfLines={1}>
                    {incomeDate}
                  </Text>
                </View>
                {showIncomeAmount ? (
                  <Text
                    style={styles.bottomValue}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {incomeAmount}
                  </Text>
                ) : null}
              </View>
            ) : (
              <Pressable
                onPress={onAddIncome}
                accessibilityRole="button"
                accessibilityLabel="Добавить поступление"
                hitSlop={spacing.xs}
                style={({ pressed }) => [styles.addIncome, pressed && styles.pressed]}
              >
                <Text
                  style={[styles.addIncomeText, isMono && styles.addIncomeTextMono]}
                  numberOfLines={1}
                >
                  + Добавить
                </Text>
              </Pressable>
            )}
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) => {
  /** One fill, hairline and glass optics shared by all three plates. */
  const plateChrome = {
    backgroundColor: theme.colors.surface,
    ...surfaceChrome(theme),
    /** Bento content plates: the 24 px card radius of the app. */
    borderRadius: radius.card,
  };

  return StyleSheet.create({
    /** Card 1, then the two plates of the lower row as its siblings. */
    stack: {
      gap: 10,
      /** The 12 px feed gap plus 4 here keeps 16 px before the section header. */
      marginBottom: spacing.xxs,
    },
    /** Card 1: the editable period and the total it sums up. */
    card: {
      padding: 18,
      ...plateChrome,
    },
    /** Hairline between the period header and the money block. */
    rule: {
      height: 1,
      marginTop: 14,
      marginBottom: 12,
      backgroundColor: theme.colors.border,
    },
    totalBlock: {
      gap: 6,
    },
    totalRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: spacing.xs,
    },
    /** The label gives way first: the sum never wraps or gets cut. */
    totalLabel: {
      flexShrink: 1,
      fontSize: typography.label.fontSize,
      lineHeight: typography.label.lineHeight,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    totalValue: {
      /* Sum first: the label gives way, kopecks never become an ellipsis. */
      flexShrink: 0,
      textAlign: 'right',
      fontSize: 20,
      fontWeight: '700',
      letterSpacing: -0.6,
      color: theme.colors.textPrimary,
    },
    progressTrack: {
      height: 4,
      borderRadius: radius.pill,
      overflow: 'hidden',
      backgroundColor: theme.colors.monoRingTrack,
    },
    progressFill: {
      /** Full width at rest: the paid share only scales it from the left edge. */
      width: '100%',
      height: '100%',
      borderRadius: radius.pill,
      backgroundColor: theme.colors.monoRingArc,
      transformOrigin: 'left center',
    },
    paidNote: {
      fontSize: 11,
      fontWeight: '500',
      color: theme.colors.emerald,
    },
    paidNoteMono: {
      color: theme.colors.textSecondary,
      letterSpacing: 0.2,
    },
    /** Two standalone plates under the card, one bottom anchor in each. */
    miniRow: {
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: 10,
    },
    miniCard: {
      flex: 1,
      minWidth: 0,
      justifyContent: 'space-between',
      gap: spacing.xs,
      padding: 14,
      ...plateChrome,
    },
    miniHead: {
      gap: 4,
    },
    miniLabel: {
      fontSize: typography.label.fontSize,
      lineHeight: typography.label.lineHeight,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    miniValue: {
      flexShrink: 0,
      fontSize: 20,
      fontWeight: '700',
      letterSpacing: -0.5,
      color: theme.colors.textPrimary,
    },
    /** Both plates pin their anchor to the same bottom line. */
    miniBottom: {
      justifyContent: 'flex-end',
      gap: 2,
    },
    miniCaption: {
      fontSize: 11,
      fontWeight: '500',
      color: theme.colors.textMuted,
    },
    /** Two-line anchor: the fact on top, its figures right under it. */
    bottomStack: {
      gap: 2,
    },
    bottomKicker: {
      fontSize: 11,
      fontWeight: '500',
      color: theme.colors.textMuted,
    },
    /** Date of the nearest or last receipt: never truncated with an ellipsis. */
    bottomLine: {
      flexDirection: 'row',
      alignItems: 'baseline',
      flexWrap: 'wrap',
      columnGap: 4,
    },
    bottomDate: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    bottomValue: {
      fontSize: 12,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    overdueValue: {
      color: theme.colors.overdueText,
    },
    /** Clickable figure line: value, unpriced tail and one chevron. */
    anchorButton: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      maxWidth: '100%',
      gap: 1,
      /** Content-sized, so its ink sits on the same floor as the right plate;
       *  the finger target comes from the hit slop instead of extra height. */
      paddingRight: 4,
      borderRadius: radius.xs,
    },
    anchorValue: {
      flexShrink: 1,
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    /** «+ 5 без суммы»: calm ink next to the overdue sum. */
    unpricedTail: {
      color: theme.colors.textSecondary,
    },
    incomeHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xxs,
    },
    incomeHeaderText: {
      flexShrink: 1,
      fontSize: typography.label.fontSize,
      lineHeight: typography.label.lineHeight,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    /** Receipt neighbour: nearest first, the last one as a fallback. */
    kickerNext: {
      color: theme.colors.textSecondary,
    },
    kickerLast: {
      color: theme.colors.textMuted,
    },
    addIncome: {
      justifyContent: 'flex-end',
    },
    addIncomeText: {
      fontSize: 11,
      fontWeight: '700',
      color: theme.colors.emerald,
    },
    addIncomeTextMono: {
      color: theme.colors.monoRingArc,
    },
    pressed: {
      opacity: 0.65,
    },
  });
};
