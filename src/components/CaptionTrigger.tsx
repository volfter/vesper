import { ChevronDown } from 'lucide-react-native';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
} from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

interface CaptionTriggerProps {
  label: string;
  onPress: () => void;
  /** Turns the caret over while the month picker is open. */
  expanded?: boolean;
  accessibilityLabel: string;
  accessibilityHint?: string;
  /** Host typography: chart captions compact, calendar title headline-sized. */
  labelStyle?: StyleProp<TextStyle>;
}

/**
 * Date caption trigger shared by the stats chart and the calendar sheet: one
 * wrapper seat, one chevron and one press affordance so both month pickers
 * read as the same control.
 */
export function CaptionTrigger({
  label,
  onPress,
  expanded = false,
  accessibilityLabel,
  accessibilityHint,
  labelStyle,
}: CaptionTriggerProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 8, bottom: 8 }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ expanded }}
      style={({ pressed }) => [styles.trigger, pressed && styles.pressed]}
    >
      <Text style={[styles.label, labelStyle]}>{label}</Text>
      <View style={[styles.chevron, expanded && styles.chevronOpen]}>
        <ChevronDown size={14} color={theme.colors.textSecondary} strokeWidth={2.4} />
      </View>
    </Pressable>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    /** Fixed 170 px seat: the arrows keep one x on any caption name. */
    trigger: {
      width: 170,
      flexShrink: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xxs,
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.xs,
      borderRadius: radius.pill,
    },
    label: {
      flexShrink: 1,
      minWidth: 0,
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
    chevron: {
      width: 14,
      height: 14,
      flexShrink: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** Open wheel: the caret flips so the caption reads as a pressed control. */
    chevronOpen: {
      transform: [{ rotate: '180deg' }],
    },
    pressed: {
      opacity: 0.7,
    },
  });
