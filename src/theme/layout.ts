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

/**
 * Widest reading column. The feed, the screen headers and every secondary
 * screen centre their content inside this width, so nothing shifts sideways
 * when moving between screens on tablets.
 */
export const SCREEN_MAX_WIDTH = 760;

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
