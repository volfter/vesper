import dayjs from 'dayjs';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react-native';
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
import { AppIconButton } from './AppIconButton';
import { CaptionTrigger } from './CaptionTrigger';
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

/** Самая высокая колонка графика; все остальные столбцы масштабируются от неё. */
const CHART_HEIGHT = 108;
/** Столбцы, которые вьюпорт вмещает рядом; остальная история прокручивается. */
const VISIBLE_COLUMNS = 5;
/** Самая узкая колонка, всё ещё вмещающая пару из двух столбиков и подпись даты. */
const COLUMN_MIN = 44;
/** Воздух между колонками; ширина одной колонки считается от него. */
const COLUMN_GAP = 6;
/** Боковой воздух во вьюпорте графика, чтобы крайние подписи обрамлялись аккуратно. */
const CHART_EDGE_PAD = spacing.xxs;
/** Ниже этой ширины окна пилюля расчётного периода убирает «числа», чтобы остаться в одну строку. */
const COMPACT_CYCLE_WIDTH = 380;
/** Минимум для трёх колонок сводки плюс их зазоры и разделители. */
const FIGURE_COLUMNS_MIN = 480;
/** Размер суммы на широких колонках; оценки ширины масштабируются от него. */
const FIGURE_VALUE_SIZE = 22;
/** Табличные глифы гарнитуры суммы в среднем занимают эту долю её размера. */
const FIGURE_GLYPH_EM = 0.64;
/** Пробелы группировки намного уже цифр. */
const FIGURE_SPACE_EM = 0.3;

/** Оценивает однострочную ширину отформатированной суммы в единицах em. */
function amountWidthEm(text: string): number {
  let em = 0;
  for (const char of text) {
    em += char === '\u00A0' || char === ' ' ? FIGURE_SPACE_EM : FIGURE_GLYPH_EM;
  }
  return em;
}
/** «1 неделя», «2 недели», «3 недели», «4 недели»: число с существительным. */
function weekSpanLabelFor(count: number): string {
  return `${count} ${pluralRu(count, ['неделя', 'недели', 'недель'])}`;
}

/** Недельные отрезки, предложенные рядом пилюль над карточкой графика. */
const WEEK_SPAN_OPTIONS: readonly { value: WeekSpan; label: string }[] = [
  { value: 'week', label: weekSpanLabelFor(1) },
  { value: 'twoWeeks', label: weekSpanLabelFor(2) },
  { value: 'threeWeeks', label: weekSpanLabelFor(3) },
  { value: 'fourWeeks', label: weekSpanLabelFor(4) },
];

interface StatsBarChartProps {
  /** Видимые отрезки, от старых к новым: последний содержит сегодня. */
  series: readonly { stretch: ChartStretch; stats: StatsSlice }[];
  /** Валюта, о которой говорят колонки; другие валюты не входят в суммы. */
  currency: Currency;
  selectedKey: string | null;
  onSelect: (key: string) => void;
  /** Тихая строка под графиком: другие валюты или пустое состояние. */
  note: string | null;
  /** Недельный отрезок, когда верхний масштаб — неделя; `null` на месяце и годе. */
  weekSpan: WeekSpan | null;
  onWeekSpanChange: (span: WeekSpan) => void;
  /** Пилюля расчётного периода показывается на месячном масштабе; недельный режим владеет местом в шапке. */
  showCycleControl: boolean;
  /** Сохранённый день старта расчётного периода (1..28), показанный в пилюле. */
  cycleStartDay: number;
  onCyclePress: () => void;
}

/** Колонка никогда не читается нулём: пустой отрезок держит пень 2 px. */
function barHeight(value: number, max: number): number {
  if (value <= 0 || max <= 0) {
    return 2;
  }
  return Math.max(4, Math.round((value / max) * CHART_HEIGHT));
}

/**
 * Динамика выбранного масштаба: столбцы поступлений и трат рядом по всей истории
 * книги. Вьюпорт вмещает пять колонок, остальные прокручиваются; тап по всей
 * колонке — по столбцам или подписи — переносит карточку разбивки ниже на этот
 * отрезок, а стрелки рядом с названием отрезка шагают к соседу, держа выбор в поле
 * зрения. Полоса открывается на текущем отрезке, прижатой к его правому краю.
 * Сама дата открывает колесо месяцев, так что годичный отрезок в двух тапах,
 * а не в долгом перетаскивании, а пилюля «Сегодня» возвращает выбор к настоящему.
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
  /** Измеренная ширина вьюпорта графика: колонки делят её вместо фиксированного места. */
  const [trackWidth, setTrackWidth] = useState(0);
  const isMono = theme.variant === 'mono';
  const windowWidth = useWindowDimensions().width;
  const [summaryWidth, setSummaryWidth] = useState<number | null>(null);
  /** До первого layout окно минус отступы временно заменяет карточку. */
  const fallbackSummaryWidth = Math.max(
    0,
    Math.min(windowWidth, responsive.contentMaxWidth) - responsive.gutter * 2,
  );
  /** Самая широкая строка суммы по серии держит выбор колонок/строк стабильным. */
  const longestFigureEm = series.reduce((top, entry) => {
    const entryMoney = stretchMoney(entry.stats, currency);
    return Math.max(
      top,
      amountWidthEm(formatMoney(entryMoney.income, currency)),
      amountWidthEm(formatMoney(entryMoney.expense, currency)),
      amountWidthEm(formatMoney(entryMoney.balance, currency)),
    );
  }, 0);
  /** Три равные колонки, два зазора, два разделителя и небольшой боковой воздух. */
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
  /** Закрытые траты выбранного отрезка, напечатанные под цифрой расходов. */
  const paid = selected === null ? 0 : stretchPaid(selected.stats, currency);
  /** Колонки посчитаны на пять мест; остальная история прокручивается в сторону. */
  const columnWidth =
    trackWidth > 0
      ? Math.max(
          COLUMN_MIN,
          (trackWidth - CHART_EDGE_PAD * 2 - COLUMN_GAP * (VISIBLE_COLUMNS - 1)) /
            VISIBLE_COLUMNS,
        )
      : COLUMN_MIN;
  /** Точная ширина полосы по геометрии рендера, включая оба краевых отступа. */
  const stripBox =
    series.length > 0
      ? series.length * columnWidth + (series.length - 1) * COLUMN_GAP + CHART_EDGE_PAD * 2
      : 0;
  const canStepBack = selectedIndex > 0;
  const canStepForward = selectedIndex >= 0 && selectedIndex < series.length - 1;

  /**
   * Прижимает полосу к самой новой колонке, когда известны оба бокса. Android
   * сообщает свежую ширину контента до перестройки нативного scroll view,
   * поэтому `scrollToEnd` попадает в середину истории; явное смещение от сообщённой
   * ширины точнее. Эффект ловит тот из двух размеров, что придёт последним.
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

  /** Прокручивает колонку в центр вьюпорта, пока стрелки шагают. */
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

  /** Шагает выбранной колонкой к одному соседу в сторону прошлого или настоящего. */
  const step = (delta: number) => {
    const next = series[selectedIndex + delta];
    if (next === undefined) {
      return;
    }
    hapticSelection();
    setPickerOpen(false);
    onSelect(next.stretch.key);
    revealColumn(selectedIndex + delta);
  };

  /** Любой выбор, кроме самого нового, держит пилюлю «Сегодня» в шапке. */
  const isPastPick = selectedIndex >= 0 && selectedIndex < series.length - 1;

  /** Компактный выбор: колесо месяцев 3×4 под датой. */
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => dayjs().year());
  /** Смена масштаба перестраивает историю, поэтому колесо месяца закрывается. */
  useEffect(() => {
    setPickerOpen(false);
  }, [weekSpan]);
  const firstStretch = series[0]?.stretch ?? null;
  const lastStretch = series[series.length - 1]?.stretch ?? null;
  const minYear = firstStretch === null ? pickerYear : dayjs(firstStretch.start).year();
  const maxYear = lastStretch === null ? pickerYear : dayjs(lastStretch.end).year();
  /** Отложенный год откатывается в перестроенную историю после смены масштаба. */
  const wheelYear = Math.min(Math.max(pickerYear, minYear), maxYear);
  const pickedYear = selected === null ? null : dayjs(selected.stretch.start).year();
  const pickedMonth = selected === null ? null : dayjs(selected.stretch.start).month();
  const currentYear = lastStretch === null ? null : dayjs(lastStretch.end).year();
  const currentMonth = lastStretch === null ? null : dayjs(lastStretch.end).month();

  /**
   * Одна ячейка колеса: месяц, который реально покрывает построенная история.
   * Самый старый отрезок может начинаться в середине месяца, поэтому ячейка
   * ведёт на первый отрезок, который с ним пересекается, а не требует самого первого дня.
   */
  const monthCells = useMemo(() => {
    return [0, 1, 2, 3].map((row) =>
      MONTHS_PICKER.slice(row * 3, row * 3 + 3).map((label, column) => {
        const index = row * 3 + column;
        // Локальные полночи, а не арифметика месяцев: 31-е не должно протекать вперёд.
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
  };

  const shiftPickerYear = (delta: number) => {
    hapticSelection();
    setPickerYear(Math.min(Math.max(wheelYear + delta, minYear), maxYear));
  };

  /** Тап по месяцу: прыжок к отрезку с этим месяцем, выбор в поле зрения. */
  const pickMonth = (target: number) => {
    const entry = series[target];
    if (entry === undefined) {
      return;
    }
    hapticSelection();
    setPickerOpen(false);
    onSelect(entry.stretch.key);
    revealColumn(target);
  };

  /** Один тап назад к настоящему: выбор попадает на самый новый отрезок. */
  const goToday = () => {
    if (lastStretch === null) {
      return;
    }
    hapticSelection();
    setPickerOpen(false);
    onSelect(lastStretch.key);
    scrollRef.current?.scrollToEnd({ animated: true });
  };

  /** Поступление держит свой изумрудный сигнал; моно-палитры откатываются к своим чернилам. */
  const incomeFill = isMono ? theme.colors.textSecondary : theme.colors.positive;
  const expenseFill = isMono ? theme.colors.monoPrimary : theme.colors.danger;

  /** Дельта говорит, только когда в предыдущем отрезке реально были траты. */
  const deltaText =
    money === null || previousExpense <= 0
      ? null
      : money.expense === previousExpense
        ? 'Расходы на том же уровне, что и в прошлом отрезке'
        : `${compareExpenseLabel(money.expense - previousExpense, currency)}, чем в прошлом отрезке`;

  /** Подписи уже называют направление, поэтому знак остаётся только у отрицательного баланса. */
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
      {weekSpan !== null ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.weekSpanRow}
        >
          {WEEK_SPAN_OPTIONS.map((option) => (
            <ChoiceChip
              key={option.value}
              label={option.label}
              size="sm"
              selected={option.value === weekSpan}
              onPress={() => onWeekSpanChange(option.value)}
              accessibilityLabel={option.label}
              accessibilityHint="Пересчитать график с этой длиной периода"
            />
          ))}
        </ScrollView>
      ) : null}

      {isPastPick || showCycleControl ? (
        <View style={styles.cardHeadRow}>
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
            {showCycleControl ? (
              <SelectTrigger
                label={cycleLabel}
                onPress={onCyclePress}
                leading={
                  <CalendarDays size={13} color={theme.colors.textSecondary} strokeWidth={2.2} />
                }
                accessibilityLabel={`Начало расчётного месяца: ${cycleLabel}`}
                accessibilityHint="Открыть выбор дня начала расчётного месяца"
              />
            ) : null}
          </View>
        </View>
      ) : null}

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
        {/* Фиксированное место подписи между стрелками: обе стрелки стоят на одном x
            при любом названии, а подпись остаётся оптически по центру. */}
        <CaptionTrigger
          label={selected?.stretch.label ?? ''}
          onPress={openPicker}
          expanded={pickerOpen}
          accessibilityLabel={`${selected?.stretch.label ?? ''}, выбрать месяц и год`}
          accessibilityHint="Открыть выбор месяца и года"
          labelStyle={styles.cardCaption}
        />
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

      {pickerOpen ? (
        <View style={styles.picker}>
          <View style={styles.pickerYearRow}>
            <AppIconButton
              onPress={() => shiftPickerYear(-1)}
              disabled={wheelYear <= minYear}
              size={32}
              shape="circle"
              accessibilityLabel="Предыдущий год"
              accessibilityState={{ disabled: wheelYear <= minYear }}
              style={wheelYear <= minYear ? styles.stepButtonOff : undefined}
              icon={
                <ChevronLeft size={16} color={theme.colors.textSecondary} strokeWidth={2.4} />
              }
            />
            <Text style={styles.pickerYear} numberOfLines={1}>
              {wheelYear}
            </Text>
            <AppIconButton
              onPress={() => shiftPickerYear(1)}
              disabled={wheelYear >= maxYear}
              size={32}
              shape="circle"
              accessibilityLabel="Следующий год"
              accessibilityState={{ disabled: wheelYear >= maxYear }}
              style={wheelYear >= maxYear ? styles.stepButtonOff : undefined}
              icon={
                <ChevronRight size={16} color={theme.colors.textSecondary} strokeWidth={2.4} />
              }
            />
          </View>

          <View style={styles.pickerGrid}>
            {monthCells.map((row, rowIndex) => (
              <View key={`month-row-${rowIndex}`} style={styles.pickerRow}>
                {row.map((cell) => {
                  const isSelected = pickedYear === wheelYear && pickedMonth === cell.index;
                  const isCurrent = currentYear === wheelYear && currentMonth === cell.index;
                  /** Месяцы старше построенной истории — прыгать некуда. */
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
              {/* Каждая колонка резервирует место под тик, поэтому столбцы делят одну базовую линию. */}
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
  /** Моно-темы и крафт держат простые чернила для поступлений; акцент отмечает траты. */
  const incomeInk =
    theme.variant === 'mono' || isLightMinimal ? theme.colors.textPrimary : theme.colors.emerald;
  const expenseInk =
    theme.variant === 'mono' || isLightMinimal ? theme.colors.textPrimary : theme.colors.danger;
  const isVellum = theme.id === 'vellum';
  /** Тонкие линии Vellum и крафта остаются тоньше и нейтральнее на голой странице. */
  const hairline = isVellum || isLightMinimal ? theme.colors.divider : theme.colors.border;

  return StyleSheet.create({
    card: {
      gap: isVellum ? spacing.sm : spacing.xs,
      padding: spacing.md,
      ...(isLightMinimal
        ? {
            /** Крафтовый блокнот: открытый блок прямо на странице, закрытый тонкой линией. */
            paddingHorizontal: 0,
            paddingTop: 0,
            paddingBottom: spacing.sm,
            backgroundColor: 'transparent',
            borderBottomWidth: 1,
            borderBottomColor: hairline,
          }
        : cardSurface(theme)),
    },
    /** Пилюли недельного отрезка стоят одним плотным центрированным рядом; крошечные экраны прокручиваются вбок. */
    weekSpanRow: {
      flexGrow: 1,
      flexDirection: 'row',
      flexWrap: 'nowrap',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
    },
    cardHeadRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: spacing.xs,
      /** Пилюли помещаются, не двигая строку навигации ниже. */
      minHeight: 32,
    },
    /** Действия справа сохраняют натуральную ширину и прижаты к краю. */
    cardHeadActions: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 6,
      flexShrink: 0,
    },
    /** Дата выбранного отрезка в рамке двух исторических стрелок. */
    headNav: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xxs,
    },
    /** Плашка 28×28: компактная стрелка вокруг названия отрезка. */
    stepButton: {
      width: 28,
      height: 28,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** Прошлый и настоящий края читаются приглушёнными, а не мёртвым цветом. */
    stepButtonOff: {
      opacity: 0.3,
    },
    cardCaption: {
      fontSize: 11,
      fontWeight: '600',
      color: theme.colors.textMuted,
    },
    /** Колесо месяца даты: шаговый год над той же сеткой 3×4. */
    picker: {
      gap: spacing.xs,
      paddingTop: spacing.xxs,
    },
    pickerYearRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
    },
    /** Табличный год: штрихи четырёх цифр никогда не сдвигают степпер. */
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
    /** Текущий месяц устройства: тихое акцентное кольцо, а не заливка. */
    pickerCellCurrent: {
      borderColor: theme.colors.accent,
    },
    /** Месяц выбранного отрезка: сильное место колеса. */
    pickerCellSelected: {
      borderColor: isLightMinimal ? theme.colors.border : theme.colors.accentBorder,
      ...(isLightMinimal ? { borderWidth: theme.borderWidth } : {}),
      backgroundColor: isLightMinimal ? theme.colors.accent : theme.colors.accentSoft,
      ...(theme.controlGlowShadow ? { boxShadow: theme.controlGlowShadow } : {}),
    },
    /** Старше построенной истории: ячейка, куда некуда прыгнуть. */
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
    /** Узкие телефоны: строки на всю ширину одна под другой держат длинные суммы читаемыми. */
    figures: {
      gap: spacing.xs,
    },
    /** Широкие экраны: три колонки сводки рядом в одну строку. */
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
    /** Строка цифры на всю ширину: подпись слева, табличная сумма справа. */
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
    /** Широкое место: три просторные колонки, поэтому суммы растут, а не жмутся к шву. */
    figureValueWide: {
      textAlign: 'left',
      fontSize: 22,
      letterSpacing: -0.5,
    },
    /** Тихие факты под цифрой: закрытая часть трат. */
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
    /** Колонки соседей отступают, так что выбранная читается сразу. */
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
    /** Акцентная черта под выбранной подписью; прозрачный двойник выравнивает строку. */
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
