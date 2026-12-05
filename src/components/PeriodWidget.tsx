import { CalendarDays, Pencil } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { NextIncome } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { OccurrenceSummary } from '@/utils/dateEngine';
import { formatDayMonth, formatDaysShort, formatMoney } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';
import { describePeriodSummary } from '@/utils/periodSummary';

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
  /** Opens `IncomeFormSheet` from the empty receipt column. */
  onAddIncome: () => void;
  /** A day filter is active, so the calendar button reads as pressed. */
  isDayFiltered: boolean;
}

/** Unpriced names shown in the first column before the rest collapse to "+N". */
const TAG_LIMIT = 2;

/**
 * The single tactile plate above the feed: a typographic header with the
 * calendar button, a hairline rule, and three equal financial columns split by
 * vertical hairlines. Money out reads white, the paid share emerald and the
 * nearest receipt in its own column — charges and receipts never mix.
 */
export function PeriodWidget({
  startDate,
  endDate,
  days,
  summary,
  nextIncome,
  onEditPeriod,
  onOpenCalendar,
  onAddIncome,
  isDayFiltered,
}: PeriodWidgetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const labels = describePeriodSummary(summary);

  // Unpriced names keep their "+" only while priced money remains next to them.
  const plus = summary.remainingTotal > 0;
  const tagTitles = summary.unpricedTitles;
  const hasTags = tagTitles.length > 0;
  const restTags = tagTitles.length - TAG_LIMIT;
  const tagLine = hasTags
    ? `${plus ? '+ ' : ''}${tagTitles.slice(0, TAG_LIMIT).join(', ')}${
        restTags > 0 ? ` +${restTags}` : ''
      }`
    : 'к оплате';

  const incomeValue = nextIncome
    ? nextIncome.amount !== null
      ? `+${formatMoney(nextIncome.amount)}`
      : 'Зачисление'
    : 'Не задано';

  const periodSpoken = `Период ${formatDayMonth(startDate)} — ${formatDayMonth(
    endDate,
  )}, ${formatDaysShort(days)}`;

  const incomeSpoken = nextIncome
    ? `Ближайшее поступление ${formatDayMonth(nextIncome.dueDate)}${
        nextIncome.amount !== null ? `, плюс ${formatMoney(nextIncome.amount)}` : ''
      }`
    : 'Поступлений впереди нет';

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Pressable
          onPress={() => {
            hapticSelection();
            onEditPeriod();
          }}
          accessibilityRole="button"
          accessibilityLabel={`${periodSpoken}. Изменить период`}
          accessibilityHint="Открыть выбор границ периода"
          style={({ pressed }) => [styles.periodZone, pressed && styles.periodZonePressed]}
        >
          <View style={styles.periodText}>
            <View style={styles.periodTitleRow}>
              <Text style={styles.periodTitle} numberOfLines={1}>
                {formatDayMonth(startDate)} — {formatDayMonth(endDate)}
              </Text>
              <Pencil size={11} color={theme.colors.textMuted} strokeWidth={2.4} />
            </View>
            <Text style={styles.periodMeta} numberOfLines={1}>
              АКТИВНЫЙ ПЕРИОД · {formatDaysShort(days).toUpperCase()}
            </Text>
          </View>
        </Pressable>

        <Pressable
          onPress={() => {
            hapticSelection();
            onOpenCalendar();
          }}
          accessibilityRole="button"
          accessibilityLabel={
            isDayFiltered ? 'Календарь, есть фильтр по дню' : 'Календарь периода'
          }
          accessibilityHint="Открыть сетку месяца и выбрать день"
          style={({ pressed }) => [
            styles.calendarButton,
            isDayFiltered && styles.calendarButtonActive,
            pressed && styles.calendarButtonPressed,
          ]}
        >
          <CalendarDays
            size={18}
            color={isDayFiltered ? theme.colors.accent : theme.colors.textSecondary}
            strokeWidth={2.2}
          />
          {isDayFiltered ? <View style={styles.filterDot} /> : null}
        </Pressable>
      </View>

      <View style={styles.separator} />

      <View style={styles.grid}>
        <View
          style={styles.column}
          accessible
          accessibilityLabel={`Осталось ${labels.remainingLabel}, ${tagLine}`}
        >
          <Text style={styles.colLabel} numberOfLines={1}>
            Осталось
          </Text>
          <Text
            style={styles.colValue}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
          >
            {labels.remainingLabel}
          </Text>
          <Text
            style={[styles.colNote, hasTags ? styles.colNoteTag : styles.colNoteMuted]}
            numberOfLines={1}
          >
            {tagLine}
          </Text>
        </View>

        <View style={styles.columnDivider} />

        <View
          style={styles.column}
          accessible
          accessibilityLabel={`Всего ${labels.totalLabel}, оплачено ${labels.paidTotalLabel}`}
        >
          <Text style={styles.colLabel} numberOfLines={1}>
            Всего
          </Text>
          <Text
            style={[styles.colValue, styles.colValueTotal]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
          >
            {labels.totalLabel}
          </Text>
          <Text style={[styles.colNote, styles.colNotePaid]} numberOfLines={1}>
            оплачено {labels.paidTotalLabel}
          </Text>
        </View>

        <View style={styles.columnDivider} />

        <View
          style={styles.column}
          accessible={nextIncome !== null}
          accessibilityLabel={nextIncome !== null ? incomeSpoken : undefined}
        >
          <Text style={styles.colLabel} numberOfLines={1}>
            Поступление
          </Text>
          <Text
            style={[
              styles.colValue,
              nextIncome ? styles.colValueIncome : styles.colValueEmpty,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
          >
            {incomeValue}
          </Text>
          {nextIncome ? (
            <Text style={[styles.colNote, styles.colNoteDate]} numberOfLines={1}>
              {formatDayMonth(nextIncome.dueDate)}
            </Text>
          ) : (
            <Pressable
              onPress={onAddIncome}
              accessibilityRole="button"
              accessibilityLabel="Добавить поступление"
              hitSlop={8}
              style={({ pressed }) => [styles.addIncome, pressed && styles.pressed]}
            >
              <Text style={styles.addIncomeText} numberOfLines={1}>
                + Добавить
              </Text>
            </Pressable>
          )}
        </View>
      </View>

      {labels.overdueLabel ? (
        <Text style={styles.overdue} numberOfLines={1}>
          {labels.overdueLabel}
        </Text>
      ) : null}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      padding: 18,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
    },
    head: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.sm,
    },
    /** The whole left block edits the window; it carries no plate of its own. */
    periodZone: {
      flexShrink: 1,
      minWidth: 0,
      minHeight: MIN_TOUCH,
      justifyContent: 'center',
      borderRadius: radius.md,
    },
    periodZonePressed: {
      opacity: 0.66,
    },
    periodText: {
      flexShrink: 1,
      minWidth: 0,
      gap: 3,
    },
    periodTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    periodTitle: {
      flexShrink: 1,
      fontSize: 18,
      fontWeight: '700',
      letterSpacing: -0.3,
      color: theme.isDark ? '#FFFFFF' : theme.colors.textPrimary,
    },
    periodMeta: {
      fontSize: 11,
      fontWeight: '600',
      letterSpacing: 0.8,
      color: theme.isDark ? '#8E929B' : theme.colors.textSecondary,
    },
    /** 40×40: a quiet geometric plate, never a pill or a wide plate. */
    calendarButton: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.isDark ? '#2A2D34' : theme.colors.glassBorderStrong,
      backgroundColor: theme.isDark ? '#1B1D21' : theme.colors.backgroundElevated,
    },
    calendarButtonActive: {
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    calendarButtonPressed: {
      backgroundColor: theme.colors.glassStrong,
    },
    filterDot: {
      position: 'absolute',
      top: 7,
      right: 7,
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: theme.colors.accent,
    },
    /** One hairline instead of the old dashed rule and nested plates. */
    separator: {
      height: 1,
      marginTop: 16,
      marginBottom: 14,
      backgroundColor: theme.isDark ? '#22252B' : theme.colors.glassBorder,
    },
    grid: {
      flexDirection: 'row',
      alignItems: 'stretch',
    },
    column: {
      flex: 1,
      minWidth: 0,
      gap: 6,
    },
    columnDivider: {
      width: 1,
      marginHorizontal: 10,
      backgroundColor: theme.colors.glassBorder,
    },
    colLabel: {
      fontSize: 12,
      fontWeight: '500',
      color: theme.isDark ? '#8E929B' : theme.colors.textSecondary,
    },
    colValue: {
      fontSize: 20,
      fontWeight: '700',
      letterSpacing: -0.6,
      color: theme.isDark ? '#FFFFFF' : theme.colors.textPrimary,
    },
    colValueTotal: {
      color: theme.isDark ? '#E5E7EB' : theme.colors.textPrimary,
    },
    colValueIncome: {
      color: theme.colors.emerald,
    },
    colValueEmpty: {
      color: theme.colors.textMuted,
    },
    colNote: {
      fontSize: 11,
      fontWeight: '500',
      color: theme.colors.textMuted,
    },
    colNoteTag: {
      color: theme.colors.skyBright,
    },
    colNoteMuted: {
      color: theme.isDark ? '#6B7280' : theme.colors.textMuted,
    },
    colNotePaid: {
      color: theme.colors.emerald,
    },
    colNoteDate: {
      color: theme.isDark ? '#9CA3AF' : theme.colors.textSecondary,
    },
    addIncome: {
      minHeight: 16,
      justifyContent: 'center',
    },
    addIncomeText: {
      fontSize: 11,
      fontWeight: '700',
      color: theme.colors.emerald,
    },
    pressed: {
      opacity: 0.65,
    },
    overdue: {
      ...typography.caption,
      marginTop: 10,
      fontSize: 10.5,
      fontWeight: '600',
      color: theme.colors.danger,
    },
  });
