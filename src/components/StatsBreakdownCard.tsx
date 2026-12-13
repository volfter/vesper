import { ChevronRight } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

import type { Theme } from '@/theme';
import {
  MIN_TOUCH,
  MOTION_DURATION,
  MOTION_EASING,
  MOTION_SHIFT,
  radius,
  spacing,
  surfaceChrome,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Currency } from '@/types';
import type { ScheduledPayment } from '@/utils/dateEngine';
import { formatDayMonth, formatMoney } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';
import {
  buildStats,
  categoryTotals,
  donutSlices,
  getCategoryChartColor,
  type FlowCategory,
  type FlowKind,
} from '@/utils/stats';

import { CategoryDonut } from './CategoryDonut';
import { SegmentedControl, type SegmentOption } from './SegmentedControl';

/** Three readings of the stretch: planned charges, settled ones or receipts. */
type BreakdownTab = 'expected' | 'actual' | 'income';

/** Flow each tab sums. */
const FLOW_BY_TAB: Record<BreakdownTab, FlowKind> = {
  expected: 'expense',
  actual: 'actual',
  income: 'income',
};

/** Ring caption of each tab. */
const CAPTION_BY_TAB: Record<BreakdownTab, string> = {
  expected: 'Расходы',
  actual: 'Оплачено',
  income: 'Поступления',
};

const EMPTY_BY_TAB: Record<BreakdownTab, string> = {
  expected: 'В этом отрезке нет расходов',
  actual: 'Оплаченных расходов за этот отрезок пока нет',
  income: 'В этом отрезке нет поступлений',
};

interface StatsBreakdownCardProps {
  /** Occurrences of the selected stretch, already carrying the overrides. */
  rows: readonly ScheduledPayment[];
  today: string;
  /** Spoken name of the stretch, shown in the card header. */
  stretchLabel: string;
  /** Currency of the slices; other currencies stay out of the ring. */
  currency: Currency;
  /** Quiet line when the stretch also carries money in another currency. */
  mixedNote: string | null;
}

/** "Оплачено" / "Просрочено" / "К оплате" of one occurrence. */
function occurrenceStatus(
  row: ScheduledPayment,
  today: string,
  flow: 'expense' | 'income',
): string {
  if (row.occurrence.isPaid) {
    return flow === 'expense' ? 'Оплачено' : 'Получено';
  }
  if (flow === 'income') {
    return 'Ожидается';
  }
  return row.occurrence.dueDate < today ? 'Просрочено' : 'К оплате';
}

interface FlowCategoryRowProps {
  slice: FlowCategory;
  flow: 'expense' | 'income';
  today: string;
  color: string;
  isOpen: boolean;
  onToggle: () => void;
}

/**
 * One category of the breakdown. A tap unfolds its occurrences; a neighbour
 * stays open, so two categories can be read side by side. The block travels by
 * opacity and a short lift only, never by geometry.
 */
function FlowCategoryRow({ slice, flow, today, color, isOpen, onToggle }: FlowCategoryRowProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [reveal] = useState(() => new Animated.Value(0));
  const percent = Math.round(slice.share * 100);
  const isSettled = slice.total > 0 && slice.remainingAmount === 0;
  const payNote =
    flow === 'expense'
      ? isSettled
        ? 'оплачено'
        : slice.paidAmount > 0
          ? `оплачено ${formatMoney(slice.paidAmount, slice.currency)} · не оплачено ${formatMoney(
              slice.remainingAmount,
              slice.currency,
            )}`
          : `не оплачено ${formatMoney(slice.remainingAmount, slice.currency)}`
      : isSettled
        ? 'получено'
        : slice.paidAmount > 0
          ? `получено ${formatMoney(slice.paidAmount, slice.currency)} · ожидается ${formatMoney(
              slice.remainingAmount,
              slice.currency,
            )}`
          : `ожидается ${formatMoney(slice.remainingAmount, slice.currency)}`;

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const animation = Animated.timing(reveal, {
      toValue: 1,
      duration: MOTION_DURATION.reveal,
      easing: MOTION_EASING,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [isOpen, reveal]);

  const chevron = reveal.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] });
  const lift = reveal.interpolate({
    inputRange: [0, 1],
    outputRange: [MOTION_SHIFT.reveal, 0],
  });

  return (
    <View>
      <Pressable
        onPress={() => {
          hapticSelection();
          onToggle();
        }}
        accessibilityRole="button"
        accessibilityLabel={`${slice.category}, ${formatMoney(slice.total, slice.currency)}, ${percent}%, ${payNote}`}
        accessibilityHint={isOpen ? 'Свернуть платежи категории' : 'Показать платежи категории'}
        accessibilityState={{ expanded: isOpen }}
        style={({ pressed }) => [styles.categoryHead, pressed && styles.pressed]}
      >
        <Animated.View style={{ transform: [{ rotate: chevron }] }}>
          <ChevronRight size={13} color={theme.colors.textMuted} strokeWidth={2.6} />
        </Animated.View>
        <View style={[styles.categoryDot, { backgroundColor: color }]} />
        <Text style={styles.categoryTitle} numberOfLines={1}>
          {slice.category}
        </Text>
        <Text style={styles.categoryFigures} numberOfLines={1}>
          {`${formatMoney(slice.total, slice.currency)} · ${percent}%`}
        </Text>
      </Pressable>

      <Text
        style={[styles.categoryPayNote, isSettled ? styles.categoryPayNoteSettled : null]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
      >
        {payNote}
      </Text>

      {isOpen ? (
        <Animated.View
          style={[styles.categoryBody, { opacity: reveal, transform: [{ translateY: lift }] }]}
        >
          {slice.rows.map((row, index) => {
            const amount = row.occurrence.actualAmount ?? row.payment.amount;
            const status = occurrenceStatus(row, today, flow);
            return (
              <View key={row.occurrence.id}>
                {index > 0 ? <View style={styles.paySeparator} /> : null}
                <View style={styles.payRow}>
                  <Text style={styles.payDate} numberOfLines={1}>
                    {formatDayMonth(row.occurrence.dueDate)}
                  </Text>
                  <Text style={styles.payTitle} numberOfLines={1}>
                    {row.payment.title}
                  </Text>
                  <View style={styles.payTrailing}>
                    <Text style={styles.payAmount} numberOfLines={1}>
                      {amount === null ? '—' : formatMoney(amount, slice.currency)}
                    </Text>
                    <Text
                      style={[
                        styles.payStatus,
                        row.occurrence.isPaid
                          ? styles.payStatusPaid
                          : flow === 'expense' && row.occurrence.dueDate < today
                            ? styles.payStatusOverdue
                            : null,
                      ]}
                      numberOfLines={1}
                    >
                      {status}
                    </Text>
                  </View>
                </View>
              </View>
            );
          })}
        </Animated.View>
      ) : null}
    </View>
  );
}

interface UnpricedNoteProps {
  rows: readonly ScheduledPayment[];
}

/**
 * Amountless occurrences of the flow: the names first, the dates on a tap, so
 * an unpriced utility or subscription never slips out of sight. The reveal
 * travels by opacity and a short lift only, never by geometry.
 */
function UnpricedNote({ rows }: UnpricedNoteProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [open, setOpen] = useState(false);
  const [reveal] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.timing(reveal, {
      toValue: open ? 1 : 0,
      duration: MOTION_DURATION.reveal,
      easing: MOTION_EASING,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [open, reveal]);

  const titles = [...new Set(rows.map((row) => row.payment.title))];
  const head = titles.slice(0, 2).join(', ');
  const rest = rows.length - 2;
  const label = rest > 0 ? `Без суммы: ${head} и ещё ${rest}` : `Без суммы: ${head}`;

  const chevron = reveal.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] });
  const lift = reveal.interpolate({
    inputRange: [0, 1],
    outputRange: [MOTION_SHIFT.reveal, 0],
  });

  return (
    <View>
      <Pressable
        onPress={() => {
          hapticSelection();
          setOpen((current) => !current);
        }}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={open ? 'Свернуть записи без суммы' : 'Показать записи без суммы'}
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [styles.unpricedHead, pressed && styles.pressed]}
      >
        <Animated.View style={{ transform: [{ rotate: chevron }] }}>
          <ChevronRight size={12} color={theme.colors.textMuted} strokeWidth={2.6} />
        </Animated.View>
        <Text style={styles.unpricedLabel} numberOfLines={2}>
          {label}
        </Text>
      </Pressable>

      {open ? (
        <Animated.View
          style={[styles.categoryBody, { opacity: reveal, transform: [{ translateY: lift }] }]}
        >
          {rows.map((row, index) => (
            <View key={row.occurrence.id}>
              {index > 0 ? <View style={styles.paySeparator} /> : null}
              <View style={styles.payRow}>
                <Text style={styles.payDate} numberOfLines={1}>
                  {formatDayMonth(row.occurrence.dueDate)}
                </Text>
                <Text style={styles.payTitle} numberOfLines={1}>
                  {row.payment.title}
                </Text>
              </View>
            </View>
          ))}
        </Animated.View>
      ) : null}
    </View>
  );
}

/**
 * Structure of the selected stretch: the donut of the chosen flow with its
 * legend, then the multi-accordion of every category. The card remounts on a
 * column pick, so it fades in with the fresh stretch instead of morphing.
 */
export function StatsBreakdownCard({
  rows,
  today,
  stretchLabel,
  currency,
  mixedNote,
}: StatsBreakdownCardProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  /** Below this width the ring stacks above a two-column legend. */
  const isNarrow = useWindowDimensions().width < 390;
  const [reveal] = useState(() => new Animated.Value(0));
  const [openKeys, setOpenKeys] = useState<Record<string, boolean>>({});
  const stats = useMemo(() => buildStats(rows), [rows]);
  /** Planned charges lead by default; the other readings are one tap away. */
  const [tab, setTab] = useState<BreakdownTab>('expected');

  /** The receipts tab appears only when the stretch actually carries them. */
  const options = useMemo<readonly SegmentOption<BreakdownTab>[]>(
    () =>
      stats.incomeCount > 0
        ? [
            { value: 'expected', label: 'Ожидаемые' },
            { value: 'actual', label: 'Фактические' },
            { value: 'income', label: 'Поступления' },
          ]
        : [
            { value: 'expected', label: 'Ожидаемые' },
            { value: 'actual', label: 'Фактические' },
          ],
    [stats.incomeCount],
  );

  const breakdown = useMemo(
    () => categoryTotals(rows, FLOW_BY_TAB[tab], currency),
    [rows, tab, currency],
  );
  const slices = useMemo(() => donutSlices(breakdown.categories, 5), [breakdown.categories]);

  useEffect(() => {
    const animation = Animated.timing(reveal, {
      toValue: 1,
      duration: MOTION_DURATION.normal,
      easing: MOTION_EASING,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [reveal]);

  const lift = reveal.interpolate({ inputRange: [0, 1], outputRange: [MOTION_SHIFT.list, 0] });
  /** The accordion speaks charges for both expense tabs and receipts otherwise. */
  const rowFlow: 'expense' | 'income' = tab === 'income' ? 'income' : 'expense';

  return (
    <Animated.View
      style={[styles.card, { opacity: reveal, transform: [{ translateY: lift }] }]}
    >
      <View style={styles.cardHeadRow}>
        <Text style={styles.cardTitle}>Структура отрезка</Text>
        <Text style={styles.cardCaption} numberOfLines={1}>
          {stretchLabel}
        </Text>
      </View>

      <View style={styles.toggleRow}>
        <SegmentedControl
          equal
          accessibilityLabel="Что показать в структуре отрезка"
          options={options}
          value={tab}
          onChange={setTab}
        />
      </View>

      {breakdown.categories.length === 0 ? (
        <Text style={styles.emptyText} numberOfLines={2}>
          {EMPTY_BY_TAB[tab]}
        </Text>
      ) : (
        <>
          <View style={[styles.donutRow, isNarrow && styles.donutRowNarrow]}>
            <CategoryDonut
              slices={slices}
              total={breakdown.total}
              currency={currency}
              caption={CAPTION_BY_TAB[tab]}
            />
            {/* Legend hugs the ring: the two read as one pair instead of
                spanning the card from edge to edge. */}
            <View style={[styles.legend, isNarrow && styles.legendNarrow]}>
              {breakdown.categories.map((slice) => (
                <View
                  key={slice.category}
                  style={[
                    styles.legendRow,
                    isNarrow && breakdown.categories.length >= 3 && styles.legendLane,
                  ]}
                >
                  <View
                    style={[
                      styles.legendDot,
                      { backgroundColor: getCategoryChartColor(slice.category, theme) },
                    ]}
                  />
                  <Text style={styles.legendText} numberOfLines={1}>
                    {`${slice.category} · ${Math.round(slice.share * 100)}%`}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.rating}>
            {breakdown.categories.map((slice, index) => {
              const key = `${tab}:${slice.category}`;
              return (
                <View key={key}>
                  {index > 0 ? <View style={styles.separator} /> : null}
                  <FlowCategoryRow
                    slice={slice}
                    flow={rowFlow}
                    today={today}
                    color={getCategoryChartColor(slice.category, theme)}
                    isOpen={openKeys[key] === true}
                    onToggle={() =>
                      setOpenKeys((current) => ({ ...current, [key]: current[key] !== true }))
                    }
                  />
                </View>
              );
            })}
          </View>
        </>
      )}

      {/* Settled charges never hide money: the amountless note belongs to the
          planned and the receipts readings. */}
      {tab !== 'actual' && breakdown.unpricedRows.length > 0 ? (
        <UnpricedNote rows={breakdown.unpricedRows} />
      ) : null}

      {mixedNote !== null ? (
        <Text style={styles.footnote} numberOfLines={2}>
          {mixedNote}
        </Text>
      ) : null}
    </Animated.View>
  );
}

const createStyles = (theme: Theme) => {
  const positiveInk = theme.variant === 'mono' ? theme.colors.textPrimary : theme.colors.emerald;

  return StyleSheet.create({
    card: {
      gap: spacing.xs,
      padding: spacing.md,
      ...surfaceChrome(theme),
      backgroundColor: theme.colors.surface,
    },
    cardHeadRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: spacing.xs,
    },
    cardTitle: {
      fontSize: 13,
      fontWeight: '600',
      letterSpacing: 0.1,
      color: theme.colors.textSecondary,
    },
    cardCaption: {
      flexShrink: 1,
      minWidth: 0,
      fontSize: 11,
      fontWeight: '600',
      color: theme.colors.textMuted,
    },
    toggleRow: {
      marginTop: spacing.xxs,
    },
    /** Ring on the left, its legend on the right: one pair, never stretched. */
    donutRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-start',
      gap: spacing.xl,
      marginVertical: spacing.sm,
    },
    /** Phones: the ring sits centred above a two-column legend. */
    donutRowNarrow: {
      flexDirection: 'column',
      alignItems: 'center',
      gap: spacing.md,
    },
    legend: {
      flexShrink: 1,
      minWidth: 0,
      gap: 5,
    },
    legendNarrow: {
      alignSelf: 'stretch',
      flexDirection: 'row',
      flexWrap: 'wrap',
      columnGap: spacing.md,
      rowGap: 5,
    },
    legendRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexShrink: 1,
    },
    /** Three or more lines read as two tidy columns on a phone. */
    legendLane: {
      width: '46%',
    },
    legendDot: {
      width: 7,
      height: 7,
      borderRadius: radius.pill,
    },
    legendText: {
      flexShrink: 1,
      fontSize: 11.5,
      fontWeight: '500',
      fontVariant: ['tabular-nums'],
      color: theme.colors.textSecondary,
    },
    emptyText: {
      paddingVertical: spacing.sm,
      fontSize: 12.5,
      lineHeight: 17,
      fontWeight: '500',
      color: theme.colors.textMuted,
    },
    /** One card holds the whole rating: hairlines instead of a fence of frames. */
    rating: {
      marginTop: spacing.xs,
    },
    separator: {
      height: 1,
      backgroundColor: theme.colors.border,
    },
    categoryHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: MIN_TOUCH,
      paddingVertical: spacing.xxs,
    },
    categoryDot: {
      width: 8,
      height: 8,
      borderRadius: radius.pill,
    },
    categoryTitle: {
      flex: 1,
      minWidth: 0,
      fontSize: 14,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    categoryFigures: {
      flexShrink: 0,
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    /** Paid state under the row: a quiet note, a settled badge when done. */
    categoryPayNote: {
      marginTop: -2,
      marginBottom: 4,
      fontSize: 10.5,
      fontWeight: '500',
      color: theme.colors.textMuted,
    },
    categoryPayNoteSettled: {
      fontWeight: '600',
      color: positiveInk,
    },
    categoryBody: {
      marginTop: 2,
      paddingBottom: spacing.xxs,
    },
    payRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingVertical: 6,
    },
    /** Fixed date seat: the titles of one category start on one axis. */
    payDate: {
      width: 54,
      fontSize: 11.5,
      fontWeight: '600',
      color: theme.colors.textMuted,
    },
    payTitle: {
      flex: 1,
      minWidth: 0,
      fontSize: 12.5,
      fontWeight: '500',
      color: theme.colors.textPrimary,
    },
    payTrailing: {
      alignItems: 'flex-end',
      gap: 1,
    },
    payAmount: {
      fontSize: 12.5,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    payStatus: {
      fontSize: 10.5,
      fontWeight: '600',
      letterSpacing: 0.1,
      color: theme.colors.textMuted,
    },
    payStatusPaid: {
      color: positiveInk,
    },
    payStatusOverdue: {
      color: theme.colors.overdueText,
    },
    paySeparator: {
      height: 1,
      backgroundColor: theme.colors.border,
    },
    /** Amountless occurrences: one quiet line that unfolds its titles and dates. */
    unpricedHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: MIN_TOUCH,
    },
    unpricedLabel: {
      flex: 1,
      minWidth: 0,
      fontSize: 10.5,
      fontWeight: '500',
      lineHeight: 14,
      color: theme.colors.textMuted,
    },
    footnote: {
      fontSize: 10.5,
      fontWeight: '500',
      lineHeight: 14,
      color: theme.colors.textMuted,
    },
    pressed: {
      opacity: 0.7,
    },
  });
};
