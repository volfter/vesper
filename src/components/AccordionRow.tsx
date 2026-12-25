import { ChevronRight } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, MOTION_DURATION, MOTION_EASING, MOTION_SHIFT, spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

interface AccordionRowProps {
  open: boolean;
  onToggle: () => void;
  /** Содержимое строки между шевроном слева и правым краем. */
  children: ReactNode;
  /** Необязательный статичный блок под триггером (например, примечание-сводка). */
  below?: ReactNode;
  /** Раскрываемый блок под триггером, пока `open`. */
  body?: ReactNode;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  disabled?: boolean;
  /** Скрыть шеврон, когда строке нечего раскрывать. */
  showChevron?: boolean;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  bodyStyle?: StyleProp<ViewStyle>;
}

/**
 * Общая сворачиваемая строка: один триггер на 44 px с шевроном слева, который
 * поворачивается на 0° → 90° по таймлайну раскрытия приложения, необязательная
 * статичная заметка и тело, которое появляется только через прозрачность и
 * короткий подъём, без изменения геометрии.
 */
export function AccordionRow({
  open,
  onToggle,
  children,
  below,
  body,
  accessibilityLabel,
  accessibilityHint,
  disabled = false,
  showChevron = true,
  style,
  contentStyle,
  bodyStyle,
}: AccordionRowProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [reveal] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.timing(reveal, {
      toValue: open ? 1 : 0,
      duration: MOTION_DURATION.reveal,
      easing: MOTION_EASING,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [open, reveal]);

  const chevron = reveal.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] });
  const lift = reveal.interpolate({
    inputRange: [0, 1],
    outputRange: [MOTION_SHIFT.reveal, 0],
  });

  return (
    <View>
      <Pressable
        onPress={() => {
          if (disabled) {
            return;
          }
          hapticSelection();
          onToggle();
        }}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        accessibilityState={disabled ? { expanded: open, disabled: true } : { expanded: open }}
        style={({ pressed }) => [
          styles.trigger,
          pressed && !disabled && styles.pressed,
          style,
        ]}
      >
        {showChevron ? (
          <Animated.View style={{ transform: [{ rotate: chevron }] }}>
            <ChevronRight size={13} strokeWidth={2.6} color={theme.colors.textMuted} />
          </Animated.View>
        ) : null}
        <View style={[styles.content, contentStyle]}>{children}</View>
      </Pressable>

      {below}

      {open && body != null ? (
        <Animated.View
          style={[bodyStyle, { opacity: reveal, transform: [{ translateY: lift }] }]}
        >
          {body}
        </Animated.View>
      ) : null}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    trigger: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: MIN_TOUCH,
      paddingVertical: spacing.xxs,
    },
    content: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    pressed: {
      opacity: 0.7,
    },
  });
