import { LinearGradient } from 'expo-linear-gradient';
import { Check } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import type { Theme } from '@/theme';
import { MOTION_DURATION, MOTION_EASING, MOTION_SCALE } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

interface PaidCheckboxProps {
  checked: boolean;
  /** The row owns the press, so it hands the finger down as a flag. */
  pressed?: boolean;
}

/**
 * Filled-on-check control. The state itself is read straight from `checked`,
 * so the tick is painted on the very frame the data flips: no value starts at
 * zero, nothing fades in, nothing is replayed when the feed moves the strip.
 * The only motion left is the outline itself sinking a hair under the finger.
 */
export function PaidCheckbox({ checked, pressed = false }: PaidCheckboxProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  const [dip] = useState(() => new Animated.Value(1));

  useEffect(() => {
    const animation = Animated.timing(dip, {
      toValue: pressed ? MOTION_SCALE.check : 1,
      duration: MOTION_DURATION.touch,
      easing: MOTION_EASING,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [dip, pressed]);

  return (
    <Animated.View
      style={[
        styles.ring,
        isMono && styles.ringMono,
        checked && styles.ringChecked,
        { transform: [{ scale: dip }] },
      ]}
    >
      {checked ? (
        <View style={[styles.fillClip, isMono && styles.fillClipMono]}>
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
        </View>
      ) : null}
    </Animated.View>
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
