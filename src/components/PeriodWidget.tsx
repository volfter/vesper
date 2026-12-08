import { StyleSheet, View } from 'react-native';

import type { NextIncome } from '@/hooks/usePeriodPayments';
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
  /** Nearest receipt still ahead, resolved by the store from today on. */
  nextIncome: NextIncome | null;
  /** Opens `PeriodSheet` — the only place the window is edited. */
  onEditPeriod: () => void;
  /** Opens the month grid that filters the feed by day. */
  onOpenCalendar: () => void;
  /** Opens `CalculatorSheet` over the screen. */
  onOpenCalculator: () => void;
  /** Opens `IncomeFormSheet` from the empty receipt column. */
  onAddIncome: () => void;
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
  nextIncome,
  onEditPeriod,
  onOpenCalendar,
  onOpenCalculator,
  onAddIncome,
  isDayFiltered,
}: PeriodWidgetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isHorizon = theme.variant === 'horizon';

  return (
    <View style={[styles.card, isHorizon && styles.cardHorizon]}>
      {!isHorizon ? (
        <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
      ) : null}
      <PeriodSummaryBar
        startDate={startDate}
        endDate={endDate}
        days={days}
        isDayFiltered={isDayFiltered}
        onEditPeriod={onEditPeriod}
        onOpenCalendar={onOpenCalendar}
        onOpenCalculator={onOpenCalculator}
      />

      {!isHorizon ? <View style={styles.separator} /> : null}

      <PeriodStatsCard summary={summary} nextIncome={nextIncome} onAddIncome={onAddIncome} />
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
      /* The horizon cards float over a painted sky, so they need a soft lift. */
      ...(theme.variant === 'horizon' ? theme.shadows.card : {}),
    },
    /** Horizon: the period and stats sit directly on the sky — no card box. */
    cardHorizon: {
      backgroundColor: 'transparent',
      borderWidth: 0,
      shadowOpacity: 0,
      elevation: 0,
    },
    /** One hairline instead of the old dashed rule and nested plates. */
    separator: {
      height: 1,
      marginTop: 16,
      marginBottom: 14,
      backgroundColor: theme.colors.divider,
    },
  });
