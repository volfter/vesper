import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';

interface ApproxToggleProps {
  /** Whether the approximate-sum mode is on. */
  value: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  onLayout?: (event: LayoutChangeEvent) => void;
}

/**
 * The "≈" switch beside the sum field: a 36 px pill on a full touch target
 * with the shared chip tokens and mono inversion while active.
 */
export function ApproxToggle({
  value,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  onLayout,
}: ApproxToggleProps) {
  const styles = useThemedStyles(createStyles);

  return (
    <Pressable
      onPress={onPress}
      onLayout={onLayout}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, expanded: value }}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [styles.touch, pressed && styles.pressed]}
    >
      <View style={[styles.pill, value && styles.pillActive]}>
        <Text style={[styles.label, value && styles.labelActive]}>≈</Text>
      </View>
    </Pressable>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    touch: {
      minWidth: MIN_TOUCH,
      minHeight: MIN_TOUCH,
      flexShrink: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pill: {
      height: 36,
      minWidth: 32,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 10,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.chipBorder,
      backgroundColor: theme.colors.chipSurface,
    },
    pillActive: {
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.chipActiveBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.chipActiveSurface,
      ...(theme.controlGlowShadow ? { boxShadow: theme.controlGlowShadow } : {}),
    },
    label: {
      fontSize: 18,
      fontWeight: '600',
      color: theme.colors.chipText,
    },
    labelActive: {
      fontWeight: '700',
      color: theme.variant === 'mono' ? theme.colors.monoTabActiveInk : theme.colors.chipActiveText,
    },
    pressed: {
      opacity: 0.75,
    },
  });
