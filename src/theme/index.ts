import { Platform, type TextStyle, type ViewStyle } from 'react-native';

import {
  DEFAULT_THEME_ID,
  THEME_META,
  backdropSceneFor,
  lighten,
  paletteFor,
  type BackdropScene,
  type Colors,
  type ThemeId,
} from './colors';
import { MIN_TOUCH, radius, spacing } from './layout';
import { typography } from './typography';

/**
 * Visual character of a palette (#36). Components read it to change geometry,
 * blur and chrome — not just colours: minimal is matte, glass is translucent,
 * mono is editorial and flat, horizon floats its cards over a landscape.
 */
export type ThemeVariant = 'minimal' | 'glass' | 'mono' | 'horizon';

/**
 * Gradient ramps. Both stops come from the theme accent, so segmented
 * controls and check marks follow every palette without hardcoded hues.
 */
type GradientSet = {
  accent: readonly [string, string];
  paid: readonly [string, string];
};

interface Structure {
  variant: ThemeVariant;
  /** Radius of sections and cards: 16 matte, 22 glass, 10 editorial. */
  cardRadius: number;
  /** Radius of inputs, keys, list rows and action buttons. */
  controlRadius: number;
  /** Top corners of bottom sheets. */
  sheetRadius: number;
  borderWidth: number;
  /** Hairline of an overdue row on monochrome themes. */
  overdueBorderWidth: number;
  /** Web-only backdrop blur behind translucent glass cards. */
  cardBackdropBlur: number;
  /** Stronger blur of the sheet bodies over the same backdrop (#44). */
  sheetBackdropBlur: number;
  /** Lighter top edge of glass cards; `null` on matte and mono themes. */
  cardHighlight: string | null;
  /** Screen wash; `null` keeps the backdrop a single solid plate. */
  backdropGradient: readonly string[] | null;
  /** Light-spot composition painted under the glass cards (#44). */
  backdropScene: BackdropScene | null;
}

const STRUCTURES: Record<ThemeId, Structure> = {
  'dark-minimal': {
    variant: 'minimal',
    cardRadius: 16,
    controlRadius: 12,
    sheetRadius: 22,
    borderWidth: 1,
    overdueBorderWidth: 1,
    cardBackdropBlur: 0,
    sheetBackdropBlur: 0,
    cardHighlight: null,
    backdropGradient: null,
    backdropScene: null,
  },
  'dark-glass': {
    variant: 'glass',
    cardRadius: 22,
    controlRadius: 14,
    sheetRadius: 26,
    borderWidth: 1,
    overdueBorderWidth: 1,
    cardBackdropBlur: 24,
    sheetBackdropBlur: 28,
    cardHighlight: 'rgba(255, 255, 255, 0.32)',
    backdropGradient: ['#060913', '#141033', '#1E1B4B'],
    backdropScene: backdropSceneFor('dark-glass'),
  },
  'dark-mono': {
    variant: 'mono',
    /** Bento geometry: large card wells, tighter controls (OLED widget UI). */
    cardRadius: 24,
    controlRadius: 14,
    sheetRadius: 28,
    borderWidth: 1,
    /** Overdue rows keep the same hairline; contrast comes from the fill. */
    overdueBorderWidth: 1,
    cardBackdropBlur: 0,
    sheetBackdropBlur: 0,
    cardHighlight: null,
    backdropGradient: null,
    backdropScene: null,
  },
  'horizon-night': {
    variant: 'horizon',
    /** Atmospheric geometry: soft cards over one continuous landscape. */
    cardRadius: 18,
    controlRadius: 14,
    sheetRadius: 26,
    borderWidth: 1,
    overdueBorderWidth: 1,
    cardBackdropBlur: 0,
    sheetBackdropBlur: 0,
    cardHighlight: null,
    /** The landscape is painted by `AmbientBackdrop`, not by a screen wash. */
    backdropGradient: null,
    backdropScene: null,
  },
  'light-minimal': {
    variant: 'minimal',
    cardRadius: 16,
    controlRadius: 12,
    sheetRadius: 22,
    borderWidth: 1,
    overdueBorderWidth: 1,
    cardBackdropBlur: 0,
    sheetBackdropBlur: 0,
    cardHighlight: null,
    backdropGradient: null,
    backdropScene: null,
  },
  'light-glass': {
    variant: 'glass',
    cardRadius: 22,
    controlRadius: 14,
    sheetRadius: 26,
    borderWidth: 1,
    overdueBorderWidth: 1,
    cardBackdropBlur: 24,
    sheetBackdropBlur: 28,
    cardHighlight: 'rgba(255, 255, 255, 0.95)',
    backdropGradient: ['#E8EEF5', '#E7E6FB', '#EDE9FE'],
    backdropScene: backdropSceneFor('light-glass'),
  },
  'light-mono': {
    variant: 'mono',
    cardRadius: 10,
    controlRadius: 8,
    sheetRadius: 12,
    borderWidth: 1,
    overdueBorderWidth: 1.5,
    cardBackdropBlur: 0,
    sheetBackdropBlur: 0,
    cardHighlight: null,
    backdropGradient: null,
    backdropScene: null,
  },
  'horizon-day': {
    variant: 'horizon',
    cardRadius: 18,
    controlRadius: 14,
    sheetRadius: 26,
    borderWidth: 1,
    overdueBorderWidth: 1,
    cardBackdropBlur: 0,
    sheetBackdropBlur: 0,
    cardHighlight: null,
    backdropGradient: null,
    backdropScene: null,
  },
};

const FALLBACK_STRUCTURE = STRUCTURES[DEFAULT_THEME_ID];

export interface Theme extends Structure {
  id: ThemeId;
  name: string;
  isDark: boolean;
  colors: Colors;
  gradients: GradientSet;
  shadows: { card: ViewStyle; pill: ViewStyle };
}

export function buildTheme(id: ThemeId = DEFAULT_THEME_ID): Theme {
  const meta = THEME_META.find((candidate) => candidate.id === id) ?? THEME_META[0];
  const colors = paletteFor(id);
  const isDark = meta?.isDark ?? true;
  const structure = STRUCTURES[id] ?? FALLBACK_STRUCTURE;

  return {
    ...structure,
    id,
    name: meta?.name ?? 'Обсидиан',
    isDark,
    colors,
    gradients: {
      /* Monochrome stays flat: the same tone twice, no sheen, no ramp. */
      accent:
        structure.variant === 'mono'
          ? [colors.accent, colors.accent]
          : [colors.accent, lighten(colors.accent, 0.22)],
      /* The paid check follows the checkbox cue: `paid` unless a theme
         separates the small indicator from the reserved paid colour. */
      paid:
        structure.variant === 'mono'
          ? [colors.paid, colors.paid]
          : [colors.checkboxChecked, lighten(colors.checkboxChecked, 0.18)],
    },
    shadows: {
      card: {
        shadowColor: colors.shadow,
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: structure.variant === 'mono' ? 0 : isDark ? 0.3 : 0.1,
        shadowRadius: 18,
        elevation: structure.variant === 'mono' ? 0 : 6,
      },
      pill: {
        shadowColor: colors.shadow,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: structure.variant === 'mono' ? 0 : isDark ? 0.3 : 0.14,
        shadowRadius: 12,
        elevation: structure.variant === 'mono' ? 0 : 5,
      },
    },
  };
}

/**
 * Web-only `backdrop-filter` for the translucent glass panes (#44). Native
 * builds get the real thing from `expo-blur` in `GlassSurface`.
 */
export function glassBackdropFilter(theme: Theme, blur: number): ViewStyle {
  if (theme.variant !== 'glass' || Platform.OS !== 'web') {
    return {};
  }
  return { backdropFilter: `blur(${blur}px) saturate(160%)` } as unknown as ViewStyle;
}

/**
 * Shared chrome of a section card: radius, hairline, glass top sheen and the
 * web-only backdrop blur. Spread it into a card style after paddings.
 */
export function surfaceChrome(theme: Theme): ViewStyle {
  return {
    borderRadius: theme.cardRadius,
    borderWidth: theme.borderWidth,
    borderColor: theme.colors.border,
    ...(theme.cardHighlight !== null ? { borderTopColor: theme.cardHighlight } : {}),
    ...glassBackdropFilter(theme, theme.cardBackdropBlur),
  };
}

/** Chrome of a list row: same glass optics, control-sized corners. */
export function rowChrome(theme: Theme): ViewStyle {
  return {
    borderRadius: theme.controlRadius,
    borderWidth: theme.borderWidth,
    borderColor: theme.variant === 'glass' ? theme.colors.glassBorder : theme.colors.border,
    ...glassBackdropFilter(theme, theme.cardBackdropBlur),
  };
}

/**
 * Web-only reset of the browser focus ring. Chrome and Safari paint an orange
 * `outline` around a focused input that ignores the theme's own treatment, so
 * every form `TextInput` spreads this into its style.
 */
export const webInputReset: TextStyle =
  Platform.OS === 'web'
    ? ({ outlineStyle: 'none', outlineWidth: 0 } as unknown as TextStyle)
    : {};

/** Glass themes show a dual gradient; the other four stay flat matte. */
export {
  DEFAULT_THEME_ID,
  THEME_IDS,
  THEME_META,
  isThemeId,
  type Colors,
  type ColorToken,
  type ThemeId,
  type ThemeMeta,
} from './colors';
export { spacing, radius, typography, MIN_TOUCH };
export type { TypographyToken } from './typography';
