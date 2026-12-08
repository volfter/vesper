import dayjs, { type Dayjs } from 'dayjs';
import { ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Theme } from '@/theme';
import { MIN_TOUCH, glassBackdropFilter, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { buildMonthWeeks, type CalendarDay } from '@/utils/calendar';
import { inclusiveDays, periodEnd, toISODate } from '@/utils/dateEngine';
import {
  formatDayMonth,
  formatDays,
  formatMonthTitle,
  WEEKDAYS_SHORT,
} from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

import { GlassBackdrop } from './GlassSurface';
import { ChoiceChips } from './SegmentedControl';

type Boundary = 'start' | 'end';
type Preset = '7' | '14' | '30' | 'month' | 'today';

interface PeriodSheetProps {
  startDate: string;
  endDate: string;
  today: string;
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

/**
 * Period editor in its own sheet (#11). Everything is a draft: the store is
 * written only by "Применить", so "Отмена" always restores the old range.
 * The active boundary is visible before the tap, and month navigation is free.
 */
export function PeriodSheet({ startDate, endDate, today, onApply, onClose }: PeriodSheetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();

  const [draftStart, setDraftStart] = useState(startDate);
  const [draftEnd, setDraftEnd] = useState(endDate);
  const [active, setActive] = useState<Boundary>('start');
  const [visibleMonth, setVisibleMonth] = useState<Dayjs>(() =>
    dayjs(startDate).startOf('month'),
  );

  const weeks = useMemo(() => buildMonthWeeks(visibleMonth), [visibleMonth]);
  const days = inclusiveDays(draftStart, draftEnd);
  const activeValue = active === 'start' ? draftStart : draftEnd;

  const pickDay = (iso: string) => {
    hapticSelection();
    if (active === 'start') {
      setDraftStart(iso);
      // Crossing the opposite edge explicitly moves it instead of silently
      // keeping an inverted range (#11).
      if (iso > draftEnd) {
        setDraftEnd(iso);
      }
    } else {
      setDraftEnd(iso);
      if (iso < draftStart) {
        setDraftStart(iso);
      }
    }
  };

  const applyPreset = (preset: Preset) => {
    hapticSelection();
    if (preset === 'month') {
      const first = dayjs(today).startOf('month');
      setDraftStart(toISODate(first));
      setDraftEnd(toISODate(first.endOf('month')));
      setVisibleMonth(first);
      return;
    }
    // "С сегодня" keeps the current duration and only moves the window.
    const span =
      preset === 'today' ? inclusiveDays(draftStart, draftEnd) : Number(preset);
    setDraftStart(today);
    setDraftEnd(periodEnd(today, span));
    setVisibleMonth(dayjs(today).startOf('month'));
  };

  const changeMonth = (delta: number) => {
    hapticSelection();
    setVisibleMonth((current) => current.add(delta, 'month'));
  };

  const renderDay = (cell: CalendarDay) => {
    const isStart = cell.iso === draftStart;
    const isEnd = cell.iso === draftEnd;
    const inRange = cell.iso >= draftStart && cell.iso <= draftEnd;
    const isToday = cell.iso === today;

    return (
      <Pressable
        key={cell.iso}
        onPress={() => pickDay(cell.iso)}
        style={styles.cell}
        accessibilityRole="button"
        accessibilityLabel={`${formatDayMonth(cell.iso)}${isStart ? ', начало' : ''}${isEnd ? ', конец' : ''}`}
        accessibilityState={{ selected: cell.iso === activeValue }}
      >
        {inRange ? <View style={styles.band} /> : null}
        {isEnd ? (
          <View style={[styles.day, styles.endCapsule]}>
            <Text style={styles.dayTextOnAccent}>{cell.day}</Text>
          </View>
        ) : (
          <View
            style={[
              styles.day,
              isStart && styles.dayStart,
              isToday && !isStart && styles.dayToday,
              cell.iso === activeValue && styles.dayActive,
            ]}
          >
            <Text
              style={[
                styles.dayText,
                inRange && styles.dayTextActive,
                isStart && styles.dayTextStart,
                cell.iso === activeValue && styles.dayTextActiveStrong,
              ]}
            >
              {cell.day}
            </Text>
          </View>
        )}
      </Pressable>
    );
  };

  return (
    <Modal visible transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть редактирование периода"
        />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
          <GlassBackdrop tone="sheet" radius={theme.sheetRadius} />
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={styles.overline}>ПЕРИОД</Text>
              <Text style={styles.title}>Изменить период</Text>
            </View>
            <Pressable
              onPress={onClose}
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
            <ChoiceChips options={PRESETS} value={null} onChange={applyPreset} />

            <View style={styles.boundaries}>
              <Pressable
                onPress={() => {
                  hapticSelection();
                  setActive('start');
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active === 'start' }}
                accessibilityLabel={`Начало периода ${formatDayMonth(draftStart)}`}
                style={[
                  styles.boundary,
                  active === 'start' && styles.boundaryActive,
                ]}
              >
                <Text style={styles.boundaryLabel}>НАЧАЛО</Text>
                <Text style={styles.boundaryValue}>{formatDayMonth(draftStart)}</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticSelection();
                  setActive('end');
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active === 'end' }}
                accessibilityLabel={`Конец периода ${formatDayMonth(draftEnd)}`}
                style={[styles.boundary, active === 'end' && styles.boundaryActive]}
              >
                <Text style={styles.boundaryLabel}>КОНЕЦ</Text>
                <Text style={styles.boundaryValue}>{formatDayMonth(draftEnd)}</Text>
              </Pressable>
            </View>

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

            {weeks.map((week, weekIndex) => (
              <View key={`week-${weekIndex}`} style={styles.week}>
                {week.map((cell, indexInWeek) =>
                  cell ? (
                    renderDay(cell)
                  ) : (
                    <View key={`empty-${weekIndex}-${indexInWeek}`} style={styles.cell} />
                  ),
                )}
              </View>
            ))}
          </ScrollView>

          <View style={styles.footer}>
            <Text style={styles.footerLabel}>
              {formatDayMonth(draftStart)} — {formatDayMonth(draftEnd)} · {formatDays(days)}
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
                onPress={() => {
                  hapticSelection();
                  onApply(draftStart, draftEnd);
                }}
                accessibilityRole="button"
                style={({ pressed }) => [styles.apply, pressed && styles.pressed]}
              >
                <Text style={styles.applyText}>Применить</Text>
              </Pressable>
            </View>
          </View>
        </View>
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
      maxHeight: '92%',
      borderTopLeftRadius: theme.variant === 'glass' ? theme.sheetRadius : radius.xl,
      borderTopRightRadius: theme.variant === 'glass' ? theme.sheetRadius : radius.xl,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorderStrong,
      backgroundColor:
        theme.variant === 'mono'
          ? theme.colors.monoSheet
          : theme.variant === 'glass'
            ? 'transparent'
            : theme.colors.sheetSurface,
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
      gap: 2,
    },
    overline: {
      ...typography.overline,
      fontSize: 10,
      letterSpacing: 1.2,
      color: theme.colors.textMuted,
    },
    title: {
      ...typography.headline,
      fontSize: 19,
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
    boundaries: {
      flexDirection: 'row',
      gap: spacing.xs,
    },
    boundary: {
      flex: 1,
      minHeight: 44,
      justifyContent: 'center',
      gap: 2,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: theme.colors.controlEdge,
      backgroundColor: theme.colors.controlFill,
    },
    boundaryActive: {
      borderColor: theme.variant === 'mono' ? theme.colors.monoRingArc : theme.colors.accent,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoInput : theme.colors.accentSoft,
    },
    boundaryLabel: {
      ...typography.overline,
      fontSize: 9.5,
      letterSpacing: 1,
      color: theme.colors.textMuted,
    },
    boundaryValue: {
      ...typography.headline,
      fontSize: 16,
      color: theme.colors.textPrimary,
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
      borderColor: theme.colors.controlEdge,
      backgroundColor: theme.colors.controlFill,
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
    day: {
      minWidth: 34,
      minHeight: 34,
      paddingHorizontal: 4,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayStart: {
      borderWidth: 1.5,
      borderColor: theme.variant === 'mono' ? theme.colors.monoRingArc : theme.colors.accent,
    },
    dayToday: {
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoRingArc : theme.colors.glassBorderStrong,
    },
    dayActive: {
      backgroundColor:
        theme.variant === 'mono' ? 'transparent' : theme.colors.accentSoft,
      borderWidth: theme.variant === 'mono' ? 1 : 0,
      borderColor: theme.colors.monoRingArc,
    },
    endCapsule: {
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accent,
    },
    dayText: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.colors.textMuted,
    },
    dayTextActive: {
      color: theme.colors.textPrimary,
    },
    dayTextStart: {
      color: theme.variant === 'mono' ? theme.colors.textPrimary : theme.colors.accent,
      fontWeight: '700',
    },
    dayTextActiveStrong: {
      color: theme.variant === 'mono' ? theme.colors.textPrimary : theme.colors.accent,
      fontWeight: '800',
    },
    dayTextOnAccent: {
      fontSize: 14,
      fontWeight: '800',
      color: theme.variant === 'mono' ? theme.colors.monoPrimaryInk : theme.colors.textOnAccent,
      letterSpacing: -0.2,
    },
    footer: {
      gap: spacing.xs,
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
    footerLabel: {
      ...typography.body,
      fontSize: 14,
      color: theme.colors.textSecondary,
    },
    footerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    cancel: {
      height: 48,
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: theme.colors.controlEdge,
      backgroundColor: theme.colors.controlFill,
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
