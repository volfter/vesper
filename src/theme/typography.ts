import type { TextStyle } from 'react-native';

import { colors } from './colors';

/**
 * Type scale. Numbers use tight tracking and heavy weight so the money
 * figures read as the loudest element on the screen.
 */
export const typography = {
  display: {
    fontSize: 42,
    lineHeight: 46,
    fontWeight: '800',
    letterSpacing: -1.4,
    color: colors.textPrimary,
  },
  title: {
    fontSize: 26,
    lineHeight: 30,
    fontWeight: '700',
    letterSpacing: -0.6,
    color: colors.textPrimary,
  },
  headline: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
    letterSpacing: -0.2,
    color: colors.textPrimary,
  },
  body: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    letterSpacing: 0.4,
    color: colors.textMuted,
  },
  /** Small uppercase text above a section. */
  overline: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    letterSpacing: 1.4,
    color: colors.textMuted,
  },
  caption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: colors.textMuted,
  },
} satisfies Record<string, TextStyle>;

export type TypographyToken = keyof typeof typography;
