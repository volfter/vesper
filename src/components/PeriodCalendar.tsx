import dayjs, { type Dayjs } from 'dayjs';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { DateMark } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { buildMonthWeeks, type CalendarDay } from '@/utils/calendar';
import type { DateRange } from '@/utils/dateEngine';
import {
  formatDayMonth,
  formatMonthTitle,
  pluralRu,
  WEEKDAYS_SHORT,
} from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

import { GlassCard } from './GlassCard';

interface PeriodCalendarProps {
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

/** Screen-reader text with the day's payment state (#1, #14). */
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
  return parts.join(', ');
}

/**
 * View-only month grid (#11): a tap picks a day for the list filter.
 * Period bounds are edited in `PeriodSheet`, so the editing chrome, drag
 * handles and the legend are gone (#1). Paid days read green, overdue red.
 */
export function PeriodCalendar({
  today,
  range,
  marks,
  selectedDate,
  onSelectDate,
}: PeriodCalendarProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [monthOverride, setMonthOverride] = useState<Dayjs | null>(null);

  const startMonth = useMemo(() => toMonth(range.start), [range.start]);
  const visibleMonth = monthOverride ?? startMonth;
  const weeks = useMemo(() => buildMonthWeeks(visibleMonth), [visibleMonth]);

  const goToMonth = (delta: number) => {
    hapticSelection();
    setMonthOverride(visibleMonth.add(delta, 'month'));
  };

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
          <LinearGradient
            colors={theme.gradients.accent}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.day, styles.endCapsule, isSelected && styles.selectedRing]}
          >
            <Text style={styles.dayTextOnAccent}>{cell.day}</Text>
          </LinearGradient>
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

        {mark && !isSelected && !isEnd && !isFullyPaid ? (
          <View style={[styles.dot, isOverdue ? styles.dotOverdue : styles.dotPending]} />
        ) : null}
      </Pressable>
    );
  };

  return (
    <GlassCard cornerRadius={radius.xl} contentStyle={styles.content}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.overline}>ПЕРИОД</Text>
          <Pressable
            onPress={() => {
              hapticSelection();
              setMonthOverride(null);
            }}
            accessibilityRole="button"
            accessibilityLabel="Вернуться к месяцу начала периода"
            style={styles.monthPress}
          >
            <Text style={styles.monthTitle}>
              {formatMonthTitle(visibleMonth.format('YYYY-MM-DD'))}
            </Text>
          </Pressable>
        </View>
        <View style={styles.navGroup}>
          <Pressable
            onPress={() => goToMonth(-1)}
            accessibilityRole="button"
            accessibilityLabel="Предыдущий месяц"
            style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
          >
            <ChevronLeft size={20} color={theme.colors.textSecondary} strokeWidth={2.4} />
          </Pressable>
          <Pressable
            onPress={() => goToMonth(1)}
            accessibilityRole="button"
            accessibilityLabel="Следующий месяц"
            style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
          >
            <ChevronRight size={20} color={theme.colors.textSecondary} strokeWidth={2.4} />
          </Pressable>
        </View>
      </View>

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
    </GlassCard>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    content: {
      padding: spacing.lg,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
      marginBottom: spacing.xs,
    },
    headerText: {
      flex: 1,
    },
    overline: {
      ...typography.overline,
      fontSize: 10.5,
      letterSpacing: 1.2,
      color: theme.colors.textMuted,
    },
    monthPress: {
      minHeight: MIN_TOUCH,
      justifyContent: 'center',
    },
    monthTitle: {
      ...typography.headline,
      color: theme.colors.textPrimary,
    },
    navGroup: {
      flexDirection: 'row',
      gap: spacing.xs,
    },
    navButton: {
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
    },
    pressed: {
      opacity: 0.65,
    },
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
      borderWidth: 1,
      borderColor: theme.colors.glassBorderStrong,
    },
    dayPaid: {
      backgroundColor: theme.colors.paidSoft,
    },
    daySelected: {
      borderWidth: 2,
      borderColor: theme.colors.accent,
      backgroundColor: theme.colors.accentSoft,
    },
    dayPast: {
      opacity: 0.5,
    },
    endCapsule: {
      ...theme.shadows.pill,
    },
    selectedRing: {
      borderWidth: 2,
      borderColor: theme.colors.textPrimary,
    },
    dayText: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.colors.textMuted,
    },
    dayTextActive: {
      color: theme.colors.textPrimary,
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
      color: theme.colors.accent,
      fontWeight: '800',
    },
    dayTextOnAccent: {
      fontSize: 14,
      fontWeight: '800',
      color: theme.colors.textOnAccent,
      letterSpacing: -0.2,
    },
    dot: {
      position: 'absolute',
      bottom: 2,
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
  });
