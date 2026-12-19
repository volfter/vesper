import { ChevronDown, ChevronRight, ChevronUp, Info, Plus, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';

import type { Theme } from '@/theme';
import {
  MIN_TOUCH,
  MOTION_DURATION,
  MOTION_EASING,
  MOTION_OPACITY,
  MOTION_SHIFT,
  radius,
  spacing,
  typography,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment, PaymentOccurrence } from '@/types';
import type { OccurrenceSummary, ScheduledPayment } from '@/utils/dateEngine';
import { describePeriodSummary } from '@/utils/periodSummary';
import { groupRowsByPayment, sortFeedRows, type PaymentRowGroup } from '@/utils/feed';
import { formatDayMonth } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

import { ConfirmDialog } from './ConfirmDialog';
import type { HintTarget } from './OnboardingTour';
import { OverdueGroupRow } from './OverdueGroupRow';
import { PaymentRow } from './PaymentRow';

/** Dot-matrix backdrop of the monochrome empty state. */
const DOT_STEP = 16;
const DOT_RADIUS = 1.5;
/** BWR empty state: concentric rings over a field of micro dots. */
const ARC_RINGS = 4;
const ARC_DOT_STEP = 10;
const ARC_DOT_RADIUS = 1;
/** First paint before the layout pass reports the real block size. */
const FIELD_FALLBACK_WIDTH = 320;
const FIELD_FALLBACK_HEIGHT = 168;
/** Solid ink offset tucked behind the Kraft overdue bookmark strip. */
const PAPER_PRIOR_OFFSET = 4;
/** Pressed Kraft sticker travel toward its offset backplate. */
const PAPER_PRIOR_PRESS_SHIFT = 1.5;

/** Local totals of the selected category tab (#47). */
export interface CategorySummary {
  category: string;
  /** Category totals and counts, with amounts separated by currency. */
  summary: OccurrenceSummary;
}

interface PaymentsPanelProps {
  rows: readonly ScheduledPayment[];
  /** First day of the active window; rows before it are carried-over debts. */
  periodStart: string;
  /** Today's ISO date, forwarded to the rows for overdue marks (#14). */
  today: string;
  /** Day filter picked in the calendar, `null` for the whole period. */
  selectedDate: string | null;
  /** Set when the feed is narrowed to one category tab (#47). */
  categorySummary: CategorySummary | null;
  /** Seeded examples still in storage (#13). */
  isDemoData: boolean;
  onToggle: (occurrenceId: string) => void;
  onEdit: (payment: Payment) => void;
  onEditAmount: (payment: Payment, occurrence: PaymentOccurrence) => void;
  /** Row left swipe: pause or resume the record (#31). */
  onTogglePause: (payment: Payment) => void;
  /** Row left swipe: delete the record after a confirmation (#31). */
  onDelete: (payment: Payment) => void;
  /** The swipe is still untaught: the first row peeks once (#31). */
  peekEditHint: boolean;
  onPeekEditHintShown: () => void;
  onClearSelection: () => void;
  onOpenAllPayments: () => void;
  /** Empty state: opens the payment form for the active period. */
  onAddPayment: (category?: string) => void;
  /** Empty state: opens the receipt form for the active period. */
  onAddIncome: () => void;
  onClearDemo: () => void;
  /** Closing line under the feed: the phrase of the day, when enabled. */
  footer?: ReactNode;
  /** Spot of the tour: the first strip of the feed, or the empty block. */
  firstRowRef?: HintTarget;
  /** Spot of the tour: the «Все записи» link above the feed. */
  allPaymentsRef?: HintTarget;
}

/**
 * Decorative field of the monochrome empty state. The dot grid (`mono`
 * themes) carries two bright accent dots; `bwr` swaps it for faint
 * concentric rings. The layer stretches over the whole empty block measured
 * by its layout, so tablets get a full-width backdrop instead of a small
 * stamp. Purely decorative: no pointer events, no labels.
 */
function EmptyField({ arcs = false }: { arcs?: boolean }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isBwr = theme.id === 'bwr';
  const [size, setSize] = useState({ width: 0, height: 0 });
  const width = size.width > 0 ? size.width : FIELD_FALLBACK_WIDTH;
  const height = size.height > 0 ? size.height : FIELD_FALLBACK_HEIGHT;
  const dotStep = arcs ? ARC_DOT_STEP : DOT_STEP;
  const dotRadius = arcs ? ARC_DOT_RADIUS : DOT_RADIUS;
  const fieldInk = arcs ? theme.colors.textPrimary : theme.colors.monoDotGrid;
  const patternId = arcs ? 'vesper-empty-arcs' : 'vesper-empty-dots';
  /** Rings sit evenly inside the block instead of spilling past its edges. */
  const ringStep = Math.min(width, height) / 2 / ARC_RINGS;

  return (
    <View
      style={styles.dotMatrix}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(event) => {
        const { width: nextWidth, height: nextHeight } = event.nativeEvent.layout;
        setSize((current) =>
          current.width === nextWidth && current.height === nextHeight
            ? current
            : { width: nextWidth, height: nextHeight },
        );
      }}
    >
      {/* The ring field keeps its quiet 14 % opacity; the brand dot sits above it. */}
      <Svg width={width} height={height} style={arcs ? styles.arcField : undefined}>
        <Defs>
          <Pattern
            id={patternId}
            x={0}
            y={0}
            width={dotStep}
            height={dotStep}
            patternUnits="userSpaceOnUse"
          >
            <Circle cx={dotStep / 2} cy={dotStep / 2} r={dotRadius} fill={fieldInk} />
          </Pattern>
        </Defs>
        <Rect x={0} y={0} width={width} height={height} fill={`url(#${patternId})`} />
        {arcs ? (
          Array.from({ length: ARC_RINGS }, (_, ring) => (
            <Circle
              key={`arc-${ring}`}
              cx={width / 2}
              cy={height / 2}
              r={ringStep * (ring + 1)}
              fill="none"
              stroke={fieldInk}
              strokeWidth={1}
            />
          ))
        ) : (
          <>
            <Circle
              cx={width / 2}
              cy={height / 2}
              r={2.5}
              fill={theme.colors.monoDotAccent}
            />
            <Circle
              cx={width / 2 + width * 0.14}
              cy={height / 2 - 24}
              r={2}
              fill={theme.colors.monoDotAccent}
            />
          </>
        )}
      </Svg>
      {arcs && isBwr ? <View style={styles.brandDot} /> : null}
    </View>
  );
}

/**
 * Feed of the period: narrow matte graphite strips, open charges on top with
 * a slim accent bar, paid ones below on a muted emerald plate. The atmospheric
 * themes swap the strips for open rows on the continuous evening panel. Sorting
 * lives in `sortFeedRows` so the screen only decides which rows belong to the
 * active tab.
 *
 * The feed holds two different lists: the charges of the window itself and the
 * carried-over debts dated before `periodStart`. On the «Все» tab the debts
 * fold into one compact block above the period feed and the counter ignores
 * the tail. A narrowed category tab shows its overdue debts inline on top as
 * full cards, and both the counter and the category line include them.
 *
 * Overdue rows of one payment collapse into a single expandable card: the
 * header carries the count and the total owed, a tap unfolds every due date
 * with its own sum and check.
 */
export function PaymentsPanel({
  rows,
  periodStart,
  today,
  selectedDate,
  categorySummary,
  isDemoData,
  onToggle,
  onEdit,
  onEditAmount,
  onTogglePause,
  onDelete,
  peekEditHint,
  onPeekEditHintShown,
  onClearSelection,
  onOpenAllPayments,
  onAddPayment,
  onAddIncome,
  onClearDemo,
  footer,
  firstRowRef,
  allPaymentsRef,
}: PaymentsPanelProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  /** BWR swaps the dot field for concentric arcs in its empty state. */
  const isBwr = theme.id === 'bwr';
  /** Vesper folds the late charges into one compact terracotta badge. */
  const isVesper = theme.id === 'vesper';
  /** Warm paper: rows share one matte sheet separated by hairline rules. */
  const isLightMinimal = theme.id === 'light-minimal';
  /** Chevrons share the overdue ink of the folded plate. */
  const overdueToggleInk = theme.colors.overdueText;
  const [isPriorOpen, setPriorOpen] = useState(false);
  /** The demo banner clears the seeded examples only after a confirmation. */
  const [isClearDemoOpen, setClearDemoOpen] = useState(false);

  /**
   * A tab or day swap replaces the whole feed. It dims and lifts back in once
   * — opacity and one transform — so the header never moves and nothing else
   * on the screen re-measures.
   */
  const feedKey = `${selectedDate ?? ''}|${categorySummary?.category ?? ''}`;
  const [feedFade] = useState(() => new Animated.Value(1));
  const feedMotion = {
    opacity: feedFade,
    transform: [
      {
        translateY: feedFade.interpolate({
          inputRange: [MOTION_OPACITY.listRestart, 1],
          outputRange: [MOTION_SHIFT.list, 0],
        }),
      },
    ],
  };

  /** The first paint already carries the right list, so it skips the reveal. */
  const feedSettled = useRef(false);

  useEffect(() => {
    if (!feedSettled.current) {
      feedSettled.current = true;
      return;
    }
    feedFade.setValue(MOTION_OPACITY.listRestart);
    const animation = Animated.timing(feedFade, {
      toValue: 1,
      duration: MOTION_DURATION.swap,
      easing: MOTION_EASING,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [feedFade, feedKey]);

  const sorted = useMemo(() => sortFeedRows(rows), [rows]);
  /** Carried-over debts dated before the window. */
  const priorRows = useMemo(
    () => sorted.filter((row) => row.occurrence.dueDate < periodStart),
    [sorted, periodStart],
  );
  /** One card per payment: several overdue months never flood the feed. */
  const priorGroups = useMemo(() => groupRowsByPayment(priorRows), [priorRows]);
  /** Charges inside the window, right below the overdue debts. */
  const periodRows = useMemo(
    () => sorted.filter((row) => row.occurrence.dueDate >= periodStart),
    [sorted, periodStart],
  );
  /** A narrowed feed gets its own empty copy and skips the receipt action. */
  const isCategoryFeed = categorySummary !== null;
  /**
   * «Все» keeps the overdue debts behind a fold and speaks about the window
   * only; a category tab shows them inline as full cards, so its counter and
   * local summary match the visible list.
   */
  const listRows = isCategoryFeed ? [...priorRows, ...periodRows] : periodRows;

  const togglePrior = () => {
    hapticSelection();
    setPriorOpen((current) => !current);
  };

  /** A lone overdue row stays a plain strip; two or more form one card. */
  const renderPriorGroup = (
    group: PaymentRowGroup,
    options: { peekEdit?: boolean; spotlightRef?: HintTarget } = {},
  ) => {
    if (group.rows.length === 1) {
      const row = group.rows[0];
      if (!row) {
        return null;
      }
      return (
        <PaymentRow
          key={row.occurrence.id}
          payment={row.payment}
          occurrence={row.occurrence}
          today={today}
          onToggle={onToggle}
          onEdit={onEdit}
          onEditAmount={onEditAmount}
          onTogglePause={onTogglePause}
          onDelete={onDelete}
          peekEdit={options.peekEdit ?? false}
          onPeekEditShown={onPeekEditHintShown}
          spotlightRef={options.spotlightRef}
        />
      );
    }
    return (
      <OverdueGroupRow
        key={`overdue-group-${group.payment.id}`}
        payment={group.payment}
        rows={group.rows}
        today={today}
        onToggle={onToggle}
        onEdit={onEdit}
        onEditAmount={onEditAmount}
        onTogglePause={onTogglePause}
        onDelete={onDelete}
        peekEdit={options.peekEdit ?? false}
        onPeekEditShown={onPeekEditHintShown}
        spotlightRef={options.spotlightRef}
      />
    );
  };

  // Local summary of the tab: what is still open inside this category (#47).
  const categoryLabels = categorySummary ? describePeriodSummary(categorySummary.summary) : null;
  const categoryLine = categorySummary && categoryLabels
    ? categoryLabels.totalLabel !== '—'
      ? `Осталось ${categoryLabels.remainingLabel} из ${categoryLabels.totalLabel}`
      : `Оплачено ${categorySummary.summary.paidCount} из ${categorySummary.summary.totalCount}`
    : null;
  const emptyTitle = selectedDate
    ? 'На эту дату платежей нет'
    : isCategoryFeed
      ? 'В этой категории пока нет платежей'
      : 'Платежей в этом периоде нет';
  const emptyHint = selectedDate
    ? 'Нажми на дату ещё раз, чтобы вернуться ко всему периоду.'
    : isCategoryFeed
      ? 'Добавь первый счёт в эту категорию или переключись на «Все»'
      : 'Добавь ближайший платёж или укажи дату следующего поступления';

  /** Stable row entries so the warm-paper sheet can wrap each row with a rule. */
  const feedEntries: { key: string; node: ReactNode }[] = [];
  if (isCategoryFeed) {
    priorGroups.forEach((group, index) => {
      const node = renderPriorGroup(group, {
        peekEdit: index === 0 && peekEditHint,
        spotlightRef: index === 0 ? firstRowRef : undefined,
      });
      const single = group.rows[0];
      if (node !== null) {
        feedEntries.push({
          key: group.rows.length === 1 && single
            ? single.occurrence.id
            : `overdue-group-${group.payment.id}`,
          node,
        });
      }
    });
  }
  periodRows.forEach((row, index) => {
    const isFirstVisual = isCategoryFeed
      ? priorGroups.length === 0 && index === 0
      : index === 0;
    feedEntries.push({
      key: row.occurrence.id,
      node: (
        <PaymentRow
          key={row.occurrence.id}
          payment={row.payment}
          occurrence={row.occurrence}
          today={today}
          onToggle={onToggle}
          onEdit={onEdit}
          onEditAmount={onEditAmount}
          onTogglePause={onTogglePause}
          onDelete={onDelete}
          /* The hint lives on the first strip of the feed, once (#31). */
          peekEdit={isFirstVisual && peekEditHint}
          onPeekEditShown={onPeekEditHintShown}
          spotlightRef={isFirstVisual ? firstRowRef : undefined}
        />
      ),
    });
  });

  const priorEntries = priorGroups.flatMap((group) => {
    const node = renderPriorGroup(group);
    const single = group.rows[0];
    if (node === null) {
      return [];
    }
    return [{
      key: group.rows.length === 1 && single
        ? single.occurrence.id
        : `overdue-group-${group.payment.id}`,
      node,
    }];
  });

  return (
    <View style={styles.root}>
      {isDemoData ? (
        <View style={styles.demoBanner}>
          <Info size={13} color={theme.colors.warning} strokeWidth={2.4} />
          <Text style={styles.demoText}>Это примеры данных</Text>
          <Pressable
            onPress={() => {
              hapticSelection();
              setClearDemoOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Очистить примеры данных"
            style={({ pressed }) => [styles.demoAction, pressed && styles.pressed]}
          >
            <Text style={styles.demoActionText}>Очистить</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.header}>
        <View style={styles.headerText}>
          <View style={[styles.headerTitleRow, isVesper && styles.headerTitleRowVesper]}>
            <Text style={styles.overline} numberOfLines={1}>
              {selectedDate ? 'ДЕНЬ' : 'ПЛАТЕЖИ ПЕРИОДА'}
            </Text>
            <View
              style={[
                styles.countPill,
                isBwr && styles.countPillBwr,
                isLightMinimal && styles.countPillPaper,
              ]}
            >
              <Text
                style={[
                  styles.countText,
                  isBwr && styles.countTextBwr,
                  isLightMinimal && styles.countTextPaper,
                ]}
              >
                {listRows.length}
              </Text>
            </View>
          </View>
          {categorySummary !== null && categoryLine !== null ? (
            <Text style={styles.categoryLine}>
              <Text style={styles.categoryName}>{categorySummary.category}</Text>
              {` · ${categoryLine}`}
            </Text>
          ) : null}
          {selectedDate ? (
            <Pressable
              onPress={onClearSelection}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Показать весь период, сейчас выбран день ${formatDayMonth(
                selectedDate,
              )}`}
              style={({ pressed }) => [
                styles.filterChip,
                isLightMinimal && styles.filterChipPaper,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.filterChipText, isLightMinimal && styles.filterChipTextPaper]}>
                {formatDayMonth(selectedDate)}
              </Text>
              <View style={styles.filterClose}>
                <X
                  size={10}
                  color={isLightMinimal ? theme.colors.textPrimary : theme.colors.accent}
                  strokeWidth={3}
                />
              </View>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.headerActions}>
          <Pressable
            ref={allPaymentsRef}
            onPress={onOpenAllPayments}
            accessibilityRole="button"
            accessibilityLabel="Все записи"
            style={({ pressed }) => [styles.allButton, pressed && styles.pressed]}
          >
            <Text style={[styles.allButtonText, isLightMinimal && styles.allButtonTextPaper]}>
              Все записи
            </Text>
            <ChevronRight
              size={14}
              color={isLightMinimal ? theme.colors.textPrimary : theme.colors.accent}
              strokeWidth={2.2}
            />
          </Pressable>
        </View>
      </View>

      {/* «Все»: carried-over debts of the previous dates fold into one compact
          plate above the period feed, so dates of different windows never mix. */}
      {!isCategoryFeed && priorRows.length > 0 ? (
        <View
          style={[
            styles.priorBlock,
            isBwr && styles.priorBlockBwr,
            isVesper && styles.priorBlockVesper,
            isLightMinimal && styles.priorBlockPaper,
          ]}
        >
          <View style={isLightMinimal ? styles.priorBarFrame : undefined}>
            {isLightMinimal ? (
              <View
                pointerEvents="none"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={styles.priorBarBackplate}
              />
            ) : null}
            <Pressable
              onPress={togglePrior}
              accessibilityRole="button"
              accessibilityLabel={`Просрочено ранее: ${priorRows.length}. ${
                isPriorOpen ? 'Скрыть платежи до начала периода' : 'Показать платежи до начала периода'
              }`}
              accessibilityState={{ expanded: isPriorOpen }}
              hitSlop={8}
              style={({ pressed }) => [
                styles.priorToggle,
                isVesper && styles.priorToggleVesper,
                isLightMinimal && styles.priorTogglePaper,
                pressed && !isLightMinimal && styles.pressed,
                pressed && isLightMinimal && styles.priorTogglePaperPressed,
              ]}
            >
              <Text style={[styles.priorLabel, isLightMinimal && styles.priorLabelPaper]}>
                Просрочено ранее: {priorRows.length}
              </Text>
              <View style={styles.priorChevron}>
                {isPriorOpen ? (
                  <ChevronUp
                    size={12}
                    color={isLightMinimal ? theme.colors.textPrimary : overdueToggleInk}
                    strokeWidth={2.6}
                  />
                ) : (
                  <ChevronDown
                    size={12}
                    color={isLightMinimal ? theme.colors.textPrimary : overdueToggleInk}
                    strokeWidth={2.6}
                  />
                )}
              </View>
            </Pressable>
          </View>
          {isPriorOpen ? (
            <View style={[styles.priorList, isLightMinimal && styles.priorListPaper]}>
              {priorEntries.map((entry) => entry.node)}
            </View>
          ) : null}
        </View>
      ) : null}

      {listRows.length === 0 ? (
        <>
          {/* The empty plate carries no «?» badge: the hint of a row needs a row. */}
          <Animated.View style={[styles.empty, feedMotion]}>
            {isMono ? <EmptyField arcs={isBwr} /> : null}
            <View style={styles.emptyBody}>
              <Text style={styles.emptyTitle}>{emptyTitle}</Text>
              <Text style={styles.emptyHint}>{emptyHint}</Text>
              <View style={styles.emptyActions}>
                <Pressable
                  onPress={() => onAddPayment(categorySummary?.category)}
                  accessibilityRole="button"
                  accessibilityLabel="Добавить платёж"
                  style={({ pressed }) => [
                    styles.emptyAction,
                    isLightMinimal && styles.emptyActionPaper,
                    pressed && styles.emptyActionPressed,
                  ]}
                >
                  <Plus
                    size={14}
                    color={isLightMinimal ? theme.colors.textPrimary : theme.colors.accent}
                    strokeWidth={2.8}
                  />
                  <Text style={[styles.emptyActionText, isLightMinimal && styles.emptyActionTextPaper]}>
                    Добавить платёж
                  </Text>
                </Pressable>
                {isCategoryFeed ? null : (
                  <Pressable
                    onPress={onAddIncome}
                    accessibilityRole="button"
                    accessibilityLabel="Добавить поступление"
                    style={({ pressed }) => [
                      styles.emptyAction,
                      styles.emptyActionQuiet,
                      isLightMinimal && styles.emptyActionQuietPaper,
                      pressed && styles.emptyActionPressed,
                    ]}
                  >
                    <Plus
                      size={14}
                      color={isLightMinimal ? theme.colors.textPrimary : theme.colors.paid}
                      strokeWidth={2.8}
                    />
                    <Text
                      style={[
                        styles.emptyActionText,
                        styles.emptyActionTextQuiet,
                        isLightMinimal && styles.emptyActionTextPaper,
                      ]}
                    >
                      Добавить поступление
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
          </Animated.View>
          {footer}
        </>
      ) : (
        <Animated.View style={[styles.list, feedMotion]}>
          {isLightMinimal ? (
            <View style={styles.paperSheet}>
              {feedEntries.map((entry) => entry.node)}
            </View>
          ) : (
            feedEntries.map((entry) => entry.node)
          )}
          {footer}
        </Animated.View>
      )}

      <ConfirmDialog
        visible={isClearDemoOpen}
        title="Очистить примеры данных?"
        message="Примеры исчезнут из ленты. Свои записи останутся на месте."
        cancelLabel="Оставить"
        confirmLabel="Очистить"
        onCancel={() => setClearDemoOpen(false)}
        onConfirm={() => {
          setClearDemoOpen(false);
          onClearDemo();
        }}
      />
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: {
      gap: spacing.xs,
    },
    demoBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: MIN_TOUCH,
      paddingLeft: spacing.sm,
      paddingRight: spacing.xxs,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    demoText: {
      ...typography.caption,
      flex: 1,
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    demoAction: {
      justifyContent: 'center',
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.sm,
    },
    demoActionText: {
      fontSize: 12.5,
      fontWeight: '800',
      color: theme.colors.warning,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
      paddingHorizontal: spacing.xxs,
      minHeight: MIN_TOUCH,
    },
    headerText: {
      flex: 1,
      minWidth: 0,
      gap: spacing.xxs,
      paddingVertical: spacing.xxs,
    },
    /** Title and its counter read as one block on the left of the header. */
    headerTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    /** Vesper: a hair more air between the overline and its round counter. */
    headerTitleRowVesper: {
      gap: 8,
    },
    overline: {
      ...typography.overline,
      flexShrink: 1,
      fontSize: 10.5,
      letterSpacing: 0.6,
      color: theme.colors.textSecondary,
    },
    /** Compact local summary right under the «ПЛАТЕЖИ ПЕРИОДА» overline. */
    categoryLine: {
      fontSize: 11.5,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    categoryName: {
      color: theme.colors.textPrimary,
      fontWeight: '700',
    },
    filterChip: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      minHeight: 26,
      marginBottom: spacing.sm,
      paddingLeft: spacing.xs,
      paddingRight: 4,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    filterChipText: {
      fontSize: 11,
      fontWeight: '700',
      color: theme.colors.accent,
      letterSpacing: 0.2,
    },
    /** Kraft notebook: the day filter becomes a blue sticker with ink copy. */
    filterChipPaper: {
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.accent,
    },
    filterChipTextPaper: {
      color: theme.colors.textPrimary,
    },
    filterClose: {
      width: 18,
      height: 18,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.inputFill,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    /** Round counter right after the title: same 24px box as the overdue chip. */
    countPill: {
      height: 24,
      minWidth: 24,
      paddingHorizontal: 7,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.accentSoft,
    },
    countText: {
      fontSize: 11.5,
      fontWeight: '700',
      color: theme.colors.accent,
    },
    /** BWR: strict mono counter — red belongs to progress and debt only. */
    countPillBwr: {
      borderWidth: 1,
      borderColor: theme.colors.monoPlateBorder,
      backgroundColor: theme.colors.monoPlate,
    },
    countTextBwr: {
      color: theme.colors.textPrimary,
    },
    /** Kraft notebook: ink counter framed as a small paper pill. */
    countPillPaper: {
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    countTextPaper: {
      color: theme.colors.textPrimary,
    },
    /** Carried-over debts: one quiet plate folded above the period feed. */
    priorBlock: {
      gap: spacing.xs,
      paddingHorizontal: spacing.xs,
      paddingVertical: spacing.xxs,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.surfaceAlt,
    },
    /** The whole fold label is the toggle: chevron sits right of the count. */
    priorToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minHeight: 28,
      paddingHorizontal: spacing.xxs,
    },
    /** Long label wraps inside the plate; the chevron keeps its own width. */
    priorChevron: {
      flexShrink: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** BWR: a calm graphite fold — only its label keeps the muted red ink. */
    priorBlockBwr: {
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    /** Vesper: the strip carries its own fill, so the wrapper stays bare. */
    priorBlockVesper: {
      paddingHorizontal: 0,
      paddingVertical: 0,
      borderWidth: 0,
      backgroundColor: 'transparent',
    },
    /**
     * Warm paper: carried-over rows sit straight on the cream page under one
     * compact terracotta bookmark bar with a solid ink backplate.
     */
    priorBlockPaper: {
      gap: spacing.sm,
      paddingHorizontal: 0,
      paddingVertical: 0,
      borderRadius: 0,
      borderWidth: 0,
      borderColor: 'transparent',
      backgroundColor: theme.colors.background,
      overflow: 'visible',
    },
    /** Kraft notebook: room for the 4 px ink backplate behind the bookmark bar. */
    priorBarFrame: {
      position: 'relative',
      alignSelf: 'stretch',
      paddingRight: PAPER_PRIOR_OFFSET,
      paddingBottom: PAPER_PRIOR_OFFSET,
      overflow: 'visible',
    },
    /** Kraft notebook: solid ink duplicate shifted down-right behind the bar. */
    priorBarBackplate: {
      position: 'absolute',
      top: PAPER_PRIOR_OFFSET,
      left: PAPER_PRIOR_OFFSET,
      right: 0,
      bottom: 0,
      borderRadius: radius.sm,
      backgroundColor: theme.colors.border,
    },
    priorTogglePaper: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.sm,
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.overdueSurface,
    },
    /** Kraft notebook: press down toward the backplate without dimming the bar. */
    priorTogglePaperPressed: {
      backgroundColor: theme.colors.overdueSurface,
      transform: [
        { translateX: PAPER_PRIOR_PRESS_SHIFT },
        { translateY: PAPER_PRIOR_PRESS_SHIFT },
      ],
    },
    /** Kraft notebook: ink copy keeps strong contrast on the terracotta bar. */
    priorLabelPaper: {
      color: theme.colors.textPrimary,
    },
    /**
     * Vesper: the fold label becomes a full-width strip. A lone chip on the
     * left left the right half of the row empty, while a badge inside the
     * header could not share the line with the title, the counter and the feed
     * link on a 320–390 screen — the strip keeps all of them intact.
     */
    priorToggleVesper: {
      alignSelf: 'stretch',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.overdueBorder,
      backgroundColor: theme.colors.overdueBadgeSurface,
    },
    priorLabel: {
      flexShrink: 1,
      fontSize: 11.5,
      fontWeight: '700',
      letterSpacing: 0.1,
      color: theme.colors.overdueText,
    },
    priorList: {
      gap: spacing.xs,
    },
    priorListPaper: {
      gap: spacing.sm,
    },
    allButton: {
      minHeight: MIN_TOUCH,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      justifyContent: 'center',
      paddingHorizontal: spacing.xs,
    },
    allButtonText: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.accent,
    },
    /** Kraft notebook: the feed link reads as ink, never pastel text. */
    allButtonTextPaper: {
      color: theme.colors.textPrimary,
    },
    list: {
      gap: spacing.xs,
      /* Clears the floating "+" so the closing quote stays tappable. */
      paddingBottom: 104,
    },
    /**
     * Warm paper feed: rows sit directly on the kraft page as independent cards
     * with clear vertical air for their offset hard shadows.
     */
    paperSheet: {
      gap: spacing.sm,
      backgroundColor: theme.colors.background,
    },
    /** Empty state sits straight on the feed background: no card, no noise. */
    empty: {
      position: 'relative',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.lg,
      paddingHorizontal: spacing.md,
    },
    /** Monochrome field stretched behind the copy and the buttons. */
    dotMatrix: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** BWR: the arcs stay a barely-there 14 % layer over the black page. */
    arcField: {
      opacity: 0.14,
    },
    /** BWR: one solid brand dot marks the centre of the ring field. */
    brandDot: {
      position: 'absolute',
      top: '50%',
      left: '50%',
      width: 6,
      height: 6,
      marginTop: -3,
      marginLeft: -3,
      borderRadius: 3,
      backgroundColor: theme.colors.accent,
    },
    emptyBody: {
      alignItems: 'center',
      gap: 6,
      maxWidth: 320,
    },
    emptyTitle: {
      ...typography.label,
      fontSize: 14,
      textAlign: 'center',
      color: theme.colors.textSecondary,
    },
    emptyHint: {
      ...typography.caption,
      fontSize: 11.5,
      textAlign: 'center',
      color: theme.colors.textMuted,
    },
    emptyActions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: spacing.xs,
      marginTop: spacing.xs,
    },
    /** Full tactile buttons: card fill, hairline border, soft light shadow. */
    emptyAction: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: MIN_TOUCH,
      paddingHorizontal: 14,
      borderRadius: theme.controlRadius,
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
      ...(theme.isDark ? {} : theme.shadows.pill),
    },
    emptyActionQuiet: {
      borderColor: theme.colors.paidBorder,
    },
    emptyActionPressed: {
      opacity: 0.72,
      transform: [{ scale: 0.985 }],
    },
    emptyActionText: {
      fontSize: 12.5,
      fontWeight: '700',
      color: theme.colors.accent,
    },
    emptyActionTextQuiet: {
      color: theme.colors.paid,
    },
    /** Kraft notebook: pastel sticker fills with ink copy; no soft halo. */
    emptyActionPaper: {
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.accent,
      shadowOpacity: 0,
      shadowRadius: 0,
      elevation: 0,
    },
    emptyActionQuietPaper: {
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.paid,
      shadowOpacity: 0,
      shadowRadius: 0,
      elevation: 0,
    },
    emptyActionTextPaper: {
      color: theme.colors.textPrimary,
    },
    pressed: {
      opacity: 0.65,
    },
  });
