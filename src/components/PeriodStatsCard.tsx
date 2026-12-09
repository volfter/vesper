import { ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import type { NextIncome, PeriodIncome } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { OccurrenceSummary } from '@/utils/dateEngine';
import { formatDayMonth, formatIncomeTotals, formatMoney } from '@/utils/format';
import { describePeriodSummary } from '@/utils/periodSummary';

interface PeriodStatsCardProps {
  summary: OccurrenceSummary;
  /** Money in over the active period, already summed by the store. */
  periodIncome: PeriodIncome;
  /** Nearest receipt still ahead, resolved by the store from today on. */
  nextIncome: NextIncome | null;
  lastIncome: NextIncome | null;
  /** Opens `IncomeFormSheet` from the empty receipt column. */
  onAddIncome: () => void;
  onViewIncomes: () => void;
}

/** " · +44 ₽" after the date, empty for an amountless "Зачисление". */
function formatIncomeSuffix(income: NextIncome): string {
  return income.amount !== null
    ? ` · +${formatMoney(income.amount, income.currency)}`
    : '';
}

/** Nothing gauge: 4 px round dots on a 14 px step, two rows deep. */
const MATRIX_DOT_RADIUS = 4;
const MATRIX_STEP = 14;
const MATRIX_ROWS = 2;
const MATRIX_MIN_COLUMNS = 3;
const MATRIX_MAX_COLUMNS = 16;

/**
 * Paid-share scale of the `nothing` theme (reference: Primary Storage). Paid
 * dots burn in brand red, the remaining ones stay pure white, so the share
 * reads as one hardware gauge instead of a filled bar. Columns follow the
 * measured column width; purely decorative, the column carries the label.
 */
function PaidDotMatrix({ share }: { share: number }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [width, setWidth] = useState(0);
  const columns =
    width > 0
      ? Math.min(
          MATRIX_MAX_COLUMNS,
          Math.max(
            MATRIX_MIN_COLUMNS,
            Math.floor((width + MATRIX_STEP - MATRIX_DOT_RADIUS * 2) / MATRIX_STEP),
          ),
        )
      : MATRIX_MIN_COLUMNS;
  const total = columns * MATRIX_ROWS;
  const filled = Math.round((Math.max(0, Math.min(100, share)) / 100) * total);
  const trailing = MATRIX_STEP - MATRIX_DOT_RADIUS * 2;
  const svgWidth = columns * MATRIX_STEP - trailing;
  const svgHeight = MATRIX_ROWS * MATRIX_STEP - trailing;

  return (
    <View
      style={styles.matrix}
      onLayout={(event) => {
        const next = Math.round(event.nativeEvent.layout.width);
        setWidth((current) => (Math.abs(current - next) >= 1 ? next : current));
      }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={svgWidth} height={svgHeight}>
        {Array.from({ length: total }, (_, index) => (
          <Circle
            key={index}
            cx={(index % columns) * MATRIX_STEP + MATRIX_DOT_RADIUS}
            cy={Math.floor(index / columns) * MATRIX_STEP + MATRIX_DOT_RADIUS}
            r={MATRIX_DOT_RADIUS}
            fill={index < filled ? theme.colors.accent : theme.colors.textPrimary}
          />
        ))}
      </Svg>
    </View>
  );
}

/**
 * Three equal financial columns split by vertical hairlines: money out reads
 * white, the paid share emerald, and receipts sit in their own column —
 * charges and receipts never mix. Every column keeps its name and sum at the
 * top and one compact anchor row at the bottom, so the three baselines line up.
 */
export function PeriodStatsCard({ summary, periodIncome, nextIncome, lastIncome, onAddIncome, onViewIncomes }: PeriodStatsCardProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  /** Nothing swaps the paid-share bar for its dot-matrix gauge. */
  const isNothing = theme.id === 'nothing';
  const { width } = useWindowDimensions();
  const isNarrow = width < 390;
  const labels = describePeriodSummary(summary, '\n');
  const isMixed = summary.byCurrency.length > 1;

  // The bar reads the paid share of everything priced in the period.
  const pricedTotal = (summary.paidTotal ?? 0) + (summary.remainingTotal ?? 0);
  const paidPercent = isMixed ? labels.paidProgress * 100
    : pricedTotal > 0 ? ((summary.paidTotal ?? 0) / pricedTotal) * 100 : 0;
  const paidShare = Math.max(0, Math.min(100, Math.round(paidPercent)));
  const paidShareWidth = `${paidShare}%` as `${number}%`;

  // Bottom anchors of the "Осталось" column: one micro-badge per fact.
  const overdueBadgeLabel =
    summary.overdueCount > 0
      ? labels.overdueAmountLabel !== ''
        ? `Просрочено · ${labels.overdueAmountLabel}`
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

  const incomeValue = formatIncomeTotals(periodIncome.totals);
  // One quiet anchor: the nearest receipt wins, the last one is a fallback.
  const incomeNeighbor = nextIncome ?? lastIncome;
  const incomeNote = incomeNeighbor
    ? `${nextIncome ? 'ближ.' : 'посл.'} ${formatDayMonth(incomeNeighbor.dueDate)}${formatIncomeSuffix(incomeNeighbor)}`
    : null;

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

        <View style={styles.columnDivider} />

        <View
          style={styles.column}
          accessible
          accessibilityLabel={`Всего ${labels.totalLabel}, Оплачено ${labels.paidTotalLabel}`}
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
            {isNothing ? (
              <PaidDotMatrix share={paidShare} />
            ) : isMono ? (
              <View
                style={styles.progressTrack}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <View
                  style={[
                    styles.progressFill,
                    { width: paidShareWidth },
                  ]}
                />
              </View>
            ) : null}
            <Text
              style={[styles.colNote, isMono ? styles.colNotePaidMono : styles.colNotePaid]}
              adjustsFontSizeToFit={isMono}
              minimumFontScale={0.7}
            >
              Оплачено {labels.paidTotalLabel}
              {isMixed ? `\n${summary.paidCount} из ${summary.totalCount} платежей` : ''}
            </Text>
          </View>
        </View>

        <View style={styles.columnDivider} />

        <View style={styles.column}>
          <View style={styles.colTop}>
            <Pressable
              style={({ pressed }) => [styles.incomeHeader, pressed && styles.pressed]}
              onPress={onViewIncomes}
              hitSlop={{ top: spacing.xs, left: spacing.xs, right: spacing.xs }}
              accessibilityRole="button"
              accessibilityLabel="Поступления"
              accessibilityHint="Открыть список поступлений"
            >
              <Text style={styles.incomeHeaderText} numberOfLines={1}>
                Поступления
              </Text>
              <ChevronRight size={typography.label.fontSize} color={theme.colors.textSecondary} />
            </Pressable>
            <Text
              style={[styles.colValue, isNarrow && styles.colValueNarrow]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
            >
              {incomeValue}
            </Text>
          </View>
          {incomeNote ? (
            <Text
              style={[styles.incomeNote, nextIncome ? styles.incomeNoteNext : styles.incomeNoteLast]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
            >
              {incomeNote}
            </Text>
          ) : (
            <Pressable
              onPress={onAddIncome}
              accessibilityRole="button"
              accessibilityLabel="Добавить поступление"
              hitSlop={spacing.xs}
              style={({ pressed }) => [styles.addIncome, pressed && styles.pressed]}
            >
              <Text
                style={[styles.addIncomeText, isMono ? styles.addIncomeTextMono : null]}
                numberOfLines={1}
              >
                + Добавить
              </Text>
            </Pressable>
          )}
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
    colLabel: {
      fontSize: typography.caption.fontSize,
      lineHeight: typography.caption.lineHeight,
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
    /** Nothing gauge: measures itself so the dot columns fit the cell. */
    matrix: {
      alignSelf: 'stretch',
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
    /** One-line neighbour: the nearest receipt, or the last one as a fallback. */
    incomeNote: {
      fontSize: 11,
      fontWeight: '500',
    },
    incomeNoteNext: {
      color: theme.colors.textSecondary,
    },
    incomeNoteLast: {
      color: theme.colors.textMuted,
    },
    addIncome: {
      minHeight: MIN_TOUCH,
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
    /** Overdue anchor: plain warm red text, no plate behind it. */
    overdueNote: {
      fontSize: 11,
      fontWeight: '600',
      letterSpacing: 0.1,
      color: theme.variant === 'vellum' ? theme.colors.dangerBadgeText : theme.colors.overdueText,
      ...(theme.variant === 'vellum' ? {
        alignSelf: 'flex-start',
        maxWidth: '100%',
        overflow: 'hidden',
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: radius.xs,
        backgroundColor: theme.colors.dangerBadgeSurface,
      } : {}),
    },
    /** Quiet secondary note for names that carry no price. */
    unpricedNote: {
      fontSize: 11,
      fontWeight: '600',
      color: theme.colors.textMuted,
    },
  });
