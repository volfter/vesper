import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { CycleStartSheet } from '@/components/CycleStartSheet';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SegmentedControl } from '@/components/SegmentedControl';
import { StatsBarChart } from '@/components/StatsBarChart';
import { StatsBreakdownCard } from '@/components/StatsBreakdownCard';
import { usePeriodPayments } from '@/hooks/usePeriodPayments';
import { useSettings } from '@/hooks/useSettings';
import type { Theme } from '@/theme';
import { spacing, useResponsive } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';
import type { Currency } from '@/types';
import { schedulePayments } from '@/utils/dateEngine';
import { DEFAULT_CURRENCY, currencySymbol } from '@/utils/format';
import { goBackOrHome } from '@/utils/navigation';
import {
  buildStats,
  buildStretches,
  earliestActiveDate,
  historyCount,
  otherCurrencies,
  primaryCurrency,
  resolveStatsScale,
  type StatsPeriodScale,
  type WeekSpan,
} from '@/utils/stats';

/**
 * Calendar scales of the chart. Three equal segments of one shared control:
 * the week span lives in the chart's period picker instead of a fourth tab.
 */
const SCALE_OPTIONS: readonly { value: StatsPeriodScale; label: string }[] = [
  { value: 'week', label: 'Неделя' },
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
 * a week (or a two-week block picked in the chart header), a month or a year —
 * and a tap on a column moves the breakdown below to that stretch.
 */
export default function StatsScreen() {
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const { today, payments, withOverrides } = usePeriodPayments();
  const { settings, updateSettings } = useSettings();
  const cycleStartDay = settings.cycleStartDay;

  const [scale, setScale] = useState<StatsPeriodScale>('month');
  /** Week span picked inside the «Динамика» period picker. */
  const [weekSpan, setWeekSpan] = useState<WeekSpan>('week');
  /** Manual column of the chart; `null` keeps the stretch holding today. */
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [cycleSheetOpen, setCycleSheetOpen] = useState(false);
  const chartScale = resolveStatsScale(scale, weekSpan);
  /** Payroll month shifts only the month and two-week scales. */
  const usesCycle = chartScale === 'month' || chartScale === 'twoWeeks';

  /** Oldest active record: the chart reaches as far back as the book itself. */
  const earliest = useMemo(() => earliestActiveDate(payments), [payments]);
  const series = useMemo(
    () =>
      buildStretches(
        chartScale,
        today,
        historyCount(chartScale, today, earliest, cycleStartDay),
        cycleStartDay,
      ).map((stretch) => ({
        stretch,
        stats: buildStats(schedulePayments(payments, stretch).map(withOverrides)),
      })),
    [chartScale, today, earliest, payments, withOverrides, cycleStartDay],
  );

  /** A fresh week span rebuilds the history, so the pick returns to today. */
  const handleWeekSpanChange = (span: WeekSpan) => {
    setWeekSpan(span);
    setSelectedKey(null);
  };

  /** Saving a new payroll anchor recalculates the chart and closes the sheet. */
  const handleCycleSelect = (day: number) => {
    updateSettings({ cycleStartDay: day });
    setSelectedKey(null);
    setCycleSheetOpen(false);
  };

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
          <SegmentedControl
            equal
            accessibilityLabel="Масштаб статистики"
            options={SCALE_OPTIONS}
            value={scale}
            onChange={(value) => {
              setScale(value);
              setSelectedKey(null);
            }}
          />

          <StatsBarChart
            series={series}
            currency={chartCurrency}
            selectedKey={activeKey}
            onSelect={setSelectedKey}
            note={chartNote}
            weekSpan={scale === 'week' ? weekSpan : null}
            onWeekSpanChange={handleWeekSpanChange}
            showCycleControl={usesCycle}
            cycleStartDay={cycleStartDay}
            onCyclePress={() => setCycleSheetOpen(true)}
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

      <CycleStartSheet
        visible={cycleSheetOpen}
        value={cycleStartDay}
        onSelect={handleCycleSelect}
        onClose={() => setCycleSheetOpen(false)}
      />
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
      /** Vellum: matte cards breathe on the same 16 px step as their padding. */
      gap: theme.id === 'vellum' ? spacing.md : spacing.sm,
      paddingTop: spacing.xxs,
      paddingBottom: spacing.xxxl,
    },
  });
