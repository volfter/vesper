import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import type { Theme } from '@/theme';
import { radius, spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

export type AppBadgeTone = 'accent' | 'paid' | 'neutral';

interface AppBadgeProps {
  label: string | number;
  /** `accent` counts, `paid` receipts and `neutral` paused tags. */
  tone?: AppBadgeTone;
  /** `pill` is the round 24 px counter; `tag` the compact inline label. */
  variant?: 'pill' | 'tag';
  style?: StyleProp<ViewStyle>;
}

/**
 * Shared compact badge: one geometry and one typography for counters, receipt
 * markers and pause tags, painted strictly through palette tokens (including
 * the BWR mono counter and Kraft paper counter variants).
 */
export function AppBadge({
  label,
  tone = 'accent',
  variant = 'pill',
  style,
}: AppBadgeProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isBwr = theme.id === 'bwr';
  const isPaper = theme.id === 'light-minimal';
  const useStrongAccentInk = isBwr || isPaper;

  return (
    <View
      style={[
        styles.badge,
        variant === 'tag' ? styles.tag : styles.pill,
        tone === 'accent' && styles.accent,
        tone === 'accent' && isBwr && styles.accentBwr,
        tone === 'accent' && isPaper && styles.accentPaper,
        tone === 'paid' && styles.paid,
        tone === 'neutral' && styles.neutral,
        style,
      ]}
    >
      <Text
        style={[
          styles.label,
          tone === 'accent' && (useStrongAccentInk ? styles.labelStrong : styles.accentLabel),
          tone === 'paid' && styles.paidLabel,
          tone === 'neutral' && styles.neutralLabel,
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    badge: {
      flexShrink: 0,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    },
    pill: {
      height: 24,
      minWidth: 24,
      paddingHorizontal: spacing.xs,
      borderRadius: radius.pill,
    },
    tag: {
      paddingHorizontal: spacing.xs,
      paddingVertical: spacing.xxs,
      borderRadius: radius.xs,
    },
    label: {
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 0.2,
      textAlign: 'center',
    },
    accent: {
      backgroundColor: theme.colors.accentSoft,
    },
    /** BWR: strict mono counter — red belongs to progress and debt only. */
    accentBwr: {
      borderWidth: 1,
      borderColor: theme.colors.monoPlateBorder,
      backgroundColor: theme.colors.monoPlate,
    },
    /** Kraft notebook: ink counter framed as a small paper pill. */
    accentPaper: {
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    accentLabel: {
      color: theme.colors.accent,
    },
    labelStrong: {
      color: theme.colors.textPrimary,
    },
    paid: {
      borderWidth: 1,
      borderColor: theme.colors.paidBorder,
      backgroundColor: theme.colors.paidSoft,
    },
    paidLabel: {
      color: theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.paid,
    },
    neutral: {
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    neutralLabel: {
      color: theme.colors.textMuted,
    },
  });
