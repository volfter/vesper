import { ChevronDown } from 'lucide-react-native';
import { forwardRef, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityState,
  type AccessibilityValue,
  type LayoutChangeEvent,
  type PressableInstance,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import type { Theme } from '@/theme';
import { radius } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

interface SelectTriggerProps {
  label: string;
  onPress: () => void;
  /** Rotates the chevron to point up while the picker is open. */
  expanded?: boolean;
  /** Optional leading glyph before the label. */
  leading?: ReactNode;
  /** Hide the chevron for action plates that borrow the trigger chrome. */
  showChevron?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityValue?: AccessibilityValue;
  accessibilityState?: AccessibilityState;
  style?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
  onLayout?: (event: LayoutChangeEvent) => void;
}

/**
 * One pill trigger for dropdowns and pickers: 36 px tall, quiet well fill and
 * hairline, a single-line 13 px label and the chevron that turns over while
 * the menu is expanded.
 */
export const SelectTrigger = forwardRef<PressableInstance, SelectTriggerProps>(
  function SelectTrigger(
    {
      label,
      onPress,
      expanded = false,
      leading,
      showChevron = true,
      disabled = false,
      accessibilityLabel,
      accessibilityHint,
      accessibilityValue,
      accessibilityState,
      style,
      labelStyle,
      onLayout,
    },
    ref,
  ) {
    const theme = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
      <Pressable
        ref={ref}
        onPress={onPress}
        disabled={disabled}
        hitSlop={4}
        onLayout={onLayout}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityHint={accessibilityHint}
        accessibilityValue={accessibilityValue}
        accessibilityState={{
          ...accessibilityState,
          expanded: accessibilityState?.expanded ?? expanded,
          disabled: accessibilityState?.disabled ?? disabled,
        }}
        style={({ pressed }) => [
          styles.trigger,
          disabled && styles.disabled,
          pressed && !disabled && styles.pressed,
          style,
        ]}
      >
        {leading ? <View style={styles.leading}>{leading}</View> : null}
        <Text style={[styles.label, labelStyle]} numberOfLines={1}>
          {label}
        </Text>
        {showChevron ? (
          <View style={[styles.chevron, expanded && styles.chevronOpen]}>
            <ChevronDown size={14} color={theme.colors.textSecondary} strokeWidth={2.4} />
          </View>
        ) : null}
      </Pressable>
    );
  },
);

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    trigger: {
      height: 36,
      flexShrink: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    leading: {
      flexShrink: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    label: {
      flexShrink: 1,
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    chevron: {
      flexShrink: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chevronOpen: {
      transform: [{ rotate: '180deg' }],
    },
    disabled: {
      opacity: 0.45,
    },
    pressed: {
      opacity: 0.7,
    },
  });
