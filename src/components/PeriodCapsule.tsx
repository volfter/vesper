import { CalendarRange, Pencil } from 'lucide-react-native';
import { Pressable, StyleSheet, Text } from 'react-native';

import type { Theme } from '@/theme';
import { radius } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { formatDayMonth, formatDays, formatDaysShort } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

interface PeriodCapsuleProps {
  startDate: string;
  endDate: string;
  /** Inclusive day count of the period. */
  days: number;
  /** Opens `PeriodSheet` — the only place the window is edited. */
  onEdit: () => void;
}

/** "5 дек — 25 дек · 21 дн." with a pencil on the right. */
export function PeriodCapsule({ startDate, endDate, days, onEdit }: PeriodCapsuleProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <Pressable
      onPress={() => {
        hapticSelection();
        onEdit();
      }}
      accessibilityRole="button"
      accessibilityLabel={`Период ${formatDayMonth(startDate)} — ${formatDayMonth(
        endDate,
      )}, ${formatDays(days)}. Изменить период`}
      style={({ pressed }) => [styles.capsule, pressed && styles.pressed]}
    >
      <CalendarRange size={13} color={theme.colors.accent} strokeWidth={2.3} />
      <Text style={styles.label} numberOfLines={1}>
        {formatDayMonth(startDate)} — {formatDayMonth(endDate)}
        <Text style={styles.muted}> · {formatDaysShort(days)}</Text>
      </Text>
      <Pencil size={12} color={theme.colors.textMuted} strokeWidth={2.2} />
    </Pressable>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    capsule: {
      flexShrink: 1,
      maxWidth: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
    },
    pressed: {
      backgroundColor: theme.colors.glassStrong,
    },
    label: {
      flexShrink: 1,
      fontSize: 12.5,
      fontWeight: '700',
      letterSpacing: -0.1,
      color: theme.colors.textPrimary,
    },
    muted: {
      fontWeight: '500',
      color: theme.colors.textMuted,
    },
  });
