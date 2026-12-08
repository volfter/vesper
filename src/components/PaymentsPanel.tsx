import { ChevronDown, ChevronRight, ChevronUp, Info, Plus, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment, PaymentOccurrence } from '@/types';
import type { ScheduledPayment } from '@/utils/dateEngine';
import { sortFeedRows } from '@/utils/feed';
import { formatDayMonth, formatMoney } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

import { PaymentRow } from './PaymentRow';

/** Dot-matrix backdrop of the monochrome empty state. */
const DOT_STEP = 16;
const DOT_RADIUS = 1.5;
const MATRIX_WIDTH = 280;
const MATRIX_HEIGHT = 150;

/** Local totals of the selected category tab (#47). */
export interface CategorySummary {
  category: string;
  /** Money still open inside the category. */
  remaining: number;
  /** Priced total of the category in the period. */
  total: number;
  paidCount: number;
  count: number;
}

interface PaymentsPanelProps {
  rows: readonly ScheduledPayment[];
  /** First day of the active window; rows before it are carried-over debts. */
  periodStart: string;
  /** Today's ISO date, forwarded to the rows for overdue marks (#14). */
  today: string;
  /** Day filter picked in the calendar, `null` for the whole period. */
  selectedDate: string | null;
  /** Set when the feed is narrowed to one category tab (#47). */
  categorySummary: CategorySummary | null;
  /** Seeded examples still in storage (#13). */
  isDemoData: boolean;
  onToggle: (occurrenceId: string) => void;
  onEdit: (payment: Payment) => void;
  onEditAmount: (payment: Payment, occurrence: PaymentOccurrence) => void;
  onClearSelection: () => void;
  onOpenAllPayments: () => void;
  /** Empty state: opens the payment form for the active period. */
  onAddPayment: () => void;
  /** Empty state: opens the receipt form for the active period. */
  onAddIncome: () => void;
  onClearDemo: () => void;
}

/**
 * Quiet grey dot field of the monochrome empty state, with two bright accent
 * dots near the middle. Purely decorative: no pointer events, no labels.
 */
function EmptyDotMatrix() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View
      style={styles.dotMatrix}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={MATRIX_WIDTH} height={MATRIX_HEIGHT}>
        <Defs>
          <Pattern
            id="vesper-empty-dots"
            x={0}
            y={0}
            width={DOT_STEP}
            height={DOT_STEP}
            patternUnits="userSpaceOnUse"
          >
            <Circle
              cx={DOT_STEP / 2}
              cy={DOT_STEP / 2}
              r={DOT_RADIUS}
              fill={theme.colors.monoDotGrid}
            />
          </Pattern>
        </Defs>
        <Rect
          x={0}
          y={0}
          width={MATRIX_WIDTH}
          height={MATRIX_HEIGHT}
          fill="url(#vesper-empty-dots)"
        />
        <Circle
          cx={MATRIX_WIDTH / 2}
          cy={MATRIX_HEIGHT / 2}
          r={2.5}
          fill={theme.colors.monoDotAccent}
        />
        <Circle
          cx={MATRIX_WIDTH / 2 + 40}
          cy={MATRIX_HEIGHT / 2 - 24}
          r={2}
          fill={theme.colors.monoDotAccent}
        />
      </Svg>
    </View>
  );
}

/**
 * Feed of the period: narrow matte graphite strips, open charges on top with
 * a slim accent bar, paid ones below on a muted emerald plate. The atmospheric
 * themes swap the strips for open rows on the continuous evening panel. Sorting
 * lives in `sortFeedRows` so the screen only decides which rows belong to the
 * active tab.
 *
 * The feed holds two different lists: the charges of the window itself and the
 * carried-over debts dated before `periodStart`. Only the first one is the
 * period feed — its counter ignores the tail — while the debts fold into one
 * compact block above it, so dates of different windows never mix.
 */
export function PaymentsPanel({
  rows,
  periodStart,
  today,
  selectedDate,
  categorySummary,
  isDemoData,
  onToggle,
  onEdit,
  onEditAmount,
  onClearSelection,
  onOpenAllPayments,
  onAddPayment,
  onAddIncome,
  onClearDemo,
}: PaymentsPanelProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  const isHorizon = theme.variant === 'horizon';
  /** The evening panel is navy, so the small accent marks need a lifted tone. */
  const panelAccent = isHorizon ? theme.colors.chipActiveText : theme.colors.accent;
  const [isPriorOpen, setPriorOpen] = useState(false);

  const sorted = useMemo(() => sortFeedRows(rows), [rows]);
  /** Charges inside the window: the only rows the period counter speaks about. */
  const periodRows = useMemo(
    () => sorted.filter((row) => row.occurrence.dueDate >= periodStart),
    [sorted, periodStart],
  );
  /** Unpaid debts dated before the window, folded into one compact block. */
  const priorRows = useMemo(
    () =>
      sorted.filter(
        (row) => row.occurrence.dueDate < periodStart && !row.occurrence.isPaid,
      ),
    [sorted, periodStart],
  );

  const togglePrior = () => {
    hapticSelection();
    setPriorOpen((current) => !current);
  };

  // Local summary of the tab: what is still open inside this category (#47).
  const categoryLine =
    categorySummary === null
      ? null
      : categorySummary.total > 0
        ? `Осталось ${formatMoney(categorySummary.remaining)} из ${formatMoney(categorySummary.total)}`
        : `Оплачено ${categorySummary.paidCount} из ${categorySummary.count}`;

  return (
    <View style={styles.root}>
      {isDemoData ? (
        <View style={styles.demoBanner}>
          <Info size={13} color={theme.colors.warning} strokeWidth={2.4} />
          <Text style={styles.demoText}>Это примеры данных</Text>
          <Pressable
            onPress={onClearDemo}
            accessibilityRole="button"
            accessibilityLabel="Очистить примеры данных"
            style={({ pressed }) => [styles.demoAction, pressed && styles.pressed]}
          >
            <Text style={styles.demoActionText}>Очистить</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={[styles.header, isHorizon ? styles.headerHorizon : null]}>
        <View style={styles.headerText}>
          <View style={styles.headerTitleRow}>
            <Text style={styles.overline} numberOfLines={1}>
              {selectedDate ? 'ДЕНЬ' : 'ПЛАТЕЖИ ПЕРИОДА'}
            </Text>
            <View style={styles.countPill}>
              <Text style={[styles.countText, isHorizon ? styles.countTextHorizon : null]}>
                {periodRows.length}
              </Text>
            </View>
          </View>
          {categorySummary !== null && categoryLine !== null ? (
            <Text style={styles.categoryLine} numberOfLines={1}>
              <Text style={styles.categoryName}>{categorySummary.category}</Text>
              {` · ${categoryLine}`}
            </Text>
          ) : null}
          {selectedDate ? (
            <Pressable
              onPress={onClearSelection}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Показать весь период, сейчас выбран день ${formatDayMonth(
                selectedDate,
              )}`}
              style={({ pressed }) => [styles.filterChip, pressed && styles.pressed]}
            >
              <Text style={[styles.filterChipText, isHorizon ? styles.filterChipTextHorizon : null]}>
                {formatDayMonth(selectedDate)}
              </Text>
              <View style={styles.filterClose}>
                <X size={10} color={panelAccent} strokeWidth={3} />
              </View>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.headerActions}>
          <Pressable
            onPress={onOpenAllPayments}
            accessibilityRole="button"
            accessibilityLabel="Все записи"
            style={({ pressed }) => [styles.allButton, pressed && styles.pressed]}
          >
            <Text style={[styles.allButtonText, isHorizon ? styles.allButtonTextHorizon : null]}>
              Все записи
            </Text>
            <ChevronRight size={14} color={isHorizon ? theme.colors.chipActiveText : theme.colors.accent} strokeWidth={2.2} />
          </Pressable>
        </View>
      </View>

      {/* Carried-over debts of the previous dates: one compact fold above the
          period feed, so they never sit mixed into the current window. */}
      {priorRows.length > 0 ? (
        <View style={[styles.priorBlock, isHorizon ? styles.priorBlockHorizon : null]}>
          <Pressable
            onPress={togglePrior}
            accessibilityRole="button"
            accessibilityLabel={`Просрочено: ${priorRows.length}. ${
              isPriorOpen ? 'Скрыть платежи до начала периода' : 'Показать платежи до начала периода'
            }`}
            accessibilityState={{ expanded: isPriorOpen }}
            hitSlop={8}
            style={({ pressed }) => [styles.priorToggle, pressed && styles.pressed]}
          >
            <Text style={styles.priorLabel}>Просрочено: {priorRows.length}</Text>
            {isPriorOpen ? (
              <ChevronUp size={12} color={theme.colors.overdueText} strokeWidth={2.6} />
            ) : (
              <ChevronDown size={12} color={theme.colors.overdueText} strokeWidth={2.6} />
            )}
          </Pressable>
          {isPriorOpen ? (
            <View style={[styles.priorList, isHorizon ? styles.listHorizon : null]}>
              {priorRows.map((row, index) => (
                <PaymentRow
                  key={row.occurrence.id}
                  payment={row.payment}
                  occurrence={row.occurrence}
                  today={today}
                  isLast={index === priorRows.length - 1}
                  onToggle={onToggle}
                  onEdit={onEdit}
                  onEditAmount={onEditAmount}
                />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {periodRows.length === 0 ? (
        <View style={styles.empty}>
          {isMono ? <EmptyDotMatrix /> : null}
          <View style={styles.emptyBody}>
            <Text style={styles.emptyTitle}>
              {selectedDate ? 'На эту дату платежей нет' : 'Платежей в этом периоде нет'}
            </Text>
            <Text style={styles.emptyHint}>
              {selectedDate
                ? 'Нажмите на дату ещё раз, чтобы вернуться ко всему периоду'
                : 'Добавьте платёж или отметьте поступление этого периода'}
            </Text>
            <View style={styles.emptyActions}>
              <Pressable
                onPress={onAddPayment}
                accessibilityRole="button"
                accessibilityLabel="Добавить платёж"
                style={({ pressed }) => [
                  styles.emptyAction,
                  isHorizon ? styles.emptyActionHorizon : null,
                  pressed && styles.emptyActionPressed,
                ]}
              >
                <Plus size={14} color={panelAccent} strokeWidth={2.8} />
                <Text
                  style={[styles.emptyActionText, isHorizon ? styles.emptyActionTextHorizon : null]}
                >
                  Добавить платёж
                </Text>
              </Pressable>
              <Pressable
                onPress={onAddIncome}
                accessibilityRole="button"
                accessibilityLabel="Указать поступление"
                style={({ pressed }) => [
                  styles.emptyAction,
                  isHorizon ? styles.emptyActionHorizon : null,
                  styles.emptyActionQuiet,
                  pressed && styles.emptyActionPressed,
                ]}
              >
                <Plus size={14} color={theme.colors.paid} strokeWidth={2.8} />
                <Text style={[styles.emptyActionText, styles.emptyActionTextQuiet]}>
                  Указать поступление
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : (
        <View style={[styles.list, isHorizon ? styles.listHorizon : null]}>
          {periodRows.map((row, index) => (
            <PaymentRow
              key={row.occurrence.id}
              payment={row.payment}
              occurrence={row.occurrence}
              today={today}
              isLast={index === periodRows.length - 1}
              onToggle={onToggle}
              onEdit={onEdit}
              onEditAmount={onEditAmount}
            />
          ))}
        </View>
      )}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: {
      gap: spacing.xs,
    },
    demoBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: MIN_TOUCH,
      paddingLeft: spacing.sm,
      paddingRight: spacing.xxs,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    demoText: {
      ...typography.caption,
      flex: 1,
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    demoAction: {
      justifyContent: 'center',
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.sm,
    },
    demoActionText: {
      fontSize: 12.5,
      fontWeight: '800',
      color: theme.colors.warning,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
      paddingHorizontal: spacing.xxs,
      minHeight: MIN_TOUCH,
    },
    /** The evening panel already holds the 20 px gutter. */
    headerHorizon: {
      paddingHorizontal: 0,
    },
    headerText: {
      flex: 1,
      minWidth: 0,
      gap: spacing.xxs,
      paddingVertical: spacing.xxs,
    },
    /** Title and its counter read as one block on the left of the header. */
    headerTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    overline: {
      ...typography.overline,
      flexShrink: 1,
      fontSize: 10.5,
      letterSpacing: 0.6,
      /* The horizon feed sits on the dark base, so the header switches to ink. */
      color:
        theme.variant === 'horizon' ? theme.colors.listTextMuted : theme.colors.textSecondary,
    },
    /** Compact local summary right under the «ПЛАТЕЖИ ПЕРИОДА» overline. */
    categoryLine: {
      fontSize: 11.5,
      fontWeight: '600',
      color:
        theme.variant === 'horizon' ? theme.colors.listTextMuted : theme.colors.textSecondary,
    },
    categoryName: {
      color: theme.variant === 'horizon' ? theme.colors.listText : theme.colors.textPrimary,
      fontWeight: '700',
    },
    filterChip: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      minHeight: 26,
      marginBottom: spacing.sm,
      paddingLeft: spacing.xs,
      paddingRight: 4,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    filterChipText: {
      fontSize: 11,
      fontWeight: '700',
      color: theme.colors.accent,
      letterSpacing: 0.2,
    },
    filterChipTextHorizon: {
      color: theme.colors.chipActiveText,
    },
    filterClose: {
      width: 18,
      height: 18,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.inputFill,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    /** Round counter right after the title: same 24px box as the overdue chip. */
    countPill: {
      height: 24,
      minWidth: 24,
      paddingHorizontal: 7,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.accentSoft,
    },
    countText: {
      fontSize: 11.5,
      fontWeight: '700',
      color: theme.colors.accent,
    },
    countTextHorizon: {
      color: theme.colors.chipActiveText,
    },
    /** Carried-over debts: one quiet plate folded above the period feed. */
    priorBlock: {
      gap: spacing.xs,
      paddingHorizontal: spacing.xs,
      paddingVertical: spacing.xxs,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.surfaceAlt,
    },
    /** Horizon: the fold sinks into the navy panel instead of stacking a plate. */
    priorBlockHorizon: {
      borderColor: theme.colors.panelDivider,
      backgroundColor: 'transparent',
    },
    /** The whole fold label is the toggle: chevron sits right of the count. */
    priorToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minHeight: 28,
      paddingHorizontal: spacing.xxs,
    },
    priorLabel: {
      fontSize: 11.5,
      fontWeight: '700',
      letterSpacing: 0.1,
      color: theme.colors.overdueText,
    },
    priorList: {
      gap: spacing.xs,
    },
    allButton: {
      minHeight: MIN_TOUCH,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      justifyContent: 'center',
      paddingHorizontal: spacing.xs,
    },
    allButtonText: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.accent,
    },
    /** On the navy panel the accent ink needs the lighter tone to read. */
    allButtonTextHorizon: {
      color: theme.colors.chipActiveText,
    },
    list: {
      gap: spacing.xs,
      /* Clears the floating "+" so the last checkbox stays tappable. */
      paddingBottom: 96,
    },
    /** Horizon rows share one surface: the hairline does the separating. */
    listHorizon: {
      gap: 0,
      marginTop: spacing.xxs,
    },
    /** Empty state sits straight on the feed background: no card, no noise. */
    empty: {
      position: 'relative',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.lg,
      paddingHorizontal: spacing.md,
    },
    /** Monochrome dot field centered behind the copy and the buttons. */
    dotMatrix: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyBody: {
      alignItems: 'center',
      gap: 6,
      maxWidth: 320,
    },
    emptyTitle: {
      ...typography.label,
      fontSize: 14,
      textAlign: 'center',
      color: theme.variant === 'horizon' ? theme.colors.listText : theme.colors.textSecondary,
    },
    emptyHint: {
      ...typography.caption,
      fontSize: 11.5,
      textAlign: 'center',
      color:
        theme.variant === 'horizon' ? theme.colors.listTextMuted : theme.colors.textMuted,
    },
    emptyActions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: spacing.xs,
      marginTop: spacing.xs,
    },
    /** Full tactile buttons: card fill, hairline border, soft light shadow. */
    emptyAction: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: MIN_TOUCH,
      paddingHorizontal: 14,
      borderRadius: theme.controlRadius,
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
      ...(theme.isDark ? {} : theme.shadows.pill),
    },
    emptyActionQuiet: {
      borderColor: theme.colors.paidBorder,
    },
    /** On the evening panel the buttons sink into the navy instead of stacking white. */
    emptyActionHorizon: {
      borderColor: theme.colors.panelDivider,
      backgroundColor: theme.colors.surfaceAlt,
    },
    emptyActionPressed: {
      opacity: 0.72,
      transform: [{ scale: 0.985 }],
    },
    emptyActionText: {
      fontSize: 12.5,
      fontWeight: '700',
      color: theme.colors.accent,
    },
    emptyActionTextHorizon: {
      color: theme.colors.chipActiveText,
    },
    emptyActionTextQuiet: {
      color: theme.colors.paid,
    },
    pressed: {
      opacity: 0.65,
    },
  });
