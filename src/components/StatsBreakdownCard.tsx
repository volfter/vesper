import { useEffect, useMemo, useState } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';

import type { Theme } from '@/theme';
import {
  MOTION_DURATION,
  MOTION_EASING,
  MOTION_SHIFT,
  cardSurface,
  radius,
  spacing,
  useResponsive,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Currency } from '@/types';
import type { ScheduledPayment } from '@/utils/dateEngine';
import { formatDayMonth, formatMoney } from '@/utils/format';
import {
  buildStats,
  categoryTotals,
  donutSlices,
  formatSharePercent,
  getCategoryChartColor,
  type FlowCategory,
  type FlowKind,
} from '@/utils/stats';

import { AccordionRow } from './AccordionRow';
import { CategoryDonut } from './CategoryDonut';
import { GlassBackdrop } from './GlassSurface';
import { SegmentedControl, type SegmentOption } from './SegmentedControl';

/** Три чтения отрезка: запланированные траты, закрытые траты или поступления. */
type BreakdownTab = 'expected' | 'actual' | 'income';

/** Диаметр кольца + зазор + самая широкая строка легенды требуют столько ширины карточки. */
const BREAKDOWN_SIDE_MIN = 440;

/** Поток, который суммирует каждая вкладка. */
const FLOW_BY_TAB: Record<BreakdownTab, FlowKind> = {
  expected: 'expense',
  actual: 'actual',
  income: 'income',
};

/** Подпись кольца для каждой вкладки. */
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
  /** Платежи выбранного отрезка, уже с переопределениями. */
  rows: readonly ScheduledPayment[];
  today: string;
  /** Произносимое название отрезка, показанное в шапке карточки. */
  stretchLabel: string;
  /** Валюта секторов; другие валюты не входят в кольцо. */
  currency: Currency;
  /** Тихая строка, когда в отрезке есть деньги и в другой валюте. */
  mixedNote: string | null;
}

/** "Оплачено" / "Просрочено" / "К оплате" для одного платежа. */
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
  /** Сумма всего потока в этой валюте. */
  total: number;
  flow: 'expense' | 'income';
  today: string;
  color: string;
  isOpen: boolean;
  onToggle: () => void;
}

/**
 * Одна категория разбивки. Тап разворачивает её платежи; сосед остаётся
 * открытым, так что две категории можно читать рядом. Блок ходит только
 * через прозрачность и короткий подъём, никогда через геометрию.
 */
function FlowCategoryRow({
  slice,
  total,
  flow,
  today,
  color,
  isOpen,
  onToggle,
}: FlowCategoryRowProps) {
  const styles = useThemedStyles(createStyles);
  const percent = formatSharePercent(slice.total, total);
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

  return (
    <AccordionRow
      open={isOpen}
      onToggle={onToggle}
      accessibilityLabel={`${slice.category}, ${formatMoney(slice.total, slice.currency)}, ${percent}, ${payNote}`}
      accessibilityHint={isOpen ? 'Свернуть платежи категории' : 'Показать платежи категории'}
      below={
        <Text
          style={[styles.categoryPayNote, isSettled ? styles.categoryPayNoteSettled : null]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.85}
        >
          {payNote}
        </Text>
      }
      bodyStyle={styles.categoryBody}
      body={slice.rows.map((row, index) => {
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
    >
      <View style={[styles.categoryDot, { backgroundColor: color }]} />
      <Text style={styles.categoryTitle} numberOfLines={1}>
        {slice.category}
      </Text>
      <Text style={styles.categoryFigures} numberOfLines={1}>
        {`${formatMoney(slice.total, slice.currency)} · ${percent}`}
      </Text>
    </AccordionRow>
  );
}

interface UnpricedNoteProps {
  rows: readonly ScheduledPayment[];
}

/**
 * Платежи потока без суммы: сначала названия, по тапу даты, чтобы неоценённая
 * коммуналка или подписка не ускользнула из виду. Раскрытие едет только через
 * прозрачность и короткий подъём, никогда через геометрию.
 */
function UnpricedNote({ rows }: UnpricedNoteProps) {
  const styles = useThemedStyles(createStyles);
  const [open, setOpen] = useState(false);

  const titles = [...new Set(rows.map((row) => row.payment.title))];
  const head = titles.slice(0, 2).join(', ');
  const rest = rows.length - 2;
  const label = rest > 0 ? `Без суммы: ${head} и ещё ${rest}` : `Без суммы: ${head}`;

  return (
    <AccordionRow
      open={open}
      onToggle={() => setOpen((current) => !current)}
      accessibilityLabel={label}
      accessibilityHint={open ? 'Свернуть записи без суммы' : 'Показать записи без суммы'}
      bodyStyle={styles.categoryBody}
      body={rows.map((row, index) => (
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
    >
      <Text style={styles.unpricedLabel} numberOfLines={2}>
        {label}
      </Text>
    </AccordionRow>
  );
}

/**
 * Структура выбранного отрезка: кольцо выбранного потока с легендой, потом
 * мультиаккордеон всех категорий. Карточка монтируется заново при выборе
 * столбца, поэтому проявляется вместе с новым отрезком, а не перетекает.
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
  const responsive = useResponsive();
  const windowWidth = useWindowDimensions().width;
  const [cardWidth, setCardWidth] = useState<number | null>(null);
  /** До первого layout окно минус отступы временно заменяет карточку. */
  const fallbackCardWidth = Math.max(
    0,
    Math.min(windowWidth, responsive.contentMaxWidth) - responsive.gutter * 2,
  );
  const sideBySide = (cardWidth ?? fallbackCardWidth) >= BREAKDOWN_SIDE_MIN;
  const handleCardLayout = (event: LayoutChangeEvent) => {
    const { width } = event.nativeEvent.layout;
    if (width > 0) {
      setCardWidth(width);
    }
  };
  const [reveal] = useState(() => new Animated.Value(0));
  const [openKeys, setOpenKeys] = useState<Record<string, boolean>>({});
  const stats = useMemo(() => buildStats(rows), [rows]);
  /** Запланированные траты ведут по умолчанию; другие чтения в одном тапе. */
  const [tab, setTab] = useState<BreakdownTab>('expected');

  /** Вкладка поступлений появляется, только когда в отрезке они реально есть. */
  const options = useMemo<readonly SegmentOption<BreakdownTab>[]>(
    () =>
      stats.incomeCount > 0
        ? [
            { value: 'expected', label: 'План' },
            { value: 'actual', label: 'Факт' },
            { value: 'income', label: 'Доход' },
          ]
        : [
            { value: 'expected', label: 'План' },
            { value: 'actual', label: 'Факт' },
          ],
    [stats.incomeCount],
  );

  const breakdown = useMemo(
    () => categoryTotals(rows, FLOW_BY_TAB[tab], currency),
    [rows, tab, currency],
  );
  const slices = useMemo(
    () => donutSlices(breakdown.categories, 5).filter((slice) => slice.total > 0),
    [breakdown.categories],
  );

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
  /** Аккордеон говорит о тратах для обеих вкладок расходов и о поступлениях в остальных случаях. */
  const rowFlow: 'expense' | 'income' = tab === 'income' ? 'income' : 'expense';

  return (
    <Animated.View
      style={[styles.card, { opacity: reveal, transform: [{ translateY: lift }] }]}
    >
      <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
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
          <View
            style={[styles.donutBlock, sideBySide && styles.donutBlockWide]}
            onLayout={handleCardLayout}
          >
            <CategoryDonut
              slices={slices}
              total={breakdown.total}
              currency={currency}
              caption={CAPTION_BY_TAB[tab]}
            />
            {/* Строки легенды держат цифры близко: ограничены по бокам, растянуты снизу. */}
            <View style={[styles.legend, sideBySide && styles.legendWide]}>
              {breakdown.categories.map((slice) => (
                <View key={slice.category} style={styles.legendRow}>
                  <View style={styles.legendIdentity}>
                    <View
                      style={[
                        styles.legendDot,
                        { backgroundColor: getCategoryChartColor(slice.category, theme) },
                      ]}
                    />
                    <Text style={styles.legendText}>{slice.category}</Text>
                  </View>
                  <Text style={styles.legendValue}>
                    {`${formatMoney(slice.total, slice.currency)} · ${formatSharePercent(
                      slice.total,
                      breakdown.total,
                    )}`}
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
                    total={breakdown.total}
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

      {/* Закрытые траты никогда не прячут деньги: заметка о платежах без суммы
          относится к запланированному и поступлениям. */}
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
  const isLightMinimal = theme.id === 'light-minimal';
  const positiveInk =
    theme.variant === 'mono' || isLightMinimal ? theme.colors.textPrimary : theme.colors.emerald;
  const isVellum = theme.id === 'vellum';
  /** Тонкие линии Vellum и крафта остаются тоньше и нейтральнее на голой странице. */
  const hairline = isVellum || isLightMinimal ? theme.colors.divider : theme.colors.border;

  return StyleSheet.create({
    card: {
      gap: isVellum ? spacing.sm : spacing.xs,
      padding: spacing.md,
      ...(isLightMinimal
        ? {
            /** Крафтовый блокнот: открытый блок прямо на странице, закрытый тонкой линией. */
            paddingHorizontal: 0,
            paddingTop: 0,
            paddingBottom: spacing.sm,
            backgroundColor: 'transparent',
            borderBottomWidth: 1,
            borderBottomColor: hairline,
          }
        : cardSurface(theme)),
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
    /** Кольцо по центру над вертикальной легендой на всю ширину. */
    donutBlock: {
      alignItems: 'center',
      gap: spacing.md,
      marginVertical: spacing.sm,
    },
    /** Широкие экраны: кольцо слева, ограниченный список легенды рядом. */
    donutBlockWide: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-start',
      gap: isVellum ? spacing.lg : spacing.xl,
    },
    legend: {
      alignSelf: 'stretch',
      gap: isVellum ? 7 : 6,
    },
    legendWide: {
      alignSelf: 'center',
      flexBasis: 280,
      flexGrow: 0,
      flexShrink: 1,
      maxWidth: 320,
    },
    legendRow: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    legendIdentity: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: isVellum ? 8 : 6,
    },
    legendDot: {
      width: isVellum ? 6 : 7,
      height: isVellum ? 6 : 7,
      borderRadius: radius.pill,
      flexShrink: 0,
    },
    legendText: {
      flexShrink: 1,
      fontSize: isVellum ? 12.5 : 12,
      fontWeight: '500',
      color: theme.colors.textSecondary,
      ...(isVellum ? { lineHeight: 16 } : {}),
    },
    legendValue: {
      flexShrink: 0,
      textAlign: 'right',
      fontSize: isVellum ? 12 : 11.5,
      fontWeight: '600',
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
    /** Одна карточка держит всю разбивку: тонкие линии вместо забора из рамок. */
    rating: {
      marginTop: spacing.xs,
    },
    separator: {
      height: 1,
      backgroundColor: hairline,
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
    /** Состояние оплаты под строкой: тихая заметка, бейдж закрытия, когда всё сделано. */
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
    /** Фиксированное место даты: заголовки категории начинаются на одной оси. */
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
      backgroundColor: hairline,
    },
    /** Платежи без суммы: одна тихая строка, которая разворачивает их названия и даты. */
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
  });
};
