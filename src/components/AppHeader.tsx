import { LinearGradient } from 'expo-linear-gradient';
import { CalendarDays, Pencil, RotateCcw } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, glass, gradients, radius, spacing, typography } from '@/theme';

interface AppHeaderProps {
  /** e.g. "Сегодня — 10 дек • 15 дней". */
  periodLabel: string;
  /** The calendar is in period-editing mode. */
  isEditing: boolean;
  /** The period starts before/after today and can be reset. */
  isShifted: boolean;
  onPressPeriod: () => void;
  onResetToday: () => void;
}

export function AppHeader({
  periodLabel,
  isEditing,
  isShifted,
  onPressPeriod,
  onResetToday,
}: AppHeaderProps) {
  return (
    <View style={styles.root}>
      <View style={styles.brandRow}>
        <LinearGradient
          colors={gradients.accentRich}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.orb}
        />
        <Text style={styles.brand}>Vesper</Text>
      </View>

      <View style={styles.pillRow}>
        <Pressable
          onPress={onPressPeriod}
          accessibilityRole="button"
          accessibilityLabel={`Текущий период: ${periodLabel}. Изменить период`}
          hitSlop={6}
          style={({ pressed }) => [
            styles.pill,
            isEditing && styles.pillActive,
            pressed && styles.pressed,
          ]}
        >
          <CalendarDays size={13} color={colors.accent} strokeWidth={2.2} />
          <Text style={styles.pillText} numberOfLines={1}>
            {periodLabel}
          </Text>
          <Pencil size={11} color={colors.textMuted} strokeWidth={2.2} />
        </Pressable>

        {isShifted ? (
          <Pressable
            onPress={onResetToday}
            accessibilityRole="button"
            accessibilityLabel="Вернуть начало периода на сегодня"
            hitSlop={6}
            style={({ pressed }) => [styles.todayChip, pressed && styles.pressed]}
          >
            <RotateCcw size={11} color={colors.textSecondary} strokeWidth={2.4} />
            <Text style={styles.todayText}>Сегодня</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.sm,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  orb: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  brand: {
    ...typography.title,
    fontSize: 30,
    lineHeight: 34,
    letterSpacing: -1.2,
  },
  pillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  pill: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: glass.border,
    backgroundColor: colors.glass,
  },
  pillActive: {
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  pressed: {
    opacity: 0.75,
  },
  pillText: {
    ...typography.label,
    fontSize: 12.5,
    color: colors.textSecondary,
    flexShrink: 1,
  },
  todayChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  todayText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.accent,
  },
});
