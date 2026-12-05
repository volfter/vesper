import { LinearGradient } from 'expo-linear-gradient';
import { useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';

import type { DateMark } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import { radius, spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { shiftISODate, type DateRange } from '@/utils/dateEngine';
import {
  formatDayWithWeekday,
  formatMonthTitle,
  formatWeekday,
  pluralRu,
} from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

interface WeekStripProps {
  today: string;
  /** Day in the middle of the window; owned by the calendar section. */
  anchor: string;
  range: DateRange;
  marks: ReadonlyMap<string, DateMark>;
  /** Day used as the list filter; taps toggle it. */
  selectedDate: string | null;
  /** Hides the row while the month grid takes its place. */
  showDays?: boolean;
  /** Odd number of whole capsules to render around the anchor. */
  visibleDays: number;
  /** Air between capsules, sized by the calendar section from screen width. */
  dayGap: number;
  onSelectDate: (iso: string) => void;
  /** Swipe: move the window by this many days. */
  onShift: (days: number) => void;
  /** "Сегодня": drop the day filter and re-centre the window. */
  onReturnToToday: () => void;
}

/** Fixed capsule geometry; the calendar section sizes the window from it. */
export const DAY_WIDTH = 44;
/** Narrow phones keep the classic week even if the capsules get snug. */
export const MIN_VISIBLE_DAYS = 7;
/** Days a single swipe moves the window. */
const SWIPE_DAYS = 3;
/** Swipe distance that flips the window; smaller moves are ignored. */
const SWIPE_THRESHOLD = 40;
/** Height of the liquid fill on a day with charges, in percent. */
const LIQUID_HEIGHT = 45;

/**
 * Day row: the header names the month, the strip renders the odd number of
 * tactile capsules the calendar section fits into the screen — the centred day
 * stays exactly in the middle. Swipes move the window, a tap filters the feed.
 */
export function WeekStrip({
  today,
  anchor,
  range,
  marks,
  selectedDate,
  showDays = true,
  visibleDays,
  dayGap,
  onSelectDate,
  onShift,
  onReturnToToday,
}: WeekStripProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  // Touches only fill these refs inside event handlers, never during render.
  const touchStartX = useRef(0);

  const offsets = useMemo(() => {
    const side = Math.floor(visibleDays / 2);
    return Array.from({ length: visibleDays }, (_, index) => index - side);
  }, [visibleDays]);

  /** Upcoming money fills sky blue, settled money fills emerald. */
  const openLiquid = theme.isDark
    ? (['rgba(56, 189, 248, 0)', 'rgba(56, 189, 248, 0.22)'] as const)
    : (['rgba(2, 132, 199, 0)', 'rgba(2, 132, 199, 0.18)'] as const);
  const paidLiquid = theme.isDark
    ? (['rgba(52, 211, 153, 0)', 'rgba(52, 211, 153, 0.22)'] as const)
    : (['rgba(14, 159, 110, 0)', 'rgba(14, 159, 110, 0.18)'] as const);

  const shiftWindow = (days: number) => {
    hapticSelection();
    onShift(days);
  };

  const handleMoveShouldSet = (event: GestureResponderEvent) => {
    return Math.abs(event.nativeEvent.pageX - touchStartX.current) > 12;
  };

  const handleRelease = (event: GestureResponderEvent) => {
    const delta = event.nativeEvent.pageX - touchStartX.current;
    if (delta <= -SWIPE_THRESHOLD) {
      shiftWindow(SWIPE_DAYS);
    } else if (delta >= SWIPE_THRESHOLD) {
      shiftWindow(-SWIPE_DAYS);
    }
  };

  const returnToToday = () => {
    hapticSelection();
    onReturnToToday();
  };

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.month} numberOfLines={1}>
          {formatMonthTitle(anchor)}
        </Text>
        {anchor !== today ? (
          <Pressable
            onPress={returnToToday}
            accessibilityRole="button"
            accessibilityLabel="Вернуться к сегодняшнему дню"
            style={({ pressed }) => [styles.todayChip, pressed && styles.pressed]}
          >
            <Text style={styles.todayChipText}>Сегодня</Text>
          </Pressable>
        ) : showDays ? (
          <Text style={styles.hint} numberOfLines={1}>
            Смахните, чтобы листать дни
          </Text>
        ) : null}
      </View>

      {showDays ? (
        <View
          style={[styles.strip, { gap: dayGap }]}
          onTouchStart={(event) => {
            touchStartX.current = event.nativeEvent.pageX;
          }}
          onMoveShouldSetResponder={handleMoveShouldSet}
          onResponderRelease={handleRelease}
          onResponderTerminationRequest={() => true}
        >
          {offsets.map((offset) => {
            const iso = shiftISODate(anchor, offset);
            const isInPeriod = iso >= range.start && iso <= range.end;
            const isToday = iso === today;
            const isSelected = iso === selectedDate;
            const mark = marks.get(iso);
            const hasOpen = mark !== undefined && mark.paid < mark.total;
            const isFullyPaid = mark !== undefined && mark.total > 0 && mark.paid === mark.total;

            const label = [
              formatDayWithWeekday(iso),
              isToday ? 'сегодня' : null,
              mark
                ? `${mark.total} ${pluralRu(mark.total, ['платёж', 'платежа', 'платежей'])}`
                : null,
            ]
              .filter((part): part is string => Boolean(part))
              .join(', ');

            return (
              <Pressable
                key={iso}
                onPress={() => {
                  hapticSelection();
                  onSelectDate(iso);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={label}
                style={({ pressed }) => [
                  styles.capsule,
                  isInPeriod && styles.capsuleInPeriod,
                  isSelected && !isToday && styles.capsuleSelected,
                  isToday && styles.capsuleToday,
                  pressed && styles.pressed,
                ]}
              >
                {hasOpen || isFullyPaid ? (
                  <LinearGradient
                    colors={hasOpen ? openLiquid : paidLiquid}
                    start={{ x: 0.5, y: 0 }}
                    end={{ x: 0.5, y: 1 }}
                    style={[styles.liquid, { height: `${LIQUID_HEIGHT}%` as `${number}%` }]}
                    pointerEvents="none"
                  />
                ) : null}

                <Text
                  style={[
                    styles.weekday,
                    isSelected && !isToday && styles.weekdaySelected,
                    isToday && styles.weekdayToday,
                    !isInPeriod && styles.textOutOfPeriod,
                  ]}
                  numberOfLines={1}
                >
                  {formatWeekday(iso).toUpperCase()}
                </Text>
                <Text
                  style={[
                    styles.dayText,
                    isSelected && !isToday && styles.dayTextSelected,
                    isToday && styles.dayTextToday,
                    !isInPeriod && styles.textOutOfPeriod,
                  ]}
                >
                  {Number(iso.slice(8, 10))}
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
    root: {
      gap: spacing.xs,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
      paddingHorizontal: spacing.xxs,
    },
    month: {
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 1.1,
      textTransform: 'uppercase',
      color: theme.colors.textMuted,
    },
    hint: {
      fontSize: 10.5,
      color: theme.colors.textMuted,
    },
    todayChip: {
      minHeight: 28,
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    todayChipText: {
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 0.2,
      color: theme.colors.accent,
    },
    strip: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** Outside the active period: a deep plate that recedes. */
    capsule: {
      width: DAY_WIDTH,
      height: 76,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
      paddingTop: spacing.xs,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.isDark ? '#1C1E24' : theme.colors.glassBorder,
      backgroundColor: theme.isDark ? '#0F1013' : theme.colors.backgroundElevated,
      overflow: 'hidden',
    },
    /** Inside the active period: a lifted plate with a firmer frame. */
    capsuleInPeriod: {
      borderColor: theme.isDark ? '#2E323D' : theme.colors.glassBorderStrong,
      backgroundColor: theme.isDark ? '#1A1D24' : theme.colors.glassStrong,
    },
    capsuleSelected: {
      borderWidth: 1.5,
      borderColor: theme.colors.accent,
    },
    /** "Сегодня" is the loudest day on the strip. */
    capsuleToday: {
      borderWidth: 1.5,
      borderColor: theme.isDark ? '#FFFFFF' : theme.colors.textPrimary,
    },
    /** Fill rises from the bottom; the gradient fades it out on top. */
    liquid: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
    },
    weekday: {
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 0.6,
      color: theme.colors.textMuted,
    },
    weekdaySelected: {
      color: theme.colors.textPrimary,
      fontWeight: '800',
    },
    weekdayToday: {
      color: theme.isDark ? '#FFFFFF' : theme.colors.accent,
      fontWeight: '800',
    },
    dayText: {
      fontSize: 16,
      fontWeight: '700',
      letterSpacing: -0.3,
      color: theme.colors.textSecondary,
    },
    dayTextSelected: {
      color: theme.colors.textPrimary,
      fontWeight: '800',
    },
    dayTextToday: {
      color: theme.isDark ? '#FFFFFF' : theme.colors.accent,
      fontWeight: '800',
    },
    textOutOfPeriod: {
      color: theme.colors.textMuted,
    },
    pressed: {
      opacity: 0.65,
    },
  });
