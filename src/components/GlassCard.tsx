import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { Theme } from '@/theme';
import { radius } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';

interface GlassCardProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Padding applied to the inner content box. */
  contentStyle?: StyleProp<ViewStyle>;
  cornerRadius?: number;
  /** Adds the soft elevation shadow; off by default for flat matte plates. */
  elevated?: boolean;
}

/**
 * Matte graphite plate: `#141517` fill with a hairline `#26282C` border.
 * Named `GlassCard` for continuity, but the frosted blur is gone — the
 * tactile system builds depth with tone and hairlines, not light.
 */
export function GlassCard({
  children,
  style,
  contentStyle,
  cornerRadius = radius.lg,
  elevated = false,
}: GlassCardProps) {
  const styles = useThemedStyles(createStyles);

  return (
    <View
      style={[styles.shell, { borderRadius: cornerRadius }, elevated ? styles.elevated : null, style]}
    >
      <View style={contentStyle}>{children}</View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    shell: {
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.cardSurface,
    },
    elevated: {
      ...theme.shadows.card,
    },
  });
