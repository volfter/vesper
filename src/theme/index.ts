import type { ViewStyle } from 'react-native';

import { colors } from './colors';
import { radius, spacing } from './layout';
import { typography } from './typography';

/** Indigo → violet light used for filled controls and progress. */
export const gradients = {
  accent: ['#6D8BFF', '#A78BFA'] as const,
  accentRich: ['#5666F5', '#8B5CF6', '#C4B5FD'] as const,
  progress: ['#7C8CFF', '#A78BFA', '#6EE7F9'] as const,
  /** Top-edge sheen that sells the "glass" material. */
  sheen: ['rgba(255, 255, 255, 0.10)', 'rgba(255, 255, 255, 0.00)'] as const,
  /** Ambient wash behind the whole screen. */
  backdrop: ['rgba(86, 102, 245, 0.22)', 'rgba(11, 14, 23, 0.0)'] as const,
} as const;

export const shadows = {
  card: {
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.35,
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
} satisfies Record<string, ViewStyle>;

/** Shared glass recipe so every translucent surface matches. */
export const glass = {
  intensity: 28,
  fill: colors.glass,
  border: colors.glassBorder,
  borderWidth: 1,
} as const;

export const theme = {
  colors,
  spacing,
  radius,
  typography,
  gradients,
  shadows,
  glass,
} as const;

export { colors, spacing, radius, typography };
export type { ColorToken } from './colors';
export type { TypographyToken } from './typography';
