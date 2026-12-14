import { ChevronRight } from 'lucide-react-native';
import type { ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

import { AppSwitch } from './AppSwitch';

interface SwitchRowProps {
  title: string;
  hint?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  accessibilityLabel?: string;
  disabled?: boolean;
  /** `warning` paints the paused state instead of the usual accent. */
  tone?: 'accent' | 'warning';
  style?: StyleProp<ViewStyle>;
}

/**
 * Settings-style toggle row: the text column on the left and the themed
 * `AppSwitch` on the right. One 44 px touch height and rhythm for every sheet
 * and settings card.
 */
export function SwitchRow({
  title,
  hint,
  value,
  onValueChange,
  accessibilityLabel,
  disabled = false,
  tone = 'accent',
  style,
}: SwitchRowProps) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={[styles.row, style]}>
      <View style={styles.text}>
        <Text style={styles.title}>{title}</Text>
        {hint ? <Text style={styles.secondary}>{hint}</Text> : null}
      </View>
      <AppSwitch
        value={value}
        onValueChange={onValueChange}
        accessibilityLabel={accessibilityLabel}
        disabled={disabled}
        tone={tone}
      />
    </View>
  );
}

interface LinkRowProps {
  title: string;
  /** Optional second line under the title. */
  subtitle?: string;
  /** Alias of `subtitle` for value-style rows. */
  value?: string;
  /** Leading icon; pass it at `size={16}` so every row shares the rhythm. */
  icon?: ReactNode;
  /** Custom trailing node; overrides the default chevron. */
  trailing?: ReactNode;
  /** Hide the default trailing chevron (e.g. destructive end-of-list action). */
  showChevron?: boolean;
  danger?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Navigational or action row: optional 16 px icon, title with a quiet subtitle
 * and either a custom trailing node or the shared 16 px chevron. Used alone in
 * cards or inside grouped lists with their own hairline separators.
 */
export function LinkRow({
  title,
  subtitle,
  value,
  icon,
  trailing,
  showChevron = true,
  danger = false,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  style,
}: LinkRowProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const secondary = subtitle ?? value;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [styles.row, pressed && styles.pressed, style]}
    >
      {icon}
      <View style={styles.text}>
        <Text style={[styles.title, danger && styles.danger]}>{title}</Text>
        {secondary ? <Text style={styles.secondary}>{secondary}</Text> : null}
      </View>
      {trailing ?? (showChevron ? (
        <ChevronRight size={16} strokeWidth={2.4} color={theme.colors.textMuted} />
      ) : null)}
    </Pressable>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    row: {
      minHeight: MIN_TOUCH,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    text: {
      flex: 1,
      gap: 2,
    },
    title: {
      ...typography.body,
      fontSize: 14,
      color: theme.colors.textPrimary,
    },
    secondary: {
      flexShrink: 1,
      fontSize: 12,
      fontWeight: '400',
      lineHeight: 16,
      color: theme.colors.textMuted,
    },
    danger: {
      color: theme.colors.danger,
    },
    pressed: {
      opacity: 0.7,
    },
  });
