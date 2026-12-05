/**
 * Vesper palettes. Dark is a matte obsidian/graphite surface; light mirrors
 * every token so components can stay theme-agnostic via `useColors()`.
 * `paid` is a reserved green used only for "оплачено" semantics (#1).
 */
export const darkColors = {
  /** App background, darkest layer. */
  background: '#0B0C0E',
  /** Slightly lifted background for sheets and pressed rows. */
  backgroundElevated: '#111214',

  /** Matte card fill: the single surface tone of the tactile system. */
  glass: '#141517',
  glassStrong: '#1C1E22',
  glassBorder: '#26282C',
  glassBorderStrong: '#3A3E45',
  /** Fill used for the calendar's active period band. */
  glassBand: 'rgba(226, 232, 240, 0.05)',

  textPrimary: '#E2E8F0',
  textSecondary: '#9AA1AC',
  textMuted: '#6A7079',
  /** Text placed on top of a filled accent pill. */
  textOnAccent: '#0B0C0E',

  accent: '#6CC1F2',
  accentStrong: '#E2E8F0',
  accentSoft: '#0F1F2A',
  accentBorder: '#1E3B4A',
  violet: '#8B93A3',
  sky: '#7FA0AE',
  /** Superscript sparkle of the wordmark. */
  sparkle: '#B9C4D6',
  sparkleSoft: '#97A6BF',

  positive: '#6FBF9B',
  positiveSoft: 'rgba(111, 191, 155, 0.12)',
  /** Reserved "paid" green (#1): calendar days, checks, closed periods. */
  paid: '#6FBF9B',
  paidSoft: 'rgba(111, 191, 155, 0.12)',
  /** Paid feed rows: muted emerald plate with its own hairline. */
  paidSurface: '#0F1F1A',
  paidBorder: '#1E3A31',
  /** Open feed rows: the `#6CC1F2` plate, mirroring the paid one. */
  pendingSurface: '#0D1C24',
  pendingBorder: '#1B3A4A',
  /** Coral cue of the "Всего" total and overdue day marks. */
  coral: '#FB7185',
  /** Bright sky of open money: liquid day fill, "Оплачено" arrow. */
  skyBright: '#38BDF8',
  /** Vivid emerald of the paid amount and settled day dots. */
  emerald: '#34D399',
  warning: '#D6B078',
  danger: '#D68A8F',
  dangerSoft: 'rgba(214, 138, 143, 0.10)',
  /** Overdue feed rows: pale rose plate with its own hairline. */
  dangerSurface: 'rgba(214, 138, 143, 0.06)',
  dangerBorder: 'rgba(214, 138, 143, 0.35)',

  /** Clear light ring around a selected day. */
  outline: '#E2E8F0',
  /** Floating add button: one step lighter than the cards. */
  fabSurface: '#181A1F',
  fabBorder: '#2E3138',

  /** Ambient light blobs are retired with the glass look. */
  blobIndigo: 'rgba(0, 0, 0, 0)',
  blobViolet: 'rgba(0, 0, 0, 0)',
  blobSky: 'rgba(0, 0, 0, 0)',

  /** Neutral black used for elevation shadows. */
  shadow: '#000000',
  /** Hairline separators. */
  divider: '#24262A',

  /** Modal scrim above the screen. */
  overlay: 'rgba(5, 6, 8, 0.72)',
  /** Opaque sheet surface (forms, period editor). */
  sheetSurface: '#121316',
  /** Card base used by `GlassCard`. */
  cardSurface: '#141517',
  /** Fill for text inputs and quiet buttons. */
  inputFill: '#1C1E22',
  pressedFill: '#181A1F',
  grabber: '#3A3D42',
  trackFill: '#26282C',
} as const;

export type Colors = { -readonly [K in keyof typeof darkColors]: string };

export const lightColors: Colors = {
  background: '#F1F3F7',
  backgroundElevated: '#FFFFFF',

  glass: '#FFFFFF',
  glassStrong: '#EDF1F6',
  glassBorder: '#E2E6EC',
  glassBorderStrong: '#C6CDD8',
  glassBand: 'rgba(108, 193, 242, 0.18)',

  textPrimary: '#12141A',
  textSecondary: '#4B5462',
  textMuted: '#6D7684',
  textOnAccent: '#07161F',

  accent: '#0D86BA',
  accentStrong: '#0A6E9B',
  accentSoft: 'rgba(108, 193, 242, 0.20)',
  accentBorder: 'rgba(13, 134, 186, 0.30)',
  violet: '#5F6B7A',
  sky: '#0D9BD1',
  sparkle: '#2E9FD1',
  sparkleSoft: '#7CCBF0',

  positive: '#0E9F6E',
  positiveSoft: 'rgba(14, 159, 110, 0.12)',
  paid: '#0E9F6E',
  paidSoft: 'rgba(14, 159, 110, 0.14)',
  paidSurface: '#EAF6F0',
  paidBorder: '#BFE3D3',
  pendingSurface: '#EAF7FD',
  pendingBorder: '#BFE2F4',
  coral: '#E11D48',
  skyBright: '#0284C7',
  emerald: '#0E9F6E',
  warning: '#B45309',
  danger: '#DC2626',
  dangerSoft: 'rgba(220, 38, 38, 0.10)',
  dangerSurface: '#FDEDED',
  dangerBorder: '#F2C6C6',

  outline: '#12141A',
  fabSurface: '#FFFFFF',
  fabBorder: '#D6DCE5',

  blobIndigo: 'rgba(0, 0, 0, 0)',
  blobViolet: 'rgba(0, 0, 0, 0)',
  blobSky: 'rgba(0, 0, 0, 0)',

  shadow: '#000000',
  divider: 'rgba(18, 20, 26, 0.08)',

  overlay: 'rgba(18, 20, 26, 0.32)',
  sheetSurface: '#FFFFFF',
  cardSurface: '#FFFFFF',
  inputFill: '#F2F4F8',
  pressedFill: '#EDF0F5',
  grabber: 'rgba(18, 20, 26, 0.18)',
  trackFill: 'rgba(18, 20, 26, 0.07)',
};

export type ColorToken = keyof Colors;
