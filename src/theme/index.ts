import { Platform, type TextStyle, type ViewStyle } from 'react-native';

import {
  DEFAULT_THEME_ID,
  THEME_META,
  backdropSceneFor,
  chartPaletteFor,
  lighten,
  paletteFor,
  type BackdropScene,
  type Colors,
  type ThemeId,
} from './colors';
import type { ResponsiveLayout } from './layout';

/**
 * Visual character of a palette (#36). Components read it to change geometry,
 * blur and chrome — not just colours: minimal is matte, glass is translucent,
 * mono is editorial and flat, vellum is warm paper. BWR rides the flat
 * `mono` chrome and only swaps its hues for the black/graphite/red set.
 */
export type ThemeVariant = 'minimal' | 'glass' | 'mono' | 'vellum';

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
  /** Diameter of the paid checkbox control. */
  checkSize: number;
  /** Corners of that control: a circle, or a rounded tile on BWR. */
  checkRadius: number;
  /** Hairline of an overdue row on monochrome themes. */
  overdueBorderWidth: number;
  /** Web-only backdrop blur behind translucent glass cards. */
  cardBackdropBlur: number;
  /** Stronger blur of the sheet bodies over the same backdrop (#44). */
  sheetBackdropBlur: number;
  /** Lighter top edge of glass cards; `null` on matte and mono themes. */
  cardHighlight: string | null;
  /** Soft top sheen colour of glass panes; absent keeps them flat. */
  glassSheen?: string | null;
  /** Height of that sheen band in px; ignored when `glassSheen` is absent. */
  glassSheenHeight?: number;
  /**
   * Cold light spill of a polished matte card: a two-stop gradient from the
   * top sheen into clear surface. `null` keeps the plate flat.
   */
  cardGlow?: readonly [string, string] | null;
  /**
   * Lighter top edge of the modal sheets. Only the brand palette lifts it, so
   * the attribute stays absent on every other theme.
   */
  sheetHighlight?: string;
  /** Web halo colour around the active chip and the primary button. */
  controlGlow?: string | null;
  /**
   * Ready-to-spread web `boxShadow` of that halo, so its blur and offset live
   * with the palette instead of being re-typed inline on every screen.
   */
  controlGlowShadow: string | null;
  /** Screen wash; `null` keeps the backdrop a single solid plate. */
  backdropGradient: readonly string[] | null;
  /** Light-spot composition painted under the glass cards (#44). */
  backdropScene: BackdropScene | null;
  /**
   * Saturation of the web `backdrop-filter`; glass themes keep 160 %.
   * Only read when a blur is actually painted.
   */
  backdropSaturate?: number;
  /**
   * Ramp of the paid-share bar. Only the brand palette lights it — from the
   * sunset coral into the amber-gold star; `null` keeps the flat fill.
   */
  progressRamp: readonly [string, string] | null;
  /**
   * Halo around accent controls on web (`boxShadow`) and a shadow colour cue
   * for native. `null` keeps every control flat.
   */
  accentGlow: string | null;
}

const VESPER_CONTROL_GLOW = 'rgba(212, 152, 74, 0.16)';

const STRUCTURES: Record<ThemeId, Structure> = {
  'vesper': {
    variant: 'minimal',
    /** Evening glass: 20 px plates, 14 px controls, fully round checks. */
    cardRadius: 20,
    controlRadius: 14,
    sheetRadius: 22,
    borderWidth: 1,
    /** One 22 px moon ring holds the gold check. */
    checkSize: 22,
    checkRadius: 999,
    overdueBorderWidth: 1,
    /** Web: the vector ribbons are blurred into a clean glass tint behind every plate. */
    cardBackdropBlur: 12,
    /** Sheets hold a denser pane, so the ribbons never glare through a form. */
    sheetBackdropBlur: 28,
    /** Moon-white sheen along the top edge of every glass plate. */
    cardHighlight: 'rgba(255, 255, 255, 0.22)',
    /** Same sheen over the dusk glass of the modal sheets. */
    sheetHighlight: 'rgba(243, 241, 237, 0.22)',
    /** Amber halo of the active chip and the primary action. */
    controlGlow: VESPER_CONTROL_GLOW,
    /** Tight halo of the brand controls: small screens stay crisp. */
    controlGlowShadow: `0 2px 8px ${VESPER_CONTROL_GLOW}`,
    backdropGradient: null,
    backdropScene: backdropSceneFor('vesper'),
    backdropSaturate: 165,
    /** Coral sunset into muted amber, with the star's halo around the bar. */
    progressRamp: ['#F28B66', '#D4984A'],
    accentGlow: 'rgba(212, 152, 74, 0.45)',
  },
  'dark-minimal': {
    variant: 'minimal',
    cardRadius: 16,
    controlRadius: 12,
    sheetRadius: 22,
    borderWidth: 1,
    checkSize: 28,
    checkRadius: 14,
    overdueBorderWidth: 1,
    cardBackdropBlur: 0,
    sheetBackdropBlur: 0,
    cardHighlight: null,
    /** Icy wash falling from the top edge of the obsidian plates. */
    cardGlow: ['rgba(56, 189, 248, 0.08)', 'rgba(20, 21, 23, 0)'],
    /** Obsidian controls stay matte: no halo, only the crisp chip hairline. */
    controlGlow: null,
    controlGlowShadow: null,
    backdropGradient: null,
    backdropScene: null,
    progressRamp: null,
    accentGlow: null,
  },
  'dark-glass': {
    variant: 'glass',
    cardRadius: 22,
    controlRadius: 14,
    sheetRadius: 26,
    borderWidth: 1,
    checkSize: 28,
    checkRadius: 14,
    overdueBorderWidth: 1,
    cardBackdropBlur: 24,
    sheetBackdropBlur: 28,
    /** Crisp, thin top edge of the nocturnal glass instead of a wide bloom. */
    cardHighlight: 'rgba(255, 255, 255, 0.14)',
    /** Deep nocturnal sky: clean night blue from the zenith to the skyline. */
    backdropGradient: ['#04060B', '#070B14', '#0B1220'],
    /** No 96 px top wash: the nocturnal glass keeps only its crisp 1 px edge. */
    glassSheen: null,
    backdropScene: backdropSceneFor('dark-glass'),
    progressRamp: null,
    controlGlowShadow: null,
    accentGlow: null,
  },
  'dark-mono': {
    variant: 'mono',
    /** Bento geometry: large card wells, tighter controls (OLED widget UI). */
    cardRadius: 24,
    controlRadius: 14,
    sheetRadius: 28,
    borderWidth: 1,
    /** The bento check collapses to one tight 22 px circle. */
    checkSize: 22,
    checkRadius: 999,
    /** Overdue rows keep the same hairline; contrast comes from the fill. */
    overdueBorderWidth: 1,
    cardBackdropBlur: 0,
    sheetBackdropBlur: 0,
    cardHighlight: null,
    backdropGradient: null,
    backdropScene: null,
    progressRamp: null,
    controlGlowShadow: null,
    accentGlow: null,
  },
  'bwr': {
    variant: 'mono',
    /** BWR plates: 20 px cards, 14 px controls, fully round pills. */
    cardRadius: 20,
    controlRadius: 14,
    sheetRadius: 20,
    borderWidth: 1,
    /** The check is a 22 px white tile with 7 px corners, not a circle. */
    checkSize: 22,
    checkRadius: 7,
    /** A late charge keeps a thin red frame instead of a glowing shadow. */
    overdueBorderWidth: 1,
    cardBackdropBlur: 0,
    sheetBackdropBlur: 0,
    cardHighlight: null,
    backdropGradient: null,
    backdropScene: null,
    progressRamp: null,
    controlGlowShadow: null,
    accentGlow: null,
  },
  'light-minimal': {
    variant: 'minimal',
    /** Kraft notebook geometry: 16/12 plates framed by crisp 1.5 px ink outlines. */
    cardRadius: 16,
    controlRadius: 12,
    sheetRadius: 22,
    borderWidth: 1.5,
    /** A tighter 24 px ink check ring reads lighter on kraft than Obsidian's 28 px chip. */
    checkSize: 24,
    checkRadius: 12,
    overdueBorderWidth: 1.5,
    cardBackdropBlur: 0,
    sheetBackdropBlur: 0,
    cardHighlight: null,
    /** Warm paper stays flat: no icy card wash, only clean white plates. */
    cardGlow: null,
    /** Paper controls stay matte: no halo, only the crisp chip hairline. */
    controlGlow: null,
    controlGlowShadow: null,
    backdropGradient: null,
    backdropScene: null,
    progressRamp: null,
    accentGlow: null,
  },
  'light-glass': {
    variant: 'glass',
    cardRadius: 22,
    controlRadius: 14,
    sheetRadius: 26,
    borderWidth: 1,
    checkSize: 28,
    checkRadius: 14,
    overdueBorderWidth: 1,
    cardBackdropBlur: 24,
    sheetBackdropBlur: 28,
    cardHighlight: 'rgba(255, 255, 255, 0.95)',
    backdropGradient: ['#E8EEF5', '#E7E6FB', '#EDE9FE'],
    /** Frosted glass keeps its bright sheen band; the dark theme tones it down. */
    glassSheen: 'rgba(255, 255, 255, 0.95)',
    glassSheenHeight: 96,
    backdropScene: backdropSceneFor('light-glass'),
    progressRamp: null,
    controlGlowShadow: null,
    accentGlow: null,
  },
  'light-mono': {
    variant: 'mono',
    cardRadius: 10,
    controlRadius: 8,
    sheetRadius: 12,
    borderWidth: 1,
    /** The Swiss ledger squares the check off on its 8 px grid. */
    checkSize: 22,
    checkRadius: 999,
    overdueBorderWidth: 1.5,
    cardBackdropBlur: 0,
    sheetBackdropBlur: 0,
    cardHighlight: null,
    backdropGradient: null,
    backdropScene: null,
    progressRamp: null,
    controlGlowShadow: null,
    accentGlow: null,
  },
  'vellum': {
    variant: 'vellum',
    cardRadius: 16,
    controlRadius: 12,
    sheetRadius: 22,
    borderWidth: 1,
    checkSize: 28,
    checkRadius: 14,
    overdueBorderWidth: 1,
    cardBackdropBlur: 0,
    sheetBackdropBlur: 0,
    cardHighlight: null,
    /** Paper stays flat and matte: no icy wash, sheen or halo. */
    cardGlow: null,
    controlGlow: null,
    controlGlowShadow: null,
    backdropGradient: null,
    backdropScene: null,
    progressRamp: null,
    accentGlow: null,
  },
};

const FALLBACK_STRUCTURE = STRUCTURES[DEFAULT_THEME_ID];

export interface Theme extends Structure {
  id: ThemeId;
  name: string;
  isDark: boolean;
  colors: Colors;
  /** Seven fixed shades of the category charts, tuned to this palette. */
  chartPalette: readonly string[];
  gradients: GradientSet;
  shadows: { card: ViewStyle; pill: ViewStyle };
}

export function buildTheme(id: ThemeId = DEFAULT_THEME_ID): Theme {
  const meta = THEME_META.find((candidate) => candidate.id === id) ?? THEME_META[0];
  const colors = paletteFor(id);
  const isDark = meta?.isDark ?? true;
  const structure = STRUCTURES[id] ?? FALLBACK_STRUCTURE;
  const isFlat = structure.variant === 'mono' || structure.variant === 'vellum';
  /**
   * The brand palette keeps its soft elevation but paints the paid check as
   * one solid amber disc — no ramp across the 22 px tile. Kraft keeps its
   * paid check one flat mint plate with ink tick, matching the pastel cards.
   */
  const isSolidCheck = isFlat || id === 'vesper' || id === 'light-minimal';

  return {
    ...structure,
    id,
    name: meta?.name ?? 'Обсидиан',
    isDark,
    colors,
    chartPalette: chartPaletteFor(id),
    gradients: {
      /* Monochrome stays flat: the same tone twice, no sheen, no ramp. */
      accent:
        isFlat
          ? [colors.accent, colors.accent]
          : [colors.accent, lighten(colors.accent, 0.22)],
      /* The paid check follows the checkbox cue: `paid` unless a theme
         separates the small indicator from the reserved paid colour. */
      paid:
        isSolidCheck
          ? [colors.checkboxChecked, colors.checkboxChecked]
          : [colors.checkboxChecked, lighten(colors.checkboxChecked, 0.18)],
    },
    shadows: {
      card: {
        shadowColor: colors.shadow,
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: isFlat ? 0 : isDark ? 0.3 : 0.1,
        shadowRadius: 18,
        elevation: isFlat ? 0 : 6,
      },
      pill: {
        shadowColor: colors.shadow,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: isFlat ? 0 : isDark ? 0.3 : 0.14,
        shadowRadius: 12,
        elevation: isFlat ? 0 : 5,
      },
    },
  };
}

/**
 * Web-only `backdrop-filter` for the translucent panes (#44). Native builds get
 * the real thing from `expo-blur` in `GlassSurface`; the brand glass relies on
 * the translucent fills alone. A zero blur paints nothing, so the matte themes
 * keep their flat plates.
 */
export function glassBackdropFilter(theme: Theme, blur: number): ViewStyle {
  if (Platform.OS !== 'web' || blur <= 0) {
    return {};
  }
  const saturate = theme.backdropSaturate ?? 160;
  return {
    backdropFilter: `blur(${blur}px) saturate(${saturate}%)`,
  } as unknown as ViewStyle;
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

/**
 * Canonical surface of a card on every screen: the active theme's card fill
 * plus the shared card chrome (radius, hairline, top sheen, web backdrop blur).
 * Pair it with `GlassBackdrop tone="card"` inside the card so native glass
 * themes get the same frosted pane as the main feed.
 */
export function cardSurface(theme: Theme): ViewStyle {
  return {
    backgroundColor: theme.colors.surface,
    ...surfaceChrome(theme),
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
 * Width frame of any modal pane (#38): full width on a phone, and on a wide
 * screen a pane centred in the window and capped by the shared sheet width.
 * Dialogs that keep their own height cap and radius spread this first.
 */
export function sheetFrame(
  layout: ResponsiveLayout,
  maxWidth: number = layout.sheetMaxWidth,
): ViewStyle {
  return {
    width: '100%',
    maxWidth: Math.min(maxWidth, layout.sheetMaxWidth),
    alignSelf: 'center',
  };
}

/**
 * Shell of a bottom sheet (#38): the shared width frame, the height cap of the
 * current screen and the pane corners — top only while the sheet is docked to
 * the bottom of a phone, all four once it becomes a centred pane on a wide
 * screen. Spread it into the sheet style before its own paddings.
 */
export function sheetShell(
  theme: Theme,
  layout: ResponsiveLayout,
  maxWidth?: number,
): ViewStyle {
  return {
    ...sheetFrame(layout, maxWidth),
    maxHeight: layout.sheetMaxHeight,
    ...(layout.isWide
      ? { borderRadius: theme.sheetRadius }
      : {
          borderTopLeftRadius: theme.sheetRadius,
          borderTopRightRadius: theme.sheetRadius,
        }),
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
  chartPaletteFor,
  isThemeId,
  type Colors,
  type ColorToken,
  type ThemeId,
  type ThemeMeta,
} from './colors';
export {
  BREAKPOINT_WIDE,
  CONTENT_MAX_WIDE,
  MIN_TOUCH,
  SHEET_MAX_WIDE,
  SHORT_WINDOW_HEIGHT,
  getResponsiveLayout,
  radius,
  spacing,
  useResponsive,
  type ResponsiveLayout,
} from './layout';
export {
  MOTION_DURATION,
  MOTION_EASING,
  MOTION_EASING_PROGRESS,
  MOTION_OPACITY,
  MOTION_SCALE,
  MOTION_SHIFT,
} from './motion';
export { typography } from './typography';
export type { TypographyToken } from './typography';
