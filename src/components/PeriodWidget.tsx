import { StyleSheet, View } from 'react-native';

import type { NextIncome, PeriodIncome } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import { glassBackdropFilter } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { OccurrenceSummary } from '@/utils/dateEngine';

import { GlassBackdrop } from './GlassSurface';
import { PeriodStatsCard } from './PeriodStatsCard';
import { PeriodSummaryBar } from './PeriodSummaryBar';

interface PeriodWidgetProps {
  startDate: string;
  endDate: string;
  /** Inclusive day count of the period. */
  days: number;
  summary: OccurrenceSummary;
  /** Money in over the selected window, resolved by the store. */
  periodIncome: PeriodIncome;
  /** Nearest receipt still ahead, resolved by the store from today on. */
  nextIncome: NextIncome | null;
  lastIncome: NextIncome | null;
  /** Opens `PeriodSheet` — the only place the window is edited. */
  onEditPeriod: () => void;
  /** Opens the month grid that filters the feed by day. */
  onOpenCalendar: () => void;
  /** Opens `CalculatorSheet` over the screen. */
  onOpenCalculator: () => void;
  /** Opens `IncomeFormSheet` from the empty receipt column. */
  onAddIncome: () => void;
  onViewIncomes: () => void;
  /** A day filter is active, so the calendar button reads as pressed. */
  isDayFiltered: boolean;
}

/**
 * The single tactile plate above the feed: the period header with its icon
 * buttons, a hairline rule, and the three financial columns.
 */
export function PeriodWidget({
  startDate,
  endDate,
  days,
  summary,
  periodIncome,
  nextIncome,
  lastIncome,
  onEditPeriod,
  onOpenCalendar,
  onOpenCalculator,
  onAddIncome,
  onViewIncomes,
  isDayFiltered,
}: PeriodWidgetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.card}>
      <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
      <PeriodSummaryBar
        startDate={startDate}
        endDate={endDate}
        days={days}
        isDayFiltered={isDayFiltered}
        onEditPeriod={onEditPeriod}
        onOpenCalendar={onOpenCalendar}
        onOpenCalculator={onOpenCalculator}
      />

      <View style={styles.separator} />

      <PeriodStatsCard
        summary={summary}
        periodIncome={periodIncome}
        nextIncome={nextIncome}
        lastIncome={lastIncome}
        onAddIncome={onAddIncome}
        onViewIncomes={onViewIncomes}
      />
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      padding: 18,
      borderRadius: theme.cardRadius,
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.glass,
      ...glassBackdropFilter(theme, theme.cardBackdropBlur),
    },
    /** One hairline instead of the old dashed rule and nested plates. */
    separator: {
      height: 1,
      marginTop: 16,
      marginBottom: 14,
      backgroundColor: theme.colors.divider,
    },
  });
