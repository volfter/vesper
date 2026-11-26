import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, glass, gradients, radius, shadows } from '@/theme';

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
  intensity = glass.intensity,
  elevated = true,
}: GlassCardProps) {
  const blurTarget = useGlassTarget();

  return (
    <View
      style={[
        styles.shell,
        { borderRadius: cornerRadius },
        elevated ? shadows.card : null,
        style,
      ]}
    >
      <BlurView
        intensity={intensity}
        tint="dark"
        blurMethod="dimezisBlurViewSdk31Plus"
        blurTarget={blurTarget ?? undefined}
        style={StyleSheet.absoluteFill}
      />
      <View style={[StyleSheet.absoluteFill, styles.tint]} />
      <LinearGradient
        colors={gradients.sheen}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View style={contentStyle}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    overflow: 'hidden',
    borderWidth: glass.borderWidth,
    borderColor: glass.border,
    backgroundColor: 'rgba(17, 21, 39, 0.62)',
  },
  tint: {
    backgroundColor: colors.glass,
  },
});
