import { Pressable, StyleSheet, Text } from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';

interface PickerCellProps {
  label: string | number;
  onPress: () => void;
  accessibilityLabel: string;
  /** Active pick of the grid: solid accent plate with the glow of the theme. */
  selected?: boolean;
  /** Today's day or month: a quiet accent ring instead of a fill. */
  current?: boolean;
}

/**
 * One cell of the compact picker grids (payroll anchor day, month wheel).
 * Shared geometry and typography keep both wheels reading as one control:
 * equal share of the row, full touch height and one accent plate for the pick.
 */
export function PickerCell({
  label,
  onPress,
  accessibilityLabel,
  selected = false,
  current = false,
}: PickerCellProps) {
  const styles = useThemedStyles(createStyles);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.cell,
        current && styles.cellCurrent,
        selected && styles.cellSelected,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.label, current && styles.labelCurrent, selected && styles.labelSelected]}>
        {label}
      </Text>
    </Pressable>
  );
}

const createStyles = (theme: Theme) => {
  const isMono = theme.variant === 'mono';
  const isLightMinimal = theme.id === 'light-minimal';
  /** Active plate: mono themes invert their tab plate instead of the accent. */
  const plate = isMono ? theme.colors.monoTabActive : theme.colors.accent;
  const plateInk = isMono ? theme.colors.monoTabActiveInk : theme.colors.textOnAccent;

  return StyleSheet.create({
    cell: {
      flex: 1,
      minWidth: 0,
      minHeight: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surfaceAlt,
    },
    cellCurrent: {
      borderColor: plate,
    },
    cellSelected: {
      borderColor: plate,
      backgroundColor: plate,
      ...(theme.controlGlowShadow ? { boxShadow: theme.controlGlowShadow } : {}),
    },
    label: {
      fontSize: 14,
      fontWeight: '600',
      fontVariant: ['tabular-nums'],
      textAlign: 'center',
      color: theme.colors.textSecondary,
    },
    labelCurrent: {
      color: isLightMinimal ? theme.colors.textPrimary : plate,
    },
    labelSelected: {
      color: plateInk,
      fontWeight: '700',
    },
    pressed: {
      opacity: 0.7,
    },
  });
};
