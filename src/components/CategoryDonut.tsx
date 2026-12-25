import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';

import type { Theme } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Currency } from '@/types';
import { formatMoney } from '@/utils/format';
import { OTHER_SLICE, getCategoryChartColor, type DonutSlice } from '@/utils/stats';

/** Компактное кольцо 124 px: тонкая дуга над волосяной орбитой, рядом легенда. */
const SIZE = 124;
const STROKE = 5.5;
/** Слой ореола под каждой цветной дугой: мягкий неон без нативных теней. */
const GLOW_STROKE = 11;
const GLOW_OPACITY = 0.22;
const ORBIT_STROKE = 2;
const CENTER = SIZE / 2;
/** Кольцо оставляет место под самую широкую обводку ореола внутри viewBox. */
const RING = CENTER - GLOW_STROKE / 2 - 1;
/** Центральная цифра держит столько воздуха от внутреннего края кольца. */
const CENTER_PAD_X = 14;
const VELLUM_CENTER_PAD_X = 16;
/** Минимум центральной цифры, совпадает с `minimumFontScale` ниже. */
const MIN_FONT_SCALE = 0.6;
/** Плоский зазор между соседями: чисто, ровно, без наложений. */
const GAP_ANGLE = 3;

/** Vellum: воздушное редакторское кольцо с тонкой дугой и без слоя ореола. */
const VELLUM_STROKE = 4;
const VELLUM_ORBIT_STROKE = 1;
const VELLUM_GAP_ANGLE = 2.4;
const VELLUM_RING = CENTER - VELLUM_STROKE / 2 - 3;

interface CategoryDonutProps {
  slices: readonly DonutSlice[];
  /** Сумма всего кольца, напечатанная в центре. */
  total: number;
  currency: Currency;
  /** «Расходы» / «Оплачено» / «Поступления»: тихая строка под цифрой. */
  caption: string;
}

/**
 * Кольцо выбранного отрезка. Каждый сектор носит закреплённый цвет своей
 * категории — тот же, что у столбчатого графика и списка сравнения; хвост
 * длинного списка приходит одним сектором «Другое». Дуги с плоскими концами
 * держат ровный зазор между соседями, крошечные доли не попадают на кольцо,
 * а цветные палитры рисуют полупрозрачного двойника каждой дуги как ореол
 * без нативных теней.
 */
export function CategoryDonut({ slices, total, currency, caption }: CategoryDonutProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const colorFor = (category: string) =>
    category === OTHER_SLICE ? theme.colors.textMuted : getCategoryChartColor(category, theme);
  /** Ореол есть только у цветных палитр; mono, Obsidian, стекло и бумага остаются чёткими. */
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

  /** Vellum держит пропорции печатной бумаги; остальные темы не трогаем. */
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

  /** Доли меньше одного зазора выглядели бы точками, а нулевые сегменты никогда не рисуются. */
  const visibleSlices = slices.filter(
    (slice) => slice.total > 0 && slice.share > 0 && slice.share >= minVisibleShare,
  );
  /** Никогда не оставляем непустое кольцо пустым, потому что все доли оказались крошечными. */
  const positiveSlices = slices.filter((slice) => slice.total > 0 && slice.share > 0);
  const ringSlices = visibleSlices.length > 0 ? visibleSlices : positiveSlices.slice(0, 1);
  const visibleShare = ringSlices.reduce(
    (sum, slice) => sum + Math.max(0, Math.min(1, slice.share)),
    0,
  );
  /** Одинокий сектор замыкает всё кольцо, поэтому не получает ни зазора, ни разреза. */
  const gapCount = ringSlices.length > 1 ? ringSlices.length : 0;
  const usable = Math.max(0, circumference - gapCount * gapLength);
  /** Первый зазор стоит на двенадцати часах, так что кольцо остаётся симметричным. */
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
   * `adjustsFontSizeToFit` есть только на iOS, поэтому Android и веб обрезали бы
   * длинную сумму многоточием; оценка глифов держит все цифры видимыми в одну строку.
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
        {/* Тонкая орбита под дугами: кольцо парит на своей собственной дорожке. */}
        <Circle
          cx={CENTER}
          cy={CENTER}
          r={ring}
          stroke={orbitColor}
          strokeWidth={orbitStroke}
          fill="none"
        />
        {/* Кольцо начинается на двенадцати часах; обычный SVG transform избавляет
            веб от предупреждения DOM про `transform-origin`. */}
        <G transform={`rotate(-90 ${CENTER} ${CENTER})`}>
          {/* Сначала ореолы, сверху дуги: каждый неоновый слой остаётся под своей
              дугой и не смешивается с соседом. */}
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
