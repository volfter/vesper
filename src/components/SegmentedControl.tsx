import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';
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
  accessibilityLabel?: string;
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

/** Equal-width pill switch used for amount type and schedule type. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  compact = false,
  accessibilityLabel,
}: SegmentedControlProps<T>) {
  const styles = useThemedStyles(createStyles);

  return (
    <View
      style={[styles.track, compact && styles.trackCompact]}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
    >
      {options.map((option) => {
        const isActive = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => {
              hapticSelection();
              onChange(option.value);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            style={({ pressed }) => [
              styles.segment,
              compact && styles.segmentCompact,
              isActive && styles.segmentActive,
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[styles.segmentLabel, isActive && styles.segmentLabelActive]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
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
      /** Full-width bar: the segments split the row equally on every screen. */
      alignSelf: 'stretch',
      width: '100%',
      flexDirection: 'row',
      gap: spacing.xxs,
      padding: 3,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    segment: {
      flex: 1,
      /** Lets a long label shrink instead of pushing the row out of its box. */
      minWidth: 0,
      minHeight: 38,
      paddingHorizontal: spacing.xxs,
      paddingVertical: spacing.xxs,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    trackCompact: {
      /** Chips stay content-sized, never a zero-width strip. */
      alignSelf: 'flex-start',
      width: 'auto',
      flexWrap: 'wrap',
      padding: 0,
      borderWidth: 0,
      backgroundColor: 'transparent',
    },
    segmentCompact: {
      /** `flex: 0` collapsed the chip to its padding on web; size to content. */
      flexGrow: 0,
      flexShrink: 0,
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.sm,
    },
    segmentActive: {
      backgroundColor: theme.colors.accent,
    },
    segmentLabel: {
      fontSize: 12.5,
      fontWeight: '600',
      letterSpacing: 0.1,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
    segmentLabelActive: {
      color: theme.colors.textOnAccent,
      fontWeight: '700',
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
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    chipActive: {
      borderColor: theme.colors.chipActiveBorder,
      backgroundColor: theme.colors.chipActiveSurface,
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
