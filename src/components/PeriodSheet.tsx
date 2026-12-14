import dayjs, { type Dayjs } from 'dayjs';
import { ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';

import type { Theme } from '@/theme';
import { MIN_TOUCH, glassBackdropFilter, radius, sheetShell, spacing, typography, useResponsive } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { buildMonthWeeks, type CalendarDay } from '@/utils/calendar';
import { inclusiveDays, periodEnd, toISODate } from '@/utils/dateEngine';
import {
  formatDayMonth,
  formatDaysShort,
  formatMonthTitle,
  WEEKDAYS_SHORT,
} from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

import { AnimatedSheet } from './AnimatedSheet';
import { GlassBackdrop } from './GlassSurface';
import { SheetHint } from './HintCard';
import { ChoiceChips, type SegmentOption } from './SegmentedControl';

/** Which edge the next tap on the grid edits. */
type Step = 'start' | 'end';
type Preset =
  | '7'
  | '14'
  | '30'
  | 'month'
  | 'today'
  | 'next-income'
  | 'between-incomes';

interface PeriodSheetProps {
  startDate: string;
  endDate: string;
  today: string;
  /** Receipt dates from today on, soonest first: two unlock the smart presets. */
  upcomingIncomeDates: readonly string[];
  onApply: (start: string, end: string) => void;
  onClose: () => void;
}

const PRESETS: readonly { value: Preset; label: string }[] = [
  { value: '7', label: '7 дней' },
  { value: '14', label: '14 дней' },
  { value: '30', label: '30 дней' },
  { value: 'month', label: 'Этот месяц' },
  { value: 'today', label: 'С сегодня' },
];

const CELL_WIDTH = `${100 / 7}%` as `${number}%`;

/** Spacing of the monochrome dot grid behind the period month. */
const DOT_STEP = 12;
const DOT_RADIUS = 1;

/** Peak of the day-circle pop and the duration of each half of it. */
const PULSE_PEAK = 1.16;
const PULSE_HALF_MS = 90;
/** The band fades in when it appears, never blinks on a re-pick. */
const BAND_FADE_MS = 180;
/** Soft halo of the active footer chip: a calm breath while the bound is edited. */
const HALO_PEAK_SCALE = 1.12;
const HALO_PEAK_OPACITY = 0.7;
const HALO_BREATH_MS = 1250;
/** Rest state of a breath: expanded and fully faded, so the restart is seamless. */
const HALO_REST = 1;

/**
 * Period editor in its own sheet (#11). Everything is a draft: the store is
 * written only by "Применить", so "Отмена" always restores the old range.
 * A ready period opens on its end edge; the footer switcher moves the focus
 * between the two bounds without dropping the other one. The active footer
 * chip keeps a soft continuous breath, and receipts lead the quick presets.
 */
export function PeriodSheet({
  startDate,
  endDate,
  today,
  upcomingIncomeDates,
  onApply,
  onClose,
}: PeriodSheetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const insets = useSafeAreaInsets();
  const isMono = theme.variant === 'mono';

  /** Help of the «?» plate in the header: the same dense card of the mode. */
  const [isHelpOpen, setHelpOpen] = useState(false);

  const [draftStart, setDraftStart] = useState(startDate);
  const [draftEnd, setDraftEnd] = useState<string | null>(endDate);
  /** A ready period opens on its end edge: one tap moves the closing date. */
  const [step, setStep] = useState<Step>('end');
  const [pulseIso, setPulseIso] = useState<string | null>(null);
  /** Scale of the pressed day circle; every other cell stays at rest. */
  const [pulseScale] = useState(() => new Animated.Value(1));
  const [bandFade] = useState(() => new Animated.Value(1));
  /** Breath of the halo: 0 is collapsed and opaque, 1 expanded and gone. */
  const [haloBreath] = useState(() => new Animated.Value(HALO_REST));
  /** Bumped on every focus switch, so the halo restarts its breath. */
  const [focusPulse, setFocusPulse] = useState(0);
  const haloRun = useRef<Animated.CompositeAnimation | null>(null);
  const [visibleMonth, setVisibleMonth] = useState<Dayjs>(() =>
    dayjs(startDate).startOf('month'),
  );

  const weeks = useMemo(() => buildMonthWeeks(visibleMonth), [visibleMonth]);
  const hasRange = draftEnd !== null && draftEnd !== draftStart;
  const days = draftEnd === null ? null : inclusiveDays(draftStart, draftEnd);

  const nextIncomeDate = upcomingIncomeDates[0] ?? null;
  const followingIncomeDate = upcomingIncomeDates[1] ?? null;

  /** Receipt-driven presets lead the row: money in defines the next window. */
  const presetOptions = useMemo<SegmentOption<Preset>[]>(() => {
    const smart: SegmentOption<Preset>[] = [];
    if (nextIncomeDate !== null && nextIncomeDate > today) {
      smart.push({
        value: 'next-income',
        label: `До след. поступления (${formatDayMonth(nextIncomeDate)})`,
        dot: true,
      });
    }
    if (nextIncomeDate !== null && followingIncomeDate !== null) {
      smart.push({
        value: 'between-incomes',
        label: `Между поступлениями (${formatDayMonth(nextIncomeDate)} — ${formatDayMonth(followingIncomeDate)})`,
        dot: true,
      });
    }
    return smart.length > 0 ? [...smart, ...PRESETS] : [...PRESETS];
  }, [followingIncomeDate, nextIncomeDate, today]);

  /** The halo only travels by transform and opacity, so it runs on the UI thread. */
  const haloStyle = useMemo(
    () => ({
      opacity: haloBreath.interpolate({
        inputRange: [0, 1],
        outputRange: [HALO_PEAK_OPACITY, 0],
      }),
      transform: [
        {
          scale: haloBreath.interpolate({
            inputRange: [0, 1],
            outputRange: [1, HALO_PEAK_SCALE],
          }),
        },
      ],
    }),
    [haloBreath],
  );

  useEffect(
    () => () => {
      pulseScale.stopAnimation();
      bandFade.stopAnimation();
      haloBreath.stopAnimation();
    },
    [bandFade, haloBreath, pulseScale],
  );

  /**
   * The breathing halo: it pulses around the active footer chip from the moment
   * the sheet opens and across focus switches, and stops for good on the first
   * grid tap or preset. Unmounting the sheet stops and releases it as well.
   */
  useEffect(() => {
    haloBreath.setValue(HALO_REST);
    const run = Animated.loop(
      Animated.sequence([
        Animated.timing(haloBreath, { toValue: 0, duration: 0, useNativeDriver: true }),
        Animated.timing(haloBreath, {
          toValue: HALO_REST,
          duration: HALO_BREATH_MS,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    haloRun.current = run;
    run.start();
    return () => {
      run.stop();
      haloRun.current = null;
    };
  }, [focusPulse, haloBreath]);

  /** A tap answers the question: the pulse stops at once and the ring rests. */
  const stopHalo = useCallback(() => {
    haloRun.current?.stop();
    haloRun.current = null;
    haloBreath.setValue(HALO_REST);
  }, [haloBreath]);

  /** Short pop of the tapped circle, so the tap reads even with muted haptics. */
  const pulseDay = (iso: string) => {
    setPulseIso(iso);
    pulseScale.stopAnimation();
    pulseScale.setValue(1);
    Animated.sequence([
      Animated.timing(pulseScale, {
        toValue: PULSE_PEAK,
        duration: PULSE_HALF_MS,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(pulseScale, {
        toValue: 1,
        duration: PULSE_HALF_MS,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        setPulseIso(null);
      }
    });
  };

  /** The band grows from zero only when it appears, never on a re-pick. */
  const revealBand = () => {
    bandFade.setValue(0);
    Animated.timing(bandFade, {
      toValue: 1,
      duration: BAND_FADE_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  };

  const pickDay = (iso: string) => {
    hapticSelection();
    stopHalo();
    pulseDay(iso);

    if (step === 'start') {
      // The end survives while it still closes the range from the new start.
      const keepsEnd = draftEnd !== null && iso <= draftEnd;
      setDraftStart(iso);
      setDraftEnd(keepsEnd ? draftEnd : null);
      setStep('end');
      return;
    }

    // A date before the start reopens the window from there; the end stays.
    if (iso < draftStart) {
      setDraftStart(iso);
      return;
    }

    if (!hasRange) {
      revealBand();
    }
    setDraftEnd(iso);
  };

  const editStart = () => {
    hapticSelection();
    if (step === 'start') {
      return;
    }
    setStep('start');
    setFocusPulse((count) => count + 1);
  };

  const editEnd = () => {
    hapticSelection();
    if (step === 'end') {
      return;
    }
    setStep('end');
    setFocusPulse((count) => count + 1);
  };

  const applyPreset = (preset: Preset) => {
    hapticSelection();
    stopHalo();
    if (!hasRange) {
      revealBand();
    }
    setStep('end');
    if (preset === 'month') {
      const first = dayjs(today).startOf('month');
      setDraftStart(toISODate(first));
      setDraftEnd(toISODate(first.endOf('month')));
      setVisibleMonth(first);
      return;
    }
    // A receipt opens the window; its own month shows the closing edge.
    if (preset === 'next-income' && nextIncomeDate !== null) {
      setDraftStart(today);
      setDraftEnd(nextIncomeDate);
      setVisibleMonth(dayjs(nextIncomeDate).startOf('month'));
      return;
    }
    if (preset === 'between-incomes' && nextIncomeDate !== null && followingIncomeDate !== null) {
      setDraftStart(nextIncomeDate);
      setDraftEnd(followingIncomeDate);
      setVisibleMonth(dayjs(nextIncomeDate).startOf('month'));
      return;
    }
    // "С сегодня" keeps the current duration and only moves the window.
    const span = preset === 'today' ? (days ?? 1) : Number(preset);
    setDraftStart(today);
    setDraftEnd(periodEnd(today, span));
    setVisibleMonth(dayjs(today).startOf('month'));
  };

  const changeMonth = (delta: number) => {
    hapticSelection();
    setVisibleMonth((current) => current.add(delta, 'month'));
  };

  const renderDay = (cell: CalendarDay, indexInWeek: number) => {
    const isStart = cell.iso === draftStart;
    const isEnd = draftEnd !== null && draftEnd !== draftStart && cell.iso === draftEnd;
    const inRange =
      draftEnd !== null && draftEnd !== draftStart && cell.iso >= draftStart && cell.iso <= draftEnd;
    const isToday = cell.iso === today;
    const isBound = isStart || isEnd;
    const pulse = pulseIso === cell.iso ? { transform: [{ scale: pulseScale }] } : null;

    return (
      <Pressable
        key={cell.iso}
        onPress={() => pickDay(cell.iso)}
        style={styles.cell}
        accessibilityRole="button"
        accessibilityLabel={`${formatDayMonth(cell.iso)}${isStart ? ', начало' : ''}${isEnd ? ', конец' : ''}`}
        accessibilityState={{ selected: cell.iso === (step === 'start' ? draftStart : draftEnd) }}
      >
        {inRange ? (
          <Animated.View
            style={[
              styles.band,
              isStart && styles.bandFromCenter,
              isEnd && styles.bandToCenter,
              !isStart && indexInWeek === 0 && styles.bandRowStart,
              !isEnd && indexInWeek === 6 && styles.bandRowEnd,
              { opacity: bandFade },
            ]}
          />
        ) : null}
        {isBound ? (
          <Animated.View style={[styles.day, styles.dayBound, pulse]}>
            <Text style={styles.dayTextOnAccent}>{cell.day}</Text>
            {isToday ? <View style={styles.todayDot} /> : null}
          </Animated.View>
        ) : (
          <Animated.View style={[styles.day, isToday && styles.dayToday, pulse]}>
            <Text style={[styles.dayText, inRange && styles.dayTextOnBand]}>{cell.day}</Text>
          </Animated.View>
        )}
      </Pressable>
    );
  };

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
          accessibilityLabel="Закрыть редактирование периода"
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
              <Text style={styles.title}>Изменить период</Text>
            </View>
            <Pressable
              onPress={() => {
                hapticSelection();
                setHelpOpen(true);
              }}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Справка по периоду"
              accessibilityHint="Коротко о том, как выбрать период"
              style={({ pressed }) => [styles.helpButton, pressed && styles.pressed]}
            >
              <Text style={styles.helpButtonText}>?</Text>
            </Pressable>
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

            <View style={styles.monthRow}>
              <Pressable
                onPress={() => changeMonth(-1)}
                accessibilityRole="button"
                accessibilityLabel="Предыдущий месяц"
                style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
              >
                <ChevronLeft size={20} color={theme.colors.textSecondary} strokeWidth={2.4} />
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticSelection();
                  setVisibleMonth(dayjs(today).startOf('month'));
                }}
                accessibilityRole="button"
                accessibilityLabel="Перейти к текущему месяцу"
                style={styles.monthPress}
              >
                <Text style={styles.monthTitle}>
                  {formatMonthTitle(visibleMonth.format('YYYY-MM-DD'))}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => changeMonth(1)}
                accessibilityRole="button"
                accessibilityLabel="Следующий месяц"
                style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
              >
                <ChevronRight size={20} color={theme.colors.textSecondary} strokeWidth={2.4} />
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
              {isMono ? (
                // Same quiet dot-matrix backdrop as the month overview. The
                // hide sits on the wrapper, so <svg> stays prop-clean on web.
                <View
                  style={[StyleSheet.absoluteFill, styles.gridTexture]}
                  pointerEvents="none"
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                >
                  <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
                    <Defs>
                      <Pattern
                        id="vesper-period-dots"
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
                          fill={theme.colors.textPrimary}
                        />
                      </Pattern>
                    </Defs>
                    <Rect x={0} y={0} width="100%" height="100%" fill="url(#vesper-period-dots)" />
                  </Svg>
                </View>
              ) : null}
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
          </ScrollView>

          <View style={styles.footer}>
            <View style={styles.status}>
              <Pressable
                onPress={editStart}
                accessibilityRole="button"
                accessibilityState={{ selected: step === 'start' }}
                accessibilityLabel={`Начало периода: ${formatDayMonth(draftStart)}`}
                hitSlop={spacing.xs}
                style={({ pressed }) => [
                  styles.statusChip,
                  step === 'start' && styles.statusChipActive,
                  pressed && styles.pressed,
                ]}
              >
                {step === 'start' ? (
                  <Animated.View
                    pointerEvents="none"
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    style={[styles.statusHalo, haloStyle]}
                  />
                ) : null}
                <Text
                  style={[styles.statusChipText, step === 'start' && styles.statusChipTextActive]}
                >
                  {`с\u00A0${formatDayMonth(draftStart)}`}
                </Text>
              </Pressable>
              <Pressable
                onPress={editEnd}
                accessibilityRole="button"
                accessibilityState={{ selected: step === 'end' }}
                accessibilityLabel={
                  draftEnd === null
                    ? 'Конец периода не выбран'
                    : `Конец периода: ${formatDayMonth(draftEnd)}`
                }
                hitSlop={spacing.xs}
                style={({ pressed }) => [
                  styles.statusChip,
                  step === 'end' && styles.statusChipActive,
                  pressed && styles.pressed,
                ]}
              >
                {step === 'end' ? (
                  <Animated.View
                    pointerEvents="none"
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    style={[styles.statusHalo, haloStyle]}
                  />
                ) : null}
                <Text
                  style={[
                    styles.statusChipText,
                    draftEnd === null && styles.statusChipTextPlaceholder,
                    step === 'end' && styles.statusChipTextActive,
                  ]}
                >
                  {draftEnd === null ? 'до\u00A0—' : `до\u00A0${formatDayMonth(draftEnd)}`}
                </Text>
              </Pressable>
              {days !== null ? (
                <Text style={styles.duration}>{`· ${formatDaysShort(days)}`}</Text>
              ) : null}
            </View>
            <View style={styles.footerDivider} />
            <View style={styles.footerActions}>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
              >
                <Text style={styles.cancelText}>Отмена</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  if (draftEnd === null) {
                    return;
                  }
                  hapticSelection();
                  onApply(draftStart, draftEnd);
                }}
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
        </AnimatedSheet>

        {isHelpOpen ? (
          <SheetHint
            title="Как выбрать период"
            text="Период — это просто отрезок дат, в который Vesper укладывает все счета. Верхние кнопки закрывают его одним нажатием: «До след. поступления» тянет окно до ближайшей получки, «Между поступлениями» — от неё до следующей. Быстрые отрезки (7, 14, 30 дней, месяц) ставят обе границы сразу. Нижние переключатели «с …» и «до …» сдвигают начало и конец по отдельности: щёлкнул по «до …», нажал на день в сетке — и конец переехал, а начало осталось на месте. «Применить» сохраняет выбранный отрезок."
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
    /** Round «?» next to the close plate: same 32×32, quiet chrome. */
    helpButton: {
      width: 32,
      height: 32,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    helpButtonText: {
      fontSize: 13.5,
      fontWeight: '800',
      lineHeight: 16,
      color: theme.colors.textSecondary,
    },
    scrollContent: {
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.sm,
    },
    monthRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
    },
    navButton: {
      width: 44,
      height: 44,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    monthPress: {
      flex: 1,
      minHeight: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
    },
    monthTitle: {
      ...typography.headline,
      fontSize: 16,
      color: theme.colors.textPrimary,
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
      /** Clips the texture to the rounded plate. */
      overflow: 'hidden',
    },
    gridPlate: {
      paddingVertical: spacing.xxs,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surfaceAlt,
    },
    /**
     * Mono: light ink at 8 % reads as a visible micro-grid on the black sheet
     * without competing with the day numbers.
     */
    gridTexture: {
      opacity: 0.08,
    },
    cell: {
      width: CELL_WIDTH,
      minHeight: 46,
      paddingVertical: 2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    band: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 6,
      bottom: 6,
      /* Monochrome keeps the range as two hairlines instead of a tint. */
      backgroundColor: theme.variant === 'mono' ? 'transparent' : theme.colors.glassBand,
      borderTopWidth: theme.variant === 'mono' ? 1 : 0,
      borderBottomWidth: theme.variant === 'mono' ? 1 : 0,
      borderColor: theme.colors.monoRowBorder,
    },
    /** Starts under the middle of the start circle, so no stub sticks out. */
    bandFromCenter: {
      left: '50%',
    },
    /** Stops under the middle of the end circle, hiding its right edge. */
    bandToCenter: {
      right: '50%',
    },
    /** Week wrap: the band turns the corner instead of a hard square cut. */
    bandRowStart: {
      borderTopLeftRadius: radius.xs,
      borderBottomLeftRadius: radius.xs,
    },
    bandRowEnd: {
      borderTopRightRadius: radius.xs,
      borderBottomRightRadius: radius.xs,
    },
    day: {
      minWidth: 34,
      minHeight: 34,
      paddingHorizontal: 4,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** Both bounds share one solid accent circle. */
    dayBound: {
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accent,
    },
    /** Today keeps a thin contrasting ring while it stays outside the bounds. */
    dayToday: {
      borderWidth: 1.5,
      borderColor: theme.colors.textPrimary,
    },
    /** Inside a solid bound circle today sinks to a tiny dot under the number. */
    todayDot: {
      position: 'absolute',
      bottom: 3,
      width: 3,
      height: 3,
      borderRadius: radius.pill,
      backgroundColor: theme.colors.background,
    },
    dayText: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.colors.textMuted,
    },
    dayTextOnBand: {
      color: theme.colors.textPrimary,
    },
    dayTextOnAccent: {
      fontSize: 14,
      fontWeight: '700',
      /** Page ink on the solid accent plate, so both bounds read as cut-outs. */
      color: theme.colors.background,
      letterSpacing: -0.2,
    },
    footer: {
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
    /** Light single line: both bounds and the span, no full-width plate. */
    status: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
    },
    statusChip: {
      height: 32,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceAlt,
    },
    statusChipActive: {
      backgroundColor: theme.colors.chipActiveSurface,
      /* Amber halo of the selected status chip. */
      ...(theme.controlGlow ? { boxShadow: `0 4px 16px ${theme.controlGlow}` } : {}),
    },
    /** Breathing ring of the active chip: it fills the plate exactly. */
    statusHalo: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      borderRadius: radius.pill,
      borderWidth: 1.5,
      borderColor: theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accent,
    },
    statusChipText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    statusChipTextActive: {
      color: theme.colors.accent,
    },
    statusChipTextPlaceholder: {
      color: theme.colors.textMuted,
    },
    duration: {
      fontSize: 13,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    /** Hairline that keeps the status line away from the action pair. */
    footerDivider: {
      height: 1,
      marginTop: spacing.sm,
      backgroundColor: theme.colors.border,
    },
    footerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingTop: spacing.sm,
    },
    cancel: {
      /** Shares the row equally with "Применить": both actions read alike. */
      flex: 1,
      height: 48,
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
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.sm,
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accent,
      /* Amber halo of the primary action. */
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
