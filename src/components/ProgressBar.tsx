import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';

import { gradients } from '@/theme';

interface ProgressBarProps {
  /** 0…1 */
  value: number;
  height?: number;
}

export function ProgressBar({ value, height = 6 }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(1, value));
  const fillWidth = `${clamped * 100}%` as `${number}%`;

  return (
    <View
      style={[styles.track, { height, borderRadius: height / 2 }]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
    >
      {clamped > 0 ? (
        <LinearGradient
          colors={gradients.progress}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={[styles.fill, { width: fillWidth, borderRadius: height / 2 }]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: '100%',
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  fill: {
    height: '100%',
  },
});
