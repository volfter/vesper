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
  /** `sm` is the compact 30 px row, `md` the 36 px plate. */
  size?: ChoiceChipSize;
  disabled?: boolean;
  /** Small emerald dot before the label: receipt-driven presets. */
  dot?: boolean;
  leading?: ReactNode;
  trailing?: ReactNode;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityRole?: 'button' | 'tab' | 'radio';
  style?: StyleProp<ViewStyle>;
  /** Disable the built-in selection tick when the host already fires one. */
  haptic?: boolean;
}

/**
 * One chip for every single/multi-select list: pill silhouette, two sizes,
 * a 44 px touch target via hitSlop and the shared chip tokens with mono
 * inversion for the active state.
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
      ...(theme.controlGlow ? { boxShadow: `0 4px 16px ${theme.controlGlow}` } : {}),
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
