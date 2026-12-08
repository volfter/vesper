import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { radius, spacing } from '@/theme';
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
 * on graphite for the OLED theme, ink on paper for the Swiss one — and the
 * horizon themes float card-coloured pills over their landscape.
 */
export function CategoryTabs({ tabs, value, onChange }: CategoryTabsProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  const isHorizon = theme.variant === 'horizon';

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        isMono ? styles.contentMono : isHorizon ? styles.contentHorizon : null,
      ]}
      accessibilityRole="tablist"
    >
      {tabs.map((tab) => {
        const isActive = tab.key === value;
        return (
          <Pressable
            key={tab.key}
            onPress={() => {
              if (isActive) {
                return;
              }
              hapticSelection();
              onChange(tab.key);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={tab.label}
            style={({ pressed }) => [
              styles.tab,
              isMono ? styles.tabMono : isHorizon ? styles.tabHorizon : null,
              isActive && (isMono ? styles.tabMonoActive : isHorizon ? styles.tabHorizonActive : null),
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[
                styles.label,
                isMono ? styles.labelMono : isHorizon ? styles.labelHorizon : null,
                isActive &&
                  (isMono
                    ? styles.labelMonoActive
                    : isHorizon
                      ? styles.labelHorizonActive
                      : styles.labelActive),
              ]}
              numberOfLines={1}
            >
              {tab.label}
            </Text>
            {isMono || isHorizon ? null : isActive ? (
              <LinearGradient
                colors={theme.gradients.accent}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={styles.indicator}
              />
            ) : (
              <View style={styles.indicatorSpacer} />
            )}
          </Pressable>
        );
      })}
    </ScrollView>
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
    contentHorizon: {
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
    tabMonoActive: {
      borderColor: theme.colors.monoTabActive,
      backgroundColor: theme.colors.monoTabActive,
    },
    /**
     * Horizon pills: card-coloured idle, accent-filled active. Idle pills on
     * the light theme carry the same soft shadow as the period card.
     */
    tabHorizon: {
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
    tabHorizonActive: {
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
    labelHorizon: {
      fontSize: 13,
      fontWeight: '600',
      letterSpacing: 0.1,
      color: theme.colors.textSecondary,
    },
    labelHorizonActive: {
      color: theme.colors.textOnAccent,
      fontWeight: '700',
    },
    labelActive: {
      color: theme.colors.textPrimary,
      fontWeight: '800',
    },
    indicator: {
      height: 2.5,
      borderRadius: radius.pill,
      alignSelf: 'stretch',
    },
    indicatorSpacer: {
      height: 2.5,
    },
  });
