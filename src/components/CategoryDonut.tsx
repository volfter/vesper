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
const CIRCUMFERENCE = 2 * Math.PI * RING;
/** Flat-ended breather between neighbours: clean, even, never overlapping. */
const GAP_ANGLE = 3;
const GAP_LENGTH = (GAP_ANGLE / 360) * CIRCUMFERENCE;
/** A sector narrower than one gap would read as a dot, so the ring skips it. */
const MIN_VISIBLE_SHARE = GAP_ANGLE / 360;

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
  const showGlow =
    theme.variant !== 'mono' && !isDarkMinimal && !isDarkGlass && !isLightMinimal;

  /** Tiny shares below one gap would read as dots, and zero segments never draw. */
  const visibleSlices = slices.filter(
    (slice) => slice.total > 0 && slice.share > 0 && slice.share >= MIN_VISIBLE_SHARE,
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
  const usable = Math.max(0, CIRCUMFERENCE - gapCount * GAP_LENGTH);
  /** The first gap straddles twelve o'clock, so the ring stays symmetric. */
  let cursor = gapCount > 0 ? -GAP_LENGTH / 2 : 0;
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
    cursor += length + (gapCount > 0 ? GAP_LENGTH : 0);
  }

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
          r={RING}
          stroke={isDarkMinimal ? theme.colors.wellFill : theme.colors.borderSubtle}
          strokeWidth={ORBIT_STROKE}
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
                  r={RING}
                  stroke={sector.color}
                  strokeWidth={GLOW_STROKE}
                  strokeOpacity={GLOW_OPACITY}
                  strokeLinecap="butt"
                  strokeDasharray={[
                    sector.length,
                    Math.max(0, CIRCUMFERENCE - sector.length),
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
              r={RING}
              stroke={sector.color}
              strokeWidth={STROKE}
              strokeLinecap="butt"
              strokeDasharray={[sector.length, Math.max(0, CIRCUMFERENCE - sector.length)]}
              strokeDashoffset={-sector.offset}
              fill="none"
            />
          ))}
        </G>
      </Svg>
      <View style={styles.center} pointerEvents="none">
        <Text
          style={styles.total}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
        >
          {formatMoney(total, currency)}
        </Text>
        <Text style={styles.caption} numberOfLines={1}>
          {caption}
        </Text>
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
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
      gap: 1,
      paddingHorizontal: 18,
    },
    total: {
      fontSize: 16,
      fontWeight: '700',
      letterSpacing: -0.3,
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
