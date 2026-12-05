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
 */
export function CategoryTabs({ tabs, value, onChange }: CategoryTabsProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.content}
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
            style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
          >
            <Text style={[styles.label, isActive && styles.labelActive]} numberOfLines={1}>
              {tab.label}
            </Text>
            {isActive ? (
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
    content: {
      gap: spacing.md,
      paddingRight: spacing.lg,
      alignItems: 'flex-end',
    },
    tab: {
      minHeight: 40,
      justifyContent: 'center',
      gap: 6,
      paddingTop: spacing.xxs,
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
