import { useMemo } from 'react';
import { useWindowDimensions, type ViewStyle } from 'react-native';

/** 4pt spacing scale — the only source of margins and paddings. */
export const spacing = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 40,
} as const;

/**
 * Smallest comfortable finger target (#5). Applied through `minWidth` /
 * `minHeight` or, where the visual size must stay small, through `hitSlop`.
 */
export const MIN_TOUCH = 44;

/** From this window width on tablets and the web get the wide layout (#38). */
export const BREAKPOINT_WIDE = 768;

/**
 * Shortest window that still fits a pinned sheet footer. Below it — a landscape
 * phone — the calculator lets the keypad scroll with the rest of the sheet.
 */
export const SHORT_WINDOW_HEIGHT = 640;

/**
 * Widest reading column. The feed, the screen headers and every secondary
 * screen centre their content inside this width, so nothing shifts sideways
 * when moving between screens on tablets.
 */
export const CONTENT_MAX_WIDE = 760;

/**
 * Widest pane of a modal sheet. Calculators, calendars and forms stop growing
 * here, so their keys and grids keep real proportions on a desktop monitor.
 */
export const SHEET_MAX_WIDE = 560;

/** Horizontal screen inset: tight on phones, one step airier on wide screens. */
const GUTTER_PHONE = 16;
const GUTTER_WIDE = 24;

/** Height cap of a bottom sheet: the dimmed backdrop stays visible above it. */
const SHEET_MAX_HEIGHT_PHONE = '92%' as const;
const SHEET_MAX_HEIGHT_WIDE = '86%' as const;

/**
 * One resolved grid for the current window: the breakpoint flags, the shared
 * widths and the style fragments that carry them. Screens, the floating "+"
 * and every modal sheet read their geometry from here instead of each keeping
 * its own copy of the numbers.
 */
export interface ResponsiveLayout {
  isWide: boolean;
  /** Horizontal screen inset, `16` on phones and `24` from the breakpoint on. */
  gutter: number;
  contentMaxWidth: number;
  sheetMaxWidth: number;
  /** Left edge of the centred reading column inside the window. */
  columnInset: number;
  /** Height cap of a sheet on this screen. */
  sheetMaxHeight: `${number}%`;
  /** Centring column shared by every screen (`width: '100%'` up to the column). */
  screen: ViewStyle;
  /** Width of a sheet shell: full width on a phone, a centred pane on wide. */
  sheet: ViewStyle;
}

/**
 * Pure grid maths: same input, same layout. Kept free of hooks so tests can
 * walk the whole device range without mounting React.
 */
export function getResponsiveLayout(width: number): ResponsiveLayout {
  const isWide = width >= BREAKPOINT_WIDE;
  return {
    isWide,
    gutter: isWide ? GUTTER_WIDE : GUTTER_PHONE,
    contentMaxWidth: CONTENT_MAX_WIDE,
    sheetMaxWidth: SHEET_MAX_WIDE,
    columnInset: Math.max(0, (width - CONTENT_MAX_WIDE) / 2),
    sheetMaxHeight: isWide ? SHEET_MAX_HEIGHT_WIDE : SHEET_MAX_HEIGHT_PHONE,
    screen: {
      width: '100%',
      maxWidth: CONTENT_MAX_WIDE,
      alignSelf: 'center',
    },
    sheet: isWide
      ? { width: '100%', maxWidth: SHEET_MAX_WIDE, alignSelf: 'center' }
      : { width: '100%' },
  };
}

/**
 * Reactive grid: re-resolved on rotation and on a window resize. Never uses
 * `onLayout` — it reports 0 on the first web pass and would collapse the
 * layout for a frame.
 */
export function useResponsive(): ResponsiveLayout {
  const { width } = useWindowDimensions();
  return useMemo(() => getResponsiveLayout(width), [width]);
}

/** Corner radii. `pill` is used for capsules and chips. */
export const radius = {
  xs: 8,
  sm: 12,
  md: 16,
  lg: 22,
  xl: 28,
  /** Matte content cards (stats, settings sections, summaries). */
  card: 24,
  pill: 999,
} as const;
