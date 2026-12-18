import { Calendar, ChevronDown, Clock } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

interface ReminderScheduleRowProps {
  /** Top label of the left selector, e.g. "Дата" or "Срок". */
  leftLabel: string;
  leftValue: string;
  rightLabel: string;
  rightValue: string;
  onPressLeft: () => void;
  onPressRight: () => void;
  leftAccessibilityLabel?: string;
  rightAccessibilityLabel?: string;
  /** Single status line under the row, e.g. "Напомнит 14.12.2026 в 22:00". */
  summaryText?: string | null;
  isWarning?: boolean;
}

/**
 * One symmetric pair of reminder selectors shared by settings and both entry
 * forms: a day/lead pill with a calendar glyph and a clock pill with a time.
 */
export function ReminderScheduleRow({
  leftLabel,
  leftValue,
  rightLabel,
  rightValue,
  onPressLeft,
  onPressRight,
  leftAccessibilityLabel,
  rightAccessibilityLabel,
  summaryText,
  isWarning = false,
}: ReminderScheduleRowProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <View>
      <View style={styles.row}>
        <View style={[styles.column, styles.leftColumn]}>
          <Text style={styles.label}>{leftLabel}</Text>
          <Pressable
            onPress={onPressLeft}
            accessibilityRole="button"
            accessibilityLabel={leftAccessibilityLabel ?? `${leftLabel}: ${leftValue}`}
            style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
          >
            <View style={styles.valueGroup}>
              <Calendar size={16} color={theme.colors.textSecondary} strokeWidth={2.2} />
              <Text style={styles.value} numberOfLines={1}>
                {leftValue}
              </Text>
            </View>
            <ChevronDown size={16} color={theme.colors.textSecondary} strokeWidth={2.2} />
          </Pressable>
        </View>

        <View style={styles.column}>
          <Text style={styles.label}>{rightLabel}</Text>
          <Pressable
            onPress={onPressRight}
            accessibilityRole="button"
            accessibilityLabel={rightAccessibilityLabel ?? `${rightLabel}: ${rightValue}`}
            style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
          >
            <View style={styles.valueGroup}>
              <Clock size={16} color={theme.colors.textSecondary} strokeWidth={2.2} />
              <Text style={styles.value} numberOfLines={1}>
                {rightValue}
              </Text>
            </View>
            <ChevronDown size={16} color={theme.colors.textSecondary} strokeWidth={2.2} />
          </Pressable>
        </View>
      </View>

      {summaryText ? (
        <Text style={[styles.summary, isWarning && styles.summaryWarning]}>{summaryText}</Text>
      ) : null}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      gap: 12,
    },
    column: {
      flex: 1,
      minWidth: 0,
    },
    /** The day/lead label runs longer than the clock, so it gets extra room. */
    leftColumn: {
      flex: 1.35,
    },
    label: {
      marginBottom: 6,
      fontSize: 12,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    pill: {
      height: 44,
      borderRadius: 999,
      paddingHorizontal: 12,
      backgroundColor: theme.colors.surfaceAlt,
      borderWidth: 1,
      borderColor: theme.colors.border,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
    },
    valueGroup: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    value: {
      flexShrink: 1,
      fontSize: 14,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    summary: {
      marginTop: 8,
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    summaryWarning: {
      color: theme.colors.danger,
    },
    pressed: {
      opacity: 0.7,
    },
  });
