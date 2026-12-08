import dayjs, { type Dayjs } from 'dayjs';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';

import type { DateMark } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import { radius, spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { buildMonthWeeks, type CalendarDay } from '@/utils/calendar';
import type { DateRange } from '@/utils/dateEngine';
import { formatDayMonth, pluralRu, WEEKDAYS_SHORT } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

interface PeriodCalendarProps {
  /** Month to render; the calendar sheet owns the navigation. */
  anchor: string;
  today: string;
  range: DateRange;
  marks: ReadonlyMap<string, DateMark>;
  /** Day picked as a list filter; `null` shows the whole period. */
  selectedDate: string | null;
  onSelectDate: (iso: string) => void;
}

const CELL_WIDTH = `${100 / 7}%` as `${number}%`;

/** Spacing of the monochrome dot grid behind the month. */
const DOT_STEP = 12;
const DOT_RADIUS = 1;

function toMonth(iso: string): Dayjs {
  return dayjs(iso).startOf('month');
}

/** Screen-reader text with the day's charges and receipts (#1, #14). */
function dayAccessibilityLabel(iso: string, mark: DateMark | undefined): string {
  const parts = [formatDayMonth(iso)];
  if (mark && mark.total > 0) {
    parts.push(`${mark.total} ${pluralRu(mark.total, ['платёж', 'платежа', 'платежей'])}`);
    if (mark.paid === mark.total) {
      parts.push('всё оплачено');
    } else if (mark.overdue > 0) {
      parts.push(`просрочено ${mark.overdue}`);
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
 * The month grid behind the calendar button. The sheet header names the month
 * and owns navigation; the grid only marks the days: paid days read green,
 * overdue red, the period bounds cyan and receipts emerald.
 */
export function PeriodCalendar({
  anchor,
  today,
  range,
  marks,
  selectedDate,
  onSelectDate,
}: PeriodCalendarProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';

  const weeks = useMemo(() => buildMonthWeeks(toMonth(anchor)), [anchor]);

  const handleDayPress = (iso: string) => {
    hapticSelection();
    onSelectDate(iso);
  };

  const renderDay = (cell: CalendarDay) => {
    const isStart = cell.iso === range.start;
    const isEnd = cell.iso === range.end;
    const inRange = cell.iso >= range.start && cell.iso <= range.end;
    const isToday = cell.iso === today;
    const isSelected = cell.iso === selectedDate;
    const mark = marks.get(cell.iso);
    const isFullyPaid = mark !== undefined && mark.total > 0 && mark.paid === mark.total;
    const isOverdue = mark !== undefined && mark.overdue > 0;
    const isPast = cell.iso < today;

    return (
      <Pressable
        key={cell.iso}
        style={styles.cell}
        onPress={() => handleDayPress(cell.iso)}
        accessibilityRole="button"
        accessibilityLabel={dayAccessibilityLabel(cell.iso, mark)}
        accessibilityState={{ selected: isSelected }}
      >
        {inRange ? <View style={[styles.band, isMono ? styles.bandMono : null]} /> : null}

        {isEnd ? (
          <View
            style={[
              styles.day,
              styles.endCapsule,
              isMono ? styles.endCapsuleMono : null,
              isSelected && styles.selectedRing,
              isMono && isSelected ? styles.selectedRingMono : null,
            ]}
          >
            <Text style={styles.dayTextEnd}>{cell.day}</Text>
          </View>
        ) : (
          <View
            style={[
              styles.day,
              isStart && styles.dayStart,
              isMono && isStart ? styles.dayRingMono : null,
              isToday && !isStart && styles.dayToday,
              isMono && isToday ? styles.dayRingMono : null,
              isFullyPaid && styles.dayPaid,
              isMono && isFullyPaid ? styles.dayPaidMono : null,
              isSelected && styles.daySelected,
              isMono && isSelected ? styles.daySelectedMono : null,
              isPast && !mark && !isSelected && styles.dayPast,
            ]}
          >
            <Text
              style={[
                styles.dayText,
                inRange && styles.dayTextActive,
                isToday && styles.dayTextToday,
                isStart && styles.dayTextStart,
                isFullyPaid && styles.dayTextPaid,
                isMono && isFullyPaid ? styles.dayTextPaidMono : null,
                isOverdue && styles.dayTextOverdue,
                isSelected && styles.dayTextSelected,
              ]}
            >
              {cell.day}
            </Text>
          </View>
        )}

        {mark ? (
          <View style={styles.dots}>
            {mark.total > 0 && !isFullyPaid ? (
              <View
                style={[
                  styles.dot,
                  isOverdue ? styles.dotOverdue : styles.dotPending,
                  isMono ? styles.dotMono : null,
                ]}
              />
            ) : null}
            {mark.income > 0 ? (
              <View style={[styles.dot, styles.dotIncome, isMono ? styles.dotMono : null]} />
            ) : null}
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

      <View style={styles.grid}>
        {isMono ? (
          // Dot-matrix texture of the monochrome month: a quiet grey grid the
          // payment markers sit on top of.
          <Svg
            style={StyleSheet.absoluteFill}
            width="100%"
            height="100%"
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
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
                  fill={theme.colors.monoDotGrid}
                />
              </Pattern>
            </Defs>
            <Rect x={0} y={0} width="100%" height="100%" fill="url(#vesper-month-dots)" />
          </Svg>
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
      marginBottom: spacing.xxs,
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
    band: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 6,
      bottom: 6,
      backgroundColor: theme.colors.glassBand,
    },
    bandMono: {
      top: 7,
      bottom: 7,
      backgroundColor: 'transparent',
      borderTopWidth: 1,
      borderBottomWidth: 1,
      borderColor: theme.colors.monoRowBorder,
    },
    day: {
      minWidth: 34,
      minHeight: 34,
      paddingHorizontal: 4,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayStart: {
      borderWidth: 1.5,
      borderColor: theme.colors.accent,
    },
    dayToday: {
      borderWidth: 1.5,
      borderColor: theme.colors.accent,
    },
    /** Monochrome: bounds and today read as a crisp white/ink ring, no fill. */
    dayRingMono: {
      borderWidth: 1.5,
      borderColor: theme.colors.monoRingArc,
      backgroundColor: 'transparent',
    },
    dayPaid: {
      backgroundColor: theme.colors.paidSoft,
    },
    dayPaidMono: {
      backgroundColor: 'transparent',
    },
    daySelected: {
      borderWidth: 1.5,
      borderColor: theme.colors.outline,
      backgroundColor: theme.colors.glass,
    },
    daySelectedMono: {
      borderWidth: 1.5,
      borderColor: theme.colors.monoRingArc,
      backgroundColor: 'transparent',
    },
    dayPast: {
      opacity: 0.5,
    },
    endCapsule: {
      borderWidth: 1,
      borderColor: theme.colors.glassBorderStrong,
      backgroundColor: theme.colors.glassStrong,
    },
    endCapsuleMono: {
      borderColor: theme.colors.monoPlateBorder,
      backgroundColor: theme.colors.monoPlate,
    },
    selectedRing: {
      borderWidth: 2,
      borderColor: theme.colors.outline,
    },
    selectedRingMono: {
      borderWidth: 1.5,
      borderColor: theme.colors.monoRingArc,
    },
    dayText: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.colors.textMuted,
    },
    dayTextActive: {
      color: theme.colors.textPrimary,
    },
    dayTextToday: {
      color: theme.colors.accent,
      fontWeight: '800',
    },
    dayTextStart: {
      color: theme.colors.accent,
      fontWeight: '700',
    },
    dayTextPaid: {
      color: theme.colors.paid,
      fontWeight: '700',
    },
    dayTextPaidMono: {
      color: theme.colors.textPrimary,
    },
    dayTextOverdue: {
      color: theme.colors.danger,
      fontWeight: '800',
    },
    dayTextSelected: {
      color: theme.colors.textPrimary,
      fontWeight: '800',
    },
    dayTextEnd: {
      fontSize: 14,
      fontWeight: '800',
      letterSpacing: -0.2,
      color: theme.colors.textPrimary,
    },
    dots: {
      position: 'absolute',
      bottom: 2,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
    },
    dot: {
      width: 4,
      height: 4,
      borderRadius: 2,
    },
    /** Monochrome marker: one 5px white (ink) dot per payment day. */
    dotMono: {
      width: 5,
      height: 5,
      borderRadius: 999,
      backgroundColor: theme.colors.monoDotAccent,
    },
    dotPending: {
      backgroundColor: theme.colors.accent,
    },
    dotOverdue: {
      backgroundColor: theme.colors.danger,
    },
    /** Money in: emerald, exactly like the receipt line of the stats card. */
    dotIncome: {
      backgroundColor: theme.colors.emerald,
    },
  });
