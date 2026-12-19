import dayjs from 'dayjs';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type ScrollViewInstance,
} from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, cardSurface, radius, spacing, useResponsive } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { useWebScrollEnhancements } from '@/hooks/useWebScrollEnhancements';
import type { Currency } from '@/types';
import { MONTHS_PICKER, formatMoney, pluralRu } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';
import { GlassBackdrop } from './GlassSurface';
import { ChoiceChip } from './ChoiceChip';
import { SelectTrigger } from './SelectTrigger';
import {
  compareExpenseLabel,
  stretchMoney,
  stretchPaid,
  type ChartStretch,
  type StatsSlice,
  type WeekSpan,
} from '@/utils/stats';

/** Tallest column of the chart; every other bar scales against it. */
const CHART_HEIGHT = 108;
/** Columns the viewport seats side by side; the rest of the history scrolls. */
const VISIBLE_COLUMNS = 5;
/** Narrowest column that still fits a two-bar pair and a date caption. */
const COLUMN_MIN = 44;
/** Air between two columns; the width of one column is measured from it. */
const COLUMN_GAP = 6;
/** Side breathing room in the chart viewport so edge captions frame cleanly. */
const CHART_EDGE_PAD = spacing.xxs;
/** Below this window width the payroll pill drops «числа» to keep one line. */
const COMPACT_CYCLE_WIDTH = 380;
/** Floor for three summary columns plus their gaps and dividers. */
const FIGURE_COLUMNS_MIN = 480;
/** Amount size on wide columns; width estimates scale from it. */
const FIGURE_VALUE_SIZE = 22;
/** Tabular glyphs of the amount face average this share of its size. */
const FIGURE_GLYPH_EM = 0.64;
/** Grouping spaces are much narrower than digits. */
const FIGURE_SPACE_EM = 0.3;

/** Estimates the single-line width of a formatted amount in em units. */
function amountWidthEm(text: string): number {
  let em = 0;
  for (const char of text) {
    em += char === '\u00A0' || char === ' ' ? FIGURE_SPACE_EM : FIGURE_GLYPH_EM;
  }
  return em;
}
/** «1 неделя», «2 недели», «3 недели», «4 недели»: count with its noun. */
function weekSpanLabelFor(count: number): string {
  return `${count} ${pluralRu(count, ['неделя', 'недели', 'недель'])}`;
}

/** Week spans offered inside the chart header dropdown. */
const WEEK_SPAN_OPTIONS: readonly { value: WeekSpan; label: string }[] = [
  { value: 'week', label: weekSpanLabelFor(1) },
  { value: 'twoWeeks', label: weekSpanLabelFor(2) },
  { value: 'threeWeeks', label: weekSpanLabelFor(3) },
  { value: 'fourWeeks', label: weekSpanLabelFor(4) },
];

interface StatsBarChartProps {
  /** Visible stretches, oldest first: the last one holds today. */
  series: readonly { stretch: ChartStretch; stats: StatsSlice }[];
  /** Currency the columns speak; other currencies stay out of the sums. */
  currency: Currency;
  selectedKey: string | null;
  onSelect: (key: string) => void;
  /** Quiet line under the chart: other currencies or the empty state. */
  note: string | null;
  /** Week span when the top scale is week; `null` on month and year. */
  weekSpan: WeekSpan | null;
  onWeekSpanChange: (span: WeekSpan) => void;
  /** Payroll pill shows on the month scale; week mode owns the header slot. */
  showCycleControl: boolean;
  /** Saved payroll start day (1..28) shown inside the pill. */
  cycleStartDay: number;
  onCyclePress: () => void;
}

/** A column never reads as zero: an empty stretch keeps a 2 px stub. */
function barHeight(value: number, max: number): number {
  if (value <= 0 || max <= 0) {
    return 2;
  }
  return Math.max(4, Math.round((value / max) * CHART_HEIGHT));
}

/**
 * Dynamics of the chosen scale: side-by-side columns of money in and money
 * out over the whole history of the book. The viewport seats five columns and
 * the rest scrolls; a tap of a whole column — bars or caption — moves the
 * breakdown card below to that stretch, and the arrows by the stretch name
 * walk one neighbour at a time, keeping the pick in sight. The strip opens on
 * the current stretch, pinned to its right edge. The date itself opens a
 * month wheel, so a year-old stretch is two taps away instead of a long drag,
 * and a «Сегодня» pill brings the pick back to the present.
 */
export function StatsBarChart({
  series,
  currency,
  selectedKey,
  onSelect,
  note,
  weekSpan,
  onWeekSpanChange,
  showCycleControl,
  cycleStartDay,
  onCyclePress,
}: StatsBarChartProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const attachScroll = useWebScrollEnhancements('horizontal');
  const setScrollRef = useCallback((instance: ScrollViewInstance | null) => {
    scrollRef.current = instance;
    attachScroll(instance);
  }, [attachScroll]);
  /** Measured width of the chart viewport: columns share it instead of a fixed seat. */
  const [trackWidth, setTrackWidth] = useState(0);
  const isMono = theme.variant === 'mono';
  const windowWidth = useWindowDimensions().width;
  const [summaryWidth, setSummaryWidth] = useState<number | null>(null);
  /** Before the first layout the window minus gutters stands in for the card. */
  const fallbackSummaryWidth = Math.max(
    0,
    Math.min(windowWidth, responsive.contentMaxWidth) - responsive.gutter * 2,
  );
  /** Widest amount string across the series keeps column/row choice stable. */
  const longestFigureEm = series.reduce((top, entry) => {
    const entryMoney = stretchMoney(entry.stats, currency);
    return Math.max(
      top,
      amountWidthEm(formatMoney(entryMoney.income, currency)),
      amountWidthEm(formatMoney(entryMoney.expense, currency)),
      amountWidthEm(formatMoney(entryMoney.balance, currency)),
    );
  }, 0);
  /** Three equal columns, two gaps, two dividers and a small side breather. */
  const figureColumnsMin = Math.max(
    FIGURE_COLUMNS_MIN,
    longestFigureEm * FIGURE_VALUE_SIZE * 3 + spacing.md * 2 + 2 + spacing.xs,
  );
  const showFigureColumns = (summaryWidth ?? fallbackSummaryWidth) >= figureColumnsMin;
  const handleSummaryLayout = (event: LayoutChangeEvent) => {
    const { width } = event.nativeEvent.layout;
    if (width > 0) {
      setSummaryWidth(width);
    }
  };
  const isCompactCycle = windowWidth < COMPACT_CYCLE_WIDTH;
  const cycleLabel = isCompactCycle
    ? `С ${cycleStartDay}-го`
    : `С ${cycleStartDay}-го числа`;
  const weekSpanLabel =
    weekSpan === null
      ? ''
      : (WEEK_SPAN_OPTIONS.find((option) => option.value === weekSpan)?.label ?? '');

  const selected =
    series.find((entry) => entry.stretch.key === selectedKey) ??
    series[series.length - 1] ??
    null;
  const selectedIndex = selected === null ? -1 : series.indexOf(selected);
  const previous = selectedIndex > 0 ? series[selectedIndex - 1] ?? null : null;
  const money = selected === null ? null : stretchMoney(selected.stats, currency);
  const previousExpense = previous === null ? 0 : stretchMoney(previous.stats, currency).expense;
  const max = series.reduce((top, entry) => {
    const entryMoney = stretchMoney(entry.stats, currency);
    return Math.max(top, entryMoney.income, entryMoney.expense);
  }, 0);
  /** Settled charges of the picked stretch, printed under the expense figure. */
  const paid = selected === null ? 0 : stretchPaid(selected.stats, currency);
  /** Columns are sized for five seats; the rest of the history scrolls away. */
  const columnWidth =
    trackWidth > 0
      ? Math.max(
          COLUMN_MIN,
          (trackWidth - CHART_EDGE_PAD * 2 - COLUMN_GAP * (VISIBLE_COLUMNS - 1)) /
            VISIBLE_COLUMNS,
        )
      : COLUMN_MIN;
  /** Exact strip width from the render geometry, including both edge gutters. */
  const stripBox =
    series.length > 0
      ? series.length * columnWidth + (series.length - 1) * COLUMN_GAP + CHART_EDGE_PAD * 2
      : 0;
  const canStepBack = selectedIndex > 0;
  const canStepForward = selectedIndex >= 0 && selectedIndex < series.length - 1;

  /**
   * Pins the strip to the newest column once both boxes are known. Android
   * reports the fresh content width before the native scroll view relaid out,
   * so `scrollToEnd` lands mid-history; an explicit offset from the reported
   * width is exact. The effect catches whichever of the two sizes arrives last.
   */
  const pinToEnd = useCallback((stripBox: number, viewport: number) => {
    if (stripBox <= 0 || viewport <= 0) {
      return;
    }
    scrollRef.current?.scrollTo({
      x: Math.max(0, stripBox - viewport),
      animated: false,
    });
  }, []);

  useEffect(() => {
    pinToEnd(stripBox, trackWidth);
  }, [pinToEnd, stripBox, trackWidth]);

  /** Scrolls a column into the middle of the viewport as the arrows walk. */
  const revealColumn = (index: number) => {
    if (trackWidth <= 0) {
      return;
    }
    const pitch = columnWidth + COLUMN_GAP;
    const maxX = Math.max(0, stripBox - trackWidth);
    const centered =
      CHART_EDGE_PAD + index * pitch + columnWidth / 2 - trackWidth / 2;
    scrollRef.current?.scrollTo({
      x: Math.min(Math.max(centered, 0), maxX),
      animated: true,
    });
  };

  /** Steps the picked column one neighbour towards the past or the present. */
  const step = (delta: number) => {
    const next = series[selectedIndex + delta];
    if (next === undefined) {
      return;
    }
    hapticSelection();
    setPickerOpen(false);
    setWeekPickerOpen(false);
    onSelect(next.stretch.key);
    revealColumn(selectedIndex + delta);
  };

  /** Any pick but the newest one keeps the «Сегодня» pill on the header. */
  const isPastPick = selectedIndex >= 0 && selectedIndex < series.length - 1;

  /** Compact pickers: 3×4 month wheel under the date, week span under the header pill. */
  const [pickerOpen, setPickerOpen] = useState(false);
  const [weekPickerOpen, setWeekPickerOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => dayjs().year());
  /** Switching scale rebuilds the history, so both popovers close. */
  useEffect(() => {
    setPickerOpen(false);
    setWeekPickerOpen(false);
  }, [weekSpan]);
  const firstStretch = series[0]?.stretch ?? null;
  const lastStretch = series[series.length - 1]?.stretch ?? null;
  const minYear = firstStretch === null ? pickerYear : dayjs(firstStretch.start).year();
  const maxYear = lastStretch === null ? pickerYear : dayjs(lastStretch.end).year();
  /** A parked year falls back into the rebuilt history after a scale change. */
  const wheelYear = Math.min(Math.max(pickerYear, minYear), maxYear);
  const pickedYear = selected === null ? null : dayjs(selected.stretch.start).year();
  const pickedMonth = selected === null ? null : dayjs(selected.stretch.start).month();
  const currentYear = lastStretch === null ? null : dayjs(lastStretch.end).year();
  const currentMonth = lastStretch === null ? null : dayjs(lastStretch.end).month();

  /**
   * One cell of the wheel: a month the built history actually covers. The
   * oldest stretch may start mid-month, so a cell maps to the first stretch
   * that overlaps it instead of demanding the very first day.
   */
  const monthCells = useMemo(() => {
    return [0, 1, 2, 3].map((row) =>
      MONTHS_PICKER.slice(row * 3, row * 3 + 3).map((label, column) => {
        const index = row * 3 + column;
        // Local midnights, not month arithmetic: a 31st must not leak forward.
        const start = dayjs(new Date(wheelYear, index, 1)).format('YYYY-MM-DD');
        const end = dayjs(new Date(wheelYear, index + 1, 0)).format('YYYY-MM-DD');
        const target = series.findIndex(
          (entry) => entry.stretch.end >= start && entry.stretch.start <= end,
        );
        return { label, index, target };
      }),
    );
  }, [wheelYear, series]);

  const openPicker = () => {
    hapticSelection();
    if (!pickerOpen && pickedYear !== null) {
      setPickerYear(pickedYear);
    }
    setPickerOpen((current) => !current);
    setWeekPickerOpen(false);
  };

  /** Header week-count pill: opens the compact 1–4 weeks picker. */
  const toggleWeekPicker = () => {
    hapticSelection();
    setWeekPickerOpen((current) => !current);
    setPickerOpen(false);
  };

  const shiftPickerYear = (delta: number) => {
    hapticSelection();
    setPickerYear(Math.min(Math.max(wheelYear + delta, minYear), maxYear));
  };

  /** Month tap: jumps to the stretch that holds that month, pick in sight. */
  const pickMonth = (target: number) => {
    const entry = series[target];
    if (entry === undefined) {
      return;
    }
    hapticSelection();
    setPickerOpen(false);
    setWeekPickerOpen(false);
    onSelect(entry.stretch.key);
    revealColumn(target);
  };

  /** One tap back to the present: the pick lands on the newest stretch. */
  const goToday = () => {
    if (lastStretch === null) {
      return;
    }
    hapticSelection();
    setPickerOpen(false);
    setWeekPickerOpen(false);
    onSelect(lastStretch.key);
    scrollRef.current?.scrollToEnd({ animated: true });
  };

  /** Money in keeps its emerald cue; mono palettes fall back to their ink. */
  const incomeFill = isMono ? theme.colors.textSecondary : theme.colors.positive;
  const expenseFill = isMono ? theme.colors.monoPrimary : theme.colors.danger;

  /** Delta speaks only when the previous stretch actually had charges. */
  const deltaText =
    money === null || previousExpense <= 0
      ? null
      : money.expense === previousExpense
        ? 'Расходы на том же уровне, что и в прошлом отрезке'
        : `${compareExpenseLabel(money.expense - previousExpense, currency)}, чем в прошлом отрезке`;

  /** Labels already name the direction, so only a negative balance keeps a sign. */
  const incomeValue =
    money !== null && money.income > 0
      ? formatMoney(money.income, currency)
      : formatMoney(0, currency);
  const expenseValue =
    money !== null && money.expense > 0
      ? formatMoney(money.expense, currency)
      : formatMoney(0, currency);
  const balanceValue =
    money === null ? formatMoney(0, currency) : formatMoney(money.balance, currency);
  const balanceTone =
    money !== null && money.balance > 0
      ? styles.incomeInk
      : money !== null && money.balance < 0
        ? styles.expenseInk
        : null;

  return (
    <View style={styles.card}>
      <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
      <View style={styles.cardHeadRow}>
        <Text style={styles.cardTitle} numberOfLines={1}>
          Динамика
        </Text>
        <View style={styles.cardHeadActions}>
          {isPastPick ? (
            <ChoiceChip
              label="Сегодня"
              size="md"
              haptic={false}
              onPress={goToday}
              accessibilityLabel="Сегодня"
              accessibilityHint="Вернуть выбор на текущий отрезок"
            />
          ) : null}
          {weekSpan !== null ? (
            <SelectTrigger
              label={weekSpanLabel}
              onPress={toggleWeekPicker}
              expanded={weekPickerOpen}
              accessibilityLabel={`Длина периода: ${weekSpanLabel}`}
              accessibilityHint="Открыть выбор количества недель"
              style={styles.cyclePill}
            />
          ) : showCycleControl ? (
            <SelectTrigger
              label={cycleLabel}
              onPress={onCyclePress}
              leading={
                <CalendarDays size={13} color={theme.colors.textSecondary} strokeWidth={2.2} />
              }
              accessibilityLabel={`Начало расчётного месяца: ${cycleLabel}`}
              accessibilityHint="Открыть выбор дня начала расчётного месяца"
              style={styles.cyclePill}
              labelStyle={isCompactCycle ? styles.cyclePillTextCompact : undefined}
            />
          ) : null}
        </View>
      </View>

      <View style={styles.headNav}>
        <Pressable
          onPress={() => step(-1)}
          disabled={!canStepBack}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Предыдущий отрезок"
          accessibilityState={{ disabled: !canStepBack }}
          style={({ pressed }) => [
            styles.stepButton,
            !canStepBack && styles.stepButtonOff,
            pressed && styles.pressed,
          ]}
        >
          <ChevronLeft size={17} color={theme.colors.textSecondary} strokeWidth={2.4} />
        </Pressable>
        {/* Fixed 156 px button around the label and its caret: both arrows
            hold one x on any name, and the label stays optically centred. */}
        <Pressable
          onPress={openPicker}
          hitSlop={{ top: 8, bottom: 8 }}
          accessibilityRole="button"
          accessibilityLabel={`${selected?.stretch.label ?? ''}, выбрать месяц и год`}
          accessibilityHint="Открыть выбор месяца и года"
          accessibilityState={{ expanded: pickerOpen }}
          style={({ pressed }) => [styles.dateButton, pressed && styles.pressed]}
        >
          <Text style={styles.cardCaption} numberOfLines={1}>
            {selected?.stretch.label ?? ''}
          </Text>
          <View style={[styles.dateChevron, pickerOpen && styles.dateChevronOpen]}>
            <ChevronDown size={13} color={theme.colors.textMuted} strokeWidth={2.4} />
          </View>
        </Pressable>
        <Pressable
          onPress={() => step(1)}
          disabled={!canStepForward}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Следующий отрезок"
          accessibilityState={{ disabled: !canStepForward }}
          style={({ pressed }) => [
            styles.stepButton,
            !canStepForward && styles.stepButtonOff,
            pressed && styles.pressed,
          ]}
        >
          <ChevronRight size={17} color={theme.colors.textSecondary} strokeWidth={2.4} />
        </Pressable>
      </View>

      {weekPickerOpen && weekSpan !== null ? (
        <View style={styles.picker}>
          <Text style={styles.pickerSpanTitle}>Длина периода</Text>
          <View style={styles.pickerSpanRow}>
            {WEEK_SPAN_OPTIONS.map((option) => (
              <ChoiceChip
                key={option.value}
                label={option.label}
                selected={option.value === weekSpan}
                onPress={() => {
                  setWeekPickerOpen(false);
                  onWeekSpanChange(option.value);
                }}
                accessibilityLabel={option.label}
                accessibilityHint="Пересчитать график с этой длиной периода"
              />
            ))}
          </View>
        </View>
      ) : null}

      {pickerOpen ? (
        <View style={styles.picker}>
          <View style={styles.pickerYearRow}>
            <Pressable
              onPress={() => shiftPickerYear(-1)}
              disabled={wheelYear <= minYear}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Предыдущий год"
              accessibilityState={{ disabled: wheelYear <= minYear }}
              style={({ pressed }) => [
                styles.pickerNav,
                wheelYear <= minYear && styles.stepButtonOff,
                pressed && styles.pressed,
              ]}
            >
              <ChevronLeft size={16} color={theme.colors.textSecondary} strokeWidth={2.4} />
            </Pressable>
            <Text style={styles.pickerYear} numberOfLines={1}>
              {wheelYear}
            </Text>
            <Pressable
              onPress={() => shiftPickerYear(1)}
              disabled={wheelYear >= maxYear}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Следующий год"
              accessibilityState={{ disabled: wheelYear >= maxYear }}
              style={({ pressed }) => [
                styles.pickerNav,
                wheelYear >= maxYear && styles.stepButtonOff,
                pressed && styles.pressed,
              ]}
            >
              <ChevronRight size={16} color={theme.colors.textSecondary} strokeWidth={2.4} />
            </Pressable>
          </View>

          <View style={styles.pickerGrid}>
            {monthCells.map((row, rowIndex) => (
              <View key={`month-row-${rowIndex}`} style={styles.pickerRow}>
                {row.map((cell) => {
                  const isSelected = pickedYear === wheelYear && pickedMonth === cell.index;
                  const isCurrent = currentYear === wheelYear && currentMonth === cell.index;
                  /** Months older than the built history have nowhere to jump. */
                  const isCovered = cell.target >= 0;
                  return (
                    <Pressable
                      key={cell.label}
                      onPress={() => pickMonth(cell.target)}
                      disabled={!isCovered}
                      accessibilityRole="button"
                      accessibilityLabel={`${cell.label}, ${wheelYear}`}
                      accessibilityState={{ selected: isSelected, disabled: !isCovered }}
                      style={({ pressed }) => [
                        styles.pickerCell,
                        isCurrent && styles.pickerCellCurrent,
                        isSelected && styles.pickerCellSelected,
                        !isCovered && styles.pickerCellOff,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.pickerCellText,
                          isCurrent && styles.pickerCellTextCurrent,
                          isSelected && styles.pickerCellTextSelected,
                        ]}
                        numberOfLines={1}
                      >
                        {cell.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <View onLayout={handleSummaryLayout}>
        {showFigureColumns ? (
          <View style={styles.figuresWide}>
            <View style={styles.figureBlock}>
              <Text style={styles.figureLabel}>Поступления</Text>
              <Text
                style={[styles.figureValue, styles.figureValueWide, styles.incomeInk]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
              >
                {incomeValue}
              </Text>
            </View>
            <View style={styles.figureDividerWide} />
            <View style={styles.figureBlock}>
              <Text style={styles.figureLabel}>Расходы</Text>
              <Text
                style={[styles.figureValue, styles.figureValueWide, styles.expenseInk]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
              >
                {expenseValue}
              </Text>
              {money !== null && money.expense > 0 ? (
                <Text style={styles.figureNote}>{`оплачено ${formatMoney(paid, currency)}`}</Text>
              ) : null}
            </View>
            <View style={styles.figureDividerWide} />
            <View style={styles.figureBlock}>
              <Text style={styles.figureLabel}>Остаток</Text>
              <Text
                style={[styles.figureValue, styles.figureValueWide, balanceTone]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
              >
                {balanceValue}
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.figures}>
            <View style={styles.figureRow}>
              <Text style={styles.figureLabel}>Поступления</Text>
              <Text
                style={[styles.figureValue, styles.incomeInk]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
              >
                {incomeValue}
              </Text>
            </View>
            <View style={styles.figureDivider} />
            <View style={styles.figureRow}>
              <View style={styles.figureLabelGroup}>
                <Text style={styles.figureLabel}>Расходы</Text>
                {money !== null && money.expense > 0 ? (
                  <Text style={styles.figureNote}>{`оплачено ${formatMoney(paid, currency)}`}</Text>
                ) : null}
              </View>
              <Text
                style={[styles.figureValue, styles.expenseInk]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
              >
                {expenseValue}
              </Text>
            </View>
            <View style={styles.figureDivider} />
            <View style={styles.figureRow}>
              <Text style={styles.figureLabel}>Остаток</Text>
              <Text
                style={[styles.figureValue, balanceTone]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
              >
                {balanceValue}
              </Text>
            </View>
          </View>
        )}
      </View>

      {deltaText !== null ? (
        <Text style={styles.deltaNote} numberOfLines={2}>
          {deltaText}
        </Text>
      ) : null}

      <ScrollView
        ref={setScrollRef}
        horizontal
        scrollEnabled={true}
        nestedScrollEnabled={true}
        decelerationRate="normal"
        showsHorizontalScrollIndicator={false}
        onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
        onContentSizeChange={() => pinToEnd(stripBox, trackWidth)}
        contentContainerStyle={styles.chartRow}
      >
        {series.map((entry) => {
          const entryMoney = stretchMoney(entry.stats, currency);
          const isSelected = entry.stretch.key === selected?.stretch.key;
          return (
            <Pressable
              key={entry.stretch.key}
              onPress={() => {
                hapticSelection();
                setPickerOpen(false);
                setWeekPickerOpen(false);
                onSelect(entry.stretch.key);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${entry.stretch.label}: поступления ${formatMoney(
                entryMoney.income,
                currency,
              )}, расходы ${formatMoney(entryMoney.expense, currency)}`}
              accessibilityHint="Показать структуру этого отрезка"
              style={({ pressed }) => [
                styles.column,
                { width: columnWidth },
                pressed && styles.pressed,
              ]}
            >
              <View style={[styles.bars, !isSelected && styles.barsMuted]}>
                <View
                  style={[
                    styles.bar,
                    {
                      height: barHeight(entryMoney.income, max),
                      backgroundColor: incomeFill,
                    },
                  ]}
                />
                <View
                  style={[
                    styles.bar,
                    {
                      height: barHeight(entryMoney.expense, max),
                      backgroundColor: expenseFill,
                    },
                  ]}
                />
              </View>
              <Text
                style={[styles.columnCaption, isSelected && styles.columnCaptionSelected]}
                numberOfLines={1}
              >
                {entry.stretch.shortLabel}
              </Text>
              {/* Every column reserves the tick seat, so the bars share one baseline. */}
              <View style={[styles.captionTick, !isSelected && styles.captionTickHidden]} />
            </Pressable>
          );
        })}
      </ScrollView>

      {note !== null ? (
        <Text style={styles.note} numberOfLines={2}>
          {note}
        </Text>
      ) : null}
    </View>
  );
}

const createStyles = (theme: Theme) => {
  const isLightMinimal = theme.id === 'light-minimal';
  /** Mono themes and kraft keep plain ink for money in; the accent marks money out. */
  const incomeInk =
    theme.variant === 'mono' || isLightMinimal ? theme.colors.textPrimary : theme.colors.emerald;
  const expenseInk =
    theme.variant === 'mono' || isLightMinimal ? theme.colors.textPrimary : theme.colors.danger;
  const isVellum = theme.id === 'vellum';
  /** Vellum and kraft hairlines stay finer and neutral over the bare page. */
  const hairline = isVellum || isLightMinimal ? theme.colors.divider : theme.colors.border;

  return StyleSheet.create({
    card: {
      gap: isVellum ? spacing.sm : spacing.xs,
      padding: spacing.md,
      ...(isLightMinimal
        ? {
            /** Kraft notebook: open block sitting straight on the page, closed by a hairline. */
            paddingHorizontal: 0,
            paddingTop: 0,
            paddingBottom: spacing.sm,
            backgroundColor: 'transparent',
            borderBottomWidth: 1,
            borderBottomColor: hairline,
          }
        : cardSurface(theme)),
    },
    cardHeadRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
      /** Pills fit without moving the nav row below. */
      minHeight: 32,
    },
    cardTitle: {
      flexShrink: 1,
      minWidth: 0,
      fontSize: 13,
      fontWeight: '600',
      letterSpacing: 0.1,
      color: theme.colors.textSecondary,
    },
    /** Right-aligned actions keep their intrinsic width, pinned to the edge. */
    cardHeadActions: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 6,
      flexShrink: 0,
    },
    /** Payroll anchor pill keeps its intrinsic width beside the chart title. */
    cyclePill: {
      flexShrink: 0,
    },
    /** On phones the payroll label steps down so the compact caption never clips. */
    cyclePillTextCompact: {
      fontSize: 11.5,
    },
    /** Date of the picked stretch framed by the two history arrows. */
    headNav: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xxs,
    },
    /** 28×28 plate: a compact arrow around the stretch name. */
    stepButton: {
      width: 28,
      height: 28,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** The past edge and the present edge read as muted, not as a dead colour. */
    stepButtonOff: {
      opacity: 0.3,
    },
    /** The date itself opens the wheel: one fixed seat, label centred on it. */
    dateButton: {
      width: 156,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xxs,
      height: 32,
      borderRadius: radius.pill,
    },
    dateChevron: {
      width: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** Open wheel: the caret flips so the date reads as a pressed control. */
    dateChevronOpen: {
      transform: [{ rotate: '180deg' }],
    },
    cardCaption: {
      flexShrink: 1,
      minWidth: 0,
      fontSize: 11,
      fontWeight: '600',
      color: theme.colors.textMuted,
    },
    /** Month wheel of the date: a year stepper over the same 3×4 grid. */
    picker: {
      gap: spacing.xs,
      paddingTop: spacing.xxs,
    },
    pickerSpanTitle: {
      fontSize: 11,
      fontWeight: '600',
      color: theme.colors.textMuted,
    },
    pickerSpanRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: spacing.xs,
    },
    pickerYearRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
    },
    pickerNav: {
      width: 32,
      height: 32,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: isLightMinimal ? theme.borderWidth : 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    /** Tabular year: the strokes of four digits never move the stepper. */
    pickerYear: {
      minWidth: 52,
      textAlign: 'center',
      fontSize: 14,
      fontWeight: '700',
      letterSpacing: 0.2,
      fontVariant: ['tabular-nums'],
      color: theme.colors.textPrimary,
    },
    pickerGrid: {
      gap: spacing.xxs,
    },
    pickerRow: {
      flexDirection: 'row',
      gap: spacing.xxs,
    },
    pickerCell: {
      flex: 1,
      minWidth: 0,
      minHeight: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: theme.controlRadius,
      borderWidth: isLightMinimal ? theme.borderWidth : 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surfaceAlt,
    },
    /** Current month of the device: a quiet accent ring, not a fill. */
    pickerCellCurrent: {
      borderColor: theme.colors.accent,
    },
    /** Month holding the picked stretch: the strong seat of the wheel. */
    pickerCellSelected: {
      borderColor: isLightMinimal ? theme.colors.border : theme.colors.accentBorder,
      ...(isLightMinimal ? { borderWidth: theme.borderWidth } : {}),
      backgroundColor: isLightMinimal ? theme.colors.accent : theme.colors.accentSoft,
      ...(theme.controlGlow ? { boxShadow: `0 4px 16px ${theme.controlGlow}` } : {}),
    },
    /** Older than the built history: a cell that has nowhere to jump. */
    pickerCellOff: {
      opacity: 0.35,
    },
    pickerCellText: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    pickerCellTextCurrent: {
      color: isLightMinimal ? theme.colors.textPrimary : theme.colors.accent,
      ...(isLightMinimal ? { fontWeight: '700' } : {}),
    },
    pickerCellTextSelected: {
      color: isLightMinimal ? theme.colors.textPrimary : theme.colors.accent,
      fontWeight: '700',
    },
    /** Narrow phones: full-width stacked lines keep long sums readable. */
    figures: {
      gap: spacing.xs,
    },
    /** Wide screens: three summary columns side by side in one row. */
    figuresWide: {
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: spacing.md,
    },
    figureBlock: {
      flex: 1,
      minWidth: 0,
      gap: spacing.xxs,
    },
    figureDividerWide: {
      width: 1,
      backgroundColor: hairline,
    },
    /** Full-width figure line: label on the left, tabular sum on the right. */
    figureRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    figureLabelGroup: {
      flexShrink: 1,
      minWidth: 0,
      gap: 1,
    },
    figureDivider: {
      height: 1,
      backgroundColor: hairline,
    },
    figureLabel: {
      fontSize: 13,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    figureValue: {
      flexShrink: 0,
      textAlign: 'right',
      fontSize: 20,
      fontWeight: '700',
      letterSpacing: -0.6,
      fontVariant: ['tabular-nums'],
      color: theme.colors.textPrimary,
    },
    /** Wide seat: three roomy columns, so the sums grow instead of hugging a seam. */
    figureValueWide: {
      textAlign: 'left',
      fontSize: 22,
      letterSpacing: -0.5,
    },
    /** Quiet facts under a figure: the settled part of the charges. */
    figureNote: {
      fontSize: 11,
      fontWeight: '500',
      color: theme.colors.textMuted,
    },
    incomeInk: {
      color: incomeInk,
    },
    expenseInk: {
      color: expenseInk,
    },
    deltaNote: {
      marginTop: 1,
      fontSize: 11,
      fontWeight: '500',
      lineHeight: 15,
      color: theme.colors.textMuted,
    },
    chartRow: {
      flexGrow: 1,
      minHeight: CHART_HEIGHT + 32,
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: COLUMN_GAP,
      paddingHorizontal: CHART_EDGE_PAD,
      marginTop: spacing.xxs,
    },
    column: {
      alignItems: 'center',
      gap: 4,
      paddingTop: 4,
      paddingBottom: 2,
      borderRadius: radius.sm,
    },
    bars: {
      height: CHART_HEIGHT,
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 4,
    },
    /** Columns of the neighbours step back, so the picked one reads at once. */
    barsMuted: {
      opacity: 0.38,
    },
    bar: {
      width: 12,
      borderTopLeftRadius: 6,
      borderTopRightRadius: 6,
    },
    columnCaption: {
      fontSize: 10,
      fontWeight: '600',
      color: theme.colors.textMuted,
    },
    columnCaptionSelected: {
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    /** Accent dash under the picked caption; a transparent twin keeps the row level. */
    captionTick: {
      width: 16,
      height: 2,
      borderRadius: radius.pill,
      backgroundColor: isLightMinimal ? theme.colors.border : theme.colors.accent,
    },
    captionTickHidden: {
      backgroundColor: 'transparent',
    },
    note: {
      marginTop: 1,
      fontSize: 10.5,
      fontWeight: '500',
      lineHeight: 14,
      color: theme.colors.textMuted,
    },
    pressed: {
      opacity: 0.7,
    },
  });
};
