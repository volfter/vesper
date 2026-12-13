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
import {
  MIN_TOUCH,
  radius,
  spacing,
  useResponsive,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  accessibilityLabel?: string;
  /** Small emerald dot before the label: the receipt-driven presets. */
  dot?: boolean;
}

interface SegmentedControlProps<T extends string> {
  compact?: boolean;
  /**
   * Equal cells on a phone too, on the softer surface track: three long names
   * («Ожидаемые / Фактические / Поступления») keep one row inside a card.
   */
  equal?: boolean;
  accessibilityLabel?: string;
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

/** Measured content box of one segment inside the track. */
interface SegmentBox {
  x: number;
  width: number;
}

/**
 * Pill switch used for amount type, schedule type and the record kind.
 *
 * A phone sizes every tab to its own label and spreads the row, so
 * «Поступления» is never truncated; a wide bar keeps equal thirds. The active
 * pill is a flat plate pinned to the measured box of the selected tab: a tap
 * repaints the row in one frame, with no sliding and no cross-fade.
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
  /** Compact chips float on their own fill; the bar pins one plate. */
  const isSliding = !compact;
  /** Phones size every tab to its label; wide bars keep equal thirds. */
  const isWide = useResponsive().isWide;
  /**
   * Vesper: a two-way switch («Вход / Регистрация») reads as one control only
   * when both halves are equal — content-width tabs pin the labels to the edges
   * and the active plate jumps between two islands. Longer bars keep the
   * measured, content-width tabs so «Поступления» is never truncated, and the
   * other themes keep their original geometry.
   */
  const isVesper = useTheme().id === 'vesper';
  const isEqualWidth = isWide || equal || (isVesper && options.length <= 2);

  const [boxes, setBoxes] = useState<Record<string, SegmentBox>>({});
  /** The plate has no state of its own: it copies the selected tab's box. */
  const activeBox = boxes[value];

  /** Every tab reports the box the plate has to cover. */
  const measureTab = (key: string) => (event: LayoutChangeEvent) => {
    const { x, width } = event.nativeEvent.layout;
    setBoxes((current) => {
      const box = current[key];
      return box && box.x === x && box.width === width ? current : { ...current, [key]: { x, width } };
    });
  };

  return (
    <View
      style={[styles.track, compact && styles.trackCompact, equal && styles.trackEqual]}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
    >
      <View
        style={[
          styles.trackRow,
          isSliding && !isEqualWidth && styles.trackRowSpread,
          compact && styles.trackRowCompact,
        ]}
      >
        {isSliding && activeBox ? (
          <View
            pointerEvents="none"
            style={[styles.plate, { left: activeBox.x, width: activeBox.width }]}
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
              accessibilityState={{ selected: isActive }}
              aria-selected={isActive}
              style={[
                styles.segment,
                isEqualWidth ? styles.segmentEqual : styles.segmentContent,
                equal && styles.segmentEqualTight,
                compact && styles.segmentCompact,
                compact && isActive && styles.segmentActive,
              ]}
            >
              <Text
                style={[
                  styles.segmentLabel,
                  equal && styles.segmentLabelEqual,
                  compact && styles.segmentLabelCompact,
                  isActive && styles.segmentLabelActive,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit={equal}
                minimumFontScale={0.82}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

interface ChoiceChipsProps<T extends string> {
  options: readonly SegmentOption<T>[];
  /** `null` renders every chip unselected, for one-shot actions like presets. */
  value: T | null;
  onChange: (value: T) => void;
}

/** Wrapping chips for choices that do not fit into one row on small screens. */
export function ChoiceChips<T extends string>({ options, value, onChange }: ChoiceChipsProps<T>) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.chips}>
      {options.map((option) => {
        const isActive = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => {
              hapticSelection();
              onChange(option.value);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: isActive }}
            style={({ pressed }) => [
              styles.chip,
              option.dot === true && styles.chipWithDot,
              isActive && styles.chipActive,
              pressed && styles.pressed,
            ]}
          >
            {option.dot === true ? <View style={styles.chipDot} /> : null}
            <Text style={[styles.chipLabel, isActive && styles.chipLabelActive]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

interface SlidingChoiceChipsProps<T extends string> extends ChoiceChipsProps<T> {
  open: boolean;
  progress: Animated.Value;
  maxWidth: number;
  accessibilityLabel: string;
}

/** One reversible timeline for the strip dimensions and its direction arrow. */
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

/** Expands into the available space to the left of fixed trailing controls. */
export function SlidingChoiceChips<T extends string>({
  open, progress, maxWidth, options, value, onChange, accessibilityLabel,
}: SlidingChoiceChipsProps<T>) {
  const styles = useThemedStyles(createStyles);
  const [contentWidth, setContentWidth] = useState(0);
  // Bound the target before interpolation so narrow layouts do not clip the
  // horizontal animation early while the height and arrow are still moving.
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
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        accessibilityLabel={accessibilityLabel}
        style={styles.slidingScroll}
        contentContainerStyle={styles.slidingChips}
        onContentSizeChange={(width) => setContentWidth(width)}
      >
        {options.map((option) => {
          const isActive = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityLabel={option.accessibilityLabel ?? option.label}
              accessibilityState={{ selected: isActive }}
              disabled={!open}
              onPress={() => {
                hapticSelection();
                onChange(option.value);
              }}
              style={({ pressed }) => [styles.slidingChipTouch, pressed && styles.pressed]}
            >
              <View style={[styles.slidingChip, isActive && styles.chipActive]}>
                <Text style={[styles.slidingChipLabel, isActive && styles.slidingChipLabelActive]}>
                  {option.label}
                </Text>
              </View>
            </Pressable>
          );
        })}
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
    },
    slidingChipTouch: {
      minWidth: MIN_TOUCH,
      height: MIN_TOUCH,
      flexShrink: 0,
      justifyContent: 'center',
    },
    slidingChip: {
      height: 30,
      paddingHorizontal: 10,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.chipBorder,
      backgroundColor: theme.colors.chipSurface,
    },
    slidingChipLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.chipText,
    },
    slidingChipLabelActive: {
      color: theme.colors.chipActiveText,
    },
    track: {
      /** Full-width bar: the three segments share one row on every screen. */
      width: '100%',
      height: 44,
      flexDirection: 'row',
      alignItems: 'center',
      /** A 4 px breather on every side, so the capsule never touches the walls. */
      padding: spacing.xxs,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.fieldEdge,
      backgroundColor: theme.colors.fieldFill,
    },
    /**
     * Card bar: the softer surface track under the segments. 38 px high with a
     * 3 px breather leaves the 32 px cells, so the switch stays compact.
     */
    trackEqual: {
      height: 38,
      padding: 3,
      borderWidth: 0,
      backgroundColor: theme.colors.surfaceAlt,
    },
    /** Hosts the plate next to the segments, with no padding of its own. */
    trackRow: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
    },
    /** Phone bar: content-width tabs share the row with even gaps. */
    trackRowSpread: {
      justifyContent: 'space-between',
    },
    trackRowCompact: {
      /** Chips stay content-sized; the row may shrink, so chips wrap instead of bleeding. */
      flexGrow: 0,
      flexShrink: 1,
      flexBasis: 'auto',
      flexWrap: 'wrap',
      justifyContent: 'flex-start',
      gap: spacing.xxs,
    },
    /** The one active pill, pinned to the box reported by the selected tab. */
    plate: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      borderRadius: radius.pill,
      backgroundColor: theme.colors.accent,
      /* Amber halo of the selected half. */
      ...(theme.controlGlow ? { boxShadow: `0 4px 16px ${theme.controlGlow}` } : {}),
    },
    segment: {
      /** The layout mode below decides whether a cell grows or sizes to its label. */
      minWidth: 0,
      height: 36,
      minHeight: 36,
      paddingHorizontal: spacing.xs,
      paddingVertical: spacing.xxs,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    /** Wide bar: three equal thirds, whatever the labels. */
    segmentEqual: {
      flex: 1,
    },
    /** Equal cells of the card bar: a lower plate and a tighter label gutter. */
    segmentEqualTight: {
      height: 32,
      minHeight: 32,
      paddingHorizontal: 4,
    },
    /** Phone bar: a tab is exactly its label plus 14 px of air on both sides. */
    segmentContent: {
      flexGrow: 0,
      flexShrink: 0,
      flexBasis: 'auto',
      paddingHorizontal: 14,
    },
    trackCompact: {
      /** Chips stay content-sized, never a zero-width strip. */
      alignSelf: 'stretch',
      /** The invisible track spans the parent, so overflow becomes a second row. */
      width: '100%',
      height: 'auto',
      flexWrap: 'wrap',
      padding: 0,
      borderWidth: 0,
      backgroundColor: 'transparent',
    },
    segmentCompact: {
      /**
       * `segmentEqual`/`segmentContent` land first in the style array, so a
       * `flex: 1` basis of 0 survives unless it is reset here: without
       * `flexBasis: 'auto'` the chip collapses to its padding on web.
       */
      flexGrow: 0,
      flexShrink: 0,
      flexBasis: 'auto',
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.sm,
    },
    segmentActive: {
      backgroundColor: theme.colors.accent,
      /* Amber halo of the compact chip. */
      ...(theme.controlGlow ? { boxShadow: `0 4px 16px ${theme.controlGlow}` } : {}),
    },
    /** One size for every segment: the labels never shrink one another. */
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
    /** Card bar speaks one point quieter: three long names hold one row. */
    segmentLabelEqual: {
      fontSize: 12,
    },
    /** Compact chips speak one point quieter: three readings hold one row from 390 px. */
    segmentLabelCompact: {
      fontSize: 12,
    },
    pressed: {
      opacity: 0.7,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.xs,
    },
    chip: {
      minHeight: 34,
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.fieldEdge,
      backgroundColor: theme.colors.fieldFill,
    },
    chipActive: {
      borderColor: theme.colors.chipActiveBorder,
      backgroundColor: theme.colors.chipActiveSurface,
      /* Amber halo of the selected chip. */
      ...(theme.controlGlow ? { boxShadow: `0 4px 16px ${theme.controlGlow}` } : {}),
    },
    /** Receipt-driven preset: the dot marks the money-in shortcut. */
    chipWithDot: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    chipDot: {
      width: 6,
      height: 6,
      borderRadius: radius.pill,
      backgroundColor: theme.colors.emerald,
    },
    chipLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    chipLabelActive: {
      color: theme.colors.chipActiveText,
      fontWeight: '700',
    },
  });
