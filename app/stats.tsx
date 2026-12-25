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
 * Календарные масштабы графика. Три равных сегмента одного общего контрола:
 * длина недельного отрезка живёт в пилюле шапки графика, а не в четвёртой вкладке.
 */
const SCALE_OPTIONS: readonly { value: StatsPeriodScale; label: string }[] = [
  { value: 'week', label: 'Неделя' },
  { value: 'month', label: 'Месяц' },
  { value: 'year', label: 'Год' },
];

/** «₽, $»: символы валют, скрытых из одного графика. */
function currencyList(currencies: readonly Currency[]): string {
  return currencies.map((currency) => currencySymbol(currency)).join(', ');
}

/**
 * Расширенная статистика денег: динамика выбранного календарного масштаба
 * и структура одного отрезка. Масштаб сам выбирает отрезок — от одной до
 * четырёх недель в шапке графика, месяц или год, — а тап по столбцу переносит
 * разбивку ниже на этот отрезок.
 */
export default function StatsScreen() {
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const { today, payments, withOverrides } = usePeriodPayments();
  const { settings, updateSettings } = useSettings();
  const cycleStartDay = settings.cycleStartDay;

  const [scale, setScale] = useState<StatsPeriodScale>('month');
  /** Число недель, выбранное в пилюле шапки «Динамика». */
  const [weekSpan, setWeekSpan] = useState<WeekSpan>('week');
  /** Столбец, выбранный вручную; `null` оставляет отрезок с сегодняшним днём. */
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [cycleSheetOpen, setCycleSheetOpen] = useState(false);
  const chartScale = resolveStatsScale(scale, weekSpan);
  /** Пилюля расчётного периода относится к месячному масштабу; в недельном это место в шапке. */
  const usesCycle = chartScale === 'month';

  /** Самая старая активная запись: график уходит в прошлое настолько, насколько есть история. */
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

  /** Новый недельный отрезок перестраивает историю, поэтому выбор возвращается к сегодня. */
  const handleWeekSpanChange = (span: WeekSpan) => {
    setWeekSpan(span);
    setSelectedKey(null);
  };

  /** Сохранение новой точки отсчёта расчётного периода пересчитывает график и закрывает шторку. */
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

  /** Графики говорят об одной валюте: самой громкой среди видимых отрезков. */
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
  /** Разбивка следует за своим отрезком, поэтому даже одинокая чужая сумма остаётся видна. */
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
            /* При выборе столбца карточка монтируется заново, поэтому новый отрезок
               проявляется плавно, а не перетекает старые полосы в новые цифры. */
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
      /** Vellum: матовые карточки дышат с тем же шагом 16 px, что и их отступы. */
      gap: theme.id === 'vellum' ? spacing.md : spacing.sm,
      paddingTop: spacing.xxs,
      paddingBottom: spacing.xxxl,
    },
  });
