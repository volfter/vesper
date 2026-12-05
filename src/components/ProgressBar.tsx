import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';

import type { Theme } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

interface ProgressBarProps {
  /** 0…1 */
  value: number;
  height?: number;
  /** Overrides the indigo gradient, e.g. red while something is overdue (#14). */
  tone?: 'accent' | 'danger' | 'paid';
}

export function ProgressBar({ value, height = 6, tone = 'accent' }: ProgressBarProps) {
  const { gradients } = useTheme();
  const styles = useThemedStyles(createStyles);
  const clamped = Math.max(0, Math.min(1, value));
  const fillWidth = `${clamped * 100}%` as `${number}%`;
  const fill =
    tone === 'danger' ? gradients.danger : tone === 'paid' ? gradients.paid : gradients.progress;

  return (
    <View
      style={[styles.track, { height, borderRadius: height / 2 }]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
    >
      {clamped > 0 ? (
        <LinearGradient
          colors={fill}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={[styles.fill, { width: fillWidth, borderRadius: height / 2 }]}
        />
      ) : null}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    track: {
      width: '100%',
      overflow: 'hidden',
      backgroundColor: theme.colors.trackFill,
    },
    fill: {
      height: '100%',
    },
  });
