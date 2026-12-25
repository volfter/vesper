import dayjs, { type Dayjs } from 'dayjs';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { radius, spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { buildMonthWeeks, type CalendarDay } from '@/utils/calendar';
import { toISODate } from '@/utils/dateEngine';
import { formatMonthTitle, WEEKDAYS_SHORT } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

import { AppIconButton } from './AppIconButton';
import { ChoiceChip } from './ChoiceChip';

/** День в одно нажатие под сеткой; вызывающий сам решает нужные сдвиги. */
export interface DayQuickPick {
  label: string;
  /** ISO-день, на который попадает чип. */
  date: string;
  /** Позади минимума пикера, например дата конца раньше начала. */
  disabled?: boolean;
}

interface DayGridPickerProps {
  /** Выбранный день; сетка открывается на его месяце. */
  value: string;
  /** Самый ранний доступный день, ISO-дата. */
  minimumDate: string | null;
  onSelect: (iso: string) => void;
  /** Быстрые дни под сеткой месяца, например сегодня / завтра / +7. */
  quickPicks?: readonly DayQuickPick[];
  /** Чип, который значит больше даты (запас напоминания), сам обрабатывает свой тап. */
  onQuickPick?: (iso: string) => void;
  /**
   * ISO-день чипа, у которого активен пресет, `null`, пока выбран конкретный
   * день. Если не передано — обычная подсветка «чип попадает на выбранный день».
   */
  activeQuickPick?: string | null;
}

const CELL_WIDTH = `${100 / 7}%` as `${number}%`;

function startOfMonth(iso: string): Dayjs {
  const date = dayjs(iso);
  return (date.isValid() ? date : dayjs()).startOf('month');
}

/**
 * Сетка месяца для одной даты (#22). У нативного пикера нет веб-сборки,
 * поэтому веб-точка входа рисует эту — тот же вид сетки месяца, что у
 * календаря периода, по одному месяцу за раз, с соблюдением минимального дня.
 */
export function DayGridPicker({
  value, minimumDate, onSelect, quickPicks, onQuickPick, activeQuickPick,
}: DayGridPickerProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  const [month, setMonth] = useState(() => startOfMonth(value));
  const [syncedValue, setSyncedValue] = useState(value);
  const weeks = useMemo(() => buildMonthWeeks(month), [month]);

  // Быстрый выбор может перескочить через край месяца: следуем за ним, а не
  // оставляем сетку на месяце, где выбранного дня уже нет. Вычисляется во
  // время рендера, без эффекта и второй отрисовки.
  if (value !== syncedValue) {
    setSyncedValue(value);
    const next = startOfMonth(value);
    if (!next.isSame(month, 'month')) {
      setMonth(next);
    }
  }

  const minDay = minimumDate === null ? null : dayjs(minimumDate).startOf('day');
  const canGoBack = minDay === null || month.isAfter(minDay, 'month');
  const monthIso = toISODate(month);

  const renderDay = (cell: CalendarDay) => {
    const isSelected = cell.iso === value;
    const isDisabled = minDay !== null && dayjs(cell.iso).isBefore(minDay, 'day');
    return (
      <Pressable
        key={cell.iso}
        disabled={isDisabled}
        onPress={() => {
          hapticSelection();
          onSelect(cell.iso);
        }}
        accessibilityRole="button"
        accessibilityLabel={cell.iso}
        accessibilityState={{ selected: isSelected, disabled: isDisabled }}
        style={styles.cell}
      >
        <View style={[styles.day, isSelected && styles.daySelected]}>
          <Text
            style={[
              styles.dayText,
              isSelected && styles.dayTextSelected,
              isDisabled && styles.dayTextDisabled,
            ]}
          >
            {cell.day}
          </Text>
        </View>
      </Pressable>
    );
  };

  return (
    <View>
      <View style={styles.header}>
        <AppIconButton
          onPress={() => setMonth((current) => current.subtract(1, 'month'))}
          disabled={!canGoBack}
          accessibilityLabel="Предыдущий месяц"
          accessibilityState={{ disabled: !canGoBack }}
          variant="ghost"
          shape="circle"
          size="md"
          pressedOpacity={0.65}
          icon={
            <ChevronLeft
              size={18}
              color={canGoBack ? theme.colors.textPrimary : theme.colors.textMuted}
              strokeWidth={2.4}
            />
          }
        />
        <Text style={styles.monthTitle}>{formatMonthTitle(monthIso)}</Text>
        <AppIconButton
          onPress={() => setMonth((current) => current.add(1, 'month'))}
          accessibilityLabel="Следующий месяц"
          variant="ghost"
          shape="circle"
          size="md"
          pressedOpacity={0.65}
          icon={<ChevronRight size={18} color={theme.colors.textPrimary} strokeWidth={2.4} />}
        />
      </View>

      <View style={styles.weekdays}>
        {WEEKDAYS_SHORT.map((label) => (
          <Text key={label} style={styles.weekdayLabel}>
            {label}
          </Text>
        ))}
      </View>

      <View>
        {weeks.map((week, weekIndex) => (
          <View key={`week-${weekIndex}`} style={styles.week}>
            {week.map((cell, indexInWeek) =>
              cell === null ? (
                <View key={`empty-${weekIndex}-${indexInWeek}`} style={styles.cell} />
              ) : (
                renderDay(cell)
              ),
            )}
          </View>
        ))}
      </View>

      {quickPicks && quickPicks.length > 0 ? (
        <View style={styles.quickRow}>
          {quickPicks.map((pick) => {
            // Чип горит, только пока его пресет — активный режим:
            // у закреплённого дня не выбран ни один пресет, даже на ту же дату.
            const isSelected = activeQuickPick === undefined
              ? pick.date === value
              : activeQuickPick === pick.date;
            const isDisabled = pick.disabled === true;
            return (
              <ChoiceChip
                key={pick.label}
                label={pick.label}
                selected={isSelected}
                disabled={isDisabled}
                accessibilityLabel={pick.label}
                onPress={() => {
                  if (onQuickPick) {
                    onQuickPick(pick.date);
                  } else {
                    onSelect(pick.date);
                  }
                }}
              />
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
    },
    /** Быстрые дни сидят под сеткой, прямо над действиями шита. */
    quickRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: spacing.sm,
    },
    monthTitle: {
      fontSize: 14,
      fontWeight: '800',
      letterSpacing: -0.1,
      color: theme.colors.textPrimary,
      textTransform: 'capitalize',
    },
    weekdays: {
      flexDirection: 'row',
      marginTop: spacing.xxs,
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
    week: {
      flexDirection: 'row',
    },
    cell: {
      width: CELL_WIDTH,
      minHeight: 42,
      alignItems: 'center',
      justifyContent: 'center',
    },
    day: {
      minWidth: 34,
      minHeight: 34,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    daySelected: {
      borderWidth: 1.5,
      borderColor:
        theme.variant === 'mono'
          ? theme.colors.monoRingArc
          : theme.id === 'light-minimal'
            ? theme.colors.textPrimary
            : theme.colors.accent,
      backgroundColor: theme.variant === 'mono' ? 'transparent' : theme.colors.accentSoft,
    },
    dayText: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    dayTextSelected: {
      fontWeight: '800',
      color:
        theme.variant === 'mono' || theme.id === 'light-minimal'
          ? theme.colors.textPrimary
          : theme.colors.accent,
    },
    dayTextDisabled: {
      color: theme.colors.textMuted,
      opacity: 0.5,
    },
  });
