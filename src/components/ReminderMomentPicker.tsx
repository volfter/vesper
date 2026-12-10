import { X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';

import { normalizeReminderTime } from '@/storage/settingsStore';
import type { Theme } from '@/theme';
import { radius, sheetFrame, spacing, typography, useResponsive } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

import { AnimatedDialog } from './AnimatedSheet';

interface ReminderMomentPickerProps {
  visible: boolean;
  /** Current clock, "HH:mm"; the wheel opens on that hour and minute. */
  value: string;
  onCancel: () => void;
  onConfirm: (value: string) => void;
}

/** One wheel row; the centre band is exactly one row tall. */
const ROW_HEIGHT = 40;
/** Three rows visible keep the whole sheet under 360px on any screen. */
const WHEEL_HEIGHT = ROW_HEIGHT * 3 + 30;
/** Half a row above and below keeps the first and last option centred. */
const EDGE_PADDING = (WHEEL_HEIGHT - ROW_HEIGHT) / 2;
/** Five-minute steps keep the minute column short and easy to flick. */
const MINUTE_STEP = 5;
const HOURS = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 / MINUTE_STEP }, (_, index) =>
  String(index * MINUTE_STEP).padStart(2, '0'),
);
const TIME_PRESETS = ['09:00', '12:00', '18:00', '21:00'] as const;
/** Wait for the wheel to rest before reading the row under the band. */
const SETTLE_MS = 120;

type Column = 'hour' | 'minute';

/**
 * Splits a stored clock into wheel positions, rounding odd minutes to the
 * five-minute step. `00:30` stays `00:30`: midnight is never a fallback.
 */
export function wheelClock(value: string): { hour: string; minute: string } {
  const clock = normalizeReminderTime(value) ?? '09:00';
  const [rawHour = '9', rawMinute = '0'] = clock.split(':');
  const total = Number(rawHour) * 60 + Number(rawMinute);
  const snapped = (Math.round(total / MINUTE_STEP) * MINUTE_STEP) % (24 * 60);
  return {
    hour: String(Math.floor(snapped / 60)).padStart(2, '0'),
    minute: String(snapped % 60).padStart(2, '0'),
  };
}

/**
 * Compact time sheet (#9): four quick clocks above a two-column `ЧЧ : ММ`
 * wheel, so the picker no longer opens a 24-button hour grid on a phone.
 * The same sheet runs on iOS, Android and web — one control, one theme.
 */
export function ReminderMomentPicker(props: ReminderMomentPickerProps) {
  // Each opening mounts a fresh wheel built from the value the parent holds,
  // so no effect has to copy props into state.
  return props.visible ? <TimeWheelSheet {...props} /> : null;
}

/** Centres a column on `index`; a missing node (tests, early paint) is fine. */
function scrollColumnTo(node: ScrollViewInstance | null, index: number, animated: boolean): void {
  if (node !== null && typeof node.scrollTo === 'function') {
    node.scrollTo({ y: Math.max(0, index) * ROW_HEIGHT, animated });
  }
}

function TimeWheelSheet({ value, onCancel, onConfirm }: ReminderMomentPickerProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const [clock, setClock] = useState(() => wheelClock(value));
  const hourIndex = Math.max(0, HOURS.indexOf(clock.hour));
  const minuteIndex = Math.max(0, MINUTES.indexOf(clock.minute));

  const hourRef = useRef<ScrollViewInstance>(null);
  const minuteRef = useRef<ScrollViewInstance>(null);
  const hourTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const minuteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The mount value only seeds the first scroll; later renders read `clock`.
  const initial = useRef({ hour: hourIndex, minute: minuteIndex });

  const refFor = (column: Column) => (column === 'hour' ? hourRef : minuteRef);

  const centerColumn = useCallback((column: Column) => {
    scrollColumnTo(refFor(column).current, initial.current[column], false);
  }, []);

  // Layout lands a frame after mount; content-size changes also re-centre, so
  // the wheel never opens on 00 when the value is another hour.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      centerColumn('hour');
      centerColumn('minute');
    });
    return () => cancelAnimationFrame(frame);
  }, [centerColumn]);

  useEffect(() => () => {
    if (hourTimer.current) clearTimeout(hourTimer.current);
    if (minuteTimer.current) clearTimeout(minuteTimer.current);
  }, []);

  /** The row resting under the band becomes the picked value. */
  const settle = useCallback((column: Column, offsetY: number) => {
    const options = column === 'hour' ? HOURS : MINUTES;
    const index = Math.min(options.length - 1, Math.max(0, Math.round(offsetY / ROW_HEIGHT)));
    const next = options[index];
    if (next === undefined) {
      return;
    }
    setClock((current) => {
      const picked = column === 'hour' ? current.hour : current.minute;
      if (picked === next) {
        return current;
      }
      return column === 'hour' ? { ...current, hour: next } : { ...current, minute: next };
    });
    // Browsers do not snap on their own: re-align after a wheel scroll, but
    // never during native momentum.
    if (Platform.OS === 'web') {
      scrollColumnTo(refFor(column).current, index, true);
    }
  }, []);

  const scheduleSettle = (column: Column, offsetY: number) => {
    const timer = refFor(column) === hourRef ? hourTimer : minuteTimer;
    if (timer.current) {
      clearTimeout(timer.current);
    }
    timer.current = setTimeout(() => settle(column, offsetY), SETTLE_MS);
  };

  const settleNow = (column: Column, offsetY: number) => {
    const timer = refFor(column) === hourRef ? hourTimer : minuteTimer;
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    settle(column, offsetY);
  };

  const pick = (column: Column, option: string, index: number) => {
    hapticSelection();
    setClock((current) => (
      column === 'hour' ? { ...current, hour: option } : { ...current, minute: option }
    ));
    // Tapping a neighbour rolls the wheel to it, which makes mouse use sane.
    scrollColumnTo(refFor(column).current, index, true);
  };

  const renderColumn = (column: Column, options: readonly string[], activeIndex: number) => (
    <ScrollView
      ref={refFor(column)}
      style={styles.column}
      contentContainerStyle={styles.columnContent}
      showsVerticalScrollIndicator={false}
      snapToInterval={ROW_HEIGHT}
      decelerationRate="fast"
      scrollEventThrottle={16}
      onContentSizeChange={() => centerColumn(column)}
      onScroll={(event) => scheduleSettle(column, event.nativeEvent.contentOffset.y)}
      onMomentumScrollEnd={(event) => settleNow(column, event.nativeEvent.contentOffset.y)}
    >
      {options.map((option, optionIndex) => {
        const isActive = optionIndex === activeIndex;
        return (
          <Pressable
            key={option}
            onPress={() => pick(column, option, optionIndex)}
            accessibilityRole="button"
            accessibilityLabel={`${column === 'hour' ? 'Часы' : 'Минуты'} ${option}`}
            accessibilityState={{ selected: isActive }}
            style={styles.row}
          >
            <Text style={[styles.rowText, isActive && styles.rowTextActive]}>{option}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );

  const submit = () => {
    hapticSelection();
    onConfirm(`${clock.hour}:${clock.minute}`);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <View style={[styles.overlay, { padding: responsive.gutter }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onCancel}
          accessibilityRole="button"
          accessibilityLabel="Закрыть выбор"
        />
        <AnimatedDialog style={[sheetFrame(responsive, 340), styles.card]}>
          <View style={styles.header}>
            <Text style={styles.title}>Время напоминания</Text>
            <Pressable
              onPress={onCancel}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Закрыть"
              style={({ pressed }) => [styles.close, pressed && styles.pressed]}
            >
              <X size={16} color={theme.colors.textSecondary} strokeWidth={2.4} />
            </Pressable>
          </View>

          <View style={styles.presets}>
            {TIME_PRESETS.map((preset) => {
              const isActive = preset === `${clock.hour}:${clock.minute}`;
              return (
                <Pressable
                  key={preset}
                  onPress={() => {
                    hapticSelection();
                    onConfirm(preset);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={preset}
                  accessibilityState={{ selected: isActive }}
                  style={({ pressed }) => [
                    styles.chip,
                    isActive && styles.chipActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.chipText, isActive && styles.chipTextActive]}>
                    {preset}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.wheel}>
            <View pointerEvents="none" style={styles.band} />
            {renderColumn('hour', HOURS, hourIndex)}
            <Text style={styles.colon}>:</Text>
            {renderColumn('minute', MINUTES, minuteIndex)}
          </View>

          <View style={styles.actions}>
            <Pressable
              onPress={onCancel}
              accessibilityRole="button"
              style={({ pressed }) => [styles.ghostButton, pressed && styles.pressed]}
            >
              <Text style={styles.ghostText}>Отмена</Text>
            </Pressable>
            <Pressable
              onPress={submit}
              accessibilityRole="button"
              accessibilityLabel="Готово"
              style={({ pressed }) => [styles.applyButton, pressed && styles.pressed]}
            >
              <Text style={styles.applyButtonText}>Готово</Text>
            </Pressable>
          </View>
        </AnimatedDialog>
      </View>
    </Modal>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.overlay,
    },
    card: {
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: theme.cardRadius,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorderStrong,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoSheet : theme.colors.sheetSurface,
      ...theme.shadows.card,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
    },
    title: {
      flexShrink: 1,
      ...typography.headline,
      fontSize: 16,
      color: theme.colors.textPrimary,
    },
    close: {
      width: 32,
      height: 32,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.sm,
    },
    presets: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    chip: {
      height: 36,
      justifyContent: 'center',
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.controlEdge,
      backgroundColor: theme.colors.controlFill,
    },
    chipActive: {
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accentBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accentSoft,
    },
    chipText: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    chipTextActive: {
      color: theme.variant === 'mono' ? theme.colors.monoPrimaryInk : theme.colors.accent,
    },
    /** Fixed height, so the actions row never leaves the screen. */
    wheel: {
      height: WHEEL_HEIGHT,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    /** The selection stripe behind the resting row. */
    band: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: EDGE_PADDING,
      height: ROW_HEIGHT,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surfaceAlt,
    },
    column: {
      width: 72,
      height: WHEEL_HEIGHT,
    },
    columnContent: {
      paddingVertical: EDGE_PADDING,
    },
    row: {
      height: ROW_HEIGHT,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rowText: {
      fontSize: 22,
      fontWeight: '600',
      fontVariant: ['tabular-nums'],
      color: theme.colors.textMuted,
    },
    rowTextActive: {
      color: theme.colors.textPrimary,
    },
    colon: {
      fontSize: 20,
      fontWeight: '600',
      color: theme.colors.textMuted,
      paddingHorizontal: 2,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    ghostButton: {
      flex: 1,
      height: 46,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorder,
      backgroundColor: 'transparent',
    },
    ghostText: {
      ...typography.label,
      fontSize: 13,
      color: theme.colors.textSecondary,
    },
    applyButton: {
      flex: 1,
      height: 46,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: theme.controlRadius,
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accent,
    },
    applyButtonText: {
      fontSize: 13.5,
      fontWeight: '700',
      color: theme.variant === 'mono' ? theme.colors.monoPrimaryInk : theme.colors.textOnAccent,
    },
    pressed: {
      opacity: 0.7,
    },
  });
