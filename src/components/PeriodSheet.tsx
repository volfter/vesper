import dayjs, { type Dayjs } from 'dayjs';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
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
import { glassBackdropFilter, radius, sheetShell, spacing, typography, useResponsive } from '@/theme';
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
import { AppButton } from './AppButton';
import { AppIconButton } from './AppIconButton';
import { CaptionTrigger } from './CaptionTrigger';
import { ChoiceChip } from './ChoiceChip';
import { GlassBackdrop } from './GlassSurface';
import { SheetHeader, SheetHelpButton } from './SheetHeader';
import { SheetHint } from './HintCard';
import { ChoiceChips, type SegmentOption } from './SegmentedControl';

/** Какой край сетки редактирует следующий тап. */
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
  /** Даты поступлений начиная с сегодня, ближайшие первыми: две разблокируют умные пресеты. */
  upcomingIncomeDates: readonly string[];
  onApply: (start: string, end: string) => void;
  onClose: () => void;
}

const PRESETS: readonly { value: Preset; label: string }[] = [
  { value: '7', label: '7 дней' },
  { value: '14', label: '14 дней' },
  { value: '30', label: '30 дней' },
  { value: 'month', label: 'Этот месяц' },
  { value: 'today', label: 'От сегодня' },
];

const CELL_WIDTH = `${100 / 7}%` as `${number}%`;

/** Шаг монохромной сетки из точек за месяцем периода. */
const DOT_STEP = 12;
const DOT_RADIUS = 1;

/** Пик подскока кружка дня и длительность каждой из его половин. */
const PULSE_PEAK = 1.16;
const PULSE_HALF_MS = 90;
/** Полоса проявляется при появлении и не мигает при повторном выборе. */
const BAND_FADE_MS = 180;
/** Мягкий ореол активного чипа в футере: спокойное дыхание, пока редактируется граница. */
const HALO_PEAK_SCALE = 1.12;
const HALO_PEAK_OPACITY = 0.7;
const HALO_BREATH_MS = 1250;
/** Состояние покоя дыхания: развёрнуто и полностью прозрачно, для бесшовного перезапуска. */
const HALO_REST = 1;

/**
 * Редактор периода в отдельной шторке (#11). Всё — черновик: в хранилище
 * пишет только «Применить», поэтому «Отмена» всегда возвращает старый диапазон.
 * Готовый период открывается на концевой границе; переключатель в футере
 * переносит фокус между двумя границами, не сбрасывая вторую. Активный чип
 * в футере мягко и непрерывно дышит, а поступления ведут быстрые пресеты.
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

  /** Подсказка у кнопки «?» в шапке: та же плотная карточка, что и в режиме. */
  const [isHelpOpen, setHelpOpen] = useState(false);

  const [draftStart, setDraftStart] = useState(startDate);
  const [draftEnd, setDraftEnd] = useState<string | null>(endDate);
  /** Готовый период открывается на концевой границе: один тап двигает дату закрытия. */
  const [step, setStep] = useState<Step>('end');
  const [pulseIso, setPulseIso] = useState<string | null>(null);
  /** Масштаб нажатого кружка дня; остальные ячейки в покое. */
  const [pulseScale] = useState(() => new Animated.Value(1));
  const [bandFade] = useState(() => new Animated.Value(1));
  /** Дыхание ореола: 0 — сжато и непрозрачно, 1 — развёрнуто и исчезло. */
  const [haloBreath] = useState(() => new Animated.Value(HALO_REST));
  /** Растёт при каждой смене фокуса, чтобы ореол начинал дышать заново. */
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

  /** Пресеты по поступлениям идут первыми: именно доходы определяют следующее окно. */
  const presetOptions = useMemo<SegmentOption<Preset>[]>(() => {
    const smart: SegmentOption<Preset>[] = [];
    if (nextIncomeDate !== null && nextIncomeDate > today) {
      smart.push({
        value: 'next-income',
        label: `До следующего поступления (${formatDayMonth(nextIncomeDate)})`,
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

  /** Ореол двигается только через transform и opacity, поэтому работает на UI-потоке. */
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
   * Дышащий ореол: пульсирует вокруг активного чипа в футере с момента открытия
   * шторки и при смене фокуса, а после первого тапа по сетке или пресета
   * останавливается навсегда. Закрытие шторки тоже его останавливает и освобождает.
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

  /** Тап отвечает на вопрос: пульс сразу замирает, а кольцо успокаивается. */
  const stopHalo = useCallback(() => {
    haloRun.current?.stop();
    haloRun.current = null;
    haloBreath.setValue(HALO_REST);
  }, [haloBreath]);

  /** Короткий подскок выбранного кружка, чтобы тап читался даже при отключённой виброотдаче. */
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

  /** Полоса растёт с нуля только при появлении, а не при повторном выборе. */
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
      // Конец остаётся, пока ещё закрывает диапазон от нового начала.
      const keepsEnd = draftEnd !== null && iso <= draftEnd;
      setDraftStart(iso);
      setDraftEnd(keepsEnd ? draftEnd : null);
      setStep('end');
      return;
    }

    // Дата раньше начала открывает окно оттуда; конец остаётся.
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
    // Поступление открывает окно; его месяц показывает закрывающий край.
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
    // «От сегодня» сохраняет текущую длительность и только сдвигает окно.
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
          <SheetHeader
            title="Изменить период"
            onClose={onClose}
            style={styles.header}
            actions={
              <SheetHelpButton
                onPress={() => {
                  hapticSelection();
                  setHelpOpen(true);
                }}
                accessibilityLabel="Справка по периоду"
                accessibilityHint="Коротко о том, как выбрать период"
              />
            }
          />

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            showsHorizontalScrollIndicator={false}
          >
            <ChoiceChips options={presetOptions} value={null} onChange={applyPreset} />

            <View style={styles.monthRow}>
              <AppIconButton
                onPress={() => changeMonth(-1)}
                accessibilityLabel="Предыдущий месяц"
                size="md"
                shape="rounded"
                pressedOpacity={0.75}
                icon={<ChevronLeft size={20} color={theme.colors.textSecondary} strokeWidth={2.4} />}
              />
              <CaptionTrigger
                label={formatMonthTitle(visibleMonth.format('YYYY-MM-DD'))}
                onPress={() => {
                  hapticSelection();
                  setVisibleMonth(dayjs(today).startOf('month'));
                }}
                accessibilityLabel="Перейти к текущему месяцу"
                labelStyle={styles.monthTitle}
              />
              <AppIconButton
                onPress={() => changeMonth(1)}
                accessibilityLabel="Следующий месяц"
                size="md"
                shape="rounded"
                pressedOpacity={0.75}
                icon={<ChevronRight size={20} color={theme.colors.textSecondary} strokeWidth={2.4} />}
              />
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
                // Та же тихая точечная сетка, что и в обзоре месяца. Скрытие
                // висит на обёртке, чтобы <svg> оставался чистым по пропсам на вебе.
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
              <View style={styles.statusSeat}>
                {step === 'start' ? (
                  <Animated.View
                    pointerEvents="none"
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    style={[styles.statusHalo, haloStyle]}
                  />
                ) : null}
                <ChoiceChip
                  label={`с\u00A0${formatDayMonth(draftStart)}`}
                  selected={step === 'start'}
                  haptic={false}
                  onPress={editStart}
                  accessibilityLabel={`Начало периода: ${formatDayMonth(draftStart)}`}
                />
              </View>
              <View style={styles.statusSeat}>
                {step === 'end' ? (
                  <Animated.View
                    pointerEvents="none"
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    style={[styles.statusHalo, haloStyle]}
                  />
                ) : null}
                <ChoiceChip
                  label={draftEnd === null ? 'до\u00A0—' : `до\u00A0${formatDayMonth(draftEnd)}`}
                  selected={step === 'end'}
                  haptic={false}
                  onPress={editEnd}
                  accessibilityLabel={
                    draftEnd === null
                      ? 'Конец периода не выбран'
                      : `Конец периода: ${formatDayMonth(draftEnd)}`
                  }
                />
              </View>
              {days !== null ? (
                <Text style={styles.duration}>{`· ${formatDaysShort(days)}`}</Text>
              ) : null}
            </View>
            <View style={styles.footerDivider} />
            <View style={styles.footerActions}>
              <AppButton
                variant="secondary"
                flex
                omitDisabledState
                label="Отмена"
                onPress={onClose}
              />
              <AppButton
                variant="primary"
                flex
                label="Применить"
                onPress={() => {
                  if (draftEnd === null) {
                    return;
                  }
                  hapticSelection();
                  onApply(draftStart, draftEnd);
                }}
                disabled={draftEnd === null}
              />
            </View>
          </View>
        </AnimatedSheet>

        {isHelpOpen ? (
          <SheetHint
            title="Как выбрать период"
            text={
              'Период — это отрезок дат, в который Vesper укладывает все счета.\n' +
              '• **По поступлениям:** кнопки сверху (если добавлены доходы) ставят отрезок до ближайшего зачисления или между двумя ближайшими.\n' +
              '• **Быстрые интервалы:** «7 дней», «14 дней», «30 дней» и «Этот месяц» задают готовый отрезок от сегодняшнего дня.\n' +
              '• **Вручную по сетке:** переключатель «с … / до …» внизу выбирает, какую границу двигать — нажми на нужную дату в сетке, затем «Применить».'
            }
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
      /* Брендовая панель: лунный блик главных карточек поверх сумеречного стекла. */
      ...(theme.sheetHighlight ? { borderTopColor: theme.sheetHighlight } : {}),
      overflow: 'hidden',
      ...glassBackdropFilter(theme, theme.sheetBackdropBlur),
      ...theme.shadows.card,
    },
    header: {
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: spacing.xs,
    },
    /** Сжимается внутри ограниченной шторки, чтобы футер никогда не уходил за экран. */
    scroll: {
      flexShrink: 1,
      minHeight: 0,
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
    /** Цветные темы: сетка лежит на матовой плашке, а не на голой шторке. */
    grid: {
      borderRadius: theme.cardRadius,
      /** Обрезает текстуру по скруглению плашки. */
      overflow: 'hidden',
    },
    gridPlate: {
      paddingVertical: spacing.xxs,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surfaceAlt,
    },
    /**
     * Моно: светлые чернила 8 % читаются как заметная микро-сетка на чёрной
     * шторке и не спорят с числами дней.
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
      /* Монохром хранит диапазон двумя тонкими линиями вместо заливки. */
      backgroundColor: theme.variant === 'mono' ? 'transparent' : theme.colors.glassBand,
      borderTopWidth: theme.variant === 'mono' ? 1 : 0,
      borderBottomWidth: theme.variant === 'mono' ? 1 : 0,
      borderColor: theme.colors.monoRowBorder,
    },
    /** Начинается под серединой кружка начала, чтобы не торчал хвостик. */
    bandFromCenter: {
      left: '50%',
    },
    /** Заканчивается под серединой кружка конца, пряча его правый край. */
    bandToCenter: {
      right: '50%',
    },
    /** Перенос недели: полоса заворачивает за угол, а не обрезается квадратом. */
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
    /** Обе границы — один сплошной акцентный кружок. */
    dayBound: {
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accent,
    },
    /** Сегодня — тонкое контрастное кольцо, пока остаётся вне границ. */
    dayToday: {
      borderWidth: 1.5,
      borderColor: theme.colors.textPrimary,
    },
    /** Внутри сплошного кружка границы сегодня опускается в маленькую точку под числом. */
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
      /** Цвет страницы на сплошной акцентной плашке, так что обе границы читаются как вырезы. */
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
    /** Светлая одиночная линия: обе границы и промежуток, без плашки на всю ширину. */
    status: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
    },
    /** Место для чипа статуса: привязывает дышащий ореол к плашке чипа. */
    statusSeat: {
      position: 'relative',
    },
    /** Дышащее кольцо активного чипа: заполняет плашку точно по размеру. */
    statusHalo: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      borderRadius: radius.pill,
      borderWidth: 1.5,
      borderColor: theme.colors.chipActiveBorder,
    },
    duration: {
      fontSize: 13,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    /** Тонкая линия, отделяющая строку статуса от пары кнопок. */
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
  });
