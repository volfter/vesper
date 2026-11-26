/**
 * Vesper palette — a deep night surface with soft indigo/violet light.
 * Every translucent value is expressed as rgba so it stacks correctly
 * above blurred glass layers.
 */
export const colors = {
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
  warning: '#FFC978',
  danger: '#FF7A8A',

  /** Ambient light blobs rendered behind the content. */
  blobIndigo: 'rgba(86, 102, 245, 0.55)',
  blobViolet: 'rgba(167, 139, 250, 0.38)',
  blobSky: 'rgba(110, 231, 249, 0.22)',

  /** Neutral black used for elevation shadows. */
  shadow: '#000000',
  /** Hairline separators on dark glass. */
  divider: 'rgba(255, 255, 255, 0.07)',
} as const;

export type ColorToken = keyof typeof colors;
