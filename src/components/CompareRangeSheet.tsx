import dayjs from 'dayjs';
import { ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Theme } from '@/theme';
import {
  MIN_TOUCH,
  glassBackdropFilter,
  radius,
  sheetShell,
  spacing,
  typography,
  useResponsive,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { buildMonthWeeks, type CalendarDay } from '@/utils/calendar';
import { toISODate } from '@/utils/dateEngine';
import { formatDayMonth, formatMonthTitle, MONTHS_PICKER, WEEKDAYS_SHORT } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';
import type { CompareTarget } from '@/utils/stats';

import { AnimatedSheet } from './AnimatedSheet';
import { GlassBackdrop } from './GlassSurface';
import { ChoiceChips, SegmentedControl, type SegmentOption } from './SegmentedControl';

/** Two ways to name the base: a whole month or any two bounds. */
type CompareMode = 'month' | 'range';

/** One-tap shortcuts of the sheet; every one applies and closes at once. */
type ComparePreset = 'previous' | 'before-previous' | 'year-ago';

interface CompareRangeSheetProps {
  /** Horizon of the stats screen: names the first preset and anchors the presets. */
  scope: 'month' | 'period';
  /** First day of the month the presets count back from. */
  anchorMonth: string;
  /** Manual base in force; `null` while the automatic one is used. */
  selected: CompareTarget | null;
  /** Stretch the numbers on the screen speak for: picks the month of the grid. */
  activeWindow: { start: string; end: string };
  today: string;
  onPickPrevious: () => void;
  onPickMonth: (month: string) => void;
  onPickRange: (start: string, end: string) => void;
  onClose: () => void;
}

const CELL_WIDTH = `${100 / 7}%` as `${number}%`;

/**
 * Second period of the comparison. The presets lead — a previous month or a
 * year-ago month answers most questions in one tap — and two quieter modes
 * below cover any month of any year and any homemade range. A month tap and a
 * preset apply immediately; only the range waits for "Применить".
 */
export function CompareRangeSheet({
  scope,
  anchorMonth,
  selected,
  activeWindow,
  today,
  onPickPrevious,
  onPickMonth,
  onPickRange,
  onClose,
}: CompareRangeSheetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const insets = useSafeAreaInsets();
  const isMono = theme.variant === 'mono';

  /** A custom range reopens on its own grid; a month base opens on the wheel. */
  const [mode, setMode] = useState<CompareMode>(selected?.kind === 'range' ? 'range' : 'month');
  /** Year of the month grid: opens on the picked base or on the anchor month. */
  const [pickerYear, setPickerYear] = useState(() =>
    selected?.kind === 'month' ? dayjs(selected.month).year() : dayjs(anchorMonth).year(),
  );
  const [visibleMonth, setVisibleMonth] = useState(() => dayjs(activeWindow.start).startOf('month'));
  const [draftStart, setDraftStart] = useState<string | null>(
    selected?.kind === 'range' ? selected.start : null,
  );
  const [draftEnd, setDraftEnd] = useState<string | null>(
    selected?.kind === 'range' ? selected.end : null,
  );

  const presetOptions = useMemo<SegmentOption<ComparePreset>[]>(
    () => [
      {
        value: 'previous',
        label: scope === 'month' ? 'Прошлый месяц' : 'Прошлый период',
      },
      { value: 'before-previous', label: 'Позапрошлый месяц' },
      { value: 'year-ago', label: 'Этот месяц год назад' },
    ],
    [scope],
  );

  const modeOptions = useMemo<SegmentOption<CompareMode>[]>(
    () => [
      { value: 'month', label: 'Месяц' },
      { value: 'range', label: 'Диапазон' },
    ],
    [],
  );

  const weeks = useMemo(() => buildMonthWeeks(visibleMonth), [visibleMonth]);

  const todayYear = dayjs(today).year();
  const todayIndex = dayjs(today).month();
  const selectedMonth = selected?.kind === 'month' ? selected.month : null;

  const applyPreset = (preset: ComparePreset) => {
    if (preset === 'previous') {
      onPickPrevious();
      return;
    }
    // Both remaining presets are whole months back from the anchor.
    const monthsBack = preset === 'before-previous' ? 2 : 12;
    onPickMonth(toISODate(dayjs(anchorMonth).subtract(monthsBack, 'month').startOf('month')));
  };

  const pickMonth = (index: number) => {
    hapticSelection();
    onPickMonth(toISODate(dayjs(anchorMonth).year(pickerYear).month(index).startOf('month')));
  };

  const shiftYear = (delta: number) => {
    hapticSelection();
    setPickerYear((current) => current + delta);
  };

  const changeMonth = (delta: number) => {
    hapticSelection();
    setVisibleMonth((current) => current.add(delta, 'month'));
  };

  /** Two taps make a range; a tap after it starts over from the new day. */
  const pickDay = (iso: string) => {
    hapticSelection();
    if (draftStart === null || draftEnd !== null) {
      setDraftStart(iso);
      setDraftEnd(null);
      return;
    }
    if (iso < draftStart) {
      setDraftStart(iso);
      return;
    }
    setDraftEnd(iso);
  };

  const renderDay = (cell: CalendarDay, indexInWeek: number) => {
    const isStart = cell.iso === draftStart;
    const isEnd = draftEnd !== null && cell.iso === draftEnd;
    const inRange =
      draftStart !== null && draftEnd !== null && cell.iso >= draftStart && cell.iso <= draftEnd;
    const isToday = cell.iso === today;
    const isBound = isStart || isEnd;

    return (
      <Pressable
        key={cell.iso}
        onPress={() => pickDay(cell.iso)}
        style={styles.cell}
        accessibilityRole="button"
        accessibilityLabel={`${formatDayMonth(cell.iso)}${isStart ? ', начало' : ''}${
          isEnd ? ', конец' : ''
        }`}
        accessibilityState={{ selected: isBound }}
      >
        {inRange ? (
          <View
            style={[
              styles.band,
              isStart && styles.bandFromCenter,
              isEnd && styles.bandToCenter,
              !isStart && indexInWeek === 0 && styles.bandRowStart,
              !isEnd && indexInWeek === 6 && styles.bandRowEnd,
            ]}
          />
        ) : null}
        {isBound ? (
          <View style={[styles.day, styles.dayBound]}>
            <Text style={styles.dayTextOnAccent}>{cell.day}</Text>
            {isToday ? <View style={styles.todayDot} /> : null}
          </View>
        ) : (
          <View style={[styles.day, isToday && styles.dayToday]}>
            <Text style={[styles.dayText, inRange && styles.dayTextOnBand]}>{cell.day}</Text>
          </View>
        )}
      </Pressable>
    );
  };

  const applyRange = () => {
    if (draftStart === null || draftEnd === null) {
      return;
    }
    hapticSelection();
    onPickRange(draftStart, draftEnd);
  };

  const rangeStatus =
    draftStart === null
      ? 'Выберите начало периода'
      : draftEnd === null
        ? `с\u00A0${formatDayMonth(draftStart)} · выберите конец`
        : `с\u00A0${formatDayMonth(draftStart)} по\u00A0${formatDayMonth(draftEnd)}`;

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
          accessibilityLabel="Закрыть выбор периода сравнения"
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
            <View style={styles.headerText}>
              <Text style={styles.title}>Сравнить с периодом</Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Закрыть"
              style={({ pressed }) => [styles.close, pressed && styles.pressed]}
            >
              <X size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />
            </Pressable>
          </View>

          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <ChoiceChips options={presetOptions} value={null} onChange={applyPreset} />

            <SegmentedControl
              accessibilityLabel="Способ выбора периода сравнения"
              options={modeOptions}
              value={mode}
              onChange={setMode}
            />

            {mode === 'month' ? (
              <>
                <View style={styles.yearRow}>
                  <Pressable
                    onPress={() => shiftYear(-1)}
                    accessibilityRole="button"
                    accessibilityLabel="Предыдущий год"
                    style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
                  >
                    <ChevronLeft size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />
                  </Pressable>
                  <Text style={styles.yearTitle}>{pickerYear}</Text>
                  <Pressable
                    onPress={() => shiftYear(1)}
                    accessibilityRole="button"
                    accessibilityLabel="Следующий год"
                    style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
                  >
                    <ChevronRight size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />
                  </Pressable>
                </View>

                <View style={styles.picker}>
                  {[0, 1, 2, 3].map((row) => (
                    <View key={`month-row-${row}`} style={styles.pickerRow}>
                      {MONTHS_PICKER.slice(row * 3, row * 3 + 3).map((label, column) => {
                        const index = row * 3 + column;
                        const isSelected =
                          selectedMonth !== null &&
                          dayjs(selectedMonth).year() === pickerYear &&
                          dayjs(selectedMonth).month() === index;
                        const isCurrent = pickerYear === todayYear && index === todayIndex;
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

                <Text style={styles.hint} numberOfLines={2}>
                  Месяц применяется сразу
                </Text>
              </>
            ) : (
              <>
                <View style={styles.monthRow}>
                  <Pressable
                    onPress={() => changeMonth(-1)}
                    accessibilityRole="button"
                    accessibilityLabel="Предыдущий месяц"
                    style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
                  >
                    <ChevronLeft size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />
                  </Pressable>
                  <Text style={styles.monthTitle} numberOfLines={1}>
                    {formatMonthTitle(visibleMonth.format('YYYY-MM-DD'))}
                  </Text>
                  <Pressable
                    onPress={() => changeMonth(1)}
                    accessibilityRole="button"
                    accessibilityLabel="Следующий месяц"
                    style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
                  >
                    <ChevronRight size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />
                  </Pressable>
                </View>

                <View style={styles.weekdays}>
                  {WEEKDAYS_SHORT.map((label) => (
                    <Text key={label} style={styles.weekdayLabel}>
                      {label}
                    </Text>
                  ))}
                </View>

                <View style={[styles.grid, !isMono ? styles.gridPlate : null]}>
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
              </>
            )}
          </ScrollView>

          {mode === 'range' ? (
            <View style={styles.footer}>
              <Text style={styles.status} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                {rangeStatus}
              </Text>
              <View style={styles.footerActions}>
                <Pressable
                  onPress={onClose}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
                >
                  <Text style={styles.cancelText}>Отмена</Text>
                </Pressable>
                <Pressable
                  onPress={applyRange}
                  disabled={draftEnd === null}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: draftEnd === null }}
                  style={({ pressed }) => [
                    styles.apply,
                    draftEnd === null && styles.applyDisabled,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.applyText}>Применить</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </AnimatedSheet>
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
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: spacing.xs,
    },
    headerText: {
      flex: 1,
    },
    title: {
      ...typography.title,
      fontSize: 20,
      lineHeight: 26,
      color: theme.colors.textPrimary,
    },
    close: {
      width: 32,
      height: 32,
      borderRadius: radius.xs,
      alignItems: 'center',
      justifyContent: 'center',
    },
    scrollContent: {
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.sm,
    },
    /** Names of the grid modes: a quiet pair of chips, never a second chorus. */
    yearRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
      marginTop: spacing.xxs,
    },
    navButton: {
      width: 40,
      height: 40,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    yearTitle: {
      ...typography.headline,
      fontSize: 17,
      color: theme.colors.textPrimary,
    },
    monthRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
      marginTop: spacing.xxs,
    },
    monthTitle: {
      flexShrink: 1,
      minWidth: 0,
      textAlign: 'center',
      ...typography.headline,
      fontSize: 15,
      color: theme.colors.textPrimary,
    },
    /** 3×4 month grid: any month of the year in one tap. */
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
    /** Month in force as the base: the strong seat of the wheel. */
    pickerCellSelected: {
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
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
    hint: {
      textAlign: 'center',
      fontSize: 11,
      fontWeight: '500',
      color: theme.colors.textMuted,
    },
    weekdays: {
      flexDirection: 'row',
      marginBottom: 2,
    },
    weekdayLabel: {
      width: CELL_WIDTH,
      textAlign: 'center',
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 0.8,
      color: theme.colors.textSecondary,
    },
    week: {
      flexDirection: 'row',
    },
    /** Colour themes: the grid rests on a matte plate instead of the bare sheet. */
    grid: {
      borderRadius: theme.cardRadius,
      overflow: 'hidden',
    },
    gridPlate: {
      paddingVertical: spacing.xxs,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surfaceAlt,
    },
    cell: {
      width: CELL_WIDTH,
      minHeight: 42,
      paddingVertical: 2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    band: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 4,
      bottom: 4,
      /* Monochrome keeps the range as two hairlines instead of a tint. */
      backgroundColor: theme.variant === 'mono' ? 'transparent' : theme.colors.glassBand,
      borderTopWidth: theme.variant === 'mono' ? 1 : 0,
      borderBottomWidth: theme.variant === 'mono' ? 1 : 0,
      borderColor: theme.colors.monoRowBorder,
    },
    bandFromCenter: {
      left: '50%',
    },
    bandToCenter: {
      right: '50%',
    },
    bandRowStart: {
      borderTopLeftRadius: radius.xs,
      borderBottomLeftRadius: radius.xs,
    },
    bandRowEnd: {
      borderTopRightRadius: radius.xs,
      borderBottomRightRadius: radius.xs,
    },
    day: {
      minWidth: 32,
      minHeight: 32,
      paddingHorizontal: 4,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayBound: {
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accent,
    },
    dayToday: {
      borderWidth: 1.5,
      borderColor: theme.colors.textPrimary,
    },
    todayDot: {
      position: 'absolute',
      bottom: 3,
      width: 3,
      height: 3,
      borderRadius: radius.pill,
      backgroundColor: theme.colors.background,
    },
    dayText: {
      fontSize: 13.5,
      fontWeight: '600',
      color: theme.colors.textMuted,
    },
    dayTextOnBand: {
      color: theme.colors.textPrimary,
    },
    dayTextOnAccent: {
      fontSize: 13.5,
      fontWeight: '700',
      color: theme.colors.background,
      letterSpacing: -0.2,
    },
    footer: {
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.divider,
      backgroundColor:
        theme.variant === 'mono'
          ? theme.colors.monoSheet
          : theme.variant === 'glass'
            ? 'transparent'
            : theme.colors.backgroundElevated,
    },
    status: {
      textAlign: 'center',
      fontSize: 12.5,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    footerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    cancel: {
      flex: 1,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    cancelText: {
      ...typography.label,
      fontSize: 13,
      color: theme.colors.textSecondary,
    },
    apply: {
      flex: 1,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.sm,
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accent,
      ...(theme.controlGlow ? { boxShadow: `0 4px 16px ${theme.controlGlow}` } : {}),
    },
    applyDisabled: {
      opacity: 0.45,
    },
    applyText: {
      fontSize: 14,
      fontWeight: '800',
      letterSpacing: 0.2,
      color: theme.variant === 'mono' ? theme.colors.monoPrimaryInk : theme.colors.textOnAccent,
    },
    pressed: {
      opacity: 0.75,
    },
  });
