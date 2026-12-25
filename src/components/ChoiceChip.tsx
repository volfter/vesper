import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import type { Theme } from '@/theme';
import { radius } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

type ChoiceChipSize = 'sm' | 'md';

interface ChoiceChipProps {
  label: string;
  selected?: boolean;
  onPress: () => void;
  /** `sm` — компактная строка 30 px, `md` — плашка 36 px. */
  size?: ChoiceChipSize;
  disabled?: boolean;
  /** Маленькая изумрудная точка перед подписью: пресеты, зависящие от поступлений. */
  dot?: boolean;
  leading?: ReactNode;
  trailing?: ReactNode;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityRole?: 'button' | 'tab' | 'radio';
  style?: StyleProp<ViewStyle>;
  /** Отключает встроенную галочку выбора, когда хост уже шлёт свой сигнал. */
  haptic?: boolean;
}

/**
 * Один чип для всех списков с одиночным/множественным выбором: силуэт пилюли,
 * два размера, цель касания 44 px через hitSlop и общие токены чипа с
 * монохромной инверсией для активного состояния.
 */
export function ChoiceChip({
  label,
  selected = false,
  onPress,
  size = 'md',
  disabled = false,
  dot = false,
  leading,
  trailing,
  accessibilityLabel,
  accessibilityHint,
  accessibilityRole = 'button',
  style,
  haptic = true,
}: ChoiceChipProps) {
  const styles = useThemedStyles(createStyles);
  const hitSlop = size === 'sm'
    ? { top: 7, bottom: 7, left: 4, right: 4 }
    : { top: 4, bottom: 4, left: 4, right: 4 };

  return (
    <Pressable
      onPress={() => {
        if (haptic) {
          hapticSelection();
        }
        onPress();
      }}
      disabled={disabled}
      hitSlop={hitSlop}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={disabled ? { selected, disabled: true } : { selected }}
      style={({ pressed }) => [
        styles.chip,
        size === 'sm' ? styles.chipSm : styles.chipMd,
        selected && styles.chipActive,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
        style,
      ]}
    >
      {dot ? <View style={styles.dot} /> : null}
      {leading}
      <Text
        style={[
          styles.label,
          selected && styles.labelActive,
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
      {trailing}
    </Pressable>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.chipBorder,
      backgroundColor: theme.colors.chipSurface,
    },
    chipSm: {
      height: 30,
      paddingHorizontal: 10,
    },
    chipMd: {
      height: 36,
      paddingHorizontal: 14,
    },
    chipActive: {
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.chipActiveBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.chipActiveSurface,
      ...(theme.controlGlowShadow ? { boxShadow: theme.controlGlowShadow } : {}),
    },
    label: {
      flexShrink: 1,
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.colors.chipText,
    },
    labelActive: {
      fontWeight: '700',
      color: theme.variant === 'mono' ? theme.colors.monoTabActiveInk : theme.colors.chipActiveText,
    },
    dot: {
      width: 6,
      height: 6,
      borderRadius: radius.pill,
      backgroundColor: theme.colors.emerald,
      ...(theme.id === 'light-minimal'
        ? { borderWidth: 1, borderColor: theme.colors.border }
        : null),
    },
    disabled: {
      opacity: 0.45,
    },
    pressed: {
      opacity: 0.7,
    },
  });
