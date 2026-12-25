import dayjs, { type Dayjs } from 'dayjs';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Line, Pattern, Polygon, Rect } from 'react-native-svg';

import type { Theme } from '@/theme';
import { radius, spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { buildMonthWeeks, type CalendarDay, type DateMark } from '@/utils/calendar';
import { formatDayMonth, pluralRu, WEEKDAYS_SHORT } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

interface PeriodCalendarProps {
  /** Месяц для отрисовки; навигацией владеет шторка календаря. */
  anchor: string;
  today: string;
  marks: ReadonlyMap<string, DateMark>;
  /** День, открытый в шторке; управляет контрастным кольцом сетки. */
  selectedDate: string | null;
  onSelectDate: (iso: string) => void;
}

const CELL_WIDTH = `${100 / 7}%` as `${number}%`;

/**
 * Фиксированный бюджет строк сетки месяца: месяцы на пять и шесть недель
 * резервируют одинаковую высоту, поэтому перелистывание месяцев никогда не
 * двигает край шторки или блок дня.
 */
const GRID_ROWS = 6;
const EMPTY_WEEK = Array.from({ length: 7 }, () => null);

/** Шаг монохромной сетки точек за месяцем. */
const DOT_STEP = 12;
const DOT_RADIUS = 1;

/** Тона индикаторов одного дня: просроченный долг, предстоящая трата, оплаченная трата, поступление. */
export type MarkTone = 'overdue' | 'pending' | 'paid' | 'income';

interface CalendarMarkGlyphProps {
  tone: MarkTone;
  theme: Theme;
}

/**
 * Отметки календаря B&W: четыре типа событий читаются одной формой и нарисованы
 * ахроматической палитрой темы. Треугольник для долга, скруглённый квадрат для
 * предстоящей траты, полое кольцо для закрытой траты и плюс для поступления.
 */
export function CalendarMarkGlyph({ tone, theme }: CalendarMarkGlyphProps) {
  if (tone === 'overdue') {
    return (
      <Svg width={5} height={5} viewBox="0 0 5 5">
        <Polygon points="2.5,0.33 5,4.67 0,4.67" fill={theme.colors.textPrimary} />
      </Svg>
    );
  }
  if (tone === 'pending') {
    return (
      <Svg width={5} height={5} viewBox="0 0 5 5">
        <Rect x={0.25} y={0.25} width={4.5} height={4.5} rx={1} fill={theme.colors.textPrimary} />
      </Svg>
    );
  }
  if (tone === 'paid') {
    return (
      <Svg width={5} height={5} viewBox="0 0 5 5">
        <Circle
          cx={2.5}
          cy={2.5}
          r={1.9}
          stroke={theme.colors.textSecondary}
          strokeWidth={1.2}
          fill="none"
        />
      </Svg>
    );
  }
  return (
    <Svg width={6} height={6} viewBox="0 0 6 6">
      <Line
        x1={3}
        y1={1}
        x2={3}
        y2={5}
        stroke={theme.colors.textPrimary}
        strokeWidth={1.5}
        strokeLinecap="round"
      />
      <Line
        x1={1}
        y1={3}
        x2={5}
        y2={3}
        stroke={theme.colors.textPrimary}
        strokeWidth={1.5}
        strokeLinecap="round"
      />
    </Svg>
  );
}

function toMonth(iso: string): Dayjs {
  return dayjs(iso).startOf('month');
}

/**
 * До четырёх компактных точек под днём: красная для долга, акцентная для ещё
 * предстоящей траты, приглушённая для оплаченной, изумрудная (полое кольцо в
 * mono) для поступления. Каждый вид записи на дне получает свою точку.
 */
function markTones(mark: DateMark): MarkTone[] {
  const tones: MarkTone[] = [];
  if (mark.overdue > 0) {
    tones.push('overdue');
  }
  if (mark.total - mark.paid - mark.overdue > 0) {
    tones.push('pending');
  }
  if (mark.paid > 0) {
    tones.push('paid');
  }
  if (mark.income > 0) {
    tones.push('income');
  }
  return tones;
}

/** Текст для скринридера с тратами и поступлениями дня (#1, #14). */
function dayAccessibilityLabel(iso: string, mark: DateMark | undefined): string {
  const parts = [formatDayMonth(iso)];
  if (mark && mark.total > 0) {
    parts.push(`${mark.total} ${pluralRu(mark.total, ['платёж', 'платежа', 'платежей'])}`);
    if (mark.paid === mark.total) {
      parts.push('Всё оплачено');
    } else {
      if (mark.overdue > 0) {
        parts.push(`Просрочено ${mark.overdue}`);
      }
      const pending = mark.total - mark.paid - mark.overdue;
      if (pending > 0) {
        parts.push(`К оплате ${pending}`);
      }
      if (mark.paid > 0) {
        parts.push(`Оплачено ${mark.paid}`);
      }
    }
  }
  if (mark && mark.income > 0) {
    parts.push(
      `${mark.income} ${pluralRu(mark.income, ['поступление', 'поступления', 'поступлений'])}`,
    );
  }
  return parts.join(', ');
}

/**
 * Обзор месяца за кнопкой календаря. Окно принадлежит `PeriodSheet`, поэтому
 * эта сетка лишь отвечает "что и в какой день": тихое кольцо отмечает сегодня,
 * контрастное — открытый день, а компактные точки под числами несут каждое
 * событие — долг, предстоящую трату, оплаченную трату, поступление.
 */
export function PeriodCalendar({
  anchor,
  today,
  marks,
  selectedDate,
  onSelectDate,
}: PeriodCalendarProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  const isBw = theme.id === 'dark-mono';

  const weeks = useMemo(() => {
    const built: (CalendarDay | null)[][] = buildMonthWeeks(toMonth(anchor)).map((week) => [
      ...week,
    ]);
    while (built.length < GRID_ROWS) {
      built.push([...EMPTY_WEEK]);
    }
    return built;
  }, [anchor]);

  const handleDayPress = (iso: string) => {
    hapticSelection();
    onSelectDate(iso);
  };

  const renderDay = (cell: CalendarDay) => {
    const isToday = cell.iso === today;
    const isSelected = cell.iso === selectedDate;
    const mark = marks.get(cell.iso);
    const tones = mark ? markTones(mark) : [];

    return (
      <Pressable
        key={cell.iso}
        style={styles.cell}
        onPress={() => handleDayPress(cell.iso)}
        accessibilityRole="button"
        accessibilityLabel={dayAccessibilityLabel(cell.iso, mark)}
        accessibilityState={{ selected: isSelected }}
      >
        <View style={[styles.day, isToday && styles.dayToday, isSelected && styles.daySelected]}>
          <Text
            style={[
              styles.dayText,
              isToday && styles.dayTextToday,
              isSelected && styles.dayTextSelected,
            ]}
          >
            {cell.day}
          </Text>
        </View>

        {tones.length > 0 ? (
          <View style={styles.dots} pointerEvents="none">
            {tones.map((tone) =>
              isBw ? (
                <CalendarMarkGlyph key={tone} tone={tone} theme={theme} />
              ) : (
                <View
                  key={tone}
                  style={[
                    styles.dot,
                    tone === 'overdue' ? styles.dotOverdue : null,
                    tone === 'pending' ? styles.dotPending : null,
                    tone === 'paid' ? styles.dotPaid : null,
                    tone === 'income' ? styles.dotIncome : null,
                  ]}
                />
              ),
            )}
          </View>
        ) : null}
      </Pressable>
    );
  };

  return (
    <View>
      <View style={styles.weekdays}>
        {WEEKDAYS_SHORT.map((label) => (
          <Text key={label} style={styles.weekdayLabel}>
            {label}
          </Text>
        ))}
      </View>

      <View style={[styles.grid, !isMono ? styles.gridPlate : null]}>
        {isMono ? (
          // Точечная текстура монохромного месяца: тихая серая сетка, поверх которой
          // сидят маркеры платежей. Скрытие живёт на обёртке, чтобы
          // декоративный слой не протекал пропсами в веб-`<svg>`.
          <View
            style={[StyleSheet.absoluteFill, styles.gridTexture]}
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
              <Defs>
                <Pattern
                  id="vesper-month-dots"
                  x={0}
                  y={0}
                  width={DOT_STEP}
                  height={DOT_STEP}
                  patternUnits="userSpaceOnUse"
                >
                  <Circle
                    cx={DOT_STEP / 2}
                    cy={DOT_STEP / 2}
                    r={DOT_RADIUS}
                    fill={theme.colors.textPrimary}
                  />
                </Pattern>
              </Defs>
              <Rect x={0} y={0} width="100%" height="100%" fill="url(#vesper-month-dots)" />
            </Svg>
          </View>
        ) : null}
        {weeks.map((week, weekIndex) => (
          <View key={`week-${weekIndex}`} style={styles.week}>
            {week.map((cell, indexInWeek) =>
              cell ? (
                renderDay(cell)
              ) : (
                <View key={`empty-${weekIndex}-${indexInWeek}`} style={styles.cell} />
              ),
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    weekdays: {
      flexDirection: 'row',
      marginBottom: 10,
    },
    weekdayLabel: {
      width: CELL_WIDTH,
      textAlign: 'center',
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 0.8,
      color: theme.colors.textSecondary,
    },
    grid: {
      width: '100%',
      borderRadius: theme.cardRadius,
      /** Обрезает текстуру по скруглённой плашке. */
      overflow: 'hidden',
    },
    /** Цветные темы: сетка лежит на матовой плашке, а не на голом листе. */
    gridPlate: {
      paddingTop: 10,
      paddingBottom: spacing.xxs,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surfaceAlt,
    },
    /**
     * Mono: светлые чернила 8 % читаются как видимая микро-сетка на чёрном листе
     * и не спорят с числами дня.
     */
    gridTexture: {
      opacity: 0.08,
    },
    week: {
      flexDirection: 'row',
    },
    cell: {
      width: CELL_WIDTH,
      minHeight: 46,
      paddingVertical: 2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    day: {
      minWidth: 34,
      minHeight: 34,
      paddingHorizontal: 4,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** Сегодня остаётся тихим акцентным кольцом, пока список несёт другой день. */
    dayToday: {
      borderWidth: 1.5,
      borderColor:
        theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.accent,
    },
    /** Открытый день шторки: контрастное кольцо, на которое глаз падает первым. */
    daySelected: {
      borderWidth: 2,
      borderColor: theme.colors.textPrimary,
      backgroundColor: theme.colors.glassStrong,
    },
    dayText: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    dayTextToday: {
      color: theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.accent,
      fontWeight: '800',
    },
    dayTextSelected: {
      color: theme.colors.textPrimary,
      fontWeight: '800',
    },
    dots: {
      position: 'absolute',
      bottom: 2,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
    },
    dot: {
      width: 5,
      height: 5,
      borderRadius: 999,
    },
    /** Долг: сигнал просрочки из ленты. */
    dotOverdue: {
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.overdueAccent : theme.colors.danger,
    },
    /** Трата ещё впереди: сигнал открытых денег, никогда не красный долга. */
    dotPending: {
      backgroundColor:
        theme.variant === 'mono'
          ? theme.colors.rowAccent
          : theme.id === 'light-minimal'
            ? theme.colors.textPrimary
            : theme.colors.accent,
    },
    /** Оплаченная трата: тихий нейтральный сигнал, читаемый даже в смешанном дне. */
    dotPaid: {
      backgroundColor: theme.colors.textMuted,
    },
    /**
     * Поступление: mono держит полое кольцо поступления, цветные темы
     * оставляют сплошную точку оплаты.
     */
    dotIncome:
      theme.variant === 'mono'
        ? {
            borderWidth: 1.5,
            borderColor: theme.colors.textPrimary,
            backgroundColor: 'transparent',
          }
        : theme.id === 'light-minimal'
          ? {
              backgroundColor: theme.colors.paid,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }
          : { backgroundColor: theme.colors.paid },
  });
