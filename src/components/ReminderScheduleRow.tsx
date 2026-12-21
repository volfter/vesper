import { Calendar, Clock } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

import { SelectTrigger } from './SelectTrigger';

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
  /** Rotates the left chevron while its picker is open. */
  leftExpanded?: boolean;
  /** Rotates the right chevron while its picker is open. */
  rightExpanded?: boolean;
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
  leftExpanded,
  rightExpanded,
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
          <SelectTrigger
            label={leftValue}
            onPress={onPressLeft}
            expanded={leftExpanded}
            leading={<Calendar size={14} color={theme.colors.textSecondary} strokeWidth={2.2} />}
            accessibilityLabel={leftAccessibilityLabel ?? `${leftLabel}: ${leftValue}`}
            labelStyle={styles.triggerLabel}
          />
        </View>

        <View style={styles.column}>
          <Text style={styles.label}>{rightLabel}</Text>
          <SelectTrigger
            label={rightValue}
            onPress={onPressRight}
            expanded={rightExpanded}
            leading={<Clock size={14} color={theme.colors.textSecondary} strokeWidth={2.2} />}
            accessibilityLabel={rightAccessibilityLabel ?? `${rightLabel}: ${rightValue}`}
            labelStyle={styles.triggerLabel}
          />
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
    /** The value takes the free room, so the chevron hugs the right edge. */
    triggerLabel: {
      flexGrow: 1,
    },
    summary: {
      marginTop: 8,
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    summaryWarning: {
      color: theme.colors.danger,
    },
  });
