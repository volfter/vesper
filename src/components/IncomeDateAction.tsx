import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

import type { Theme } from '@/theme';
import { radius, spacing, typography } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';

interface IncomeDateActionProps {
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * Компактное действие «Указать дату ›» для поступления с открытым окном даты.
 * Живёт рядом с кликабельными плашками, а не внутри них: на вебе обе роли —
 * настоящие `<button>`, вложенные кнопки недопустимы.
 */
export function IncomeDateAction({ onPress, style }: IncomeDateActionProps) {
  const styles = useThemedStyles(createStyles);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Указать дату"
      hitSlop={spacing.xs}
      style={({ pressed }) => [styles.action, style, pressed && styles.pressed]}
    >
      <Text style={styles.label}>Указать дату ›</Text>
    </Pressable>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    action: {
      alignSelf: 'flex-start',
      borderRadius: radius.xs,
    },
    label: {
      ...typography.caption,
      fontWeight: '700',
      color:
        theme.variant === 'mono'
          ? theme.colors.monoRingArc
          : theme.id === 'light-minimal'
            ? theme.colors.textPrimary
            : theme.colors.accent,
    },
    pressed: {
      opacity: 0.65,
    },
  });
