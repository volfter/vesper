import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StatsBarChart } from '@/components/StatsBarChart';
import { StatsBreakdownCard } from '@/components/StatsBreakdownCard';
import { usePeriodPayments } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import { radius, spacing, useResponsive } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';
import type { Currency } from '@/types';
import { schedulePayments } from '@/utils/dateEngine';
import { DEFAULT_CURRENCY, currencySymbol } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';
import { goBackOrHome } from '@/utils/navigation';
import {
  buildStats,
  buildStretches,
  earliestActiveDate,
  historyCount,
  otherCurrencies,
  primaryCurrency,
  type StatsScale,
} from '@/utils/stats';

/**
 * Calendar scales of the chart. Four equal tabs of one plain row: no measured
 * track, no moving plate — a native layout that cannot collapse a label.
 */
const SCALE_OPTIONS: readonly { value: StatsScale; label: string }[] = [
  { value: 'week', label: 'Неделя' },
  { value: 'twoWeeks', label: '2 недели' },
  { value: 'month', label: 'Месяц' },
  { value: 'year', label: 'Год' },
];

/** «₽, $»: symbols of the currencies kept out of one chart. */
function currencyList(currencies: readonly Currency[]): string {
  return currencies.map((currency) => currencySymbol(currency)).join(', ');
}

/**
 * Extended statistics of the money flow: the dynamics of the chosen calendar
 * scale and the structure of one stretch. The scale picks the stretch itself —
 * a week, a two-week block, a month or a year — and a tap on a column moves
 * the breakdown below to that stretch.
 */
export default function StatsScreen() {
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const { today, payments, withOverrides } = usePeriodPayments();

  const [scale, setScale] = useState<StatsScale>('month');
  /** Manual column of the chart; `null` keeps the stretch holding today. */
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  /** Oldest active record: the chart reaches as far back as the book itself. */
  const earliest = useMemo(() => earliestActiveDate(payments), [payments]);
  const series = useMemo(
    () =>
      buildStretches(scale, today, historyCount(scale, today, earliest)).map((stretch) => ({
        stretch,
        stats: buildStats(schedulePayments(payments, stretch).map(withOverrides)),
      })),
    [scale, today, earliest, payments, withOverrides],
  );

  const lastKey = series[series.length - 1]?.stretch.key ?? null;
  const activeKey =
    selectedKey !== null && series.some((entry) => entry.stretch.key === selectedKey)
      ? selectedKey
      : lastKey;
  const active = series.find((entry) => entry.stretch.key === activeKey) ?? null;
  const activeRows = useMemo(
    () => (active === null ? [] : schedulePayments(payments, active.stretch).map(withOverrides)),
    [active, payments, withOverrides],
  );

  /** The charts speak one currency: the loudest across the visible stretches. */
  const chartCurrency = useMemo(
    () =>
      primaryCurrency(series.map((entry) => entry.stats)) ??
      primaryCurrency(active === null ? [] : [active.stats]) ??
      DEFAULT_CURRENCY,
    [series, active],
  );
  const chartOthers = useMemo(
    () => otherCurrencies(series.map((entry) => entry.stats), chartCurrency),
    [series, chartCurrency],
  );
  /** The breakdown follows its own stretch, so a lone foreign sum still shows. */
  const breakdownCurrency = useMemo(
    () => primaryCurrency(active === null ? [] : [active.stats]) ?? chartCurrency,
    [active, chartCurrency],
  );
  const breakdownOthers = useMemo(
    () =>
      otherCurrencies(active === null ? [] : [active.stats], breakdownCurrency),
    [active, breakdownCurrency],
  );

  const chartNote =
    chartOthers.length > 0
      ? `Суммы в ${currencyList(chartOthers)} не входят в график`
      : null;
  const breakdownNote =
    breakdownOthers.length > 0
      ? `Суммы в ${currencyList(breakdownOthers)} не входят в структуру`
      : null;

  return (
    <View style={styles.root}>
      <AmbientBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScreenHeader title="Статистика" onBack={goBackOrHome} />

        <ScrollView
          contentContainerStyle={[
            styles.content,
            responsive.screen,
            { paddingHorizontal: responsive.gutter },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={styles.scaleRow}
            accessibilityRole="tablist"
            accessibilityLabel="Масштаб статистики"
          >
            {SCALE_OPTIONS.map((option) => {
              const isActive = option.value === scale;
              return (
                <Pressable
                  key={option.value}
                  onPress={() => {
                    hapticSelection();
                    setScale(option.value);
                    setSelectedKey(null);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isActive }}
                  aria-selected={isActive}
                  style={({ pressed }) => [
                    styles.scaleTab,
                    isActive && styles.scaleTabActive,
                    pressed && styles.scalePressed,
                  ]}
                >
                  <Text
                    style={[styles.scaleLabel, isActive && styles.scaleLabelActive]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.82}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <StatsBarChart
            series={series}
            currency={chartCurrency}
            selectedKey={activeKey}
            onSelect={setSelectedKey}
            note={chartNote}
          />

          {active !== null ? (
            /* The card remounts on a column pick, so a fresh stretch fades
               in instead of morphing its rails into the new numbers. */
            <StatsBreakdownCard
              key={`${scale}:${active.stretch.key}`}
              rows={activeRows}
              today={today}
              stretchLabel={active.stretch.label}
              currency={breakdownCurrency}
              mixedNote={breakdownNote}
            />
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    safeArea: {
      flex: 1,
    },
    content: {
      gap: spacing.sm,
      paddingTop: spacing.xxs,
      paddingBottom: spacing.xxxl,
    },
    /** Four equal tabs of one 36 px capsule: every label keeps its seat. */
    scaleRow: {
      flexDirection: 'row',
      width: '100%',
      height: 36,
      borderRadius: radius.pill,
      backgroundColor: theme.colors.surfaceAlt,
      overflow: 'hidden',
    },
    scaleTab: {
      flex: 1,
      minWidth: 0,
      height: 36,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 4,
    },
    scaleTabActive: {
      backgroundColor: theme.colors.accent,
    },
    scaleLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    scaleLabelActive: {
      color: theme.colors.textOnAccent,
    },
    scalePressed: {
      opacity: 0.7,
    },
  });
