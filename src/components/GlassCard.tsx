import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { Theme } from '@/theme';
import { radius } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

import { useGlassTarget } from './GlassTarget';

interface GlassCardProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Padding applied to the inner content box. */
  contentStyle?: StyleProp<ViewStyle>;
  cornerRadius?: number;
  intensity?: number;
  elevated?: boolean;
}

/**
 * Frosted surface: blur underlay + translucent tint + top sheen + hairline.
 * The layers are ordered so the card still looks like glass when the native
 * blur is unavailable (older Android).
 */
export function GlassCard({
  children,
  style,
  contentStyle,
  cornerRadius = radius.lg,
  intensity,
  elevated = true,
}: GlassCardProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const blurTarget = useGlassTarget();

  return (
    <View
      style={[
        styles.shell,
        { borderRadius: cornerRadius },
        elevated ? theme.shadows.card : null,
        style,
      ]}
    >
      <BlurView
        intensity={intensity ?? theme.glass.intensity}
        tint={theme.isDark ? 'dark' : 'light'}
        blurMethod="dimezisBlurViewSdk31Plus"
        blurTarget={blurTarget ?? undefined}
        style={StyleSheet.absoluteFill}
      />
      <View style={[StyleSheet.absoluteFill, styles.tint]} />
      <LinearGradient
        colors={theme.gradients.sheen}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View style={contentStyle}>{children}</View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    shell: {
      overflow: 'hidden',
      borderWidth: theme.glass.borderWidth,
      borderColor: theme.glass.border,
      backgroundColor: theme.colors.cardSurface,
    },
    tint: {
      backgroundColor: theme.colors.glass,
    },
  });
