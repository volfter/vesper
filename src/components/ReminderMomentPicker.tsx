import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';

import { normalizeReminderTime } from '@/storage/settingsStore';
import { useWebScrollEnhancements } from '@/hooks/useWebScrollEnhancements';
import type { Theme } from '@/theme';
import { sheetFrame, spacing, useResponsive } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

import { AnimatedDialog } from './AnimatedSheet';
import { AppButton } from './AppButton';
import { ChoiceChip } from './ChoiceChip';
import { SheetHeader } from './SheetHeader';

interface ReminderMomentPickerProps {
  visible: boolean;
  /** Текущие часы, "HH:mm"; колесо открывается на этом часе и минуте. */
  value: string;
  onCancel: () => void;
  onConfirm: (value: string) => void;
}

/** Одна строка колеса; центральная полоса ровно в одну строку. */
const ROW_HEIGHT = 40;
/** Три видимых строки держат всю шторку ниже 360px на любом экране. */
const WHEEL_HEIGHT = ROW_HEIGHT * 3 + 30;
/** По половине строки сверху и снизу, чтобы первый и последний вариант были по центру. */
const EDGE_PADDING = (WHEEL_HEIGHT - ROW_HEIGHT) / 2;
/** Шаг пять минут держит колонку минут короткой и удобной для прокрутки. */
const MINUTE_STEP = 5;
const HOURS = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 / MINUTE_STEP }, (_, index) =>
  String(index * MINUTE_STEP).padStart(2, '0'),
);
const TIME_PRESETS = ['09:00', '12:00', '18:00', '21:00'] as const;
/** Ждём, пока колесо остановится, прежде чем читать строку под полосой. */
const SETTLE_MS = 120;

type Column = 'hour' | 'minute';

/**
 * Делит сохранённые часы на позиции колеса, округляя нечётные минуты до шага
 * пять минут. `00:30` остаётся `00:30`: полночь никогда не становится запасным значением.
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
 * Компактная шторка времени (#9): четыре быстрых часа над двухколоночным колесом
 * `ЧЧ : ММ`, так что выбор больше не открывает на телефоне сетку из 24 кнопок.
 * Та же шторка работает на iOS, Android и вебе — один контрол, одна тема.
 */
export function ReminderMomentPicker(props: ReminderMomentPickerProps) {
  // Каждое открытие монтирует свежее колесо из значения, которое держит родитель,
  // так что эффекту не нужно копировать пропсы в состояние.
  return props.visible ? <TimeWheelSheet {...props} /> : null;
}

/** Центрирует колонку на `index`; отсутствующий узел (тесты, ранний кадр) не проблема. */
function scrollColumnTo(node: ScrollViewInstance | null, index: number, animated: boolean): void {
  if (node !== null && typeof node.scrollTo === 'function') {
    node.scrollTo({ y: Math.max(0, index) * ROW_HEIGHT, animated });
  }
}

function TimeWheelSheet({ value, onCancel, onConfirm }: ReminderMomentPickerProps) {
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const [clock, setClock] = useState(() => wheelClock(value));
  const hourIndex = Math.max(0, HOURS.indexOf(clock.hour));
  const minuteIndex = Math.max(0, MINUTES.indexOf(clock.minute));

  const hourRef = useRef<ScrollViewInstance>(null);
  const minuteRef = useRef<ScrollViewInstance>(null);
  const attachHourScroll = useWebScrollEnhancements('vertical');
  const attachMinuteScroll = useWebScrollEnhancements('vertical');
  const setHourRef = useCallback((instance: ScrollViewInstance | null) => {
    hourRef.current = instance;
    attachHourScroll(instance);
  }, [attachHourScroll]);
  const setMinuteRef = useCallback((instance: ScrollViewInstance | null) => {
    minuteRef.current = instance;
    attachMinuteScroll(instance);
  }, [attachMinuteScroll]);
  const hourTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const minuteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Значение при монтировании только задаёт первый скролл; дальше рендеры читают `clock`.
  const initial = useRef({ hour: hourIndex, minute: minuteIndex });

  const refFor = (column: Column) => (column === 'hour' ? hourRef : minuteRef);

  const centerColumn = useCallback((column: Column) => {
    scrollColumnTo(refFor(column).current, initial.current[column], false);
  }, []);

  // Layout приходит на кадр позже монтирования; изменение размера контента тоже перецентрирует, так
  // что колесо никогда не откроется на 00, когда значение — другой час.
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

  /** Строка, остановившаяся под полосой, становится выбранным значением. */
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
    // Браузеры сами не привязываются: выравниваем после прокрутки колеса, но
    // никогда во время нативного инерционного скролла.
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
    // Тап по соседнему варианту прокручивает колесо к нему — так и мышью пользоваться можно.
    scrollColumnTo(refFor(column).current, index, true);
  };

  const renderColumn = (column: Column, options: readonly string[], activeIndex: number) => (
    <ScrollView
      ref={column === 'hour' ? setHourRef : setMinuteRef}
      style={styles.column}
      contentContainerStyle={styles.columnContent}
      showsVerticalScrollIndicator={false}
      snapToInterval={ROW_HEIGHT}
      decelerationRate="fast"
      nestedScrollEnabled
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
        <AnimatedDialog
          style={[
            sheetFrame(responsive, 340),
            styles.card,
            { maxHeight: responsive.sheetMaxHeight },
          ]}
        >
          <SheetHeader title="Время напоминания" onClose={onCancel} />

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
          >
            <View style={styles.presets}>
              {TIME_PRESETS.map((preset) => {
                const isActive = preset === `${clock.hour}:${clock.minute}`;
                return (
                  <ChoiceChip
                    key={preset}
                    label={preset}
                    selected={isActive}
                    accessibilityLabel={preset}
                    onPress={() => onConfirm(preset)}
                  />
                );
              })}
            </View>

            <View style={styles.wheel}>
              <View pointerEvents="none" style={styles.band} />
              {renderColumn('hour', HOURS, hourIndex)}
              <Text style={styles.colon}>:</Text>
              {renderColumn('minute', MINUTES, minuteIndex)}
            </View>
          </ScrollView>

          <View style={styles.actions}>
            <AppButton
              variant="secondary"
              flex
              label="Отмена"
              onPress={onCancel}
            />
            <AppButton
              variant="primary"
              flex
              label="Готово"
              onPress={submit}
              accessibilityLabel="Готово"
            />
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
      minHeight: 0,
      padding: spacing.md,
      borderRadius: theme.cardRadius,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorderStrong,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoSheet : theme.colors.sheetSurface,
      ...theme.shadows.card,
    },
    body: {
      flexShrink: 1,
      minHeight: 0,
    },
    bodyContent: {
      gap: spacing.sm,
    },
    presets: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    /** Фиксированная высота, чтобы ряд действий никогда не уходил с экрана. */
    wheel: {
      height: WHEEL_HEIGHT,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    /** Полоса выделения за строкой в покое. */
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
    pressed: {
      opacity: 0.7,
    },
  });
