import type { ViewStyle } from 'react-native';

import { darkColors, lightColors, type Colors } from './colors';
import { MIN_TOUCH, radius, spacing } from './layout';
import { typography } from './typography';

/**
 * Gradient ramps. Dark is graphite with the `#6CC1F2` accent; light keeps the
 * same cyan identity on a paper surface.
 */
type GradientSet = {
  accent: readonly [string, string];
  paid: readonly [string, string];
};

const lightGradients: GradientSet = {
  accent: ['#0D86BA', '#4FB7E4'],
  paid: ['#0E9F6E', '#34D399'],
};

const darkGradients: GradientSet = {
  accent: ['#3FA9D8', '#6CC1F2'],
  paid: ['#3C7A63', '#6FBF9B'],
};

export interface Theme {
  isDark: boolean;
  colors: Colors;
  gradients: GradientSet;
  shadows: { card: ViewStyle; pill: ViewStyle };
}

export function buildTheme(isDark: boolean): Theme {
  const colors = isDark ? { ...darkColors } : lightColors;
  return {
    isDark,
    colors,
    gradients: isDark ? darkGradients : lightGradients,
    shadows: {
      card: {
        shadowColor: colors.shadow,
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: isDark ? 0.3 : 0.1,
        shadowRadius: 18,
        elevation: 6,
      },
      pill: {
        shadowColor: colors.shadow,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: isDark ? 0.3 : 0.14,
        shadowRadius: 12,
        elevation: 5,
      },
    },
  };
}

export { darkColors, lightColors, spacing, radius, typography, MIN_TOUCH };
export type { Colors, ColorToken } from './colors';
export type { TypographyToken } from './typography';
