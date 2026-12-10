import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import type { Theme } from '@/theme';
import {
  MOTION_DURATION,
  MOTION_EASING,
  MOTION_SCALE,
  radius,
  spacing,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

export interface FeedTab {
  /** Category name, or `all` for the unfiltered tab. */
  key: string;
  label: string;
}

interface CategoryTabsProps {
  tabs: readonly FeedTab[];
  value: string;
  onChange: (key: string) => void;
}

/**
 * Feed tabs: a scrollable row with a hairline indicator under the active
 * label. The row never wraps, so a long category list stays one swipe away.
 * The monochrome themes drop the indicator for inverse pills instead — white
 * on graphite for the OLED theme, ink on paper for the Swiss one — and vellum
 * floats card-coloured pills instead of the hairline indicator.
 */
export function CategoryTabs({ tabs, value, onChange }: CategoryTabsProps) {
  const styles = useThemedStyles(createStyles);
  const theme = useTheme();
  const isMono = theme.variant === 'mono';
  const isVellum = theme.variant === 'vellum';

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        isMono ? styles.contentMono : isVellum ? styles.contentPill : null,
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
  const isPill = isMono || isVellum;
  /** `1` for the active tab: the plate and the active ink fade by it. */
  const [active] = useState(() => new Animated.Value(isActive ? 1 : 0));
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

  const pressTo = (value: number) => {
    Animated.timing(press, {
      toValue: value,
      duration: MOTION_DURATION.reveal,
      easing: MOTION_EASING,
      useNativeDriver: true,
    }).start();
  };

  const idleInk = isMono ? styles.labelMono : isVellum ? styles.labelPill : null;
  const activeInk = isMono
    ? styles.labelMonoActive
    : isVellum
      ? styles.labelPillActive
      : styles.labelActive;
  /** The idle ink steps aside exactly as fast as the active one steps in. */
  const idleFade = active.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });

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
        isMono ? styles.tabMono : isVellum ? styles.tabPill : null,
        pressed && styles.pressed,
      ]}
    >
      {/* Covers the whole pill box, its hairline included: the idle border
          fades out only as the active one fades in. */}
      {isPill ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.plate,
            isMono ? styles.plateMono : styles.platePill,
            { opacity: active, transform: [{ scale: press }] },
          ]}
        />
      ) : null}

      <Animated.View style={{ transform: [{ scale: press }] }}>
        {isPill ? (
          <>
            {/* The idle copy sizes the box; the active one lies over it and
                takes turns with it, so no double contour is left behind. */}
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
          </>
        ) : (
          <Text
            style={[styles.label, isActive ? styles.labelActive : null]}
            numberOfLines={1}
          >
            {tab.label}
          </Text>
        )}
      </Animated.View>

      {/* The plain variants keep the gradient rule instead of a pill. */}
      {isPill ? null : (
        <Animated.View style={{ opacity: active }}>
          <LinearGradient
            colors={theme.gradients.accent}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.indicator}
          />
        </Animated.View>
      )}
    </Pressable>
  );
}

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
    contentPill: {
      gap: 8,
      paddingRight: spacing.lg,
      paddingVertical: 2,
    },
    tab: {
      minHeight: 40,
      justifyContent: 'center',
      gap: 6,
      paddingTop: spacing.xxs,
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
    pressed: {
      opacity: 0.6,
    },
    label: {
      fontSize: 14.5,
      fontWeight: '600',
      letterSpacing: -0.1,
      color: theme.colors.textMuted,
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
    labelActive: {
      color: theme.colors.textPrimary,
      fontWeight: '800',
    },
    /** The active ink lies exactly over the idle one while it fades in. */
    labelOverlay: {
      position: 'absolute',
      top: 0,
      left: 0,
    },
    indicator: {
      height: 2.5,
      borderRadius: radius.pill,
      alignSelf: 'stretch',
    },
  });
