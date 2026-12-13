import dayjs from 'dayjs';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { CompareRangeSheet } from '@/components/CompareRangeSheet';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SegmentedControl } from '@/components/SegmentedControl';
import { usePeriodPayments } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import {
  MOTION_DURATION,
  MOTION_EASING,
  MOTION_SHIFT,
  MIN_TOUCH,
  radius,
  spacing,
  surfaceChrome,
  typography,
  useResponsive,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { monthRange } from '@/utils/calendar';
import { schedulePayments, type ScheduledPayment } from '@/utils/dateEngine';
import {
  formatCurrencyTotals,
  formatDayMonth,
  formatIncomeTotals,
  formatMoney,
  formatMonthPhrase,
  formatMonthTitle,
} from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';
import { goBackOrHome } from '@/utils/navigation';
import {
  balanceLabel,
  buildStats,
  compareExpenses,
  describeComparison,
  describeLoad,
  expenseLoad,
  expenseStructure,
  totalsByCurrency,
  type CategorySlice,
  type CompareTarget,
  type StatsSlice,
  type StretchRange,
} from '@/utils/stats';

/** Two horizons of the same picture: the active window or a whole month. */
type StatsScope = 'period' | 'month';

interface CategoryGroupProps {
  slice: CategorySlice;
  today: string;
  isOpen: boolean;
  onToggle: () => void;
}

/** "Оплачено" / "Просрочено" / "К оплате" of one occurrence. */
function occurrenceStatus(row: ScheduledPayment, today: string): string {
  if (row.occurrence.isPaid) {
    return 'Оплачено';
  }
  return row.occurrence.dueDate < today ? 'Просрочено' : 'К оплате';
}

/**
 * One line of the expense rating. A tap unfolds the payments behind the sum;
 * the block travels by opacity and a short lift only, so a long list never
 * re-lays itself out on every frame.
 */
function CategoryGroup({ slice, today, isOpen, onToggle }: CategoryGroupProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [reveal] = useState(() => new Animated.Value(isOpen ? 1 : 0));
  const percent = Math.round(slice.share * 100);
  /** Hairline width of the bar: the share, never below a visible sliver. */
  const barWidth = `${Math.max(percent, 2)}%` as `${number}%`;
  /** Paid state reads before the list unfolds: a badge or the open remainder. */
  const isSettled = slice.total > 0 && slice.remainingAmount === 0;
  const payNote = isSettled
    ? 'оплачено'
    : slice.paidAmount > 0
      ? `оплачено ${formatMoney(slice.paidAmount, slice.currency)} · осталось ${formatMoney(
          slice.remainingAmount,
          slice.currency,
        )}`
      : `осталось ${formatMoney(slice.remainingAmount, slice.currency)}`;

  useEffect(() => {
    const animation = Animated.timing(reveal, {
      toValue: isOpen ? 1 : 0,
      duration: MOTION_DURATION.reveal,
      easing: MOTION_EASING,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [isOpen, reveal]);

  const chevron = reveal.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] });
  const lift = reveal.interpolate({
    inputRange: [0, 1],
    outputRange: [MOTION_SHIFT.reveal, 0],
  });

  return (
    <View>
      <Pressable
        onPress={() => {
          hapticSelection();
          onToggle();
        }}
        accessibilityRole="button"
        accessibilityLabel={`${slice.category}, ${formatMoney(slice.total, slice.currency)}, ${percent}% расходов, ${payNote}`}
        accessibilityHint={isOpen ? 'Свернуть платежи категории' : 'Показать платежи категории'}
        accessibilityState={{ expanded: isOpen }}
        style={({ pressed }) => [styles.categoryHead, pressed && styles.pressed]}
      >
        <View style={styles.categoryTitleRow}>
          <Animated.View style={{ transform: [{ rotate: chevron }] }}>
            <ChevronRight size={13} color={theme.colors.textMuted} strokeWidth={2.6} />
          </Animated.View>
          <Text style={styles.categoryTitle} numberOfLines={1}>
            {slice.category}
          </Text>
        </View>
        <Text style={styles.categoryFigures} numberOfLines={1}>
          {`${formatMoney(slice.total, slice.currency)} · ${percent}%`}
        </Text>
      </Pressable>

      {/* The paid state sits on the bar's axis: settled groups read as one calm
          badge, partial ones name both halves of the sum. */}
      <Text
        style={[styles.categoryPayNote, isSettled ? styles.categoryPayNoteSettled : null]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
      >
        {payNote}
      </Text>

      <View style={styles.categoryTrack} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={[styles.categoryFill, { width: barWidth }]} />
      </View>

      {isOpen ? (
        <Animated.View
          style={[styles.categoryBody, { opacity: reveal, transform: [{ translateY: lift }] }]}
        >
          {slice.rows.map((row, index) => {
            const amount = row.occurrence.actualAmount ?? row.payment.amount;
            const status = occurrenceStatus(row, today);
            return (
              <View key={row.occurrence.id}>
                {index > 0 ? <View style={styles.paySeparator} /> : null}
                <View style={styles.payRow}>
                  <Text style={styles.payDate} numberOfLines={1}>
                    {formatDayMonth(row.occurrence.dueDate)}
                  </Text>
                  <Text style={styles.payTitle} numberOfLines={1}>
                    {row.payment.title}
                  </Text>
                  <View style={styles.payTrailing}>
                    <Text style={styles.payAmount} numberOfLines={1}>
                      {amount === null ? '—' : formatMoney(amount, slice.currency)}
                    </Text>
                    <Text
                      style={[
                        styles.payStatus,
                        row.occurrence.isPaid
                          ? styles.payStatusPaid
                          : row.occurrence.dueDate < today
                            ? styles.payStatusOverdue
                            : null,
                      ]}
                      numberOfLines={1}
                    >
                      {status}
                    </Text>
                  </View>
                </View>
              </View>
            );
          })}
        </Animated.View>
      ) : null}
    </View>
  );
}

/**
 * Extended statistics of the money flow: the balance of the chosen stretch,
 * the charge load of the receipts and the expense rating by category. The
 * stretch is either the active window of the feed or any whole month.
 */
export default function StatsScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const { today, range, payments, withOverrides } = usePeriodPayments();

  const [scope, setScope] = useState<StatsScope>('period');
  const [month, setMonth] = useState(() => dayjs(today).startOf('month'));
  /** Unfolded categories: a neighbour stays open, so two groups can be compared. */
  const [openKeys, setOpenKeys] = useState<Record<string, boolean>>({});
  /** Manual base of the comparison; `null` keeps the automatic one. */
  const [compareTarget, setCompareTarget] = useState<CompareTarget | null>(null);
  const [isCompareOpen, setCompareOpen] = useState(false);

  /** Bounds of the active stretch: the month on screen or the feed window. */
  const currentWindow = useMemo(
    () => (scope === 'month' ? monthRange(month) : range),
    [month, range, scope],
  );

  const rows = useMemo(
    () => schedulePayments(payments, currentWindow).map(withOverrides),
    [currentWindow, payments, withOverrides],
  );

  /** The active side of the comparison, named the way its line speaks of it. */
  const currentRange = useMemo<StretchRange>(
    () => ({
      ...currentWindow,
      label:
        scope === 'month'
          ? formatMonthPhrase(currentWindow.start)
          : `за ${formatDayMonth(currentWindow.start)} — ${formatDayMonth(currentWindow.end)}`,
    }),
    [currentWindow, scope],
  );

  /**
   * Automatic base: the month before the one on screen, or the same number of
   * days right before the active window. A custom target replaces it.
   */
  const defaultBase = useMemo<StretchRange>(() => {
    if (scope === 'month') {
      return { ...monthRange(month.subtract(1, 'month')), label: 'в прошлом месяце' };
    }
    const days = dayjs(range.end).diff(dayjs(range.start), 'day') + 1;
    const previousEnd = dayjs(range.start).subtract(1, 'day');
    return {
      start: previousEnd.subtract(days - 1, 'day').format('YYYY-MM-DD'),
      end: previousEnd.format('YYYY-MM-DD'),
      label: 'в прошлом периоде',
    };
  }, [month, range, scope]);

  /** Bounds of the base in force: a custom month, a custom range or the default. */
  const baseRange = useMemo<StretchRange>(() => {
    if (compareTarget === null) {
      return defaultBase;
    }
    if (compareTarget.kind === 'month') {
      const window = monthRange(dayjs(compareTarget.month));
      return { ...window, label: formatMonthPhrase(window.start) };
    }
    return {
      start: compareTarget.start,
      end: compareTarget.end,
      label: `за ${formatDayMonth(compareTarget.start)} — ${formatDayMonth(compareTarget.end)}`,
    };
  }, [compareTarget, defaultBase]);

  const baseRows = useMemo(
    () => schedulePayments(payments, baseRange).map(withOverrides),
    [baseRange, payments, withOverrides],
  );

  const stats = useMemo<StatsSlice>(() => buildStats(rows), [rows]);
  const baseStats = useMemo<StatsSlice>(() => buildStats(baseRows), [baseRows]);
  const load = useMemo(() => expenseLoad(stats), [stats]);
  const structure = useMemo(() => expenseStructure(stats), [stats]);
  const comparison = useMemo(
    () => compareExpenses({ range: currentRange, stats }, { range: baseRange, stats: baseStats }),
    [baseRange, baseStats, currentRange, stats],
  );

  const incomeLabel = formatIncomeTotals(totalsByCurrency(stats, 'income'));
  const expenseLabel = formatCurrencyTotals(totalsByCurrency(stats, 'expense'));
  const paidLabel = formatCurrencyTotals(totalsByCurrency(stats, 'paid'));
  const isLoaded = (stats.paid ?? 0) > 0;
  const isPositive = stats.balance !== null && stats.balance > 0;
  const isNegative = stats.balance !== null && stats.balance < 0;
  const loadWidth = `${Math.round((load?.share ?? 0) * 100)}%` as `${number}%`;
  const isMonth = scope === 'month';
  const isCustomCompare = compareTarget !== null;
  /**
   * A quiet link stands where the automatic base carries no charges: the trend
   * line still invites a pick, and only a manual base explains its emptiness.
   */
  const compareSentence =
    comparison !== null && !(!isCustomCompare && comparison.isEmptyBase)
      ? describeComparison(comparison)
      : null;
  /** An empty base is a fact, not growth: it never wears the trend arrow. */
  const compareTone =
    comparison === null || comparison.isEmptyBase || comparison.delta === 0
      ? 'quiet'
      : comparison.delta < 0
        ? 'down'
        : 'up';
  /** Trend ink: savings in emerald, growth in a calm warning, plain ink in mono. */
  const compareInk =
    compareTone === 'down'
      ? theme.variant === 'mono'
        ? theme.colors.textSecondary
        : theme.colors.emerald
      : compareTone === 'up'
        ? theme.variant === 'mono'
          ? theme.colors.textSecondary
          : theme.colors.danger
        : theme.colors.textSecondary;
  /** One bar, two segments: the repeating charges take their share first. */
  const recurringPercent = Math.round((structure?.recurringShare ?? 0) * 100);
  const recurringWidth = `${recurringPercent}%` as `${number}%`;
  const oneOffWidth = `${100 - recurringPercent}%` as `${number}%`;
  /** Month the presets count back from: the shown one or the window's own. */
  const compareAnchor = isMonth
    ? month.format('YYYY-MM-DD')
    : dayjs(range.start).startOf('month').format('YYYY-MM-DD');

  const shiftMonth = (delta: number) => {
    hapticSelection();
    setMonth((current) => current.add(delta, 'month').startOf('month'));
    setOpenKeys({});
  };

  const openCompare = () => {
    hapticSelection();
    setCompareOpen(true);
  };

  /** The first preset is exactly the automatic base, so it simply resets. */
  const pickPrevious = () => {
    setCompareTarget(null);
    setCompareOpen(false);
  };

  const pickCompareMonth = (monthIso: string) => {
    setCompareTarget({ kind: 'month', month: monthIso });
    setCompareOpen(false);
  };

  const pickCompareRange = (start: string, end: string) => {
    setCompareTarget({ kind: 'range', start, end });
    setCompareOpen(false);
  };

  const resetCompare = () => {
    hapticSelection();
    setCompareTarget(null);
  };

  return (
    <View style={styles.root}>
      <AmbientBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScreenHeader title="Статистика" onBack={goBackOrHome} />

        <ScrollView
          contentContainerStyle={[
            styles.content,
            responsive.screen,
            { paddingHorizontal: responsive.gutter },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <SegmentedControl
            accessibilityLabel="Горизонт статистики"
            options={[
              { value: 'period', label: 'Текущий период' },
              { value: 'month', label: 'Месяц' },
            ]}
            value={scope}
            onChange={(value) => {
              setScope(value);
              setOpenKeys({});
            }}
          />

          {/* One anchor under the switch: the bounds the numbers below speak for. */}
          {isMonth ? (
            <View style={styles.monthRow}>
              <Pressable
                onPress={() => shiftMonth(-1)}
                accessibilityRole="button"
                accessibilityLabel="Предыдущий месяц"
                style={({ pressed }) => [styles.monthButton, pressed && styles.pressed]}
              >
                <ChevronLeft size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />
              </Pressable>
              <Text style={styles.monthTitle} numberOfLines={1}>
                {formatMonthTitle(month.format('YYYY-MM-DD'))}
              </Text>
              <Pressable
                onPress={() => shiftMonth(1)}
                accessibilityRole="button"
                accessibilityLabel="Следующий месяц"
                style={({ pressed }) => [styles.monthButton, pressed && styles.pressed]}
              >
                <ChevronRight size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />
              </Pressable>
            </View>
          ) : (
            <Text style={styles.windowLabel} numberOfLines={1}>
              {`${formatDayMonth(range.start)} — ${formatDayMonth(range.end)}`}
            </Text>
          )}

          <View style={styles.card}>
            <Text style={styles.cardTitle}>{isMonth ? 'Баланс месяца' : 'Баланс периода'}</Text>
            <Text
              style={[
                styles.balance,
                isPositive ? styles.balancePositive : null,
                isNegative ? styles.balanceNegative : null,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              accessibilityLabel={`${isMonth ? 'Баланс месяца' : 'Баланс периода'} ${balanceLabel(stats)}`}
            >
              {balanceLabel(stats)}
            </Text>

            <View style={styles.rule} />

            <View style={styles.flowRow}>
              <View style={styles.flowColumn}>
                <Text style={styles.flowLabel} numberOfLines={1}>
                  Поступления
                </Text>
                <Text
                  style={[styles.flowValue, styles.flowIncome]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {incomeLabel}
                </Text>
              </View>

              <View style={styles.flowDivider} />

              <View style={styles.flowColumn}>
                <Text style={styles.flowLabel} numberOfLines={1}>
                  Расходы
                </Text>
                <Text
                  style={styles.flowValue}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {expenseLabel}
                </Text>
                {isLoaded ? (
                  <Text style={styles.flowNote} numberOfLines={1}>
                    {`оплачено ${paidLabel}`}
                  </Text>
                ) : null}
              </View>
            </View>

            {/* The move against the base: a tap picks another month or range. */}
            {stats.flows.length <= 1 ? (
              /* Two siblings, never a button in a button: the reset must sit
                 beside the opener, or a web tap on it would also open the sheet. */
              <View style={styles.trendRow}>
                <Pressable
                  onPress={openCompare}
                  accessibilityRole="button"
                  accessibilityLabel={
                    compareSentence !== null
                      ? `${compareSentence}. Сравнить с другим периодом`
                      : 'Сравнить с другим месяцем или периодом'
                  }
                  accessibilityHint="Открыть выбор периода сравнения"
                  style={({ pressed }) => [styles.trendMain, pressed && styles.pressed]}
                >
                  {compareTone === 'down' ? (
                    <TrendingDown size={14} color={compareInk} strokeWidth={2} />
                  ) : compareTone === 'up' ? (
                    <TrendingUp size={14} color={compareInk} strokeWidth={2} />
                  ) : null}
                  <Text
                    style={[
                      styles.trendNote,
                      compareSentence !== null ? { color: compareInk } : styles.trendLink,
                    ]}
                    numberOfLines={2}
                  >
                    {compareSentence ?? 'Сравнить с другим месяцем или периодом'}
                  </Text>
                  <ChevronDown size={15} color={theme.colors.textMuted} strokeWidth={2.2} />
                </Pressable>
                {isCustomCompare ? (
                  <Pressable
                    onPress={resetCompare}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel="Сбросить сравнение"
                    accessibilityHint="Вернуть сравнение с прошлым отрезком"
                    style={({ pressed }) => [styles.compareReset, pressed && styles.pressed]}
                  >
                    <X size={13} color={theme.colors.textMuted} strokeWidth={2.6} />
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {load !== null ? (
              <View style={styles.loadBlock}>
                <View
                  style={styles.loadTrack}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                >
                  <View
                    style={[
                      styles.loadFill,
                      load.overBy > 0 ? styles.loadFillOver : null,
                      { width: loadWidth },
                    ]}
                  />
                </View>
                <Text style={styles.loadNote} numberOfLines={2}>
                  {describeLoad(load)}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Recurring against one-off charges: one rail, two honest segments. */}
          {structure !== null ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Структура расходов</Text>
              <View
                style={styles.structureTrack}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <View style={[styles.structureRecurring, { width: recurringWidth }]} />
                <View style={[styles.structureOneOff, { width: oneOffWidth }]} />
              </View>
              <View style={styles.structureRow}>
                <View style={styles.structureColumn}>
                  <Text style={styles.structureLabel} numberOfLines={1}>
                    Регулярные
                  </Text>
                  <Text
                    style={styles.structureValue}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {`${formatMoney(structure.recurring, structure.currency)} · ${recurringPercent}%`}
                  </Text>
                </View>
                <View style={[styles.structureColumn, styles.structureColumnRight]}>
                  <Text style={styles.structureLabel} numberOfLines={1}>
                    Разовые
                  </Text>
                  <Text
                    style={styles.structureValue}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {`${formatMoney(structure.oneOff, structure.currency)} · ${
                      100 - recurringPercent
                    }%`}
                  </Text>
                </View>
              </View>
            </View>
          ) : null}

          <View style={styles.card}>
            <View style={styles.cardHeadRow}>
              <Text style={styles.cardTitle}>Расходы по категориям</Text>
              {stats.categories.length > 0 ? (
                <Text style={styles.cardBadge} numberOfLines={1}>
                  {`${stats.categories.length}`}
                </Text>
              ) : null}
            </View>

            {stats.categories.length === 0 ? (
              <Text style={styles.emptyText} numberOfLines={2}>
                {isMonth ? 'За этот месяц расходов нет' : 'За этот период расходов нет'}
              </Text>
            ) : (
              <View style={styles.rating}>
                {stats.categories.map((slice, index) => {
                  const key = `${slice.currency}:${slice.category}`;
                  return (
                    <View key={key}>
                      {index > 0 ? <View style={styles.separator} /> : null}
                      <CategoryGroup
                        slice={slice}
                        today={today}
                        isOpen={openKeys[key] === true}
                        onToggle={() =>
                          setOpenKeys((current) => ({ ...current, [key]: current[key] !== true }))
                        }
                      />
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        </ScrollView>
      </SafeAreaView>

      {isCompareOpen ? (
        <CompareRangeSheet
          scope={scope}
          anchorMonth={compareAnchor}
          selected={compareTarget}
          activeWindow={currentWindow}
          today={today}
          onPickPrevious={pickPrevious}
          onPickMonth={pickCompareMonth}
          onPickRange={pickCompareRange}
          onClose={() => setCompareOpen(false)}
        />
      ) : null}
    </View>
  );
}

const createStyles = (theme: Theme) => {
  /** Money in keeps its emerald cue; the mono palettes fall back to plain ink. */
  const positiveInk = theme.variant === 'mono' ? theme.colors.textPrimary : theme.colors.emerald;

  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    safeArea: {
      flex: 1,
    },
    content: {
      gap: spacing.sm,
      paddingBottom: spacing.xxxl,
    },
    /** The bounds of the stretch: a quiet line, never a second control. */
    windowLabel: {
      textAlign: 'center',
      fontSize: 12.5,
      fontWeight: '600',
      letterSpacing: 0.1,
      color: theme.colors.textSecondary,
    },
    monthRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
    },
    monthButton: {
      width: 38,
      height: 38,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.controlBorder,
      backgroundColor: theme.colors.controlSurface,
    },
    /** Capitalised by the style: the shared formatter speaks lowercase. */
    monthTitle: {
      flexShrink: 1,
      minWidth: 0,
      textTransform: 'capitalize',
      ...typography.headline,
      fontSize: 16,
      color: theme.colors.textPrimary,
    },
    card: {
      gap: spacing.xs,
      padding: spacing.md,
      ...surfaceChrome(theme),
      backgroundColor: theme.colors.surface,
    },
    cardHeadRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
    },
    cardTitle: {
      fontSize: 13,
      fontWeight: '600',
      letterSpacing: 0.1,
      color: theme.colors.textSecondary,
    },
    /** Count of the rating lines: a quiet companion of the title. */
    cardBadge: {
      fontSize: 11,
      fontWeight: '700',
      color: theme.colors.textMuted,
    },
    /** The one loud figure of the screen. */
    balance: {
      fontSize: 28,
      lineHeight: 34,
      fontWeight: '700',
      letterSpacing: -0.9,
      color: theme.colors.textPrimary,
    },
    balancePositive: {
      color: positiveInk,
    },
    balanceNegative: {
      color: theme.colors.danger,
    },
    rule: {
      height: 1,
      marginVertical: spacing.xxs,
      backgroundColor: theme.colors.border,
    },
    flowRow: {
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: spacing.sm,
    },
    flowColumn: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    flowDivider: {
      width: 1,
      backgroundColor: theme.colors.border,
    },
    flowLabel: {
      fontSize: 11.5,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    flowValue: {
      fontSize: 16,
      fontWeight: '700',
      letterSpacing: -0.3,
      color: theme.colors.textPrimary,
    },
    flowIncome: {
      color: positiveInk,
    },
    flowNote: {
      fontSize: 11,
      fontWeight: '500',
      color: theme.colors.textMuted,
    },
    /** Move against the base: the row holds the opener and its reset apart. */
    trendRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: spacing.xxs,
    },
    /** The tappable stretch: icon, sentence and the pick chevron. */
    trendMain: {
      flex: 1,
      minWidth: 0,
      minHeight: 28,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    trendNote: {
      flex: 1,
      minWidth: 0,
      fontSize: 11.5,
      fontWeight: '500',
      lineHeight: 15,
    },
    /** Quiet link while the automatic base carries no charges to compare with. */
    trendLink: {
      color: theme.colors.textSecondary,
      fontWeight: '600',
    },
    /** Compact reset of a custom base: one tap back to the automatic one. */
    compareReset: {
      width: 22,
      height: 22,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceAlt,
    },
    loadBlock: {
      gap: 6,
      marginTop: spacing.xxs,
    },
    loadTrack: {
      height: 4,
      borderRadius: radius.pill,
      overflow: 'hidden',
      backgroundColor: theme.colors.progressTrack,
    },
    loadFill: {
      height: '100%',
      borderRadius: radius.pill,
      backgroundColor: theme.colors.progressFill,
    },
    /** Charges outrun the receipts: the rail turns into the debt cue. */
    loadFillOver: {
      backgroundColor: theme.colors.danger,
    },
    loadNote: {
      fontSize: 11.5,
      fontWeight: '500',
      lineHeight: 15,
      color: theme.colors.textMuted,
    },
    /** Recurring against one-off charges: one rail split by their shares. */
    structureTrack: {
      height: 6,
      marginTop: spacing.xxs,
      borderRadius: radius.pill,
      overflow: 'hidden',
      flexDirection: 'row',
      backgroundColor: theme.colors.progressTrack,
    },
    structureRecurring: {
      height: '100%',
      backgroundColor: theme.colors.progressFill,
    },
    /** The second segment stays quiet: a muted slate, never a second accent. */
    structureOneOff: {
      height: '100%',
      backgroundColor: theme.colors.textMuted,
    },
    structureRow: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginTop: spacing.xxs,
    },
    structureColumn: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    structureColumnRight: {
      alignItems: 'flex-end',
    },
    structureLabel: {
      fontSize: 11.5,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    structureValue: {
      fontSize: 15,
      fontWeight: '700',
      letterSpacing: -0.2,
      color: theme.colors.textPrimary,
    },
    /** One card holds the whole rating: hairlines instead of a fence of frames. */
    rating: {
      marginTop: spacing.xxs,
    },
    separator: {
      height: 1,
      backgroundColor: theme.colors.border,
    },
    categoryHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: MIN_TOUCH,
      paddingVertical: spacing.xxs,
    },
    categoryTitleRow: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    categoryTitle: {
      flexShrink: 1,
      fontSize: 14,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    categoryFigures: {
      flexShrink: 0,
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    /** Paid state on the bar's axis: a quiet note, a settled badge when done. */
    categoryPayNote: {
      marginTop: 1,
      marginBottom: 5,
      fontSize: 10.5,
      fontWeight: '500',
      color: theme.colors.textMuted,
    },
    categoryPayNoteSettled: {
      fontWeight: '600',
      color: positiveInk,
    },
    categoryTrack: {
      height: 4,
      borderRadius: radius.pill,
      overflow: 'hidden',
      backgroundColor: theme.colors.progressTrack,
    },
    categoryFill: {
      height: '100%',
      borderRadius: radius.pill,
      backgroundColor: theme.colors.progressFill,
    },
    categoryBody: {
      marginTop: spacing.xs,
      paddingBottom: spacing.xxs,
    },
    payRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingVertical: 6,
    },
    /** Fixed date seat: the titles of one category start on one axis. */
    payDate: {
      width: 54,
      fontSize: 11.5,
      fontWeight: '600',
      color: theme.colors.textMuted,
    },
    payTitle: {
      flex: 1,
      minWidth: 0,
      fontSize: 12.5,
      fontWeight: '500',
      color: theme.colors.textPrimary,
    },
    payTrailing: {
      alignItems: 'flex-end',
      gap: 1,
    },
    payAmount: {
      fontSize: 12.5,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    payStatus: {
      fontSize: 10.5,
      fontWeight: '600',
      letterSpacing: 0.1,
      color: theme.colors.textMuted,
    },
    payStatusPaid: {
      color: positiveInk,
    },
    payStatusOverdue: {
      color: theme.colors.overdueText,
    },
    paySeparator: {
      height: 1,
      backgroundColor: theme.colors.border,
    },
    emptyText: {
      paddingVertical: spacing.sm,
      fontSize: 12.5,
      lineHeight: 17,
      fontWeight: '500',
      color: theme.colors.textMuted,
    },
    pressed: {
      opacity: 0.7,
    },
  });
};
