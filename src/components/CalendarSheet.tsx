import dayjs, { type Dayjs } from 'dayjs';
import { ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { DateMark } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import { MIN_TOUCH, glassBackdropFilter, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { DateRange } from '@/utils/dateEngine';
import { formatDayMonth, formatMonthTitle } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

import { GlassBackdrop } from './GlassSurface';
import { PeriodCalendar } from './PeriodCalendar';

interface CalendarSheetProps {
  today: string;
  range: DateRange;
  marks: ReadonlyMap<string, DateMark>;
  /** Day picked as the feed filter; `null` shows the whole period. */
  selectedDate: string | null;
  onSelectDate: (iso: string) => void;
  onClearSelection: () => void;
  onClose: () => void;
}

/**
 * The full month behind the calendar button of the period row: charge load,
 * receipt markers and a day filter for the feed. Tapping a day only moves the
 * filter — the sheet stays open, so several days can be inspected in a row;
 * "Готово" closes it and the feed header keeps the picked day as a chip.
 */
export function CalendarSheet({
  today,
  range,
  marks,
  selectedDate,
  onSelectDate,
  onClearSelection,
  onClose,
}: CalendarSheetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();

  const [visibleMonth, setVisibleMonth] = useState<Dayjs>(() =>
    dayjs(selectedDate ?? today).startOf('month'),
  );
  const monthIso = useMemo(() => visibleMonth.format('YYYY-MM-DD'), [visibleMonth]);

  const changeMonth = (delta: number) => {
    hapticSelection();
    setVisibleMonth((current) => current.add(delta, 'month'));
  };

  return (
    <Modal visible transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть календарь"
        />

        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
          <GlassBackdrop tone="sheet" radius={theme.sheetRadius} />
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={styles.overline}>КАЛЕНДАРЬ</Text>
              <Text style={styles.title}>Дни периода</Text>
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

          <View style={styles.monthRow}>
            <Pressable
              onPress={() => changeMonth(-1)}
              accessibilityRole="button"
              accessibilityLabel="Предыдущий месяц"
              style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
            >
              <ChevronLeft size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />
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
              <Text style={styles.monthTitle}>{formatMonthTitle(monthIso)}</Text>
            </Pressable>
            <Pressable
              onPress={() => changeMonth(1)}
              accessibilityRole="button"
              accessibilityLabel="Следующий месяц"
              style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
            >
              <ChevronRight size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />
            </Pressable>
          </View>

          <PeriodCalendar
            anchor={monthIso}
            today={today}
            range={range}
            marks={marks}
            selectedDate={selectedDate}
            onSelectDate={onSelectDate}
          />

          <View style={styles.legend}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.legendCharge]} />
              <Text style={styles.legendText}>к оплате</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.legendIncome]} />
              <Text style={styles.legendText}>поступление</Text>
            </View>
            <Text style={styles.hint} numberOfLines={1}>
              {selectedDate ? formatDayMonth(selectedDate) : 'Выберите день'}
            </Text>
          </View>

          <View style={styles.footer}>
            {selectedDate ? (
              <Pressable
                onPress={() => {
                  hapticSelection();
                  onClearSelection();
                  onClose();
                }}
                accessibilityRole="button"
                accessibilityLabel="Показать весь период"
                style={({ pressed }) => [styles.ghost, pressed && styles.pressed]}
              >
                <Text style={styles.ghostText}>Весь период</Text>
              </Pressable>
            ) : (
              <View style={styles.ghostSpacer} />
            )}
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Готово, закрыть календарь"
              style={({ pressed }) => [styles.done, pressed && styles.pressed]}
            >
              <Text style={styles.doneText}>Готово</Text>
            </Pressable>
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
      width: '100%',
      maxWidth: 480,
      alignSelf: 'center',
      gap: spacing.sm,
      paddingTop: spacing.md,
      paddingHorizontal: spacing.lg,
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
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.controlEdge,
      backgroundColor: theme.colors.controlFill,
    },
    monthRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    navButton: {
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      borderRadius: radius.pill,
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
    legend: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingTop: spacing.xs,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.divider,
    },
    legendItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    legendDot: {
      width: 5,
      height: 5,
      borderRadius: 2.5,
    },
    legendCharge: {
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoDotAccent : theme.colors.accent,
    },
    legendIncome: {
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoRingTrack : theme.colors.emerald,
    },
    legendText: {
      ...typography.caption,
      fontSize: 11,
      color: theme.colors.textSecondary,
    },
    hint: {
      ...typography.caption,
      flex: 1,
      textAlign: 'right',
      fontSize: 11,
      color: theme.colors.textMuted,
    },
    footer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingTop: spacing.xs,
    },
    ghost: {
      minHeight: MIN_TOUCH,
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.controlEdge,
      backgroundColor: theme.colors.controlFill,
    },
    ghostSpacer: {
      flex: 1,
    },
    ghostText: {
      ...typography.label,
      fontSize: 13,
      color: theme.colors.textSecondary,
    },
    done: {
      flex: 1,
      minHeight: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accentBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accentSoft,
    },
    doneText: {
      ...typography.label,
      fontSize: 14,
      fontWeight: '800',
      color: theme.variant === 'mono' ? theme.colors.monoPrimaryInk : theme.colors.accent,
    },
    pressed: {
      opacity: 0.7,
    },
  });
