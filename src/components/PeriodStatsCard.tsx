import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import type { NextIncome } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { OccurrenceSummary } from '@/utils/dateEngine';
import { formatDayMonth, formatMoney } from '@/utils/format';
import { describePeriodSummary } from '@/utils/periodSummary';

interface PeriodStatsCardProps {
  summary: OccurrenceSummary;
  /** Nearest receipt still ahead, resolved by the store from today on. */
  nextIncome: NextIncome | null;
  /** Opens `IncomeFormSheet` from the empty receipt column. */
  onAddIncome: () => void;
}

/**
 * Three equal financial columns split by vertical hairlines: money out reads
 * white, the paid share emerald, and the nearest receipt sits in its own
 * column — charges and receipts never mix. Every column keeps its name and
 * sum at the top and one compact anchor row at the bottom, so the three
 * baselines line up.
 */
export function PeriodStatsCard({ summary, nextIncome, onAddIncome }: PeriodStatsCardProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  /** The horizon themes carry the bar in their accent, like the mono themes. */
  const isHorizon = theme.variant === 'horizon';
  const { width } = useWindowDimensions();
  const isNarrow = width < 390;
  const labels = describePeriodSummary(summary);

  // The bar reads the paid share of everything priced in the period.
  const pricedTotal = summary.paidTotal + summary.remainingTotal;
  const paidPercent = pricedTotal > 0 ? (summary.paidTotal / pricedTotal) * 100 : 0;
  const paidShare = Math.max(0, Math.min(100, Math.round(paidPercent)));
  const paidShareWidth = `${paidShare}%` as `${number}%`;

  // Bottom anchors of the "Осталось" column: one micro-badge per fact.
  const overdueBadgeLabel =
    summary.overdueCount > 0
      ? summary.overdueTotal > 0
        ? `Просрочено · ${formatMoney(summary.overdueTotal)}`
        : `Просрочено · ${summary.overdueCount} шт.`
      : null;
  const unpricedCount = summary.unpricedTitles.length;
  const unpricedBadgeLabel =
    unpricedCount === 0
      ? null
      : unpricedCount === 1
        ? summary.unpricedTitles[0]
        : `+ ${unpricedCount} без суммы`;
  const remainingSpoken = [
    `Осталось ${labels.remainingLabel}`,
    overdueBadgeLabel,
    unpricedBadgeLabel,
  ]
    .filter((part): part is string => part !== null)
    .join(', ');

  const incomeValue = nextIncome
    ? nextIncome.amount !== null
      ? `+${formatMoney(nextIncome.amount)}`
      : 'Зачисление'
    : 'Не задано';

  const incomeSpoken = nextIncome
    ? `Ближайшее поступление ${formatDayMonth(nextIncome.dueDate)}${
        nextIncome.amount !== null ? `, плюс ${formatMoney(nextIncome.amount)}` : ''
      }`
    : 'Поступлений впереди нет';

  return (
    <>
      <View style={styles.grid}>
        <View style={styles.column} accessible accessibilityLabel={remainingSpoken}>
          <View style={styles.colTop}>
            <Text style={[styles.colLabel, isNarrow && styles.colLabelNarrow]}>
              Осталось
            </Text>
            <Text
              style={[styles.colValue, isNarrow && styles.colValueNarrow]}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
            >
              {labels.remainingLabel}
            </Text>
          </View>
          {/* Quiet anchors instead of chips: overdue first, then the
              unpriced names, all sitting on the bottom line of the grid. */}
          <View style={[styles.colBottom, styles.badgeStack]}>
            {overdueBadgeLabel ? (
              <Text style={styles.overdueNote} numberOfLines={1}>
                {overdueBadgeLabel}
              </Text>
            ) : null}
            {unpricedBadgeLabel ? (
              <Text style={styles.unpricedNote} numberOfLines={1}>
                {unpricedBadgeLabel}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={[styles.columnDivider, isHorizon && styles.columnDividerHorizon]} />

        <View
          style={styles.column}
          accessible
          accessibilityLabel={`Всего ${labels.totalLabel}, оплачено ${labels.paidTotalLabel}`}
        >
          <View style={styles.colTop}>
            <Text style={[styles.colLabel, isNarrow && styles.colLabelNarrow]}>
              Всего
            </Text>
            <Text
              style={[styles.colValue, styles.colValueTotal, isNarrow && styles.colValueNarrow]}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
            >
              {labels.totalLabel}
            </Text>
          </View>
          {/* Progress and its caption form one bottom anchor. */}
          <View style={styles.colBottom}>
            {isMono || isHorizon ? (
              <View
                style={[styles.progressTrack, isHorizon ? styles.progressTrackHorizon : null]}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <View
                  style={[
                    styles.progressFill,
                    isHorizon ? styles.progressFillHorizon : null,
                    { width: paidShareWidth },
                  ]}
                />
              </View>
            ) : null}
            <Text
              style={[styles.colNote, isMono ? styles.colNotePaidMono : styles.colNotePaid]}
              numberOfLines={1}
              adjustsFontSizeToFit={isMono}
              minimumFontScale={0.7}
            >
              оплачено {labels.paidTotalLabel}
            </Text>
          </View>
        </View>

        <View style={[styles.columnDivider, isHorizon && styles.columnDividerHorizon]} />

        <View
          style={styles.column}
          accessible={nextIncome !== null}
          accessibilityLabel={nextIncome !== null ? incomeSpoken : undefined}
        >
          <View style={styles.colTop}>
            <Text style={[styles.colLabel, isNarrow && styles.colLabelNarrow]}>
              Поступление
            </Text>
            <Text
              style={[
                styles.colValue,
                isNarrow && styles.colValueNarrow,
                nextIncome ? styles.colValueIncome : styles.colValueEmpty,
                nextIncome && isMono ? styles.colValueIncomeMono : null,
              ]}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
            >
              {incomeValue}
            </Text>
          </View>
          <View style={styles.colBottom}>
            {nextIncome ? (
              <Text style={[styles.colNote, styles.colNoteDate]}>
                {formatDayMonth(nextIncome.dueDate)}
              </Text>
            ) : (
              <Pressable
                onPress={onAddIncome}
                accessibilityRole="button"
                accessibilityLabel="Добавить поступление"
                hitSlop={8}
                style={({ pressed }) => [styles.addIncome, pressed && styles.pressed]}
              >
                <Text
                  style={[styles.addIncomeText, isMono ? styles.addIncomeTextMono : null]}
                >
                  + Добавить
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      </View>
    </>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    grid: {
      flexDirection: 'row',
      alignItems: 'stretch',
    },
    /** Equal columns: the head sits at the top, the anchor row at the bottom. */
    column: {
      flex: 1,
      flexShrink: 1,
      minWidth: 0,
      justifyContent: 'space-between',
      gap: 6,
    },
    colTop: {
      gap: 6,
    },
    colBottom: {
      gap: 6,
    },
    /** The two micro-badges of "Осталось" sit tighter than the note anchors. */
    badgeStack: {
      gap: 5,
    },
    columnDivider: {
      width: 1,
      marginHorizontal: 10,
      backgroundColor: theme.colors.glassBorder,
    },
    /** Horizon: hairline dividers painted in the sky tone, not the card chrome. */
    columnDividerHorizon: {
      backgroundColor: theme.isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.14)',
    },
    colLabel: {
      fontSize: 12,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    /** Narrow screens: slightly tighter label so the full copy fits. */
    colLabelNarrow: {
      fontSize: 11,
    },
    colValue: {
      fontSize: 20,
      fontWeight: '700',
      letterSpacing: -0.6,
      color: theme.colors.textPrimary,
    },
    /** Narrow screens: keep the requested 20 px; adjustsFontSizeToFit handles the rest. */
    colValueNarrow: {
      fontSize: 20,
    },
    colValueTotal: {
      color: theme.colors.textPrimary,
    },
    colValueIncome: {
      color: theme.colors.emerald,
    },
    colValueIncomeMono: {
      color: theme.colors.monoRingArc,
    },
    colValueEmpty: {
      color: theme.colors.textMuted,
    },
    colNote: {
      fontSize: 11,
      fontWeight: '500',
      color: theme.colors.textMuted,
    },
    colNotePaid: {
      color: theme.colors.emerald,
    },
    colNotePaidMono: {
      color: theme.colors.textSecondary,
      letterSpacing: 0.2,
    },
    /** Total + progress share the column: the bar spans the whole cell. */
    progressTrack: {
      height: 4,
      borderRadius: 999,
      overflow: 'hidden',
      backgroundColor: theme.colors.monoRingTrack,
    },
    progressFill: {
      height: '100%',
      borderRadius: 999,
      backgroundColor: theme.colors.monoRingArc,
    },
    /** Horizon: a hairline track on the card and the indicator tone as fill. */
    progressTrackHorizon: {
      backgroundColor: theme.colors.divider,
    },
    progressFillHorizon: {
      backgroundColor: theme.colors.accentIndicator,
    },
    colNoteDate: {
      color: theme.colors.textSecondary,
    },
    addIncome: {
      minHeight: 16,
      justifyContent: 'center',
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
    /** Overdue anchor: plain warm red text, no plate behind it. */
    overdueNote: {
      fontSize: 11,
      fontWeight: '600',
      letterSpacing: 0.1,
      color: theme.colors.overdueText,
    },
    /** Quiet secondary note for names that carry no price. */
    unpricedNote: {
      fontSize: 11,
      fontWeight: '600',
      color: theme.colors.textMuted,
    },
  });
