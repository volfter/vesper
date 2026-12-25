import { Pressable, StyleSheet, Text } from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';

interface PickerCellProps {
  label: string | number;
  onPress: () => void;
  accessibilityLabel: string;
  /** Активный выбор сетки: сплошная акцентная плашка со свечением темы. */
  selected?: boolean;
  /** Сегодняшний день или месяц: тихое акцентное кольцо вместо заливки. */
  current?: boolean;
}

/**
 * Одна ячейка компактных сеток выбора (день привязки зарплаты, колесо месяцев).
 * Общая геометрия и типографика держат оба колеса одним контролом: равная
 * доля строки, полная высота касания и одна акцентная плашка для выбора.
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
  /** Активная плашка: моно-темы инвертируют свою плашку вкладки вместо акцента. */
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
