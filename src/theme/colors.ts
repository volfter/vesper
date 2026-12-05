/**
 * Vesper palettes. Dark is the original deep-night surface; light mirrors
 * every token so components can stay theme-agnostic via `useColors()`.
 * `paid` is a reserved green used only for "оплачено" semantics (#1).
 */
export const darkColors = {
  /** App background, darkest layer. */
  background: '#0B0E17',
  /** Slightly lifted background for sheets and pressed rows. */
  backgroundElevated: '#111527',

  /** Glass fills: white at very low alpha, layered over the blur. */
  glass: 'rgba(255, 255, 255, 0.055)',
  glassStrong: 'rgba(255, 255, 255, 0.09)',
  glassBorder: 'rgba(255, 255, 255, 0.10)',
  glassBorderStrong: 'rgba(255, 255, 255, 0.18)',
  /** Fill used for the calendar's active period band. */
  glassBand: 'rgba(124, 140, 255, 0.14)',

  textPrimary: '#F4F6FF',
  textSecondary: '#A8B0C8',
  textMuted: '#6B7590',
  /** Text placed on top of a filled accent pill. */
  textOnAccent: '#0A0D16',

  accent: '#7C8CFF',
  accentStrong: '#5666F5',
  accentSoft: 'rgba(124, 140, 255, 0.16)',
  accentBorder: 'rgba(124, 140, 255, 0.40)',
  violet: '#A78BFA',
  sky: '#6EE7F9',

  positive: '#5BE3B0',
  positiveSoft: 'rgba(91, 227, 176, 0.14)',
  /** Reserved "paid" green (#1): calendar days, checks, closed periods. */
  paid: '#34D399',
  paidSoft: 'rgba(52, 211, 153, 0.16)',
  warning: '#FFC978',
  danger: '#FF7A8A',
  dangerSoft: 'rgba(255, 122, 138, 0.12)',

  /** Ambient light blobs rendered behind the content. */
  blobIndigo: 'rgba(86, 102, 245, 0.55)',
  blobViolet: 'rgba(167, 139, 250, 0.38)',
  blobSky: 'rgba(110, 231, 249, 0.22)',

  /** Neutral black used for elevation shadows. */
  shadow: '#000000',
  /** Hairline separators on glass. */
  divider: 'rgba(255, 255, 255, 0.07)',

  /** Modal scrim above the screen. */
  overlay: 'rgba(5, 7, 12, 0.66)',
  /** Opaque sheet surface (forms, period editor). */
  sheetSurface: 'rgba(15, 19, 33, 0.99)',
  /** Translucent glass-card base under the blur. */
  cardSurface: 'rgba(17, 21, 39, 0.62)',
  /** Fill for text inputs and quiet buttons. */
  inputFill: 'rgba(255, 255, 255, 0.05)',
  pressedFill: 'rgba(255, 255, 255, 0.035)',
  grabber: 'rgba(255, 255, 255, 0.16)',
  trackFill: 'rgba(255, 255, 255, 0.08)',
} as const;

export type Colors = { -readonly [K in keyof typeof darkColors]: string };

export const lightColors: Colors = {
  background: '#EEF1F8',
  backgroundElevated: '#FFFFFF',

  glass: 'rgba(255, 255, 255, 0.65)',
  glassStrong: 'rgba(255, 255, 255, 0.85)',
  glassBorder: 'rgba(16, 20, 38, 0.10)',
  glassBorderStrong: 'rgba(16, 20, 38, 0.18)',
  glassBand: 'rgba(86, 102, 245, 0.12)',

  textPrimary: '#101426',
  textSecondary: '#4A5468',
  textMuted: '#5D6780',
  textOnAccent: '#FFFFFF',

  accent: '#5666F5',
  accentStrong: '#4353E8',
  accentSoft: 'rgba(86, 102, 245, 0.12)',
  accentBorder: 'rgba(86, 102, 245, 0.35)',
  violet: '#7C3AED',
  sky: '#0891B2',

  positive: '#0E9F6E',
  positiveSoft: 'rgba(14, 159, 110, 0.12)',
  paid: '#0E9F6E',
  paidSoft: 'rgba(14, 159, 110, 0.14)',
  warning: '#B45309',
  danger: '#DC2626',
  dangerSoft: 'rgba(220, 38, 38, 0.10)',

  blobIndigo: 'rgba(86, 102, 245, 0.18)',
  blobViolet: 'rgba(167, 139, 250, 0.16)',
  blobSky: 'rgba(110, 231, 249, 0.14)',

  shadow: '#000000',
  divider: 'rgba(16, 20, 38, 0.08)',

  overlay: 'rgba(16, 20, 38, 0.35)',
  sheetSurface: 'rgba(255, 255, 255, 0.98)',
  cardSurface: 'rgba(255, 255, 255, 0.72)',
  inputFill: 'rgba(16, 20, 38, 0.04)',
  pressedFill: 'rgba(16, 20, 38, 0.05)',
  grabber: 'rgba(16, 20, 38, 0.18)',
  trackFill: 'rgba(16, 20, 38, 0.07)',
};

export type ColorToken = keyof Colors;
