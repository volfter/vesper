import { LinearGradient } from 'expo-linear-gradient';
import { AlertTriangle, ChevronDown, Pencil, Wallet } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { PaydayEvent } from '@/types';
import { daysBetween, type OccurrenceSummary } from '@/utils/dateEngine';
import {
  formatDayMonth,
  formatDays,
  formatMoney,
  formatMoneyRange,
  pluralRu,
} from '@/utils/format';

import { GlassCard } from './GlassCard';
import { ProgressBar } from './ProgressBar';

interface SummaryCardProps {
  summary: OccurrenceSummary;
  startDate: string;
  endDate: string;
  nextPayday: PaydayEvent | null;
  /** The single entry into period editing (#8). */
  onChangePeriod: () => void;
  /** Where unpriced payments can be inspected (#9). */
  onOpenAllPayments: () => void;
}

/** Period total; the remainder lives on the second line (#9). */
function resolveHeadline(summary: OccurrenceSummary): string {
  if (summary.totalCount === 0) {
    return 'Нет платежей';
  }
  const total = summary.paidTotal + summary.remainingTotal;
  if (total === 0) {
    return summary.unpricedTitles.length > 0 ? 'Без суммы' : formatMoney(0);
  }
  return `${summary.hasApproximateAmounts ? '≈\u00A0' : ''}${formatMoney(total)}`;
}

export function SummaryCard({
  summary,
  startDate,
  endDate,
  nextPayday,
  onChangePeriod,
  onOpenAllPayments,
}: SummaryCardProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [isRangeOpen, setRangeOpen] = useState(false);

  const progress = summary.totalCount > 0 ? summary.paidCount / summary.totalCount : 0;
  const headline = resolveHeadline(summary);
  const allPaid = summary.totalCount > 0 && summary.paidCount === summary.totalCount;
  const canShowRange = summary.hasVariances && summary.remainingTotal > 0;
  const periodDays = Math.max(1, daysBetween(startDate, endDate) + 1);
  const progressTone = summary.overdueCount > 0 ? 'danger' : allPaid ? 'paid' : 'accent';

  const toggleRange = () => {
    setRangeOpen((open) => !open);
  };

  return (
    <GlassCard cornerRadius={radius.xl} intensity={36} contentStyle={styles.content}>
      <LinearGradient
        colors={['rgba(124, 140, 255, 0.20)', 'rgba(124, 140, 255, 0.0)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      <View style={styles.topRow}>
        <View style={styles.topText}>
          <Text style={styles.kicker} numberOfLines={1}>
            ПЕРИОД · {formatDayMonth(startDate).toUpperCase()} — {formatDayMonth(endDate).toUpperCase()}
          </Text>
          <Text style={styles.kickerSubtle} numberOfLines={1}>
            {formatDays(periodDays)}
          </Text>
        </View>
        <Pressable
          onPress={onChangePeriod}
          accessibilityRole="button"
          accessibilityLabel="Изменить период"
          style={({ pressed }) => [styles.editButton, pressed && styles.pressed]}
        >
          <Pencil size={12} color={theme.colors.textSecondary} strokeWidth={2.4} />
          <Text style={styles.editLabel}>Изменить</Text>
        </Pressable>
      </View>

      <Pressable
        onPress={toggleRange}
        disabled={!canShowRange}
        accessibilityRole={canShowRange ? 'button' : undefined}
        accessibilityLabel={`Всего за период: ${headline}. Осталось оплатить: ${formatMoney(
          summary.remainingTotal,
        )}`}
        accessibilityHint={
          canShowRange ? 'Показать диапазон с учётом примерных сумм' : undefined
        }
        accessibilityState={canShowRange ? { expanded: isRangeOpen } : undefined}
        style={styles.amountRow}
      >
        <Text
          style={styles.amount}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.55}
        >
          {headline}
        </Text>
        {canShowRange ? (
          <View style={[styles.rangeToggle, isRangeOpen && styles.rangeToggleActive]}>
            <ChevronDown
              size={16}
              color={theme.colors.accent}
              strokeWidth={2.6}
              style={isRangeOpen ? styles.rangeChevronOpen : undefined}
            />
          </View>
        ) : null}
      </Pressable>

      <Text style={[styles.remainder, allPaid && styles.remainderPaid]}>
        {allPaid
          ? 'Все платежи периода закрыты'
          : `Осталось ${summary.hasApproximateAmounts ? '≈ ' : ''}${formatMoney(
              summary.remainingTotal,
            )}`}
      </Text>

      {canShowRange && isRangeOpen ? (
        <View style={styles.rangeBubble}>
          <Text style={styles.rangeLabel}>С учётом ± по примерным суммам</Text>
          <Text style={styles.rangeValue}>
            {formatMoneyRange(summary.remainingMin, summary.remainingMax)}
          </Text>
        </View>
      ) : null}

      {summary.overdueCount > 0 ? (
        <View style={styles.overdueRow} accessibilityRole="text">
          <View style={styles.overdueIcon}>
            <AlertTriangle size={13} color={theme.colors.danger} strokeWidth={2.4} />
          </View>
          <Text style={styles.overdueText}>
            Просрочено {formatMoney(summary.overdueTotal)} ·{' '}
            {summary.overdueCount}{' '}
            {pluralRu(summary.overdueCount, ['платёж', 'платежа', 'платежей'])}
          </Text>
        </View>
      ) : null}

      <View style={styles.metaRow}>
        <Text style={styles.metaText}>
          {summary.paidCount} из {summary.totalCount} оплачено
        </Text>
        <Text style={[styles.metaText, allPaid && styles.metaAccent]}>
          {allPaid ? 'период закрыт' : `${summary.remainingCount} осталось`}
        </Text>
      </View>

      <ProgressBar value={progress} tone={progressTone} />

      {summary.unpricedTitles.length > 0 ? (
        <Pressable
          onPress={onOpenAllPayments}
          accessibilityRole="button"
          accessibilityLabel={`Не входит в сумму: ${summary.unpricedTitles.join(', ')}`}
          style={({ pressed }) => [styles.unpricedRow, pressed && styles.pressed]}
        >
          <Text style={styles.unpricedLabel}>Не входит в сумму:</Text>
          <Text style={styles.unpricedTitles} numberOfLines={2}>
            {summary.unpricedTitles.join(', ')}
          </Text>
        </Pressable>
      ) : null}

      {nextPayday ? (
        <View style={styles.paydayRow}>
          <View style={styles.paydayIcon}>
            <Wallet size={12} color={theme.colors.positive} strokeWidth={2.2} />
          </View>
          <Text style={styles.paydayText} numberOfLines={1}>
            Поступление {formatDayMonth(nextPayday.date)}, {nextPayday.time}
          </Text>
          <View style={styles.demoBadge}>
            <Text style={styles.demoBadgeText}>демо</Text>
          </View>
        </View>
      ) : null}
    </GlassCard>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    content: {
      padding: spacing.lg,
      gap: spacing.xs,
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    topText: {
      flex: 1,
      gap: 1,
    },
    kicker: {
      ...typography.overline,
      fontSize: 10,
      letterSpacing: 1.1,
      color: theme.colors.textSecondary,
    },
    kickerSubtle: {
      ...typography.caption,
      fontSize: 11,
      color: theme.colors.textMuted,
    },
    editButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    pressed: {
      opacity: 0.7,
    },
    editLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    amountRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      marginTop: spacing.xxs,
    },
    amount: {
      ...typography.display,
      fontSize: 42,
      lineHeight: 48,
      flexShrink: 1,
      color: theme.colors.textPrimary,
    },
    rangeToggle: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    rangeToggleActive: {
      borderColor: theme.colors.accent,
    },
    rangeChevronOpen: {
      transform: [{ rotate: '180deg' }],
    },
    remainder: {
      ...typography.headline,
      fontSize: 16,
      color: theme.colors.textSecondary,
      marginTop: -spacing.xxs,
    },
    remainderPaid: {
      color: theme.colors.paid,
    },
    rangeBubble: {
      gap: 3,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    rangeLabel: {
      ...typography.caption,
      fontSize: 11,
      color: theme.colors.accent,
      fontWeight: '600',
    },
    rangeValue: {
      ...typography.headline,
      fontSize: 16,
      color: theme.colors.textPrimary,
    },
    overdueRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: 'rgba(255, 122, 138, 0.35)',
      backgroundColor: theme.colors.dangerSoft,
    },
    overdueIcon: {
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.dangerSoft,
    },
    overdueText: {
      ...typography.label,
      flex: 1,
      fontSize: 12.5,
      color: theme.colors.danger,
    },
    metaRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'baseline',
      marginTop: spacing.xxs,
      gap: spacing.sm,
    },
    metaText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.colors.textMuted,
      letterSpacing: 0.1,
    },
    metaAccent: {
      color: theme.colors.paid,
    },
    unpricedRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'baseline',
      gap: 4,
      minHeight: MIN_TOUCH,
      paddingTop: spacing.xs,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.divider,
    },
    unpricedLabel: {
      ...typography.caption,
      fontSize: 12,
      fontWeight: '700',
      color: theme.colors.warning,
    },
    unpricedTitles: {
      ...typography.caption,
      flexShrink: 1,
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    paydayRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: 30,
    },
    paydayIcon: {
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.positiveSoft,
    },
    paydayText: {
      ...typography.caption,
      flexShrink: 1,
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    demoBadge: {
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: radius.xs,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
    },
    demoBadgeText: {
      fontSize: 9.5,
      fontWeight: '700',
      letterSpacing: 0.4,
      color: theme.colors.textMuted,
    },
  });
