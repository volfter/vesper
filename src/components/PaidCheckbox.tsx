import { LinearGradient } from 'expo-linear-gradient';
import { Check } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import type { Theme } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

/** Filled-on-check control. The parent row owns the press handling. */
export function PaidCheckbox({ checked }: { checked: boolean }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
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
    <View style={[styles.ring, isMono && styles.ringMono, checked && styles.ringChecked]}>
      <Animated.View
        style={[
          styles.fillClip,
          isMono && styles.fillClipMono,
          {
            opacity: progress,
            transform: [{ scale: progress }],
          },
        ]}
      >
        {isMono ? (
          // Flat chrome: a solid white (or ink) tile with an inverted check.
          <View style={[styles.fill, styles.fillMono]}>
            <Check size={12} color={theme.colors.monoCheckInk} strokeWidth={3.6} />
          </View>
        ) : (
          <LinearGradient
            // "Оплачено" follows the paid cue of the theme (#1, #36): emerald on
            // hued palettes, pure grey on the two monochrome ones.
            colors={theme.gradients.paid}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.fill}
          >
            <Check size={14} color={theme.colors.checkboxCheck} strokeWidth={3.2} />
          </LinearGradient>
        )}
      </Animated.View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    /** Geometry comes from the theme: 28 px chip or a 22 px rounded tile. */
    ring: {
      width: theme.checkSize,
      height: theme.checkSize,
      borderRadius: theme.checkRadius,
      borderWidth: 1.5,
      borderColor: theme.colors.checkboxBorder,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ringChecked: {
      borderColor: 'transparent',
    },
    /** Flat chrome: graphite outline instead of the hued checkbox ring. */
    ringMono: {
      borderColor: theme.colors.monoCheckBorder,
    },
    fillClip: {
      position: 'absolute',
      top: 1,
      left: 1,
      right: 1,
      bottom: 1,
      borderRadius: theme.checkRadius,
      overflow: 'hidden',
    },
    fillClipMono: {
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
    },
    fill: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    fillMono: {
      backgroundColor: theme.colors.monoCheckFill,
    },
  });
