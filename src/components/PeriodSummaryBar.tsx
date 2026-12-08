import { CalendarDays, Calculator, Pencil } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { formatDayMonth, formatDaysShort } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

interface PeriodSummaryBarProps {
  startDate: string;
  endDate: string;
  /** Inclusive day count of the period. */
  days: number;
  /** Opens `PeriodSheet` — the only place the window is edited. */
  onEditPeriod: () => void;
  /** Opens the month grid that filters the feed by day. */
  onOpenCalendar: () => void;
  /** Opens `CalculatorSheet` over the screen. */
  onOpenCalculator: () => void;
  /** A day filter is active, so the calendar button reads as pressed. */
  isDayFiltered: boolean;
}

/**
 * Header of the period plate: the tappable window title and the two 40×40
 * icon plates that open the calculator and the month grid.
 */
export function PeriodSummaryBar({
  startDate,
  endDate,
  days,
  onEditPeriod,
  onOpenCalendar,
  onOpenCalculator,
  isDayFiltered,
}: PeriodSummaryBarProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  const isHorizon = theme.variant === 'horizon';
  const plateIcon = isMono ? theme.colors.monoPlateIcon : theme.colors.textSecondary;
  const activeIcon = isMono ? theme.colors.monoPlateIcon : theme.colors.accent;

  const periodSpoken = `Период ${formatDayMonth(startDate)} — ${formatDayMonth(
    endDate,
  )}, ${formatDaysShort(days)}`;

  return (
    <View style={styles.head}>
      {/* Title and the icon plates share one axis: the buttons hug the right
          edge of the date line, the meta caption sits under both of them. */}
      <View style={styles.headRow}>
        <Pressable
          onPress={() => {
            hapticSelection();
            onEditPeriod();
          }}
          accessibilityRole="button"
          accessibilityLabel={`${periodSpoken}. Изменить период`}
          accessibilityHint="Открыть выбор границ периода"
          style={({ pressed }) => [styles.periodZone, pressed && styles.periodZonePressed]}
        >
          <Text style={styles.periodTitle} numberOfLines={1}>
            {formatDayMonth(startDate)} — {formatDayMonth(endDate)}
          </Text>
          <Pencil size={11} color={theme.colors.textMuted} strokeWidth={2.4} />
        </Pressable>

        <View style={styles.actions}>
          <Pressable
            onPress={() => {
              hapticSelection();
              onOpenCalculator();
            }}
            accessibilityRole="button"
            accessibilityLabel="Калькулятор периода"
            accessibilityHint="Открыть калькулятор с суммами периода"
            style={({ pressed }) => [
              styles.iconButton,
              isMono && styles.iconButtonMono,
              isHorizon && styles.iconButtonHorizon,
              pressed && styles.iconButtonPressed,
            ]}
          >
            <Calculator size={18} color={plateIcon} strokeWidth={2} />
          </Pressable>

          <Pressable
            onPress={() => {
              hapticSelection();
              onOpenCalendar();
            }}
            accessibilityRole="button"
            accessibilityLabel={
              isDayFiltered ? 'Календарь, есть фильтр по дню' : 'Календарь периода'
            }
            accessibilityHint="Открыть сетку месяца и выбрать день"
            style={({ pressed }) => [
              styles.iconButton,
              isMono && styles.iconButtonMono,
              isHorizon && styles.iconButtonHorizon,
              isDayFiltered && (isMono ? styles.iconButtonMonoActive : styles.iconButtonActive),
              pressed && styles.iconButtonPressed,
            ]}
          >
            <CalendarDays
              size={18}
              color={isDayFiltered ? activeIcon : plateIcon}
              strokeWidth={2}
            />
            {isDayFiltered ? <View style={styles.filterDot} /> : null}
          </Pressable>
        </View>
      </View>

      <Text style={styles.periodMeta} numberOfLines={1}>
        АКТИВНЫЙ ПЕРИОД · {formatDaysShort(days).toUpperCase()}
      </Text>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    head: {
      gap: 2,
    },
    /** Date line and the icon plates sit on one axis; buttons hug the right. */
    headRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
      minHeight: MIN_TOUCH,
    },
    /** The date line edits the window; it carries no plate of its own. */
    periodZone: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minWidth: 0,
      minHeight: MIN_TOUCH,
      borderRadius: radius.md,
    },
    periodZonePressed: {
      opacity: 0.66,
    },
    periodTitle: {
      flexShrink: 1,
      fontSize: 18,
      fontWeight: '700',
      letterSpacing: -0.3,
      color:
        theme.variant === 'horizon'
          ? theme.isDark
            ? '#F1F5F9'
            : '#0F172A'
          : theme.colors.textPrimary,
    },
    periodMeta: {
      fontSize: 11,
      fontWeight: '600',
      letterSpacing: 0.8,
      color:
        theme.variant === 'horizon'
          ? theme.isDark
            ? '#94A3B8'
            : '#475569'
          : theme.colors.textSecondary,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    /** 40×40: a quiet geometric plate, never a pill or a wide plate. */
    iconButton: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.controlBorder,
      backgroundColor: theme.colors.controlSurface,
    },
    iconButtonActive: {
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    /** Mono: dense graphite plate with white ink, exactly like the header. */
    iconButtonMono: {
      borderColor: theme.colors.monoPlateBorder,
      backgroundColor: theme.colors.monoPlate,
    },
    /** Horizon: light translucent plate that sits straight on the sky. */
    iconButtonHorizon: {
      borderColor: theme.isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.14)',
      backgroundColor: theme.isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.04)',
    },
    /** A day filter lights the plate with a crisp white edge. */
    iconButtonMonoActive: {
      borderColor: theme.colors.monoRingArc,
    },
    iconButtonPressed: {
      backgroundColor: theme.colors.glassStrong,
    },
    filterDot: {
      position: 'absolute',
      top: 7,
      right: 7,
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: theme.colors.accent,
    },
  });
