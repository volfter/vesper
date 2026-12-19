import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Animated, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { TextStyle } from 'react-native';

import type { Theme } from '@/theme';
import { useWebScrollEnhancements } from '@/hooks/useWebScrollEnhancements';
import {
  MOTION_DURATION,
  MOTION_EASING,
  MOTION_SCALE,
  glassBackdropFilter,
  radius,
  spacing,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

import type { HintTarget } from './OnboardingTour';

export interface FeedTab {
  /** Category name, or `all` for the unfiltered tab. */
  key: string;
  label: string;
}

interface CategoryTabsProps {
  tabs: readonly FeedTab[];
  value: string;
  onChange: (key: string) => void;
  /** Spot of the hints: the whole row, its outer plate where the theme has one. */
  tabsRef?: HintTarget;
}

/**
 * Feed tabs: a scrollable row with a hairline indicator under the active
 * label. The row never wraps, so a long category list stays one swipe away.
 * The monochrome themes drop the indicator for inverse pills instead — white
 * on graphite for the OLED theme, ink on paper for the Swiss one — and vellum
 * floats card-coloured pills instead of the hairline indicator. Kraft paper
 * wraps the whole row in one open ink outline and bolds only the active label.
 * BWR swaps the filled pill for a quiet outline switch with a carmine dot
 * beside it. Vesper keeps the pills but seats the whole row in one glass
 * capsule, and the glass themes float frosted capsule pills instead of the
 * underline.
 */
export function CategoryTabs({ tabs, value, onChange, tabsRef }: CategoryTabsProps) {
  const styles = useThemedStyles(createStyles);
  const theme = useTheme();
  const isMono = theme.variant === 'mono';
  const isVellum = theme.variant === 'vellum';
  const isGlass = theme.variant === 'glass';
  /** Vesper wears the same pill row as vellum, filled with the amber accent. */
  const isVesper = theme.id === 'vesper';
  /** Kraft notebook: one outer ink frame with a bold-only active label. */
  const isLightMinimal = theme.id === 'light-minimal';
  const isPillRow = isVellum || isVesper || isGlass || isLightMinimal;
  const attachScroll = useWebScrollEnhancements('horizontal');

  const row = (
    <ScrollView
      ref={attachScroll}
      horizontal
      nestedScrollEnabled={true}
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        isMono
          ? styles.contentMono
          : isLightMinimal
            ? styles.contentPaper
            : isVesper
              ? styles.contentVesper
              : isPillRow
                ? styles.contentPill
                : null,
      ]}
      accessibilityRole="tablist"
    >
      {tabs.map((tab) => (
        <TabChip
          key={tab.key}
          tab={tab}
          isActive={tab.key === value}
          onSelect={onChange}
        />
      ))}
    </ScrollView>
  );

  if (!isVesper) {
    /* The plain variants have no plate of their own: the row itself is the plate.
       Kraft frames the whole row in one outer rounded ink outline. */
    return (
      <View ref={tabsRef} style={isLightMinimal ? styles.paperStrip : undefined}>
        {row}
      </View>
    );
  }
  return (
    <View ref={tabsRef} style={styles.capsule}>
      {row}
    </View>
  );
}

interface TabChipProps {
  tab: FeedTab;
  isActive: boolean;
  onSelect: (key: string) => void;
}

/**
 * One tab. The pill variants keep a plate of their own and fade it in, and the
 * second copy of the ink fades with it — white never lands on a white pill.
 * The chip dips a hair under the finger. Every move is opacity or scale, so a
 * tab keeps its exact box and the neighbours never shift.
 */
function TabChip({ tab, isActive, onSelect }: TabChipProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  const isVellum = theme.variant === 'vellum';
  const isGlass = theme.variant === 'glass';
  /** Vesper: gold-filled active pill with the deep night ink on top. */
  const isVesper = theme.id === 'vesper';
  /** Warm paper: bare labels inside one outer strip; the active one is bold. */
  const isLightMinimal = theme.id === 'light-minimal';
  /** BWR: an outline switch instead of the inverse filled pill. */
  const isBwr = theme.id === 'bwr';
  const isPill = isMono || isVellum || isVesper || isGlass || isLightMinimal;
  const indicatorColors = theme.gradients.accent;
  /** `1` for the active tab: the plate and the active ink fade by it. */
  const [active] = useState(() => new Animated.Value(isActive ? 1 : 0));
  /**
   * BWR: the dot grows the chip, so this value drives `width` and a margin
   * on the JS driver — native animations cannot touch layout.
   */
  const [dotReveal] = useState(() => new Animated.Value(isActive ? 1 : 0));
  /** `1` at rest, `0.97` under the finger. */
  const [press] = useState(() => new Animated.Value(1));

  useEffect(() => {
    const animation = Animated.timing(active, {
      toValue: isActive ? 1 : 0,
      duration: MOTION_DURATION.reveal,
      easing: MOTION_EASING,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [active, isActive]);

  useEffect(() => {
    if (!isBwr) {
      return;
    }
    const animation = Animated.timing(dotReveal, {
      toValue: isActive ? 1 : 0,
      duration: MOTION_DURATION.reveal,
      easing: MOTION_EASING,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [dotReveal, isActive, isBwr]);

  const pressTo = (value: number) => {
    Animated.timing(press, {
      toValue: value,
      duration: MOTION_DURATION.reveal,
      easing: MOTION_EASING,
      useNativeDriver: true,
    }).start();
  };

  const idleInk = isLightMinimal
    ? styles.labelPaper
    : isMono
      ? styles.labelMono
      : isVesper || isVellum || isGlass
        ? styles.labelPill
        : null;
  /** Pill themes: both copies of the ink share one centred, fixed line box. */
  const alignInk = isVesper || isGlass || isVellum || isLightMinimal
    ? styles.labelPillCenter
    : null;
  const activeInk = isBwr
    ? styles.labelBwrActive
    : isMono
      ? styles.labelMonoActive
      : isLightMinimal
        ? styles.labelPaperActive
        : isVesper || isVellum || isGlass
          ? styles.labelPillActive
          : styles.labelActive;
  /** The idle ink steps aside exactly as fast as the active one steps in. */
  const idleFade = active.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  /** BWR: the dot opens the chip, so the label slides instead of jumping. */
  const dotWidth = dotReveal.interpolate({ inputRange: [0, 1], outputRange: [0, 5] });
  const dotGap = dotReveal.interpolate({ inputRange: [0, 1], outputRange: [0, 6] });

  return (
    <Pressable
      onPress={() => {
        if (isActive) {
          return;
        }
        hapticSelection();
        onSelect(tab.key);
      }}
      onPressIn={() => pressTo(MOTION_SCALE.press)}
      onPressOut={() => pressTo(1)}
      accessibilityRole="tab"
      accessibilityState={{ selected: isActive }}
      accessibilityLabel={tab.label}
      style={({ pressed }) => [
        styles.tab,
        isMono
          ? styles.tabMono
          : isGlass
            ? styles.tabPillGlass
            : isLightMinimal
              ? styles.tabPaperPill
              : isVesper || isVellum
                ? styles.tabPill
                : null,
        isVesper ? styles.tabPillVesper : null,
        isBwr ? styles.tabBwr : null,
        pressed && styles.pressed,
      ]}
    >
      {/* Covers the whole pill box, its hairline included: the idle border
          fades out only as the active one fades in. Kraft keeps the row bare. */}
      {isPill && !isLightMinimal ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.plate,
            isBwr
              ? styles.plateBwr
              : isMono
                ? styles.plateMono
                : styles.platePill,
            { opacity: active, transform: [{ scale: press }] },
          ]}
        />
      ) : null}

      <Animated.View
        style={[isLightMinimal && styles.labelWrapPaper, { transform: [{ scale: press }] }]}
      >
        {isBwr ? (
          /* Outline switch: the idle chip reserves no dot, so both horizontal
             insets stay 14 px and the label sits dead centre. */
          <View style={styles.tabSwitch}>
            <Animated.View
              style={[
                styles.tabDot,
                { width: dotWidth, marginRight: dotGap, opacity: dotReveal },
              ]}
            />
            <View>
              <Animated.Text
                style={[styles.label, idleInk, { opacity: idleFade }]}
                numberOfLines={1}
              >
                {tab.label}
              </Animated.Text>
              <Animated.Text
                style={[
                  styles.label,
                  idleInk,
                  activeInk,
                  styles.labelOverlay,
                  { opacity: active },
                ]}
                numberOfLines={1}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                {tab.label}
              </Animated.Text>
            </View>
          </View>
        ) : isLightMinimal ? (
          <>
            {/* Kraft sizes the box from the bold active copy, so the winning
                tab always reserves its full ink width and never truncates.
                The medium idle copy lies centred over it and steps aside as the
                active one arrives. */}
            <Animated.Text
              style={[styles.label, idleInk, alignInk, activeInk, { opacity: active }]}
              numberOfLines={1}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {tab.label}
            </Animated.Text>
            <Animated.Text
              style={[
                styles.label,
                idleInk,
                alignInk,
                styles.labelOverlayPaper,
                { opacity: idleFade },
              ]}
              numberOfLines={1}
            >
              {tab.label}
            </Animated.Text>
          </>
        ) : isPill ? (
          <>
            {/* The idle copy sizes the box; the active one lies over it and
                takes turns with it, so no double contour is left behind. */}
            <Animated.Text
              style={[styles.label, idleInk, alignInk, { opacity: idleFade }]}
              numberOfLines={1}
            >
              {tab.label}
            </Animated.Text>
            <Animated.Text
              style={[
                styles.label,
                idleInk,
                alignInk,
                activeInk,
                styles.labelOverlay,
                { opacity: active },
              ]}
              numberOfLines={1}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {tab.label}
            </Animated.Text>
          </>
        ) : (
          <Text
            style={[styles.label, isActive ? styles.labelActive : null]}
            numberOfLines={1}
          >
            {tab.label}
          </Text>
        )}

        {/* Kraft notebook: the active tab wears the same crisp ink underline as
            the segmented control, out of flow so labels share one midline. */}
        {isLightMinimal ? (
          <Animated.View
            pointerEvents="none"
            style={[styles.underlinePaper, { opacity: active }]}
          />
        ) : null}
      </Animated.View>

      {/* The plain variants keep the gradient rule instead of a pill. */}
      {isPill ? null : (
        <Animated.View style={{ opacity: active }}>
          <LinearGradient
            colors={indicatorColors}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.indicator}
          />
        </Animated.View>
      )}
    </Pressable>
  );
}

/**
 * Web: `numberOfLines={1}` clamps the label to the very same fractional glyph
 * measure Yoga used, while Chrome rounds `clientWidth` down and `scrollWidth`
 * up — half a pixel was enough to turn «Все» into «В…». A tab carries 14 px of
 * inset on each side to absorb the spill, so the clamp is switched off instead
 * of shaving the last glyph. Native keeps its ellipsis: there the measure and
 * the drawing agree.
 */
const NO_ELLIPSIS: TextStyle =
  Platform.OS === 'web'
    ? ({ overflow: 'visible', textOverflow: 'clip' } as unknown as TextStyle)
    : {};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    /**
     * Size to the pills. A horizontal ScrollView carries `flexGrow: 1` by
     * default; in a column that free space lands on the vertical axis, the row
     * stretches to fill the feed and its bottom-aligned pills leave a phantom
     * band where the period card should be.
     */
    scroll: {
      flexGrow: 0,
      flexShrink: 0,
    },
    content: {
      gap: spacing.md,
      paddingRight: spacing.lg,
      alignItems: 'flex-end',
    },
    contentMono: {
      gap: spacing.xxs,
      paddingRight: spacing.lg,
      paddingVertical: 2,
    },
    /** Kraft notebook: one outlined strip holds the whole row. */
    contentPaper: {
      gap: spacing.xxs,
      paddingHorizontal: spacing.xs,
      paddingRight: spacing.xs,
      paddingVertical: 2,
      alignItems: 'center',
    },
    contentPill: {
      gap: 8,
      paddingRight: spacing.lg,
      paddingVertical: 2,
    },
    /** Vesper: the capsule supplies the padding, so the row only keeps the gap. */
    contentVesper: {
      gap: 6,
      paddingRight: 5,
      paddingVertical: 0,
    },
    /**
     * Vesper: one glass capsule holds the whole tab row, so the chips read as
     * one control instead of loose plates on the feed.
     */
    capsule: {
      alignSelf: 'stretch',
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderTopColor: theme.cardHighlight ?? theme.colors.border,
      backgroundColor: theme.colors.surface,
      paddingHorizontal: 5,
      paddingVertical: 3,
      ...glassBackdropFilter(theme, theme.cardBackdropBlur),
    },
    /** Kraft notebook: one open rounded outline around the whole tab row. */
    paperStrip: {
      alignSelf: 'stretch',
      borderRadius: radius.pill,
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
      backgroundColor: 'transparent',
      overflow: 'hidden',
    },
    tab: {
      minHeight: 40,
      justifyContent: 'center',
      gap: 6,
      paddingTop: spacing.xxs,
      /** Never squeezed by the scroll content: «Все» keeps its full label. */
      flexShrink: 0,
    },
    /** Monochrome pill geometry; the indicator line is gone in this variant.
        Active and idle share one box, so the row never reflows on a tap. */
    tabMono: {
      height: 36,
      minHeight: 36,
      gap: 0,
      paddingTop: 0,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: 'transparent',
      backgroundColor: theme.colors.monoTabIdle,
    },
    tabBwr: {
      /** BWR: quiet ink outline on the void, no filled plate at rest. */
      backgroundColor: 'transparent',
      borderColor: theme.colors.border,
    },
    /**
     * Vellum pills: card-coloured idle, accent-filled active. Idle pills
     * carry the same soft shadow as the period card.
     */
    tabPill: {
      height: 36,
      minHeight: 36,
      gap: 0,
      paddingTop: 0,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
      ...(theme.isDark ? {} : theme.shadows.pill),
    },
    /** Vesper: idle chips sit one step lighter than the capsule they live in. */
    tabPillVesper: {
      alignItems: 'center',
      borderColor: theme.colors.borderSubtle,
      backgroundColor: theme.colors.surfaceAlt,
    },
    /** Kraft notebook: bare tab boxes inside the shared outer outline. */
    tabPaperPill: {
      height: 36,
      minHeight: 36,
      gap: 0,
      paddingTop: 0,
      paddingHorizontal: 14,
      /** Never squeezed by the strip: «Все» keeps its full label. */
      flexGrow: 0,
      flexShrink: 0,
    },
    /**
     * Glass themes: clean frosted capsule pills instead of an underline. Idle
     * pills use the quiet control fill and its light edge; the active plate
     * takes the accent.
     */
    tabPillGlass: {
      height: 36,
      minHeight: 36,
      gap: 0,
      paddingTop: 0,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.controlEdge,
      borderTopColor: theme.cardHighlight ?? theme.colors.controlEdge,
      backgroundColor: theme.colors.controlFill,
      ...glassBackdropFilter(theme, theme.cardBackdropBlur),
    },
    /**
     * Active pill of the mono and vellum variants. Laid over the idle box and
     * the hairline of its own pill, so the state change is a single opacity
     * and the tab keeps its exact size.
     */
    plate: {
      position: 'absolute',
      top: -1,
      right: -1,
      bottom: -1,
      left: -1,
      borderRadius: radius.pill,
      borderWidth: 1,
    },
    plateMono: {
      borderColor: theme.colors.monoTabActive,
      backgroundColor: theme.colors.monoTabActive,
    },
    platePill: {
      borderColor: theme.colors.accent,
      backgroundColor: theme.colors.accent,
    },
    /** BWR: deep graphite plate under a matte silver hairline. */
    plateBwr: {
      borderColor: theme.colors.textPrimary,
      backgroundColor: theme.colors.surface,
    },
    pressed: {
      opacity: 0.6,
    },
    label: {
      fontSize: 14.5,
      fontWeight: '600',
      letterSpacing: -0.1,
      color: theme.colors.textMuted,
      ...NO_ELLIPSIS,
    },
    labelMono: {
      fontSize: 13,
      fontWeight: '600',
      letterSpacing: 0.1,
      color: theme.colors.monoTabIdleInk,
    },
    labelMonoActive: {
      color: theme.colors.monoTabActiveInk,
      fontWeight: '600',
    },
    /** BWR: the active outline keeps the same weight, only its ink lifts. */
    labelBwrActive: {
      color: theme.colors.textPrimary,
      fontWeight: '600',
    },
    /** BWR: no reserved slot at idle — the dot's own margin is the gap. */
    tabSwitch: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    tabDot: {
      height: 5,
      borderRadius: 999,
      backgroundColor: theme.colors.accent,
    },
    labelPill: {
      fontSize: 13,
      fontWeight: '600',
      letterSpacing: 0.1,
      color: theme.colors.textSecondary,
    },
    labelPillActive: {
      color: theme.colors.textOnAccent,
      fontWeight: '700',
    },
    /**
     * Pill variants: one intrinsic line box for both inks — the idle and the
     * active copy then share one optical centre and the label never sits low
     * in the pill, whatever the platform's default line height is.
     */
    labelPillCenter: {
      textAlign: 'center',
      lineHeight: 18,
    },
    labelActive: {
      color: theme.colors.textPrimary,
      fontWeight: '800',
    },
    /**
     * Warm paper tabs: medium bare labels inside one outer ink strip that never
     * shrink into an ellipsis, and a bold ink label on the active tab.
     */
    labelPaper: {
      fontSize: 13,
      fontWeight: '500',
      letterSpacing: 0.1,
      color: theme.colors.textSecondary,
      flexShrink: 0,
    },
    labelPaperActive: {
      color: theme.colors.textPrimary,
      fontWeight: '800',
      flexShrink: 0,
    },
    /** The active ink lies exactly over the idle one while it fades in. */
    labelOverlay: {
      position: 'absolute',
      top: 0,
      left: 0,
    },
    /** Kraft idle ink: full-width centred overlay under the active copy. */
    labelOverlayPaper: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
    },
    /** Kraft label wrapper: never squeezed by the tab row. */
    labelWrapPaper: {
      flexShrink: 0,
      alignItems: 'center',
    },
    /** Kraft active underline: crisp ink bar out of flow, sized to the label. */
    underlinePaper: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: -4,
      height: 2,
      borderRadius: radius.pill,
      backgroundColor: theme.colors.textPrimary,
    },
    indicator: {
      height: 2.5,
      borderRadius: radius.pill,
      alignSelf: 'stretch',
    },
  });
