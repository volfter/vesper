import dayjs, { type Dayjs } from 'dayjs';
import { ChevronDown, ChevronLeft, ChevronRight, Plus, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Theme } from '@/theme';
import { MIN_TOUCH, glassBackdropFilter, radius, sheetShell, spacing, typography, useResponsive } from '@/theme';
import { withAlpha } from '@/theme/colors';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment } from '@/types';
import { buildDateMarks, monthRange } from '@/utils/calendar';
import {
  overdueDays,
  schedulePayments,
  toISODate,
  type DateRange,
  type ScheduledPayment,
} from '@/utils/dateEngine';
import { sortFeedRows } from '@/utils/feed';
import {
  MONTHS_PICKER,
  formatDayMonthLong,
  formatDaysShort,
  formatMonthTitle,
  formatMoney,
  pluralRu,
} from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

import { AnimatedSheet } from './AnimatedSheet';
import { GlassBackdrop } from './GlassSurface';
import { SheetHint } from './HintCard';
import { PeriodCalendar } from './PeriodCalendar';

interface CalendarSheetProps {
  today: string;
  /** Active period of the home screen; the day filter never leaves it. */
  range: DateRange;
  /** Every record: the schedule is regenerated for the opened month. */
  payments: readonly Payment[];
  /** Applies stored paid flags and confirmed sums to a scheduled row. */
  withOverrides: (row: ScheduledPayment) => ScheduledPayment;
  /** Day already filtered in the feed; seeds the day the sheet opens on. */
  selectedDate: string | null;
  /** Row tap: the sheet closes and the record opens for editing. */
  onEditRecord: (payment: Payment) => void;
  /** Empty day: the create form opens on the inspected day. */
  onAddForDate: (iso: string) => void;
  /** «Показать в списке»: closes the sheet and filters the feed to the day. */
  onFilterDate: (iso: string) => void;
  onClose: () => void;
}

interface DayRowProps {
  row: ScheduledPayment;
  today: string;
  onOpen: (payment: Payment) => void;
}

/** One occurrence of the opened day as a compact tactile row. */
function DayRow({ row, today, onOpen }: DayRowProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  const isVesper = theme.id === 'vesper';

  const { payment, occurrence } = row;
  const isIncome = payment.kind === 'income';
  const isPaid = occurrence.isPaid;
  const isOverdue = !isIncome && !isPaid && occurrence.dueDate < today;
  const amount = occurrence.actualAmount ?? payment.amount;
  const category = payment.category?.trim();
  const meta = isIncome ? 'Поступление' : category ? category : 'Без категории';
  const statusLabel = isIncome
    ? isPaid
      ? 'Получено'
      : null
    : isPaid
      ? 'Оплачено'
      : isOverdue
        ? `Просрочено ${formatDaysShort(overdueDays(occurrence.dueDate, today))}`
        : null;
  // Mono palettes carry greys in these tokens, so no hue can leak in.
  const indicator = isOverdue
    ? isMono
      ? theme.colors.monoRingArc
      : theme.colors.overdueAccent
    : isPaid || isIncome
      ? isMono
        ? theme.colors.monoRowDone
        : theme.colors.emerald
      : isMono
        ? theme.colors.textPrimary
        : theme.colors.skyBright;
  /**
   * Brand rail of the opened day: the same bright core the feed rows carry,
   * with gold for money in, indigo for a charge ahead and ruby for debt.
   * Settled occurrences keep their flat marker, exactly as on the main screen.
   */
  const brandCore =
    isVesper && !isPaid
      ? isIncome
        ? theme.colors.incomeAccentBright
        : isOverdue
          ? theme.colors.overdueAccentBright
          : theme.colors.rowAccentBright
      : null;
  const brandGlow = !brandCore
    ? null
    : isIncome
      ? styles.indicatorGlowIncome
      : isOverdue
        ? styles.indicatorGlowOverdue
        : styles.indicatorGlowUpcoming;
  /** Settled money in lands on the moon teal, the same cue the feed uses. */
  const barColor = brandCore ?? (isVesper && isIncome && isPaid ? theme.colors.paid : indicator);
  const amountInk = isIncome || isPaid
    ? theme.colors.paid
    : isOverdue
      ? theme.colors.overdueText
      : theme.colors.textPrimary;
  const statusInk = isOverdue ? theme.colors.overdueText : theme.colors.paid;

  const open = () => {
    hapticSelection();
    onOpen(payment);
  };

  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={[
        payment.title,
        meta,
        amount === null ? 'без суммы' : formatMoney(amount, payment.currency),
        statusLabel,
      ]
        .filter((part): part is string => Boolean(part))
        .join(', ')}
      accessibilityHint={isIncome ? 'Открыть форму поступления' : 'Открыть форму платежа'}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <View style={[styles.indicator, { backgroundColor: barColor }, brandGlow]} />
      <View style={styles.rowText}>
        <Text
          style={[styles.rowTitle, isPaid ? styles.rowTitleDone : null]}
          numberOfLines={1}
          ellipsizeMode="tail"
        >
          {payment.title}
        </Text>
        <Text style={styles.rowMeta} numberOfLines={1}>
          {meta}
        </Text>
      </View>
      <View style={styles.rowTrailing}>
        <Text style={[styles.rowAmount, { color: amountInk }]} numberOfLines={1}>
          {amount === null ? '—' : `${isIncome ? '+' : ''}${formatMoney(amount, payment.currency)}`}
        </Text>
        {statusLabel !== null ? (
          <Text style={[styles.rowStatus, { color: statusInk }]} numberOfLines={1}>
            {statusLabel}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/**
 * The month behind the calendar button of the period row: charge load, receipt
 * markers and a live day organiser. Tapping a day moves the opened day only —
 * the sheet stays open, so several days can be inspected in a row — and only
 * «Показать в списке» narrows the feed.
 */
export function CalendarSheet({
  today,
  range,
  payments,
  withOverrides,
  selectedDate,
  onEditRecord,
  onAddForDate,
  onFilterDate,
  onClose,
}: CalendarSheetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const insets = useSafeAreaInsets();

  /** Help of the «?» plate in the header: the same dense card of the mode. */
  const [isHelpOpen, setHelpOpen] = useState(false);

  const [day, setDay] = useState(() => selectedDate ?? today);
  const [visibleMonth, setVisibleMonth] = useState<Dayjs>(() =>
    dayjs(selectedDate ?? today).startOf('month'),
  );
  const monthIso = useMemo(() => toISODate(visibleMonth), [visibleMonth]);
  const todayMonth = useMemo(() => dayjs(today).startOf('month'), [today]);

  /**
   * The month owns its own schedule: occurrences are regenerated for the whole
   * visible month from every record, so days outside the home period — past or
   * future ones — stay inspectable.
   */
  const monthRows = useMemo(
    () => schedulePayments(payments, monthRange(visibleMonth)).map(withOverrides),
    [payments, visibleMonth, withOverrides],
  );
  const marks = useMemo(() => buildDateMarks(monthRows, today), [monthRows, today]);

  const dayRows = useMemo(
    () => sortFeedRows(monthRows.filter((row) => row.occurrence.dueDate === day)),
    [monthRows, day],
  );

  /** Compact month/year wheel: the grid area swaps for it on a title tap. */
  const [isPicking, setPicking] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => dayjs(selectedDate ?? today).year());

  /** Moves the opened day into `month`, keeping its number when it fits. */
  const moveDayToMonth = (month: Dayjs) => {
    setDay(toISODate(month.date(Math.min(dayjs(day).date(), month.daysInMonth()))));
  };

  /** Keeps the opened day inside the month: 9 Dec → 9 Jan. */
  const changeMonth = (delta: number) => {
    hapticSelection();
    const next = visibleMonth.add(delta, 'month');
    setVisibleMonth(next);
    moveDayToMonth(next);
  };

  const openPicker = () => {
    hapticSelection();
    setPickerYear(visibleMonth.year());
    setPicking(true);
  };

  const shiftPickerYear = (delta: number) => {
    hapticSelection();
    setPickerYear((current) => current + delta);
  };

  /** Month tap of the wheel: straight back to the day grid of that month. */
  const pickMonth = (index: number) => {
    hapticSelection();
    const next = visibleMonth.year(pickerYear).month(index).startOf('month');
    setVisibleMonth(next);
    moveDayToMonth(next);
    setPicking(false);
  };

  /** Back to the current month with today's list opened. */
  const goToday = () => {
    hapticSelection();
    setVisibleMonth(todayMonth);
    setDay(today);
    setPicking(false);
  };

  /** The «Сегодня» pill has nothing to do once today already owns the sheet. */
  const isOnToday =
    !isPicking &&
    day === today &&
    visibleMonth.format('YYYY-MM') === todayMonth.format('YYYY-MM');

  const selectDay = (iso: string) => setDay(iso);

  /** The feed can only narrow to a day it actually shows. */
  const canFilterDay = day >= range.start && day <= range.end;

  const countLabel =
    dayRows.length === 0
      ? 'Нет записей'
      : `${dayRows.length} ${pluralRu(dayRows.length, ['запись', 'записи', 'записей'])}`;

  return (
    <Modal
      visible
      transparent
      animationType={responsive.isWide ? 'fade' : 'slide'}
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть календарь"
        />

        <AnimatedSheet
          layout={responsive}
          style={[
            sheetShell(theme, responsive),
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, spacing.sm) },
          ]}
        >
          <GlassBackdrop
            tone="sheet"
            radius={theme.sheetRadius}
            corners={responsive.isWide ? 'all' : 'top'}
          />
          <View style={styles.header}>
            <Text style={styles.title}>Календарь</Text>
            <View style={styles.headerActions}>
              <Pressable
                onPress={goToday}
                disabled={isOnToday}
                hitSlop={{ top: 4, bottom: 4 }}
                accessibilityRole="button"
                accessibilityLabel="Сегодня"
                accessibilityHint="Открыть текущий месяц и сегодняшний день"
                accessibilityState={{ disabled: isOnToday }}
                style={({ pressed }) => [
                  styles.todayButton,
                  isOnToday && styles.todayButtonIdle,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.todayButtonText}>Сегодня</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticSelection();
                  setHelpOpen(true);
                }}
                accessibilityRole="button"
                accessibilityLabel="Справка по календарю"
                accessibilityHint="Коротко о том, как читать календарь"
                style={({ pressed }) => [styles.helpButton, pressed && styles.pressed]}
              >
                <Text style={styles.helpButtonText}>?</Text>
              </Pressable>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Закрыть"
                style={({ pressed }) => [styles.close, pressed && styles.pressed]}
              >
                <X size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />
              </Pressable>
            </View>
          </View>

          {/* Calendar first, day list under it: on a short landscape screen the
              whole column scrolls instead of squeezing the grid. */}
          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
          >
          <View style={styles.monthRow}>
            {isPicking ? (
              <>
                <Pressable
                  onPress={() => shiftPickerYear(-1)}
                  accessibilityRole="button"
                  accessibilityLabel="Предыдущий год"
                  style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
                >
                  <ChevronLeft size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />
                </Pressable>
                <Text style={styles.yearTitle}>{pickerYear}</Text>
                <Pressable
                  onPress={() => shiftPickerYear(1)}
                  accessibilityRole="button"
                  accessibilityLabel="Следующий год"
                  style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
                >
                  <ChevronRight size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />
                </Pressable>
              </>
            ) : (
              <>
                <Pressable
                  onPress={() => changeMonth(-1)}
                  accessibilityRole="button"
                  accessibilityLabel="Предыдущий месяц"
                  style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
                >
                  <ChevronLeft size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />
                </Pressable>
                <Pressable
                  onPress={openPicker}
                  accessibilityRole="button"
                  accessibilityLabel={`${formatMonthTitle(monthIso)}, выбрать месяц и год`}
                  accessibilityHint="Открыть выбор месяца и года"
                  style={({ pressed }) => [styles.monthPress, pressed && styles.pressed]}
                >
                  <Text style={styles.monthTitle}>{formatMonthTitle(monthIso)}</Text>
                  <ChevronDown
                    size={16}
                    color={theme.colors.textSecondary}
                    strokeWidth={2.4}
                  />
                </Pressable>
                <Pressable
                  onPress={() => changeMonth(1)}
                  accessibilityRole="button"
                  accessibilityLabel="Следующий месяц"
                  style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
                >
                  <ChevronRight size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />
                </Pressable>
              </>
            )}
          </View>

          {isPicking ? (
            <View style={styles.picker}>
              {[0, 1, 2, 3].map((row) => (
                <View key={`month-row-${row}`} style={styles.pickerRow}>
                  {MONTHS_PICKER.slice(row * 3, row * 3 + 3).map((label, column) => {
                    const index = row * 3 + column;
                    const isSelected =
                      pickerYear === visibleMonth.year() && index === visibleMonth.month();
                    const isCurrent =
                      pickerYear === todayMonth.year() && index === todayMonth.month();
                    return (
                      <Pressable
                        key={label}
                        onPress={() => pickMonth(index)}
                        accessibilityRole="button"
                        accessibilityLabel={`${label}, ${pickerYear}`}
                        accessibilityState={{ selected: isSelected }}
                        style={({ pressed }) => [
                          styles.pickerCell,
                          isCurrent && styles.pickerCellCurrent,
                          isSelected && styles.pickerCellSelected,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.pickerCellText,
                            isCurrent && styles.pickerCellTextCurrent,
                            isSelected && styles.pickerCellTextSelected,
                          ]}
                        >
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
          ) : (
            <>
              <PeriodCalendar
                anchor={monthIso}
                today={today}
                marks={marks}
                selectedDate={day}
                onSelectDate={selectDay}
              />

              <View style={styles.legend}>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, styles.legendOverdue]} />
                  <Text style={styles.legendText}>Просрочено</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, styles.legendCharge]} />
                  <Text style={styles.legendText}>К оплате</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, styles.legendIncome]} />
                  <Text style={styles.legendText}>Поступление</Text>
                </View>
              </View>
            </>
          )}

          <View style={styles.divider} />

          <View style={styles.selectedDaySection}>
            <View style={styles.dayHeader}>
              <Text style={styles.dayTitle} numberOfLines={1}>
                {formatDayMonthLong(day)} · <Text style={styles.dayCount}>{countLabel}</Text>
              </Text>
              {dayRows.length > 0 && canFilterDay ? (
                <Pressable
                  onPress={() => {
                    hapticSelection();
                    onFilterDate(day);
                  }}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={`Показать ${formatDayMonthLong(day)} в списке`}
                  style={({ pressed }) => [styles.filterLink, pressed && styles.pressed]}
                >
                  <Text style={styles.filterLinkText}>Показать в списке</Text>
                  <ChevronRight size={13} color={theme.colors.accent} strokeWidth={2.4} />
                </Pressable>
              ) : null}
            </View>

            {dayRows.length === 0 ? (
              <View style={styles.dayEmpty}>
                <Text style={styles.dayEmptyText}>
                  На этот день платежей и поступлений нет
                </Text>
                <Pressable
                  onPress={() => {
                    hapticSelection();
                    onAddForDate(day);
                  }}
                  hitSlop={{ top: 3, bottom: 3 }}
                  accessibilityRole="button"
                  accessibilityLabel={`Добавить запись на ${formatDayMonthLong(day)}`}
                  style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
                >
                  <Plus size={14} color={theme.colors.accent} strokeWidth={2.8} />
                  <Text style={styles.addButtonText}>Добавить на этот день</Text>
                </Pressable>
              </View>
            ) : (
              <ScrollView
                style={styles.dayScroll}
                contentContainerStyle={styles.dayList}
                showsVerticalScrollIndicator={false}
                nestedScrollEnabled
              >
                {dayRows.map((row) => (
                  <DayRow
                    key={row.occurrence.id}
                    row={row}
                    today={today}
                    onOpen={onEditRecord}
                  />
                ))}
              </ScrollView>
            )}
          </View>
          </ScrollView>
        </AnimatedSheet>

        {isHelpOpen ? (
          <SheetHint
            title="Как читать календарь"
            text="Сетка показывает месяц твоего периода. Цветные точки под датой — это записи: просрочка, будущие платежи и поступления. Нажатие на день открывает его список под сеткой — листай дни, не закрывая календарь. Если день пуст, там же лежит «Добавить на этот день». Заголовок месяца нажимается: из него выбирается любой другой месяц. «Показать в списке» закрывает календарь и фильтрует главный экран под выбранный день."
            onClose={() => setHelpOpen(false)}
          />
        ) : null}
      </View>
    </Modal>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: theme.colors.overlay,
    },
    sheet: {
      gap: spacing.sm,
      paddingTop: spacing.md,
      paddingHorizontal: spacing.lg,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.sheetGlassBorder,
      backgroundColor:
        theme.variant === 'mono'
          ? theme.colors.monoSheet
          : theme.variant === 'glass'
            ? 'transparent'
            : theme.colors.sheetGlass,
      /* Brand pane: the moon-white sheen of the main cards over the dusk glass. */
      ...(theme.sheetHighlight ? { borderTopColor: theme.sheetHighlight } : {}),
      overflow: 'hidden',
      ...glassBackdropFilter(theme, theme.sheetBackdropBlur),
      ...theme.shadows.card,
    },
    /** Short landscape screens scroll the grid and the day list together. */
    body: {
      flexShrink: 1,
    },
    bodyContent: {
      gap: spacing.sm,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    title: {
      flex: 1,
      fontSize: 18,
      fontWeight: '600',
      letterSpacing: -0.2,
      color: theme.colors.textPrimary,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    /** Compact «Сегодня» pill left of the close button. */
    todayButton: {
      height: 36,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surfaceAlt,
    },
    /** Already on today: the pill stays as a quiet anchor, not a second action. */
    todayButtonIdle: {
      opacity: 0.45,
    },
    todayButtonText: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    close: {
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    /** Round «?» next to the close plate: same plate, a literal «?» glyph. */
    helpButton: {
      width: 32,
      height: 32,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    helpButtonText: {
      fontSize: 13.5,
      fontWeight: '800',
      lineHeight: 16,
      color: theme.colors.textSecondary,
    },
    /** Month navigation centred as one group, far from the close button. */
    monthRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.md,
    },
    navButton: {
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    /**
     * Fixed seat of the month title: the arrows keep the same x on every
     * month name, whether it is «май 2027» or «сентябрь 2027». The seat gives
     * way only on a 320 px screen, where 170 + two 44 px arrows + gaps would
     * push both arrow buttons past the edges of the sheet.
     */
    monthPress: {
      width: 170,
      flexShrink: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xxs,
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.xs,
      borderRadius: radius.pill,
    },
    monthTitle: {
      ...typography.headline,
      fontSize: 16,
      color: theme.colors.textPrimary,
    },
    /** Year of the compact picker; the same 170px seat as the month title. */
    yearTitle: {
      ...typography.headline,
      fontSize: 16,
      width: 170,
      flexShrink: 1,
      minWidth: 0,
      textAlign: 'center',
      color: theme.colors.textPrimary,
    },
    /** 3×4 month wheel that takes the grid area over. */
    picker: {
      gap: spacing.xs,
      paddingTop: spacing.xxs,
    },
    pickerRow: {
      flexDirection: 'row',
      gap: spacing.xs,
    },
    pickerCell: {
      flex: 1,
      minHeight: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surfaceAlt,
    },
    /** Current month of the device: a quiet accent ring, not a fill. */
    pickerCellCurrent: {
      borderColor: theme.colors.accent,
    },
    /** Month open in the sheet: the strong seat of the wheel. */
    pickerCellSelected: {
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
      /* Amber halo of the month open in the sheet. */
      ...(theme.controlGlow ? { boxShadow: `0 4px 16px ${theme.controlGlow}` } : {}),
    },
    pickerCellText: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    pickerCellTextCurrent: {
      color: theme.colors.accent,
    },
    pickerCellTextSelected: {
      color: theme.colors.accent,
      fontWeight: '700',
    },
    legend: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      columnGap: 14,
      rowGap: 6,
      paddingTop: spacing.xxs,
    },
    legendItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    /** Same dots as under the day numbers: one row, one horizontal axis. */
    legendDot: {
      width: 5,
      height: 5,
      borderRadius: 999,
    },
    legendOverdue: {
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.overdueAccent : theme.colors.danger,
    },
    /** Charge ahead keeps the open-row ink, never the debt red. */
    legendCharge: {
      backgroundColor: theme.variant === 'mono' ? theme.colors.rowAccent : theme.colors.accent,
    },
    /** Money in: mono draws the hollow receipt ring, colour themes the paid dot. */
    legendIncome:
      theme.variant === 'mono'
        ? {
            borderWidth: 1.5,
            borderColor: theme.colors.textPrimary,
            backgroundColor: 'transparent',
          }
        : { backgroundColor: theme.colors.paid },
    legendText: {
      ...typography.caption,
      fontSize: 11,
      color: theme.colors.textSecondary,
    },
    /** Hairline that separates the month from the opened day. */
    divider: {
      height: 1,
      backgroundColor: theme.colors.border,
    },
    /**
     * Fixed footprint of the opened day: a record list, an empty day or a
     * short single-row day all take the same 156px, so the sheet edge never
     * moves when the day changes.
     */
    selectedDaySection: {
      height: 156,
      gap: spacing.xs,
    },
    dayHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: 28,
    },
    dayTitle: {
      flex: 1,
      fontSize: 14,
      fontWeight: '700',
      letterSpacing: -0.1,
      color: theme.colors.textPrimary,
    },
    dayCount: {
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    filterLink: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      minHeight: 28,
      paddingLeft: spacing.xs,
    },
    filterLinkText: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.accent,
    },
    /** The list owns whatever is left of the fixed section and scrolls. */
    dayScroll: {
      flex: 1,
    },
    dayList: {
      gap: 6,
      paddingBottom: 2,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      /** Air between the status bar and the text block, same as inside PaymentRow. */
      gap: spacing.sm,
      minHeight: 48,
      paddingLeft: spacing.sm,
      paddingRight: 14,
      paddingVertical: 6,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surfaceAlt,
    },
    rowPressed: {
      opacity: 0.7,
    },
    indicator: {
      width: 3,
      height: 22,
      borderRadius: 2,
    },
    /**
     * Brand rail of the day list: a 3 px line still reads on the night plate
     * because the marker lights itself — one shadow on native, two halos on
     * web, exactly as the feed rows paint their own.
     */
    indicatorGlowUpcoming: {
      ...(Platform.OS === 'web'
        ? {
            boxShadow:
              `0 0 5px ${withAlpha(theme.colors.rowAccentBright, 0.9)}, ` +
              `0 0 14px ${withAlpha(theme.colors.rowAccentDeep, 0.75)}`,
          }
        : {
            shadowColor: theme.colors.rowAccentDeep,
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 0.95,
            shadowRadius: 8,
          }),
    },
    indicatorGlowOverdue: {
      ...(Platform.OS === 'web'
        ? {
            boxShadow:
              `0 0 5px ${withAlpha(theme.colors.overdueAccentBright, 0.9)}, ` +
              `0 0 14px ${withAlpha(theme.colors.overdueAccent, 0.75)}`,
          }
        : {
            shadowColor: theme.colors.overdueAccent,
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 0.95,
            shadowRadius: 8,
          }),
    },
    indicatorGlowIncome: {
      ...(Platform.OS === 'web'
        ? {
            boxShadow:
              `0 0 5px ${withAlpha(theme.colors.incomeAccentBright, 0.9)}, ` +
              `0 0 14px ${withAlpha(theme.colors.incomeAccentDeep, 0.75)}`,
          }
        : {
            shadowColor: theme.colors.incomeAccentDeep,
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 0.95,
            shadowRadius: 8,
          }),
    },
    rowText: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    rowTitle: {
      fontSize: 13,
      fontWeight: '700',
      letterSpacing: -0.1,
      color: theme.colors.textPrimary,
    },
    rowTitleDone: {
      color: theme.colors.textSecondary,
    },
    rowMeta: {
      fontSize: 11,
      fontWeight: '500',
      color: theme.colors.textMuted,
    },
    rowTrailing: {
      alignItems: 'flex-end',
      gap: 1,
    },
    rowAmount: {
      fontSize: 14,
      fontWeight: '700',
      letterSpacing: -0.2,
    },
    rowStatus: {
      fontSize: 10.5,
      fontWeight: '600',
      letterSpacing: 0.1,
    },
    /** Empty day: hint and button sit centred in the same 156px section. */
    dayEmpty: {
      flex: 1,
      justifyContent: 'center',
      gap: spacing.sm,
    },
    dayEmptyText: {
      ...typography.caption,
      fontSize: 12,
      color: theme.colors.textMuted,
    },
    addButton: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      height: 38,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    addButtonText: {
      fontSize: 12.5,
      fontWeight: '700',
      color: theme.colors.accent,
    },
    pressed: {
      opacity: 0.7,
    },
  });
