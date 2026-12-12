import dayjs, { type Dayjs } from 'dayjs';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { buildMonthWeeks, type CalendarDay } from '@/utils/calendar';
import { toISODate } from '@/utils/dateEngine';
import { formatMonthTitle, WEEKDAYS_SHORT } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

/** A one-tap day below the grid; the caller resolves the offsets it wants. */
export interface DayQuickPick {
  label: string;
  /** ISO day the chip lands on. */
  date: string;
  /** Past the picker's minimum, e.g. an end date before the start. */
  disabled?: boolean;
}

interface DayGridPickerProps {
  /** Picked day, the grid opens on its month. */
  value: string;
  /** Earliest selectable day, ISO date. */
  minimumDate: string | null;
  onSelect: (iso: string) => void;
  /** Quick days drawn below the month grid, e.g. today / tomorrow / +7. */
  quickPicks?: readonly DayQuickPick[];
  /** A chip that means more than a date (a reminder lead) handles its own tap. */
  onQuickPick?: (iso: string) => void;
  /**
   * ISO day of the chip whose preset is active, `null` while a concrete day is
   * picked. Omitted keeps the plain "chip lands on the picked day" highlight.
   */
  activeQuickPick?: string | null;
}

const CELL_WIDTH = `${100 / 7}%` as `${number}%`;

function startOfMonth(iso: string): Dayjs {
  const date = dayjs(iso);
  return (date.isValid() ? date : dayjs()).startOf('month');
}

/**
 * Month grid for a single date (#22). The native picker has no web build, so
 * the web entry point renders this instead — same month-grid look as the
 * period calendar, one month at a time, with the minimum day enforced.
 */
export function DayGridPicker({
  value, minimumDate, onSelect, quickPicks, onQuickPick, activeQuickPick,
}: DayGridPickerProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  const [month, setMonth] = useState(() => startOfMonth(value));
  const [syncedValue, setSyncedValue] = useState(value);
  const weeks = useMemo(() => buildMonthWeeks(month), [month]);

  // A quick pick can jump over a month edge: follow it instead of leaving the
  // grid on a month that no longer holds the selected day. Derived during
  // render, so no effect and no second paint are involved.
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
        <Pressable
          onPress={() => setMonth((current) => current.subtract(1, 'month'))}
          disabled={!canGoBack}
          accessibilityRole="button"
          accessibilityLabel="Предыдущий месяц"
          accessibilityState={{ disabled: !canGoBack }}
          style={({ pressed }) => [styles.monthButton, pressed && styles.pressed]}
        >
          <ChevronLeft
            size={18}
            color={canGoBack ? theme.colors.textPrimary : theme.colors.textMuted}
            strokeWidth={2.4}
          />
        </Pressable>
        <Text style={styles.monthTitle}>{formatMonthTitle(monthIso)}</Text>
        <Pressable
          onPress={() => setMonth((current) => current.add(1, 'month'))}
          accessibilityRole="button"
          accessibilityLabel="Следующий месяц"
          style={({ pressed }) => [styles.monthButton, pressed && styles.pressed]}
        >
          <ChevronRight size={18} color={theme.colors.textPrimary} strokeWidth={2.4} />
        </Pressable>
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
            // A chip stays lit only while its preset is the active mode: a
            // pinned day keeps no preset selected, even on the same date.
            const isSelected = activeQuickPick === undefined
              ? pick.date === value
              : activeQuickPick === pick.date;
            const isDisabled = pick.disabled === true;
            return (
              <Pressable
                key={pick.label}
                onPress={() => {
                  hapticSelection();
                  if (onQuickPick) {
                    onQuickPick(pick.date);
                  } else {
                    onSelect(pick.date);
                  }
                }}
                disabled={isDisabled}
                accessibilityRole="button"
                accessibilityLabel={pick.label}
                accessibilityState={{ selected: isSelected, disabled: isDisabled }}
                style={({ pressed }) => [
                  styles.quickChip,
                  isSelected && styles.quickChipSelected,
                  isDisabled && styles.quickChipDisabled,
                  pressed && !isDisabled && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.quickText,
                    isSelected && styles.quickTextSelected,
                    isDisabled && styles.quickTextDisabled,
                  ]}
                >
                  {pick.label}
                </Text>
              </Pressable>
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
    /** One-tap days sit under the grid, right above the sheet actions. */
    quickRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: spacing.sm,
    },
    quickChip: {
      height: 34,
      justifyContent: 'center',
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.controlEdge,
      backgroundColor: theme.colors.controlFill,
    },
    quickChipSelected: {
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.accentBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.accentSoft,
    },
    quickChipDisabled: {
      opacity: 0.45,
    },
    quickText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    quickTextSelected: {
      color: theme.variant === 'mono' ? theme.colors.monoTabActiveInk : theme.colors.accent,
    },
    quickTextDisabled: {
      color: theme.colors.textMuted,
    },
    monthButton: {
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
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
      borderColor: theme.variant === 'mono' ? theme.colors.monoRingArc : theme.colors.accent,
      backgroundColor: theme.variant === 'mono' ? 'transparent' : theme.colors.accentSoft,
    },
    dayText: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    dayTextSelected: {
      fontWeight: '800',
      color: theme.variant === 'mono' ? theme.colors.textPrimary : theme.colors.accent,
    },
    dayTextDisabled: {
      color: theme.colors.textMuted,
      opacity: 0.5,
    },
    pressed: {
      opacity: 0.65,
    },
  });
