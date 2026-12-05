import { StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { radius, spacing, typography } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';
import type { OccurrenceSummary } from '@/utils/dateEngine';
import { describePeriodSummary } from '@/utils/periodSummary';

import { ProgressBar } from './ProgressBar';

interface PeriodStatsCardProps {
  summary: OccurrenceSummary;
}

/**
 * Permanent statistics column of the wide layout: the remaining sum as the
 * only loud figure, then the period total and the paid share. Same matte
 * graphite plate as the feed rows, so the screen keeps one surface language.
 */
export function PeriodStatsCard({ summary }: PeriodStatsCardProps) {
  const styles = useThemedStyles(createStyles);
  const labels = describePeriodSummary(summary);

  return (
    <View
      style={styles.card}
      accessible
      accessibilityLabel={`Статистика периода. ${labels.spoken}`}
    >
      <Text style={styles.overline}>Статистика</Text>

      <View style={styles.hero}>
        <Text style={styles.heroLabel}>Осталось</Text>
        <Text
          style={styles.heroValue}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
        >
          {labels.remainingLabel}
        </Text>
        {labels.extrasTag ? (
          <View style={styles.extrasTag}>
            <Text style={styles.extrasTagText} numberOfLines={2}>
              {labels.extrasTag}
            </Text>
          </View>
        ) : (
          <Text style={styles.heroSub}>{labels.remainingCountLabel}</Text>
        )}
      </View>

      <View style={styles.divider} />

      <View style={styles.stat}>
        <Text style={styles.statLabel}>Всего за период</Text>
        <Text style={styles.statValue}>{labels.totalLabel}</Text>
        {labels.totalRangeLabel ? (
          <Text style={styles.statSub}>{labels.totalRangeLabel}</Text>
        ) : null}
      </View>

      <View style={styles.divider} />

      <View style={styles.stat}>
        <View style={styles.statHead}>
          <Text style={styles.statLabel}>Оплачено</Text>
          <Text style={styles.statSub}>{labels.paidCountLabel}</Text>
        </View>
        <Text style={[styles.statValue, styles.statValuePaid]}>{labels.paidTotalLabel}</Text>
        <View style={styles.progress}>
          <ProgressBar value={labels.paidProgress} height={3} tone="paid" />
        </View>
      </View>

      {labels.overdueLabel ? (
        <View style={styles.overdue}>
          <Text style={styles.overdueText}>{labels.overdueLabel}</Text>
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      width: 300,
      flexShrink: 0,
      gap: spacing.sm,
      padding: spacing.lg,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
    },
    overline: {
      ...typography.overline,
      fontSize: 10.5,
      letterSpacing: 1.4,
      color: theme.colors.textSecondary,
    },
    hero: {
      gap: 2,
    },
    heroLabel: {
      ...typography.caption,
      fontSize: 12.5,
      color: theme.colors.textSecondary,
    },
    heroValue: {
      fontSize: 30,
      fontWeight: '800',
      letterSpacing: -0.9,
      color: theme.isDark ? '#FFFFFF' : theme.colors.textPrimary,
    },
    heroSub: {
      fontSize: 11,
      color: theme.colors.textMuted,
    },
    /** Unpriced names next to a real sum: a light accent tag, never grey text. */
    extrasTag: {
      alignSelf: 'flex-start',
      maxWidth: '100%',
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    extrasTagText: {
      fontSize: 11,
      fontWeight: '700',
      color: theme.colors.accent,
    },
    stat: {
      gap: 2,
    },
    statHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
    },
    statLabel: {
      ...typography.caption,
      fontSize: 12.5,
      color: theme.colors.textSecondary,
    },
    statValue: {
      fontSize: 17,
      fontWeight: '800',
      letterSpacing: -0.3,
      color: theme.colors.textPrimary,
    },
    statValuePaid: {
      color: theme.colors.emerald,
    },
    statSub: {
      fontSize: 10.5,
      color: theme.colors.textMuted,
    },
    progress: {
      paddingTop: spacing.xs,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: theme.colors.divider,
    },
    overdue: {
      paddingHorizontal: spacing.xs,
      paddingVertical: 5,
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
