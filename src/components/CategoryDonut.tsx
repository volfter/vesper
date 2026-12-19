import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';

import type { Theme } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Currency } from '@/types';
import { formatMoney } from '@/utils/format';
import { OTHER_SLICE, getCategoryChartColor, type DonutSlice } from '@/utils/stats';

/** Compact 124 px ring: a thin arc over a hairline orbit, beside its legend. */
const SIZE = 124;
const STROKE = 5.5;
/** Halo sleeve under every coloured arc: a soft neon without native shadows. */
const GLOW_STROKE = 11;
const GLOW_OPACITY = 0.22;
const ORBIT_STROKE = 2;
const CENTER = SIZE / 2;
/** The ring leaves room for the widest stroke of the halo inside the viewBox. */
const RING = CENTER - GLOW_STROKE / 2 - 1;
/** Centre figure keeps this much air from the inner edge of the ring. */
const CENTER_PAD_X = 14;
const VELLUM_CENTER_PAD_X = 16;
/** Floor of the centre figure, matching `minimumFontScale` below. */
const MIN_FONT_SCALE = 0.6;
/** Flat-ended breather between neighbours: clean, even, never overlapping. */
const GAP_ANGLE = 3;

/** Vellum: airy editorial ring with a thin arc and no halo sleeve. */
const VELLUM_STROKE = 4;
const VELLUM_ORBIT_STROKE = 1;
const VELLUM_GAP_ANGLE = 2.4;
const VELLUM_RING = CENTER - VELLUM_STROKE / 2 - 3;

interface CategoryDonutProps {
  slices: readonly DonutSlice[];
  /** Priced money of the whole ring, printed in its centre. */
  total: number;
  currency: Currency;
  /** «Расходы» / «Оплачено» / «Поступления»: the quiet line under the figure. */
  caption: string;
}

/**
 * Ring of the selected stretch. Every sector wears the fixed colour of its
 * category, the same one the bar chart and the compare list use; the tail of a
 * long list arrives as one «Другое» sector. Flat-ended arcs keep an even gap
 * between neighbours, tiny fractions stay off the ring, and hued palettes
 * paint a translucent twin of each arc as a halo without native shadows.
 */
export function CategoryDonut({ slices, total, currency, caption }: CategoryDonutProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const colorFor = (category: string) =>
    category === OTHER_SLICE ? theme.colors.textMuted : getCategoryChartColor(category, theme);
  /** The halo belongs to the coloured palettes; mono, Obsidian, glass and paper stay crisp. */
  const isDarkMinimal = theme.id === 'dark-minimal';
  const isDarkGlass = theme.id === 'dark-glass';
  const isLightMinimal = theme.id === 'light-minimal';
  const isVellum = theme.id === 'vellum';
  const showGlow =
    theme.variant !== 'mono' &&
    !isDarkMinimal &&
    !isDarkGlass &&
    !isLightMinimal &&
    !isVellum;

  /** Vellum keeps the printed-paper proportions; other themes stay untouched. */
  const ring = isVellum ? VELLUM_RING : RING;
  const stroke = isVellum ? VELLUM_STROKE : STROKE;
  const orbitStroke = isVellum ? VELLUM_ORBIT_STROKE : ORBIT_STROKE;
  const orbitColor = isDarkMinimal
    ? theme.colors.wellFill
    : isVellum
      ? theme.colors.divider
      : theme.colors.borderSubtle;
  const circumference = 2 * Math.PI * ring;
  const gapAngle = isVellum ? VELLUM_GAP_ANGLE : GAP_ANGLE;
  const gapLength = (gapAngle / 360) * circumference;
  const minVisibleShare = gapAngle / 360;

  /** Tiny shares below one gap would read as dots, and zero segments never draw. */
  const visibleSlices = slices.filter(
    (slice) => slice.total > 0 && slice.share > 0 && slice.share >= minVisibleShare,
  );
  /** Never blank a non-empty ring because every share was tiny. */
  const positiveSlices = slices.filter((slice) => slice.total > 0 && slice.share > 0);
  const ringSlices = visibleSlices.length > 0 ? visibleSlices : positiveSlices.slice(0, 1);
  const visibleShare = ringSlices.reduce(
    (sum, slice) => sum + Math.max(0, Math.min(1, slice.share)),
    0,
  );
  /** A lone sector closes the whole ring, so it gets no gap and no split. */
  const gapCount = ringSlices.length > 1 ? ringSlices.length : 0;
  const usable = Math.max(0, circumference - gapCount * gapLength);
  /** The first gap straddles twelve o'clock, so the ring stays symmetric. */
  let cursor = gapCount > 0 ? -gapLength / 2 : 0;
  const sectors: { category: string; length: number; offset: number; color: string }[] = [];
  for (const slice of ringSlices) {
    const share = Number.isFinite(slice.share) ? Math.max(0, Math.min(1, slice.share)) : 0;
    const length = visibleShare > 0 ? (share / visibleShare) * usable : 0;
    if (length > 0) {
      sectors.push({
        category: slice.category,
        length,
        offset: cursor,
        color: colorFor(slice.category),
      });
    }
    cursor += length + (gapCount > 0 ? gapLength : 0);
  }

  const totalText = formatMoney(total, currency);
  const baseFontSize = isVellum ? 17 : 16;
  const centerPadX = isVellum ? VELLUM_CENTER_PAD_X : CENTER_PAD_X;
  const innerWidth = SIZE - centerPadX * 2;
  /**
   * `adjustsFontSizeToFit` is iOS-only, so Android and web would ellipsize a
   * long total; estimating glyphs keeps every digit visible on one line.
   */
  const totalEm = [...totalText].reduce(
    (sum, char) => sum + (char === '\u00A0' || char === ' ' ? 0.3 : 0.64),
    0,
  );
  const fittedSize = (innerWidth * 0.96) / Math.max(1, totalEm);
  const totalFontSize = Math.max(
    Math.round(baseFontSize * MIN_FONT_SCALE * 10) / 10,
    Math.min(baseFontSize, Math.round(fittedSize * 10) / 10),
  );

  return (
    <View
      style={styles.ring}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
        {/* Hairline orbit under the arcs: the ring floats on its own track. */}
        <Circle
          cx={CENTER}
          cy={CENTER}
          r={ring}
          stroke={orbitColor}
          strokeWidth={orbitStroke}
          fill="none"
        />
        {/* The ring starts at twelve o'clock; a plain SVG transform keeps the
            web free of the `transform-origin` DOM warning. */}
        <G transform={`rotate(-90 ${CENTER} ${CENTER})`}>
          {/* Halos first, arcs on top: every neon sleeve stays under its own
              arc instead of muddying a neighbour. */}
          {showGlow
            ? sectors.map((sector) => (
                <Circle
                  key={`glow-${sector.category}`}
                  cx={CENTER}
                  cy={CENTER}
                  r={ring}
                  stroke={sector.color}
                  strokeWidth={GLOW_STROKE}
                  strokeOpacity={GLOW_OPACITY}
                  strokeLinecap="butt"
                  strokeDasharray={[
                    sector.length,
                    Math.max(0, circumference - sector.length),
                  ]}
                  strokeDashoffset={-sector.offset}
                  fill="none"
                />
              ))
            : null}
          {sectors.map((sector) => (
            <Circle
              key={sector.category}
              cx={CENTER}
              cy={CENTER}
              r={ring}
              stroke={sector.color}
              strokeWidth={stroke}
              strokeLinecap="butt"
              strokeDasharray={[sector.length, Math.max(0, circumference - sector.length)]}
              strokeDashoffset={-sector.offset}
              fill="none"
            />
          ))}
        </G>
      </Svg>
      <View style={styles.center} pointerEvents="none">
        <Text
          style={[styles.total, { fontSize: totalFontSize }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={MIN_FONT_SCALE}
        >
          {totalText}
        </Text>
        <Text style={styles.caption} numberOfLines={1}>
          {caption}
        </Text>
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) => {
  const isVellum = theme.id === 'vellum';

  return StyleSheet.create({
    ring: {
      width: SIZE,
      height: SIZE,
    },
    center: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      alignItems: 'center',
      justifyContent: 'center',
      gap: isVellum ? 2 : 1,
      paddingHorizontal: isVellum ? VELLUM_CENTER_PAD_X : CENTER_PAD_X,
    },
    total: {
      fontSize: isVellum ? 17 : 16,
      fontWeight: '700',
      letterSpacing: isVellum ? -0.4 : -0.3,
      fontVariant: ['tabular-nums'],
      color: theme.colors.textPrimary,
    },
    caption: {
      fontSize: 9,
      fontWeight: '600',
      letterSpacing: 1.2,
      textTransform: 'uppercase',
      color: theme.colors.textMuted,
    },
  });
};
