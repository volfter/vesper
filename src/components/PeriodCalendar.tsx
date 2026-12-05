import dayjs, { type Dayjs } from 'dayjs';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { DateMark } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import { radius, spacing } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';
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
  const styles = useThemedStyles(createStyles);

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
        {inRange ? <View style={styles.band} /> : null}

        {isEnd ? (
          <View style={[styles.day, styles.endCapsule, isSelected && styles.selectedRing]}>
            <Text style={styles.dayTextEnd}>{cell.day}</Text>
          </View>
        ) : (
          <View
            style={[
              styles.day,
              isStart && styles.dayStart,
              isToday && !isStart && styles.dayToday,
              isFullyPaid && styles.dayPaid,
              isSelected && styles.daySelected,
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
              <View style={[styles.dot, isOverdue ? styles.dotOverdue : styles.dotPending]} />
            ) : null}
            {mark.income > 0 ? <View style={[styles.dot, styles.dotIncome]} /> : null}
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
    dayPaid: {
      backgroundColor: theme.colors.paidSoft,
    },
    daySelected: {
      borderWidth: 1.5,
      borderColor: theme.colors.outline,
      backgroundColor: theme.colors.glass,
    },
    dayPast: {
      opacity: 0.5,
    },
    endCapsule: {
      borderWidth: 1,
      borderColor: theme.colors.glassBorderStrong,
      backgroundColor: theme.colors.glassStrong,
    },
    selectedRing: {
      borderWidth: 2,
      borderColor: theme.colors.outline,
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
      color: theme.isDark ? '#FFFFFF' : theme.colors.accent,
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
