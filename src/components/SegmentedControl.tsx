import { useEffect, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';

import type { Theme } from '@/theme';
import { useWebScrollEnhancements } from '@/hooks/useWebScrollEnhancements';
import { MIN_TOUCH, radius, spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

import { ChoiceChip } from './ChoiceChip';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  accessibilityLabel?: string;
  /** Маленькая изумрудная точка перед подписью: пресеты, зависящие от поступлений. */
  dot?: boolean;
}

interface SegmentedControlProps<T extends string> {
  compact?: boolean;
  /**
   * Равные ячейки на более мягкой дорожке поверхности: короткие подписи
   * поровну делят строку с удобными отступами, сохраняя полную ширину текста.
   */
  equal?: boolean;
  accessibilityLabel?: string;
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

/** Измеренный контентный бокс одного сегмента внутри дорожки. */
interface SegmentBox {
  x: number;
  width: number;
}

/**
 * Переключатель-пилюля для типа суммы, типа расписания и вида записи.
 *
 * Каждая вкладка имеет размер своей подписи, а строка распределяет свободное
 * место, так что «Поступления» никогда не обрезается ни на одном экране;
 * равный режим поровну делит строку между короткими подписями. Активная пилюля —
 * плоская плашка, привязанная к измеренному боксу выбранной вкладки: тап
 * перерисовывает строку за один кадр, без скольжения и кросс-фейда.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  compact = false,
  equal = false,
  accessibilityLabel,
}: SegmentedControlProps<T>) {
  const styles = useThemedStyles(createStyles);
  const theme = useTheme();
  /** Компактные чипы парят на своей заливке; полоса закрепляет одну плашку. */
  const isSliding = !compact;
  /** Тёплая бумага: одна внешняя чернильная рамка и жирная только активная подпись. */
  const isLightMinimal = theme.id === 'light-minimal';
  /** Vellum: активный сегмент — чистый сосновый контур над голой дорожкой. */
  const isVellum = theme.id === 'vellum';

  const [boxes, setBoxes] = useState<Record<string, SegmentBox>>({});
  /** У плашки нет своего состояния: она копирует бокс выбранной вкладки. */
  const activeBox = boxes[value];

  /** Каждая вкладка сообщает бокс, который должна покрыть плашка. */
  const measureTab = (key: string) => (event: LayoutChangeEvent) => {
    const { x, width } = event.nativeEvent.layout;
    setBoxes((current) => {
      const box = current[key];
      return box && box.x === x && box.width === width ? current : { ...current, [key]: { x, width } };
    });
  };

  return (
    <View
      style={[
        styles.track,
        compact && styles.trackCompact,
        equal && styles.trackEqual,
        isLightMinimal && !compact && styles.trackPaper,
      ]}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
    >
      <View
        style={[
          styles.trackRow,
          compact && styles.trackRowCompact,
        ]}
      >
        {isSliding && activeBox && !isLightMinimal ? (
          <View
            pointerEvents="none"
            style={[
              styles.plate,
              isVellum && styles.plateVellum,
              { left: activeBox.x, width: activeBox.width },
            ]}
          />
        ) : null}

        {options.map((option) => {
          const isActive = option.value === value;
          return (
            <Pressable
              key={option.value}
              onPress={() => {
                hapticSelection();
                onChange(option.value);
              }}
              onLayout={isSliding ? measureTab(option.value) : undefined}
              accessibilityRole="tab"
              accessibilityLabel={option.accessibilityLabel}
              accessibilityState={{ selected: isActive }}
              aria-selected={isActive}
              style={[
                styles.segment,
                !compact && styles.segmentCell,
                equal && !compact && styles.segmentEqual,
                compact && styles.segmentCompact,
                isLightMinimal && styles.segmentPaper,
                compact && isActive && !isLightMinimal && styles.segmentActive,
                compact && isActive && isVellum && styles.segmentActiveVellum,
              ]}
            >
              {isLightMinimal ? (
                /* Крафтовый блокнот: выбранная вкладка носит чёткое чернильное подчёркивание
                   под подписью; внешняя чернильная рамка остаётся единственной границей. */
                <View style={styles.paperLabelStack}>
                  <Text
                    style={[
                      styles.segmentLabel,
                      styles.segmentLabelPaper,
                      compact && styles.segmentLabelCompact,
                      isActive && styles.segmentLabelActivePaper,
                    ]}
                  >
                    {option.label}
                  </Text>
                  {isActive ? (
                    <View pointerEvents="none" style={styles.paperUnderline} />
                  ) : null}
                </View>
              ) : (
                <Text
                  style={[
                    styles.segmentLabel,
                    isVellum && styles.segmentLabelVellum,
                    compact && styles.segmentLabelCompact,
                    isActive && styles.segmentLabelActive,
                    isActive && isVellum && styles.segmentLabelActiveVellum,
                  ]}
                >
                  {option.label}
                </Text>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

interface ChoiceChipsProps<T extends string> {
  options: readonly SegmentOption<T>[];
  /** `null` рисует все чипы невыбранными — для разовых действий вроде пресетов. */
  value: T | null;
  onChange: (value: T) => void;
}

/** Чипы с переносом для вариантов, которые не влезают в одну строку на маленьких экранах. */
export function ChoiceChips<T extends string>({ options, value, onChange }: ChoiceChipsProps<T>) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.chips}>
      {options.map((option) => (
        <ChoiceChip
          key={option.value}
          label={option.label}
          selected={option.value === value}
          dot={option.dot === true}
          accessibilityLabel={option.accessibilityLabel}
          onPress={() => onChange(option.value)}
        />
      ))}
    </View>
  );
}

interface SlidingChoiceChipsProps<T extends string> extends ChoiceChipsProps<T> {
  open: boolean;
  progress: Animated.Value;
  maxWidth: number;
  accessibilityLabel: string;
}

/** Один обратимый таймлайн для размеров полосы и её стрелки направления. */
export function useChoiceChipsAnimation(open: boolean) {
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: open ? 1 : 0,
      duration: 190,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [open, progress]);

  return progress;
}

/** Растягивается в свободное место слева от фиксированных правых контролов. */
export function SlidingChoiceChips<T extends string>({
  open, progress, maxWidth, options, value, onChange, accessibilityLabel,
}: SlidingChoiceChipsProps<T>) {
  const styles = useThemedStyles(createStyles);
  const [contentWidth, setContentWidth] = useState(0);
  const attachScroll = useWebScrollEnhancements('horizontal');
  // Ограничиваем цель до интерполяции, чтобы узкие layout не обрезали
  // горизонтальную анимацию раньше времени, пока высота и стрелка ещё двигаются.
  const expandedWidth = Math.min(contentWidth, Math.max(0, maxWidth));

  return (
    <Animated.View
      style={[styles.slidingStrip, {
        width: progress.interpolate({ inputRange: [0, 1], outputRange: [0, expandedWidth] }),
        height: progress.interpolate({ inputRange: [0, 1], outputRange: [0, MIN_TOUCH] }),
      }]}
      pointerEvents={open ? 'auto' : 'none'}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
    >
      <ScrollView
        ref={attachScroll}
        horizontal
        nestedScrollEnabled={true}
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        accessibilityLabel={accessibilityLabel}
        style={styles.slidingScroll}
        contentContainerStyle={styles.slidingChips}
        onContentSizeChange={(width) => setContentWidth(width)}
      >
        {options.map((option) => (
          <ChoiceChip
            key={option.value}
            size="sm"
            label={option.label}
            selected={option.value === value}
            disabled={!open}
            accessibilityLabel={option.accessibilityLabel ?? option.label}
            onPress={() => onChange(option.value)}
          />
        ))}
      </ScrollView>
    </Animated.View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    slidingStrip: {
      minWidth: 0,
      flexShrink: 1,
      justifyContent: 'center',
      overflow: 'hidden',
    },
    slidingScroll: {
      height: MIN_TOUCH,
      flexGrow: 0,
      flexShrink: 0,
    },
    slidingChips: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      /** Чипы 30 px стоят по центру внутри полосы 44 px и держат цель касания 44 px. */
      paddingVertical: 7,
    },
    track: {
      /** Полоса на всю ширину: три сегмента делят одну строку на любом экране. */
      width: '100%',
      height: 44,
      flexDirection: 'row',
      alignItems: 'center',
      /** Глоток воздуха 4 px со всех сторон, чтобы капсула не касалась стенок. */
      padding: spacing.xxs,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.fieldEdge,
      backgroundColor: theme.colors.fieldFill,
    },
    /**
     * Полоса карточки: более мягкая дорожка поверхности под сегментами. Высота
     * 38 px с зазором 3 px оставляет ячейки 32 px, так что переключатель остаётся компактным.
     */
    trackEqual: {
      height: 38,
      padding: 3,
      backgroundColor: theme.colors.surfaceAlt,
    },
    /** Хостит плашку рядом с сегментами, без собственных отступов. */
    trackRow: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      /** Заполняет контентный бокс дорожки, чтобы каждая ячейка занимала всю её высоту. */
      alignSelf: 'stretch',
    },
    trackRowCompact: {
      /** Чипы по размеру содержимого; строка может сжиматься, поэтому чипы переносятся, а не вылезают. */
      flexGrow: 0,
      flexShrink: 1,
      flexBasis: 'auto',
      flexWrap: 'wrap',
      justifyContent: 'flex-start',
      gap: spacing.xxs,
    },
    /** Единственная активная пилюля, привязанная к боксу, который сообщила выбранная вкладка. */
    plate: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      borderRadius: radius.pill,
      backgroundColor: theme.colors.accent,
      /* Янтарный ореол выбранной половины. */
      ...(theme.controlGlowShadow ? { boxShadow: theme.controlGlowShadow } : {}),
    },
    segment: {
      minWidth: 0,
      paddingHorizontal: spacing.xxs,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** Ячейки полосы: равные доли строки и вся высота дорожки. */
    segmentCell: {
      flex: 1,
      alignSelf: 'stretch',
    },
    /** Равные ячейки полосы карточки держат удобный отступ для подписи. */
    segmentEqual: {
      paddingHorizontal: spacing.sm,
    },
    trackCompact: {
      /** Чипы по размеру содержимого, никогда не полоса нулевой ширины. */
      alignSelf: 'stretch',
      /** Невидимая дорожка занимает всю ширину родителя, так что переполнение становится второй строкой. */
      width: '100%',
      height: 'auto',
      flexWrap: 'wrap',
      padding: 0,
      borderWidth: 0,
      backgroundColor: 'transparent',
    },
    segmentCompact: {
      /**
       * `segmentEqual`/`segmentContent` идут первыми в массиве стилей, поэтому
       * база `flex: 1` с нулём сохраняется, если её здесь не сбросить: без
       * `flexBasis: 'auto'` чип на вебе схлопывается до своих отступов.
       */
      flexGrow: 0,
      flexShrink: 0,
      flexBasis: 'auto',
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.sm,
    },
    segmentActive: {
      backgroundColor: theme.colors.accent,
      /* Янтарный ореол компактного чипа. */
      ...(theme.controlGlowShadow ? { boxShadow: theme.controlGlowShadow } : {}),
    },
    /** Vellum: незаполненный активный сегмент в чёткой сосновой тонкой рамке. */
    plateVellum: {
      backgroundColor: 'transparent',
      borderWidth: 1.5,
      borderColor: theme.colors.accent,
    },
    /** Крафтовый блокнот: одна открытая скруглённая рамка вокруг всего переключателя
        с внутренним краем 8 px, чтобы крайние подписи не прижимались к скруглённой рамке. */
    trackPaper: {
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
      backgroundColor: 'transparent',
      paddingHorizontal: spacing.xs,
    },
    /** Крафтовый блокнот: голые центрированные ячейки внутри общей внешней рамки. */
    segmentPaper: {
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 0,
      backgroundColor: 'transparent',
    },
    /** Vellum: компактный чип повторяет контурный активный сегмент. */
    segmentActiveVellum: {
      backgroundColor: 'transparent',
      borderWidth: 1.5,
      borderColor: theme.colors.accent,
    },
    /** Один размер для всех сегментов: подписи не сжимают друг друга. */
    segmentLabel: {
      fontSize: 13,
      fontWeight: '600',
      letterSpacing: 0.1,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
    segmentLabelActive: {
      color: theme.colors.textOnAccent,
    },
    /** Vellum: в покое тихие приглушённые подписи, на активном контуре — сосновые чернила. */
    segmentLabelVellum: {
      color: theme.colors.textMuted,
    },
    segmentLabelActiveVellum: {
      color: theme.colors.accent,
      fontWeight: '700',
    },
    /** Крафтовый блокнот: обёртка подписи на всю высоту с центрированием, в которой живёт подчёркивание. */
    paperLabelStack: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** Крафтовый блокнот: спокойная вторичная чернильная подпись в покое, по центру ячейки. */
    segmentLabelPaper: {
      fontWeight: '500',
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
    /** Крафтовый блокнот: жирная чернильная подпись выбранной вкладки. */
    segmentLabelActivePaper: {
      color: theme.colors.textPrimary,
      fontWeight: '800',
      textAlign: 'center',
    },
    /** Крафтовый блокнот: чёткая чернильная полоса у нижнего края сегмента по размеру
        подписи сверху. Вне потока, чтобы подписи делили одну среднюю линию. */
    paperUnderline: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      height: 2,
      borderRadius: radius.pill,
      backgroundColor: theme.colors.textPrimary,
    },
    /** Компактные чипы говорят на точку тише: три значения держат одну строку начиная с 390 px. */
    segmentLabelCompact: {
      fontSize: 12,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.xs,
    },
  });
