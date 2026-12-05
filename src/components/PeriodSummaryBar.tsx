import { ChevronDown } from 'lucide-react-native';
import { useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { OccurrenceSummary } from '@/utils/dateEngine';
import { hapticSelection } from '@/utils/haptics';
import { describePeriodSummary } from '@/utils/periodSummary';

import { PeriodCapsule } from './PeriodCapsule';

interface PeriodSummaryBarProps {
  startDate: string;
  endDate: string;
  /** Inclusive day count of the period. */
  days: number;
  summary: OccurrenceSummary;
  /** Opens `PeriodSheet` — the only place the window is edited. */
  onEditPeriod: () => void;
  /**
   * Renders the collapsible "Осталось" capsule. Hidden on wide screens, where
   * the full statistics live in their own permanent column.
   */
  showSummary?: boolean;
}

/**
 * One tactile row above the calendar: the period capsule on the left and the
 * remaining-sum capsule on the right. Tapping the right capsule unfolds the
 * period statistics right under the row; collapsed it stays a single line.
 */
export function PeriodSummaryBar({
  startDate,
  endDate,
  days,
  summary,
  onEditPeriod,
  showSummary = true,
}: PeriodSummaryBarProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  const [isOpen, setOpen] = useState(false);
  const [panelHeight, setPanelHeight] = useState(0);
  const [reveal] = useState(() => new Animated.Value(0));

  const labels = describePeriodSummary(summary);

  const toggle = () => {
    hapticSelection();
    const next = !isOpen;
    setOpen(next);
    Animated.timing(reveal, {
      toValue: next ? 1 : 0,
      duration: 230,
      useNativeDriver: false,
    }).start();
  };

  const panelHeightStyle = reveal.interpolate({
    inputRange: [0, 1],
    outputRange: [0, panelHeight > 0 ? panelHeight : 190],
  });
  const chevronRotation = reveal.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });

  return (
    <View style={styles.root}>
      <View style={styles.row}>
        <PeriodCapsule startDate={startDate} endDate={endDate} days={days} onEdit={onEditPeriod} />

        {showSummary ? (
          <Pressable
            onPress={toggle}
            accessibilityRole="button"
            accessibilityState={{ expanded: isOpen }}
            accessibilityLabel={`${labels.spoken}. ${
              isOpen ? 'Скрыть статистику периода' : 'Показать статистику периода'
            }`}
            style={({ pressed }) => [styles.summaryCap, pressed && styles.pressed]}
          >
            <Text style={styles.capText} numberOfLines={1}>
              <Text style={styles.capLabel}>Осталось: </Text>
              {labels.remainingLabel}
            </Text>
            <Animated.View style={{ transform: [{ rotate: chevronRotation }] }}>
              <ChevronDown
                size={12}
                color={isOpen ? theme.colors.accent : theme.colors.textSecondary}
                strokeWidth={2.6}
              />
            </Animated.View>
          </Pressable>
        ) : null}
      </View>

      {showSummary ? (
        <Animated.View
          style={[styles.panelClip, { height: panelHeightStyle, opacity: reveal }]}
          pointerEvents={isOpen ? 'auto' : 'none'}
        >
          <View
            style={styles.panel}
            onLayout={(event) => {
              const next = event.nativeEvent.layout.height;
              if (Math.abs(next - panelHeight) > 1) {
                setPanelHeight(next);
              }
            }}
          >
            <View style={styles.statRow}>
              <Text style={styles.statLabel}>Всего за период</Text>
              <View style={styles.statValues}>
                <Text style={styles.statValue}>{labels.totalLabel}</Text>
                {labels.totalRangeLabel ? (
                  <Text style={styles.statSub}>{labels.totalRangeLabel}</Text>
                ) : null}
              </View>
            </View>

            <View style={styles.divider} />

            <View style={styles.statRow}>
              <Text style={styles.statLabel}>Оплачено</Text>
              <View style={styles.statValues}>
                <Text style={[styles.statValue, styles.statValuePaid]}>
                  {labels.paidTotalLabel}
                </Text>
                <Text style={styles.statSub}>{labels.paidCountLabel}</Text>
              </View>
            </View>

            <View style={styles.divider} />

            <View style={styles.statRow}>
              <Text style={styles.statLabel}>Осталось</Text>
              <View style={styles.statValues}>
                <Text style={[styles.statValue, styles.statValueRemaining]}>
                  {labels.remainingLabel}
                </Text>
                {labels.extrasTag ? (
                  <View style={styles.extrasTag}>
                    <Text style={styles.extrasTagText}>{labels.extrasTag}</Text>
                  </View>
                ) : (
                  <Text style={styles.statSub}>{labels.remainingCountLabel}</Text>
                )}
              </View>
            </View>

            {labels.overdueLabel ? (
              <View style={styles.overdueRow}>
                <Text style={styles.overdueText}>{labels.overdueLabel}</Text>
              </View>
            ) : null}
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: {
      gap: spacing.xs,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
    },
    summaryCap: {
      flexShrink: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
    },
    pressed: {
      backgroundColor: theme.colors.glassStrong,
    },
    capText: {
      flexShrink: 1,
      fontSize: 12.5,
      fontWeight: '700',
      letterSpacing: -0.1,
      color: theme.colors.textPrimary,
    },
    capLabel: {
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    panelClip: {
      overflow: 'hidden',
    },
    panel: {
      gap: spacing.sm,
      paddingVertical: 14,
      paddingHorizontal: 16,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
    },
    statRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.sm,
      paddingVertical: 2,
    },
    statLabel: {
      ...typography.caption,
      flexShrink: 1,
      fontSize: 12.5,
      color: theme.colors.textSecondary,
    },
    statValues: {
      alignItems: 'flex-end',
      gap: 1,
    },
    statValue: {
      fontSize: 14.5,
      fontWeight: '800',
      letterSpacing: -0.2,
      color: theme.colors.textPrimary,
    },
    statValuePaid: {
      color: theme.colors.emerald,
    },
    /** The remaining sum is the loudest figure of the panel. */
    statValueRemaining: {
      fontSize: 16,
      color: theme.isDark ? '#FFFFFF' : theme.colors.textPrimary,
    },
    statSub: {
      fontSize: 10.5,
      color: theme.colors.textMuted,
    },
    /** Unpriced names next to a real sum: a light accent tag, never grey text. */
    extrasTag: {
      marginTop: 6,
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    extrasTagText: {
      fontSize: 10.5,
      fontWeight: '700',
      color: theme.colors.accent,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: theme.colors.divider,
    },
    overdueRow: {
      paddingHorizontal: spacing.xs,
      paddingVertical: 4,
      borderRadius: radius.xs,
      backgroundColor: theme.colors.dangerSoft,
    },
    overdueText: {
      ...typography.caption,
      fontSize: 11.5,
      fontWeight: '600',
      color: theme.colors.danger,
    },
  });
