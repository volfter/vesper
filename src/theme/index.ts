import type { ViewStyle } from 'react-native';

import { darkColors, lightColors, type Colors } from './colors';
import { MIN_TOUCH, radius, spacing } from './layout';
import { typography } from './typography';

/** Indigo → violet light used for filled controls and progress. */
const accentGradients = {
  accent: ['#6D8BFF', '#A78BFA'] as const,
  accentRich: ['#5666F5', '#8B5CF6', '#C4B5FD'] as const,
  progress: ['#7C8CFF', '#A78BFA', '#6EE7F9'] as const,
  /** Overdue progress and other "needs attention" fills (#14). */
  danger: ['#FF7A8A', '#FF9F6E'] as const,
  /** Closed periods and paid progress (#1). */
  paid: ['#34D399', '#6EE7F9'] as const,
  /** Top-edge sheen that sells the "glass" material. */
  sheen: ['rgba(255, 255, 255, 0.10)', 'rgba(255, 255, 255, 0.00)'] as const,
};

export interface Theme {
  isDark: boolean;
  colors: Colors;
  gradients: typeof accentGradients & { backdrop: readonly [string, string] };
  shadows: { card: ViewStyle; pill: ViewStyle };
  glass: { intensity: number; fill: string; border: string; borderWidth: number };
}

export function buildTheme(isDark: boolean): Theme {
  const colors = isDark ? { ...darkColors } : lightColors;
  return {
    isDark,
    colors,
    gradients: {
      ...accentGradients,
      backdrop: isDark
        ? (['rgba(86, 102, 245, 0.22)', 'rgba(11, 14, 23, 0.0)'] as const)
        : (['rgba(86, 102, 245, 0.10)', 'rgba(238, 241, 248, 0.0)'] as const),
    },
    shadows: {
      card: {
        shadowColor: colors.shadow,
        shadowOffset: { width: 0, height: 18 },
        shadowOpacity: isDark ? 0.35 : 0.12,
        shadowRadius: 28,
        elevation: 10,
      },
      pill: {
        shadowColor: colors.accentStrong,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.35,
        shadowRadius: 14,
        elevation: 6,
      },
    },
    glass: {
      intensity: isDark ? 28 : 40,
      fill: colors.glass,
      border: colors.glassBorder,
      borderWidth: 1,
    },
  };
}

export { darkColors, lightColors, spacing, radius, typography, MIN_TOUCH };
export type { Colors, ColorToken } from './colors';
export type { TypographyToken } from './typography';
