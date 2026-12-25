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
  /** Поворачивает шеврон вверх, пока выбор открыт. */
  expanded?: boolean;
  /** Необязательный ведущий глиф перед подписью. */
  leading?: ReactNode;
  /** Скрывает шеврон у плашек-действий, заимствующих оболочку триггера. */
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
 * Один триггер-пилюля для выпадашек и выборов: высота 36 px, тихая заливка
 * и тонкая обводка, однострочная подпись 13 px и шеврон, который переворачивается,
 * пока меню развёрнуто.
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
