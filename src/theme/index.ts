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
  accentRich: readonly [string, string, string];
  progress: readonly [string, string, string];
  danger: readonly [string, string];
  paid: readonly [string, string];
  sheen: readonly [string, string];
};

const lightGradients: GradientSet = {
  accent: ['#0D86BA', '#4FB7E4'],
  accentRich: ['#0D86BA', '#4FB7E4', '#A9E2F8'],
  progress: ['#0D86BA', '#4FB7E4', '#A9E2F8'],
  danger: ['#DC2626', '#FF8A6B'],
  paid: ['#0E9F6E', '#34D399'],
  sheen: ['rgba(255, 255, 255, 0.06)', 'rgba(255, 255, 255, 0.00)'],
};

const darkGradients: GradientSet = {
  accent: ['#3FA9D8', '#6CC1F2'],
  accentRich: ['#2C7E9E', '#4FAED8', '#A6DFF8'],
  progress: ['#3FA9D8', '#6CC1F2', '#B7E6FA'],
  danger: ['#A87276', '#C99CA2'],
  paid: ['#3C7A63', '#6FBF9B'],
  sheen: ['rgba(255, 255, 255, 0.03)', 'rgba(255, 255, 255, 0.00)'],
};

export interface Theme {
  isDark: boolean;
  colors: Colors;
  gradients: GradientSet & { backdrop: readonly [string, string] };
  shadows: { card: ViewStyle; pill: ViewStyle };
  glass: { intensity: number; fill: string; border: string; borderWidth: number };
}

export function buildTheme(isDark: boolean): Theme {
  const colors = isDark ? { ...darkColors } : lightColors;
  return {
    isDark,
    colors,
    gradients: {
      ...(isDark ? darkGradients : lightGradients),
      backdrop: ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)'],
    },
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
    glass: {
      intensity: 0,
      fill: colors.glass,
      border: colors.glassBorder,
      borderWidth: 1,
    },
  };
}

export { darkColors, lightColors, spacing, radius, typography, MIN_TOUCH };
export type { Colors, ColorToken } from './colors';
export type { TypographyToken } from './typography';
