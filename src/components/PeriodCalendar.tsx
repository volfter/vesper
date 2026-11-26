import dayjs, { type Dayjs } from 'dayjs';
import { LinearGradient } from 'expo-linear-gradient';
import { CalendarDays, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';

import type { DateMark } from '@/hooks/usePeriodPayments';
import { colors, glass, gradients, radius, shadows, spacing, typography } from '@/theme';
import { buildMonthWeeks, type CalendarDay } from '@/utils/calendar';
import { daysBetween, shiftISODate, type DateRange } from '@/utils/dateEngine';
import { formatDayMonth, formatDays, formatMonthTitle, WEEKDAYS_SHORT } from '@/utils/format';

import { GlassCard } from './GlassCard';

export type CalendarMode = 'view' | 'edit';
export type CalendarBoundary = 'start' | 'end';

interface PeriodCalendarProps {
  today: string;
  range: DateRange;
  marks: ReadonlyMap<string, DateMark>;
  mode: CalendarMode;
  /** Day picked in view mode; drawn with an accent ring. */
  selectedDate: string | null;
  /** True once the user moved the start away from today. */
  isStartShifted: boolean;
  onSelectDate: (iso: string) => void;
  onSelectBoundary: (boundary: CalendarBoundary, iso: string) => void;
  onResetToToday: () => void;
  onOpenManualDates: () => void;
  onDone: () => void;
}

const CELL_WIDTH = `${100 / 7}%` as `${number}%`;
const CAPSULE_SIZE = 34;
const FALLBACK_CELL_WIDTH = 44;

function toMonth(iso: string): Dayjs {
  return dayjs(iso).startOf('month');
}

export function PeriodCalendar({
  today,
  range,
  marks,
  mode,
  selectedDate,
  isStartShifted,
  onSelectDate,
  onSelectBoundary,
  onResetToToday,
  onOpenManualDates,
  onDone,
}: PeriodCalendarProps) {
  /** `null` follows the period edge being edited (or its start); set once the user browses months. */
  const [monthOverride, setMonthOverride] = useState<Dayjs | null>(null);
  /** Boundary that taps move while the period is being edited. */
  const [activeBoundary, setActiveBoundary] = useState<CalendarBoundary>('start');
  const [gridWidth, setGridWidth] = useState(0);
  const dragBase = useRef<{ boundary: CalendarBoundary; iso: string } | null>(null);

  const startMonth = useMemo(() => toMonth(range.start), [range.start]);
  const endMonth = useMemo(() => toMonth(range.end), [range.end]);
  /** The start month keeps "today" in view; editing follows the active edge. */
  const anchorMonth =
    mode === 'edit' && activeBoundary === 'end' ? endMonth : startMonth;
  const visibleMonth = monthOverride ?? anchorMonth;
  const weeks = useMemo(() => buildMonthWeeks(visibleMonth), [visibleMonth]);
  const canGoBack = visibleMonth.isAfter(startMonth, 'month');
  const stepWidth = gridWidth > 0 ? gridWidth / 7 : FALLBACK_CELL_WIDTH;
  const periodDays = Math.max(0, daysBetween(range.start, range.end));

  const goBack = () => {
    if (canGoBack) {
      setMonthOverride(visibleMonth.subtract(1, 'month'));
    }
  };

  const goForward = () => {
    setMonthOverride(visibleMonth.add(1, 'month'));
  };

  const activateBoundary = (boundary: CalendarBoundary) => {
    setActiveBoundary(boundary);
    // Re-follow the chosen edge so its month (and handle) is in view.
    setMonthOverride(null);
    dragBase.current = {
      boundary,
      iso: boundary === 'start' ? range.start : range.end,
    };
  };

  const handleResetToToday = () => {
    setMonthOverride(null);
    onResetToToday();
  };

  const shiftBoundary = (boundary: CalendarBoundary, deltaDays: number) => {
    const base = dragBase.current;
    if (!base || base.boundary !== boundary || deltaDays === 0) {
      return;
    }
    onSelectBoundary(boundary, shiftISODate(base.iso, deltaDays));
  };

  const handleDayPress = (iso: string) => {
    if (mode === 'edit') {
      onSelectBoundary(activeBoundary, iso);
    } else {
      onSelectDate(iso);
    }
  };

  const renderDay = (cell: CalendarDay, indexInWeek: number) => {
    const isStart = cell.iso === range.start;
    const isEnd = cell.iso === range.end;
    const inRange = cell.iso >= range.start && cell.iso <= range.end;
    const isToday = cell.iso === today;
    const isPast = cell.iso < today;
    const isSelected = mode === 'view' && cell.iso === selectedDate;
    const mark = marks.get(cell.iso);
    const isFirstInWeek = indexInWeek === 0;
    const isLastInWeek = indexInWeek === 6;

    return (
      <Pressable
        key={cell.iso}
        style={styles.cell}
        onPress={() => handleDayPress(cell.iso)}
        accessibilityRole="button"
        accessibilityLabel={formatDayMonth(cell.iso)}
        accessibilityState={{ selected: isSelected || (mode === 'edit' && (isStart || isEnd)) }}
      >
        {inRange ? (
          <View
            style={[
              styles.band,
              mode === 'edit' && styles.bandEditing,
              {
                borderTopLeftRadius: isStart || isFirstInWeek ? radius.pill : 0,
                borderBottomLeftRadius: isStart || isFirstInWeek ? radius.pill : 0,
                borderTopRightRadius: isEnd || isLastInWeek ? radius.pill : 0,
                borderBottomRightRadius: isEnd || isLastInWeek ? radius.pill : 0,
              },
            ]}
          />
        ) : null}

        {isEnd ? (
          <LinearGradient
            colors={gradients.accent}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.endCapsule, isSelected && styles.selectedRing]}
          >
            <Text style={styles.dayTextOnAccent}>{cell.day}</Text>
          </LinearGradient>
        ) : (
          <View
            style={[
              styles.day,
              isStart && styles.dayStart,
              isToday && !isStart && styles.dayToday,
              isSelected && styles.daySelected,
              isPast && !isSelected && styles.dayPast,
            ]}
          >
            <Text
              style={[
                styles.dayText,
                inRange && styles.dayTextActive,
                isStart && styles.dayTextStart,
                isSelected && styles.dayTextSelected,
                isPast && !isSelected && styles.dayTextPast,
              ]}
            >
              {cell.day}
            </Text>
          </View>
        )}

        {mode === 'edit' && isStart ? (
          <CalendarHandle
            side="start"
            active={activeBoundary === 'start'}
            stepWidth={stepWidth}
            onActivate={activateBoundary}
            onShift={shiftBoundary}
          />
        ) : null}
        {mode === 'edit' && isEnd ? (
          <CalendarHandle
            side="end"
            active={activeBoundary === 'end'}
            stepWidth={stepWidth}
            onActivate={activateBoundary}
            onShift={shiftBoundary}
          />
        ) : null}

        {mark ? (
          <View
            style={[
              styles.dot,
              mark.paid === mark.total ? styles.dotPaid : styles.dotPending,
            ]}
          />
        ) : null}
      </Pressable>
    );
  };

  return (
    <GlassCard
      cornerRadius={radius.xl}
      contentStyle={styles.content}
      style={mode === 'edit' ? styles.cardEditing : undefined}
    >
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.overline}>
            {mode === 'edit' ? 'ПЕРИОД · РЕДАКТИРОВАНИЕ' : 'ПЕРИОД'}
          </Text>
          <Text style={styles.monthTitle}>{formatMonthTitle(visibleMonth.format('YYYY-MM-DD'))}</Text>
        </View>
        <View style={styles.navGroup}>
          <Pressable
            onPress={goBack}
            disabled={!canGoBack}
            accessibilityRole="button"
            accessibilityLabel="Предыдущий месяц"
            style={({ pressed }) => [
              styles.navButton,
              !canGoBack && styles.navButtonDisabled,
              pressed && styles.pressed,
            ]}
          >
            <ChevronLeft size={17} color={colors.textSecondary} strokeWidth={2.4} />
          </Pressable>
          <Pressable
            onPress={goForward}
            accessibilityRole="button"
            accessibilityLabel="Следующий месяц"
            style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
          >
            <ChevronRight size={17} color={colors.textSecondary} strokeWidth={2.4} />
          </Pressable>
        </View>
      </View>

      {mode === 'view' && isStartShifted ? (
        <View style={styles.shiftBar}>
          <Text style={styles.shiftText}>Начало периода сдвинуто</Text>
          <Pressable
            onPress={handleResetToToday}
            accessibilityRole="button"
            accessibilityLabel="Вернуть начало периода на сегодня"
            style={({ pressed }) => [styles.todayChip, pressed && styles.pressed]}
          >
            <RotateCcw size={10} color={colors.accent} strokeWidth={2.6} />
            <Text style={styles.todayChipText}>Сегодня</Text>
          </Pressable>
        </View>
      ) : null}

      {mode === 'edit' ? (
        <View style={styles.hint}>
          <Text style={styles.hintText}>Тапните дату или потяните ручку</Text>
          <Text style={styles.hintAccent}>
            {activeBoundary === 'start' ? 'МЕНЯЕМ НАЧАЛО' : 'МЕНЯЕМ КОНЕЦ'}
          </Text>
        </View>
      ) : null}

      <View style={styles.weekdays}>
        {WEEKDAYS_SHORT.map((label) => (
          <Text key={label} style={styles.weekdayLabel}>
            {label}
          </Text>
        ))}
      </View>

      <View
        style={styles.grid}
        onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}
      >
        {weeks.map((week, weekIndex) => (
          <View key={`week-${weekIndex}`} style={styles.week}>
            {week.map((cell, indexInWeek) =>
              cell ? (
                renderDay(cell, indexInWeek)
              ) : (
                <View key={`empty-${weekIndex}-${indexInWeek}`} style={styles.cell} />
              ),
            )}
          </View>
        ))}
      </View>

      {mode === 'edit' ? (
        <View style={styles.editPanel}>
          <View style={styles.boundaryRow}>
            <Pressable
              onPress={() => activateBoundary('start')}
              accessibilityRole="button"
              accessibilityState={{ selected: activeBoundary === 'start' }}
              accessibilityLabel={`Начало периода ${formatDayMonth(range.start)}`}
              style={[
                styles.boundaryField,
                activeBoundary === 'start' && styles.boundaryFieldActive,
              ]}
            >
              <Text style={styles.boundaryLabel}>НАЧАЛО</Text>
              <Text style={styles.boundaryValue}>{formatDayMonth(range.start)}</Text>
            </Pressable>
            <Pressable
              onPress={() => activateBoundary('end')}
              accessibilityRole="button"
              accessibilityState={{ selected: activeBoundary === 'end' }}
              accessibilityLabel={`Конец периода ${formatDayMonth(range.end)}`}
              style={[styles.boundaryField, activeBoundary === 'end' && styles.boundaryFieldActive]}
            >
              <Text style={styles.boundaryLabel}>КОНЕЦ</Text>
              <Text style={styles.boundaryValue}>{formatDayMonth(range.end)}</Text>
            </Pressable>
          </View>
          <Text style={styles.editSummary}>Длительность периода: {formatDays(periodDays)}</Text>

          <View style={styles.editActions}>
            <Pressable
              onPress={handleResetToToday}
              accessibilityRole="button"
              accessibilityLabel="Вернуть начало периода на сегодня"
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
            >
              <RotateCcw size={11} color={colors.textSecondary} strokeWidth={2.4} />
              <Text style={styles.secondaryText}>Сегодня</Text>
            </Pressable>
            <Pressable
              onPress={onOpenManualDates}
              accessibilityRole="button"
              accessibilityLabel="Ввести даты периода вручную"
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
            >
              <CalendarDays size={11} color={colors.textSecondary} strokeWidth={2.4} />
              <Text style={styles.secondaryText}>Ввести даты</Text>
            </Pressable>
          </View>

          <Pressable
            onPress={onDone}
            accessibilityRole="button"
            accessibilityLabel="Готово, выйти из редактирования периода"
            style={({ pressed }) => [styles.doneWrap, pressed && styles.pressed]}
          >
            <LinearGradient
              colors={gradients.accent}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.done}
            >
              <Text style={styles.doneText}>Готово</Text>
            </LinearGradient>
          </Pressable>
        </View>
      ) : (
        <View style={styles.legend}>
          <View style={styles.legendItem}>
            <View style={[styles.dot, styles.dotPending]} />
            <Text style={styles.legendText}>платёж</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.dot, styles.dotPaid]} />
            <Text style={styles.legendText}>оплачено</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={styles.legendCapsule} />
            <Text style={styles.legendText}>конец периода</Text>
          </View>
        </View>
      )}
    </GlassCard>
  );
}

interface CalendarHandleProps {
  side: CalendarBoundary;
  active: boolean;
  stepWidth: number;
  onActivate: (boundary: CalendarBoundary) => void;
  onShift: (boundary: CalendarBoundary, deltaDays: number) => void;
}

/** Vertical notch on a period edge: tap activates it, drag moves it by days. */
function CalendarHandle({ side, active, stepWidth, onActivate, onShift }: CalendarHandleProps) {
  const grantX = useRef(0);

  const handleGrant = (event: GestureResponderEvent) => {
    grantX.current = event.nativeEvent.pageX;
    onActivate(side);
  };

  const handleMove = (event: GestureResponderEvent) => {
    const width = stepWidth || FALLBACK_CELL_WIDTH;
    const deltaDays = Math.round((event.nativeEvent.pageX - grantX.current) / width);
    onShift(side, deltaDays);
  };

  return (
    <View
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={handleGrant}
      onResponderMove={handleMove}
      onResponderTerminationRequest={() => true}
      accessibilityRole="adjustable"
      accessibilityLabel={
        side === 'start' ? 'Ручка начала периода' : 'Ручка конца периода'
      }
      style={[
        styles.handleTouch,
        side === 'start' ? styles.handleLeft : styles.handleRight,
      ]}
    >
      <View style={[styles.handleNotch, active && styles.handleNotchActive]} />
      <View style={[styles.handleBar, active && styles.handleBarActive]} />
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
  },
  cardEditing: {
    borderColor: colors.accentBorder,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  headerText: {
    flex: 1,
    marginRight: spacing.xs,
  },
  overline: {
    ...typography.overline,
    fontSize: 10.5,
    letterSpacing: 1.2,
  },
  monthTitle: {
    ...typography.headline,
    marginTop: 2,
  },
  navGroup: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  navButton: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: glass.borderWidth,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glass,
  },
  navButtonDisabled: {
    opacity: 0.3,
  },
  pressed: {
    opacity: 0.65,
  },
  shiftBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.xs,
    paddingLeft: spacing.sm,
    paddingRight: spacing.xxs,
    paddingVertical: 4,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  shiftText: {
    ...typography.caption,
    fontSize: 11.5,
    color: colors.textSecondary,
  },
  todayChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.xs,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  todayChipText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.accent,
  },
  hint: {
    alignItems: 'flex-start',
    gap: 3,
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  hintText: {
    ...typography.caption,
    fontSize: 11.5,
    color: colors.accent,
    fontWeight: '600',
  },
  hintAccent: {
    ...typography.overline,
    fontSize: 9.5,
    letterSpacing: 1,
    color: colors.accent,
    fontWeight: '700',
  },
  weekdays: {
    flexDirection: 'row',
    marginBottom: spacing.xxs,
  },
  weekdayLabel: {
    width: CELL_WIDTH,
    textAlign: 'center',
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: colors.textMuted,
  },
  grid: {
    width: '100%',
  },
  week: {
    flexDirection: 'row',
  },
  cell: {
    width: CELL_WIDTH,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  band: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 6,
    bottom: 6,
    backgroundColor: colors.glassBand,
  },
  bandEditing: {
    backgroundColor: 'rgba(124, 140, 255, 0.24)',
  },
  day: {
    width: CAPSULE_SIZE,
    height: CAPSULE_SIZE,
    borderRadius: CAPSULE_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayStart: {
    borderWidth: 1.5,
    borderColor: colors.accent,
    backgroundColor: 'rgba(11, 14, 23, 0.35)',
  },
  dayToday: {
    borderWidth: 1,
    borderColor: colors.glassBorderStrong,
  },
  daySelected: {
    borderWidth: 2,
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  dayPast: {
    opacity: 0.45,
  },
  endCapsule: {
    width: CAPSULE_SIZE,
    height: CAPSULE_SIZE,
    borderRadius: CAPSULE_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.pill,
  },
  selectedRing: {
    borderWidth: 2,
    borderColor: colors.textPrimary,
  },
  dayText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textMuted,
  },
  dayTextActive: {
    color: colors.textPrimary,
  },
  dayTextStart: {
    color: colors.accent,
    fontWeight: '700',
  },
  dayTextSelected: {
    color: colors.accent,
    fontWeight: '800',
  },
  dayTextPast: {
    color: colors.textMuted,
  },
  dayTextOnAccent: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textOnAccent,
    letterSpacing: -0.2,
  },
  dot: {
    position: 'absolute',
    bottom: 2,
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  dotPending: {
    backgroundColor: colors.accent,
  },
  dotPaid: {
    backgroundColor: colors.positive,
  },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendText: {
    ...typography.caption,
    fontSize: 11,
  },
  legendCapsule: {
    width: 14,
    height: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  editPanel: {
    gap: spacing.sm,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  boundaryRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  boundaryField: {
    flex: 1,
    gap: 3,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  boundaryFieldActive: {
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  boundaryLabel: {
    ...typography.overline,
    fontSize: 9.5,
    letterSpacing: 1,
  },
  boundaryValue: {
    ...typography.headline,
    fontSize: 15,
  },
  editSummary: {
    ...typography.caption,
    fontSize: 11.5,
  },
  editActions: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  secondaryButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  secondaryText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  doneWrap: {
    borderRadius: radius.pill,
    overflow: 'hidden',
    ...shadows.pill,
  },
  done: {
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneText: {
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: 0.2,
    color: colors.textOnAccent,
  },
  handleTouch: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 12,
    justifyContent: 'center',
    zIndex: 3,
  },
  handleLeft: {
    left: 0,
    alignItems: 'flex-start',
  },
  handleRight: {
    right: 0,
    alignItems: 'flex-end',
  },
  handleBar: {
    width: 3,
    height: 22,
    borderRadius: 2,
    backgroundColor: colors.accentBorder,
  },
  handleBarActive: {
    backgroundColor: colors.accent,
    shadowColor: colors.accent,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 6,
    elevation: 4,
  },
  handleNotch: {
    width: 9,
    height: 3,
    marginBottom: 3,
    borderRadius: 2,
    backgroundColor: colors.accentBorder,
  },
  handleNotchActive: {
    backgroundColor: colors.accent,
  },
});
