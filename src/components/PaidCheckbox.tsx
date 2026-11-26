import { LinearGradient } from 'expo-linear-gradient';
import { Check } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { colors, gradients } from '@/theme';

/** Filled-on-check control. The parent row owns the press handling. */
export function PaidCheckbox({ checked }: { checked: boolean }) {
  const [progress] = useState(() => new Animated.Value(checked ? 1 : 0));

  useEffect(() => {
    const animation = Animated.spring(progress, {
      toValue: checked ? 1 : 0,
      useNativeDriver: true,
      friction: 7,
      tension: 140,
    });
    animation.start();
    return () => animation.stop();
  }, [checked, progress]);

  return (
    <View style={[styles.ring, checked && styles.ringChecked]}>
      <Animated.View
        style={[
          styles.fillClip,
          {
            opacity: progress,
            transform: [{ scale: progress }],
          },
        ]}
      >
        <LinearGradient
          colors={gradients.accent}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.fill}
        >
          <Check size={14} color={colors.textOnAccent} strokeWidth={3.4} />
        </LinearGradient>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.glassBorderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringChecked: {
    borderColor: 'transparent',
  },
  fillClip: {
    position: 'absolute',
    top: 1,
    left: 1,
    right: 1,
    bottom: 1,
    borderRadius: 999,
    overflow: 'hidden',
  },
  fill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
