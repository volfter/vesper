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
import {
  MIN_TOUCH,
  radius,
  spacing,
  useResponsive,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

import { ChoiceChip } from './ChoiceChip';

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
  const theme = useTheme();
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
  const isVesper = theme.id === 'vesper';
  /** Warm paper: one outer ink frame with a bold-only active label. */
  const isLightMinimal = theme.id === 'light-minimal';
  /** Vellum: active segment is a clean pine outline over the bare track. */
  const isVellum = theme.id === 'vellum';
  const isEqualWidth = isWide || equal || ((isVesper || isLightMinimal) && options.length <= 2);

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
          isSliding && !isEqualWidth && styles.trackRowSpread,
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
              accessibilityState={{ selected: isActive }}
              aria-selected={isActive}
              style={[
                styles.segment,
                isEqualWidth ? styles.segmentEqual : styles.segmentContent,
                equal && styles.segmentEqualTight,
                compact && styles.segmentCompact,
                isLightMinimal && styles.segmentPaper,
                compact && isActive && !isLightMinimal && styles.segmentActive,
                compact && isActive && isVellum && styles.segmentActiveVellum,
              ]}
            >
              {isLightMinimal ? (
                /* Kraft notebook: the selected tab wears a crisp ink underline
                   sized to its label; the outer ink frame stays the only border. */
                <View style={styles.paperLabelStack}>
                  <Text
                    style={[
                      styles.segmentLabel,
                      styles.segmentLabelPaper,
                      equal && styles.segmentLabelEqual,
                      compact && styles.segmentLabelCompact,
                      isActive && styles.segmentLabelActivePaper,
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit={equal}
                    minimumFontScale={0.82}
                  >
                    {option.label}
                  </Text>
                  <View
                    style={[styles.paperUnderline, !isActive && styles.paperUnderlineIdle]}
                  />
                </View>
              ) : (
                <Text
                  style={[
                    styles.segmentLabel,
                    isVellum && styles.segmentLabelVellum,
                    equal && styles.segmentLabelEqual,
                    compact && styles.segmentLabelCompact,
                    isActive && styles.segmentLabelActive,
                    isActive && isVellum && styles.segmentLabelActiveVellum,
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit={equal}
                  minimumFontScale={0.82}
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
  /** `null` renders every chip unselected, for one-shot actions like presets. */
  value: T | null;
  onChange: (value: T) => void;
}

/** Wrapping chips for choices that do not fit into one row on small screens. */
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
  const attachScroll = useWebScrollEnhancements('horizontal');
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
      /** 30 px chips sit centred inside the 44 px strip and keep a 44 px touch target. */
      paddingVertical: 7,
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
    /** Vellum: unfilled active segment framed by a crisp pine hairline. */
    plateVellum: {
      backgroundColor: 'transparent',
      borderWidth: 1.5,
      borderColor: theme.colors.accent,
    },
    /** Kraft notebook: one open rounded border around the whole switcher, with
        an 8 px inner edge so the outer labels never press the rounded border. */
    trackPaper: {
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
      backgroundColor: 'transparent',
      paddingHorizontal: spacing.xs,
    },
    /** Kraft notebook: bare centered cells inside the shared outer frame. */
    segmentPaper: {
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 0,
      backgroundColor: 'transparent',
    },
    /** Vellum: compact chip mirrors the outline-only active segment. */
    segmentActiveVellum: {
      backgroundColor: 'transparent',
      borderWidth: 1.5,
      borderColor: theme.colors.accent,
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
    /** Vellum: quiet muted labels at rest, pine ink on the active outline. */
    segmentLabelVellum: {
      color: theme.colors.textMuted,
    },
    segmentLabelActiveVellum: {
      color: theme.colors.accent,
      fontWeight: '700',
    },
    /** Kraft notebook: centred label above its reserved underline slot. */
    paperLabelStack: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** Kraft notebook: calm secondary ink idle label centered inside its cell. */
    segmentLabelPaper: {
      fontWeight: '500',
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
    /** Kraft notebook: bold ink label for the selected tab. */
    segmentLabelActivePaper: {
      color: theme.colors.textPrimary,
      fontWeight: '800',
      textAlign: 'center',
    },
    /** Kraft notebook: crisp ink underline sized to the label above it. */
    paperUnderline: {
      alignSelf: 'stretch',
      height: 2,
      marginTop: 3,
      borderRadius: radius.pill,
      backgroundColor: theme.colors.textPrimary,
    },
    /** Kraft notebook: inactive tabs keep the slot empty, so labels stay level. */
    paperUnderlineIdle: {
      opacity: 0,
    },
    /** Card bar speaks one point quieter: three long names hold one row. */
    segmentLabelEqual: {
      fontSize: 12,
    },
    /** Compact chips speak one point quieter: three readings hold one row from 390 px. */
    segmentLabelCompact: {
      fontSize: 12,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.xs,
    },
  });
