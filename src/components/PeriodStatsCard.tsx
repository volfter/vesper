import { LinearGradient } from 'expo-linear-gradient';
import { ChevronRight } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import type { NextIncome, PeriodIncome } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import {
  MOTION_DURATION,
  MOTION_EASING_PROGRESS,
  cardSurface,
  radius,
  spacing,
  typography,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { OccurrenceSummary, UnpricedOccurrence } from '@/utils/dateEngine';
import { formatDayMonth, formatIncomeTotals, formatMoney } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';
import {
  describePeriodSummary,
  unpricedAccessibilityLabel,
  unpricedCountLabel,
} from '@/utils/periodSummary';

import { GlassBackdrop } from './GlassSurface';
import type { HintTarget } from './OnboardingTour';
import { PeriodSummaryBar } from './PeriodSummaryBar';

/** Paid-share matrix of the BWR theme: three rows of 5 px dots. */
const DOT_ROWS = 3;
const DOT_SIZE = 5;
const DOT_GAP = 6;
/** Columns before the first layout pass reports the plate width. */
const DOT_FALLBACK_COLUMNS = 24;
/** Narrowest grid that still reads as a matrix on a small phone. */
const DOT_MIN_COLUMNS = 16;

/** Columns of dots that fit the plate: 5 px dot + 6 px fixed step. */
function dotColumnsFor(width: number): number {
  return Math.max(DOT_MIN_COLUMNS, Math.floor((width + DOT_GAP) / (DOT_SIZE + DOT_GAP)));
}

/** Vellum vine rail: compact 14 px bed for a thin stem and tiny leaves. */
const VINE_HEIGHT = 14;
const VINE_CENTER = VINE_HEIGHT / 2;
const VINE_STEM_WIDTH = 1.5;
const VINE_STEM_INSET = 2;
const VINE_LEAF_LENGTH = 8;
const VINE_LEAF_INSET = 14;
const VINE_LEAF_SPACING = 36;
const VINE_LEAF_TIP = 3.4;
const VINE_LEAF_LIFT = 4.2;

/** Kraft notebook: one continuous Z-shaped marker flourish under the remaining sum. */
const KRAFT_UNDERLINE_PATH = 'M2,7 Q60,3.5 118,2.5 L26,10.5 Q62,8.5 96,11';
/**
 * Kraft notebook: the exact Vesper wordmark star pair (main + companion),
 * kept in the logo's artwork units and centered inside the postmark ring.
 */
const KRAFT_STAMP_STAR_MAIN_PATH =
  'M293.43,33.56c-3.64-7.86-9.53-11.35-17.94-13.31,3.1-.91,6.16-1.74,9-3.39,2.72-1.48,4.97-3.43,6.71-6,2.37-3.26,3.51-6.94,4.53-10.86,1.2,5.32,3.05,9.81,6.66,13.53,3.76,3.45,8.26,5.41,13.49,6.67-11.54,2.88-17.31,8.19-20.14,20.26L293.43,33.56Z';
const KRAFT_STAMP_STAR_SMALL_PATH =
  'M324.07,60.08c-.86-2.7-1.63-5.24-3.55-7.27-2.13-2.29-4.89-3.41-8.1-4.27,3.15-.74,6.15-1.89,8.32-4.37,1.78-1.96,2.5-4.34,3.36-7.04,1.76,7.01,5.03,9.68,11.65,11.46-3.31.76-6.11,1.97-8.26,4.34C325.64,54.87,324.97,57.24,324.07,60.08Z';
/** Scales the 60 x 60 star pair to 0.29 and centers it on the stamp's (15, 15). */
const KRAFT_STAMP_STAR_TRANSFORM = 'matrix(0.29 0 0 0.29 -73.63 6.29)';

/** One minimalist leaf silhouette rooted on the stem, tilted up or down. */
function vineLeafPath(x: number, up: boolean): string {
  const dir = up ? -1 : 1;
  const tipY = VINE_CENTER + dir * VINE_LEAF_TIP;
  const crestY = VINE_CENTER + dir * VINE_LEAF_LIFT;
  return (
    `M ${x} ${VINE_CENTER} ` +
    `Q ${x + 3} ${crestY} ${x + VINE_LEAF_LENGTH} ${tipY} ` +
    `Q ${x + 5} ${VINE_CENTER + dir * 0.8} ${x} ${VINE_CENTER} Z`
  );
}

/** One flat single-colour pass of the vine: stem plus evenly spaced leaves. */
function VellumVineLayer({ width, color }: { width: number; color: string }) {
  const span = Math.max(0, width - VINE_LEAF_INSET * 2);
  const count = span > 0 ? Math.floor(span / VINE_LEAF_SPACING) + 1 : 0;
  const step = count > 1 ? span / (count - 1) : 0;
  const stemEnd = Math.max(VINE_STEM_INSET, width - VINE_STEM_INSET);
  return (
    <Svg width={width} height={VINE_HEIGHT} viewBox={`0 0 ${width} ${VINE_HEIGHT}`}>
      <Path
        d={`M ${VINE_STEM_INSET} ${VINE_CENTER} L ${stemEnd} ${VINE_CENTER}`}
        stroke={color}
        strokeWidth={VINE_STEM_WIDTH}
        strokeLinecap="round"
        fill="none"
      />
      {Array.from({ length: count }, (_, index) => (
        <Path
          key={`vine-leaf-${index}`}
          d={vineLeafPath(VINE_LEAF_INSET + index * step, index % 2 === 0)}
          fill={color}
        />
      ))}
    </Svg>
  );
}

/**
 * Cold top wash of the polished stone plates. Rendered only when the theme
 * defines `cardGlow`, so every other palette keeps its flat card fill.
 */
function CardGlow({ colors, radius }: { colors: readonly [string, string]; radius: number }) {
  return (
    <LinearGradient
      colors={colors}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
    />
  );
}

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
  /** Opens the extended statistics screen of the window. */
  onOpenStats: () => void;
  /** Charges of the active window only. */
  summary: OccurrenceSummary;
  /** Carried-over debts before the window; falls back to `summary` when omitted. */
  overdueSummary?: OccurrenceSummary;
  /** Full unpriced list of the card anchor; falls back to `summary.unpriced`. */
  unpricedItems?: readonly UnpricedOccurrence[];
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
  /** Spots of the hint badges: the date capsule, the icon plates, the summary. */
  periodRef?: HintTarget;
  statsRef?: HintTarget;
  calculatorRef?: HintTarget;
  calendarRef?: HintTarget;
  summaryRef?: HintTarget;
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
  onOpenStats,
  summary,
  overdueSummary,
  unpricedItems,
  periodIncome,
  nextIncome,
  lastIncome,
  onAddIncome,
  onViewIncomes,
  onOpenUnpriced,
  periodRef,
  statsRef,
  calculatorRef,
  calendarRef,
  summaryRef,
}: PeriodStatsCardProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  /** BWR swaps the solid paid bar for its dot-matrix scale. */
  const isBwr = theme.id === 'bwr';
  /** Obsidian: the flat progress rail reads as a recessed instrument scale. */
  const isDarkMinimal = theme.id === 'dark-minimal';
  /** Vellum: a slim editorial hairline bar instead of a heavy progress rail. */
  const isVellum = theme.id === 'vellum';
  /** Kraft notebook: open statistics sitting straight on the kraft page. */
  const isLightMinimal = theme.id === 'light-minimal';
  const labels = describePeriodSummary(summary);
  const overdueLabels = describePeriodSummary(overdueSummary ?? summary);
  const isMixed = summary.byCurrency.length > 1;

  // The bar reads the paid share of everything priced in the period.
  const pricedTotal = (summary.paidTotal ?? 0) + (summary.remainingTotal ?? 0);
  const paidPercent = isMixed ? labels.paidProgress * 100
    : pricedTotal > 0 ? ((summary.paidTotal ?? 0) / pricedTotal) * 100 : 0;
  const paidShare = Math.max(0, Math.min(100, Math.round(paidPercent)));
  /** Measured column count of the BWR matrix, dense on every screen. */
  const [dotColumns, setDotColumns] = useState(DOT_FALLBACK_COLUMNS);
  /** Measured width of the Vellum vine rail, reported on its first layout. */
  const [vineWidth, setVineWidth] = useState(0);
  /** Lit columns: all three dots of a column share the same ink. */
  const filledColumns = Math.round((paidShare / 100) * dotColumns);
  /** An empty period keeps its remaining dots graphite instead of white. */
  const hasPricedTotal = pricedTotal > 0;

  // The fill travels by transform alone, so a changing share never re-lays out
  // the card. It starts at rest and only moves when the share itself changes.
  // Native-driven scale and Vellum's JS-driven width interpolation must never
  // share a value: once a node is attached to one driver it rejects the other.
  const [paidBar] = useState(() => new Animated.Value(paidShare / 100));
  /** Vellum-only JS-driven value: its width interpolation needs the JS driver. */
  const [paidVineBar] = useState(() => new Animated.Value(paidShare / 100));
  /** Vellum fills the vine by clipping its width; other themes scale the fill. */
  const paidVineWidth = paidVineBar.interpolate({
    inputRange: [0, 1],
    outputRange: [0, vineWidth],
  });

  useEffect(() => {
    const value = isVellum ? paidVineBar : paidBar;
    const animation = Animated.timing(value, {
      toValue: paidShare / 100,
      duration: MOTION_DURATION.progress,
      easing: MOTION_EASING_PROGRESS,
      useNativeDriver: !isVellum,
    });
    animation.start();
    return () => animation.stop();
  }, [isVellum, paidBar, paidVineBar, paidShare]);

  // Bottom anchor of "Осталось": one fact line, one figure line. Overdue money
  // only exists for priced charges: unpriced overdue rows live in the list.
  const overdueAmount = overdueLabels.overdueAmountLabel !== ''
    ? overdueLabels.overdueAmountLabel
    : null;
  /** Occurrences, not unique names: the sheet lists exactly these (#52). */
  const unpricedOccurrences = (unpricedItems ?? summary.unpriced).length;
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
    <View style={[styles.stack, isLightMinimal && styles.stackPaperStamp]}>
      {isLightMinimal ? (
        <>
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.stampInnerFrame}
          />
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.stampMark}
          >
            <Svg width="100%" height="100%" viewBox="0 0 30 30">
              <Circle
                cx={15}
                cy={15}
                r={13.2}
                stroke={theme.colors.textPrimary}
                strokeWidth={1}
                fill="none"
              />
              <Path
                d={KRAFT_STAMP_STAR_MAIN_PATH}
                transform={KRAFT_STAMP_STAR_TRANSFORM}
                stroke={theme.colors.textPrimary}
                strokeWidth={1}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
              <Path
                d={KRAFT_STAMP_STAR_SMALL_PATH}
                transform={KRAFT_STAMP_STAR_TRANSFORM}
                stroke={theme.colors.textPrimary}
                strokeWidth={1}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </Svg>
          </View>
        </>
      ) : null}
      {/* Card 1: the editable period and the money it sums up. The evening
          colour lives in the backdrop scene and reads through this glass. */}
      <View style={[styles.card, isLightMinimal && styles.cardPaper]}>
        <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
        {theme.cardGlow ? (
          <CardGlow colors={theme.cardGlow} radius={theme.cardRadius} />
        ) : null}
        <PeriodSummaryBar
          startDate={startDate}
          endDate={endDate}
          days={days}
          isDayFiltered={isDayFiltered}
          onEditPeriod={onEditPeriod}
          onOpenCalendar={onOpenCalendar}
          onOpenCalculator={onOpenCalculator}
          onOpenStats={onOpenStats}
          periodRef={periodRef}
          statsRef={statsRef}
          calculatorRef={calculatorRef}
          calendarRef={calendarRef}
        />

        <View style={[styles.rule, isLightMinimal && styles.rulePaper]}>
          {isLightMinimal ? (
            <Svg
              width="100%"
              height="100%"
              viewBox="0 0 100 1"
              preserveAspectRatio="none"
            >
              <Line
                x1={0}
                y1={0.5}
                x2={100}
                y2={0.5}
                stroke={theme.colors.border}
                strokeWidth={1}
                strokeDasharray="2,2"
                strokeOpacity={0.55}
              />
            </Svg>
          ) : null}
        </View>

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
          {isBwr ? (
            /* BWR: a dense 3 × N matrix reads the paid share instead of a bar. */
            <View
              style={styles.dotMatrix}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              onLayout={(event) => {
                const next = dotColumnsFor(event.nativeEvent.layout.width);
                setDotColumns((current) => (current === next ? current : next));
              }}
            >
              {Array.from({ length: DOT_ROWS }, (_, row) => (
                <View key={`dot-row-${row}`} style={styles.dotRow}>
                  {Array.from({ length: dotColumns }, (_, column) => {
                    const ink =
                      column < filledColumns
                        ? theme.colors.monoRingArc
                        : hasPricedTotal
                          ? theme.colors.textPrimary
                          : theme.colors.monoDotGrid;
                    return (
                      <View
                        key={`dot-${row}-${column}`}
                        style={[styles.dot, { backgroundColor: ink }]}
                      />
                    );
                  })}
                </View>
              ))}
            </View>
          ) : (
            <View
              style={[
                styles.progressTrack,
                isDarkMinimal && styles.progressTrackObsidian,
                isVellum && styles.progressTrackVellum,
                isLightMinimal && styles.progressTrackPaper,
                theme.progressRamp !== null ? styles.progressTrackVesper : null,
              ]}
              pointerEvents={isVellum ? 'none' : undefined}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              onLayout={
                isVellum
                  ? (event) => {
                      const next = Math.round(event.nativeEvent.layout.width);
                      setVineWidth((current) => (current === next ? current : next));
                    }
                  : undefined
              }
            >
              {isVellum ? (
                vineWidth > 0 ? (
                  <View style={styles.vineLayer} pointerEvents="none">
                    <VellumVineLayer width={vineWidth} color={theme.colors.divider} />
                    <Animated.View style={[styles.vineClip, { width: paidVineWidth }]}>
                      <VellumVineLayer width={vineWidth} color={theme.colors.accent} />
                    </Animated.View>
                  </View>
                ) : null
              ) : (
                <>
                  <Animated.View
                    style={[
                      styles.progressFill,
                      isDarkMinimal && styles.progressFillObsidian,
                      isLightMinimal && styles.progressFillPaper,
                      theme.progressRamp !== null ? styles.progressFillGlow : null,
                      { transform: [{ scaleX: paidBar }] },
                    ]}
                  >
                    {theme.progressRamp !== null ? (
                      /* Brand bar: sunset coral into amber gold under the star halo. */
                      <LinearGradient
                        colors={theme.progressRamp}
                        start={{ x: 0, y: 0.5 }}
                        end={{ x: 1, y: 0.5 }}
                        style={styles.progressFillRamp}
                      />
                    ) : null}
                  </Animated.View>
                  {isDarkMinimal ? (
                    <>
                      {[25, 50, 75].map((mark) => (
                        <View
                          key={`progress-mark-${mark}`}
                          pointerEvents="none"
                          style={[styles.progressMark, { left: `${mark}%` }]}
                        />
                      ))}
                      <View pointerEvents="none" style={styles.progressTrackEdge} />
                      {paidShare > 0 && paidShare < 100 ? (
                        <View
                          pointerEvents="none"
                          style={[styles.progressCursor, { left: `${paidShare}%` }]}
                        />
                      ) : null}
                    </>
                  ) : null}
                </>
              )}
            </View>
          )}
          <Text
            style={[
              styles.paidNote,
              isMono && styles.paidNoteMono,
              isLightMinimal && styles.paidNotePaper,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
          >
            Оплачено {labels.paidTotalLabel}
          </Text>
        </View>
      </View>

      {/* Two standalone plates under it: charge facts left, money in right. */}
      <View ref={summaryRef} style={[styles.miniRow, isLightMinimal && styles.miniRowPaper]}>
        <View
          style={[styles.miniCard, isLightMinimal && styles.miniCardPaper]}
          /* The opener below is its own button: a merged plate would swallow it. */
          accessible={!hasUnpriced}
          accessibilityLabel={hasUnpriced ? undefined : remainingSpoken}
        >
          <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
          {theme.cardGlow ? (
            <CardGlow colors={theme.cardGlow} radius={theme.cardRadius} />
          ) : null}
          <View
            style={styles.miniHead}
            accessible={hasUnpriced}
            accessibilityLabel={hasUnpriced ? `Осталось ${labels.remainingLabel}` : undefined}
          >
            <View style={styles.dotLabelRow}>
              {isBwr ? <View style={styles.headDot} /> : null}
              <Text style={styles.miniLabel} numberOfLines={1}>
                Осталось
              </Text>
            </View>
            {isLightMinimal ? (
              <View style={styles.remainingValueWrap}>
                <Text
                  style={styles.miniValue}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {labels.remainingLabel}
                </Text>
                <View
                  pointerEvents="none"
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  style={styles.remainingUnderline}
                >
                  <Svg
                    width="100%"
                    height="100%"
                    viewBox="0 0 120 14"
                    preserveAspectRatio="none"
                  >
                    <Path
                      d={KRAFT_UNDERLINE_PATH}
                      stroke={theme.colors.textPrimary}
                      strokeWidth={2.4}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    />
                  </Svg>
                </View>
              </View>
            ) : (
              <Text
                style={styles.miniValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {labels.remainingLabel}
              </Text>
            )}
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
                    {/* No single line here: the figure wraps between the sum
                        and its tail instead of cutting either with an ellipsis. */}
                    <View style={styles.anchorFigure}>
                      <Text style={[styles.anchorValue, styles.overdueValue]}>{overdueAmount}</Text>
                      <Text style={[styles.anchorValue, styles.unpricedTail]}>
                        {`+ ${unpricedOccurrences} без суммы`}
                      </Text>
                    </View>
                    <ChevronRight
                      size={12}
                      color={theme.colors.textSecondary}
                      strokeWidth={2.6}
                      style={styles.anchorChevron}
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

        {isLightMinimal ? (
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.miniDividerPaper}
          />
        ) : null}

        <View style={[styles.miniCard, isLightMinimal && styles.miniCardPaper]}>
          <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
          {theme.cardGlow ? (
            <CardGlow colors={theme.cardGlow} radius={theme.cardRadius} />
          ) : null}
          <Pressable
            onPress={onViewIncomes}
            accessibilityRole="button"
            accessibilityLabel="Поступления"
            accessibilityHint="Открыть список поступлений"
            style={({ pressed }) => [styles.incomeOpen, pressed && styles.pressed]}
          >
            <View style={styles.miniHead}>
              <View style={styles.incomeHeader}>
                <View style={styles.dotLabelRow}>
                  {isBwr ? <View style={styles.headDot} /> : null}
                  <Text style={styles.incomeHeaderText} numberOfLines={1}>
                    Поступления
                  </Text>
                </View>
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
            {incomeNeighbor ? (
              <View style={styles.miniBottom}>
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
              </View>
            ) : null}
          </Pressable>
          {incomeNeighbor ? null : (
            <View style={styles.miniBottom}>
              <Pressable
                onPress={onAddIncome}
                accessibilityRole="button"
                accessibilityLabel="Добавить поступление"
                hitSlop={spacing.xs}
                style={({ pressed }) => [styles.addIncome, pressed && styles.pressed]}
              >
                <Text
                  style={[
                    styles.addIncomeText,
                    isMono && styles.addIncomeTextMono,
                    isLightMinimal && styles.addIncomeTextPaper,
                  ]}
                  numberOfLines={1}
                >
                  + Добавить
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) => {
  const isLightMinimal = theme.id === 'light-minimal';
  /** One fill, hairline, top bevel and glass optics shared by all three plates. */
  const plateChrome = isLightMinimal
    ? { backgroundColor: 'transparent', borderWidth: 0, borderRadius: 0 }
    : {
        ...cardSurface(theme),
        ...(theme.id === 'dark-minimal'
          ? { borderTopColor: theme.colors.cardTopHighlight }
          : {}),
      };

  return StyleSheet.create({
    /** Card 1, then the two plates of the lower row as its siblings. */
    stack: {
      gap: 10,
      /** The 12 px feed gap plus 4 here keeps 16 px before the section header. */
      marginBottom: spacing.xxs,
    },
    /** Kraft notebook: opaque postage-stamp frame around the stats block. */
    stackPaperStamp: {
      position: 'relative',
      padding: spacing.md,
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
      borderRadius: radius.sm,
      backgroundColor: theme.colors.surface,
    },
    /** Kraft notebook: inset dashed hairline that evokes a printed stamp. */
    stampInnerFrame: {
      position: 'absolute',
      top: spacing.xxs,
      right: spacing.xxs,
      bottom: spacing.xxs,
      left: spacing.xxs,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: theme.colors.border,
      borderRadius: radius.xs,
      opacity: 0.4,
    },
    /** Kraft notebook: low-opacity postmark ring in the bottom-right corner. */
    stampMark: {
      position: 'absolute',
      right: spacing.xs,
      bottom: spacing.xs,
      width: 30,
      height: 30,
      opacity: 0.18,
    },
    /** Card 1: the editable period and the total it sums up. */
    card: {
      padding: 18,
      ...plateChrome,
    },
    /** Kraft notebook: the stamp frame supplies the outer air around the block. */
    cardPaper: {
      padding: spacing.xs,
    },
    /** Hairline between the period header and the money block. */
    rule: {
      height: 1,
      marginTop: 14,
      marginBottom: 12,
      backgroundColor: theme.colors.border,
    },
    /** Kraft notebook: the divider is painted as a dashed ink line instead. */
    rulePaper: {
      backgroundColor: 'transparent',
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
      backgroundColor: theme.colors.progressTrack,
    },
    /** Obsidian: a 6 px recessed rail with a crisp cool hairline and no glow. */
    progressTrackObsidian: {
      height: 6,
      borderRadius: 3,
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    progressFill: {
      /** Full width at rest: the paid share only scales it from the left edge. */
      width: '100%',
      height: '100%',
      borderRadius: radius.pill,
      backgroundColor: theme.colors.progressFill,
      transformOrigin: 'left center',
    },
    progressFillObsidian: {
      borderRadius: 2,
      backgroundColor: theme.colors.accent,
    },
    /** Quarter marks of the obsidian rail: quiet etched divisions over the fill. */
    progressMark: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      width: 1,
      height: '100%',
      backgroundColor: theme.colors.wellEdge,
      opacity: 0.75,
    },
    /** Subtle inner highlight along the bottom lip of the recessed track. */
    progressTrackEdge: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      height: 1,
      backgroundColor: theme.colors.wellEdge,
      opacity: 0.45,
    },
    /** Right-edge indicator of partial progress: frost-blue instrument notch. */
    progressCursor: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      width: 2,
      height: '100%',
      marginLeft: -1,
      backgroundColor: theme.colors.sparkleSoft,
    },
    /**
     * Brand bar: the halo of the amber star has to spill past the 4 px rail,
     * so its track lets the shadow out while the fill keeps the pill corners.
     */
    progressTrackVesper: {
      overflow: 'visible',
    },
    /** Vellum: compact 14 px bed for the botanical vine indicator. */
    progressTrackVellum: {
      height: VINE_HEIGHT,
      borderRadius: 0,
      backgroundColor: 'transparent',
    },
    /** Kraft notebook: open ink-outlined rail over the bare kraft page. */
    progressTrackPaper: {
      height: 6,
      borderRadius: 3,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: 'transparent',
    },
    progressFillPaper: {
      borderRadius: 2,
      backgroundColor: theme.colors.progressFill,
    },
    /** Vellum: full-width canvas for the stem and its evenly spaced leaves. */
    vineLayer: {
      width: '100%',
      height: VINE_HEIGHT,
    },
    /** Vellum: left-to-right clip that fills the same vine in accent ink. */
    vineClip: {
      position: 'absolute',
      top: 0,
      left: 0,
      height: VINE_HEIGHT,
      overflow: 'hidden',
    },
    progressFillGlow: {
      /* The glow colour is the theme accent; web gets the CSS halo on top. */
      shadowColor: theme.colors.progressFill,
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.55,
      shadowRadius: 8,
      ...(theme.accentGlow !== null ? { boxShadow: `0 0 12px ${theme.accentGlow}` } : {}),
    },
    progressFillRamp: {
      width: '100%',
      height: '100%',
      borderRadius: radius.pill,
    },
    /** BWR: a dense 3 × N grid with a fixed 6 px step on both axes. */
    dotMatrix: {
      rowGap: DOT_GAP,
      paddingVertical: 2,
      overflow: 'hidden',
    },
    dotRow: {
      flexDirection: 'row',
      columnGap: DOT_GAP,
    },
    dot: {
      width: DOT_SIZE,
      height: DOT_SIZE,
      borderRadius: 999,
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
    /** Kraft notebook: the paid caption stays ink instead of pastel mint. */
    paidNotePaper: {
      color: theme.colors.textPrimary,
    },
    /** Two standalone plates under the card, one bottom anchor in each. */
    miniRow: {
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: 10,
    },
    /** Kraft notebook: balanced air on both sides of the dashed column rule. */
    miniRowPaper: {
      gap: spacing.xs,
    },
    /** Kraft notebook: soft dashed divider between the remaining and income columns. */
    miniDividerPaper: {
      alignSelf: 'stretch',
      borderLeftWidth: 1,
      borderStyle: 'dashed',
      borderColor: theme.colors.border,
      opacity: 0.55,
      marginVertical: spacing.xxs,
    },
    miniCard: {
      flex: 1,
      minWidth: 0,
      justifyContent: 'space-between',
      gap: spacing.xs,
      padding: 14,
      ...plateChrome,
    },
    /** Kraft notebook: compact gutters inside the stamp frame keep sums readable. */
    miniCardPaper: {
      padding: spacing.xs,
    },
    miniHead: {
      gap: 4,
    },
    /** Heading plus its optional BWR marker: the dot never eats the label. */
    dotLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minWidth: 0,
      flexShrink: 1,
    },
    /** BWR: a 5 px carmine marker opens the two lower plates. */
    headDot: {
      width: 5,
      height: 5,
      borderRadius: 999,
      marginRight: 6,
      backgroundColor: theme.colors.accent,
    },
    miniLabel: {
      flexShrink: 1,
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
    /** Kraft notebook: self-sized wrapper so the pen stroke hugs the sum. */
    remainingValueWrap: {
      alignSelf: 'flex-start',
      maxWidth: '100%',
      position: 'relative',
      paddingBottom: 5,
    },
    /** Kraft notebook: continuous Z-shaped marker underline under the remaining sum. */
    remainingUnderline: {
      position: 'absolute',
      left: -4,
      right: -4,
      bottom: -6,
      height: 10,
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
      minWidth: 0,
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    /** The figure may break between the sum and the tail, never inside them. */
    anchorFigure: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'baseline',
      flexShrink: 1,
      minWidth: 0,
      columnGap: 4,
    },
    /** The arrow trails the last wrapped line instead of floating mid-block. */
    anchorChevron: {
      alignSelf: 'flex-end',
      flexShrink: 0,
      marginBottom: 1,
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
    /** Opens the income list; the add button stays a sibling, never a child. */
    incomeOpen: {
      flexGrow: 1,
      justifyContent: 'space-between',
      gap: spacing.xs,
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
    addIncomeTextPaper: {
      color: theme.colors.textPrimary,
    },
    pressed: {
      opacity: 0.65,
    },
  });
};
