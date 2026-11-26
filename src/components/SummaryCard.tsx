import { LinearGradient } from 'expo-linear-gradient';
import { ChevronDown, Info, Pencil, Wallet } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing, typography } from '@/theme';
import type { PaydayEvent } from '@/types';
import type { OccurrenceSummary } from '@/utils/dateEngine';
import { formatDayMonth, formatMoney, formatMoneyRange } from '@/utils/format';

import { GlassCard } from './GlassCard';
import { ProgressBar } from './ProgressBar';

interface SummaryCardProps {
  summary: OccurrenceSummary;
  endDate: string;
  nextPayday: PaydayEvent | null;
  onChangePeriod: () => void;
}

function resolveAmountHeadline(summary: OccurrenceSummary): string {
  if (summary.totalCount === 0) {
    return 'Нет платежей';
  }
  if (summary.remainingTotal > 0) {
    const prefix = summary.hasApproximateAmounts ? '≈ ' : '';
    return `${prefix}${formatMoney(summary.remainingTotal)}`;
  }
  if (summary.unpricedTitles.length > 0) {
    return 'Без суммы';
  }
  return formatMoney(0);
}

export function SummaryCard({ summary, endDate, nextPayday, onChangePeriod }: SummaryCardProps) {
  const [isRangeOpen, setRangeOpen] = useState(false);
  const progress = summary.totalCount > 0 ? summary.paidCount / summary.totalCount : 0;
  const headline = resolveAmountHeadline(summary);
  const allPaid = summary.totalCount > 0 && summary.paidCount === summary.totalCount;
  const canShowRange = summary.hasVariances && summary.remainingTotal > 0;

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
        <Text style={styles.kicker}>ОСТАЛОСЬ ДО {formatDayMonth(endDate).toUpperCase()}</Text>
        <Pressable
          onPress={onChangePeriod}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Изменить период"
          style={({ pressed }) => [styles.editButton, pressed && styles.pressed]}
        >
          <Pencil size={11} color={colors.textSecondary} strokeWidth={2.4} />
          <Text style={styles.editLabel}>Изменить</Text>
        </Pressable>
      </View>

      <Pressable
        onPress={() => setRangeOpen((open) => !open)}
        disabled={!canShowRange}
        accessibilityRole={canShowRange ? 'button' : undefined}
        accessibilityLabel={`Осталось оплатить: ${headline}`}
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
              size={12}
              color={isRangeOpen ? colors.accent : colors.textMuted}
              strokeWidth={2.6}
              style={isRangeOpen ? styles.rangeChevronOpen : undefined}
            />
          </View>
        ) : null}
      </Pressable>

      {canShowRange ? (
        isRangeOpen ? (
          <View style={styles.rangeBubble}>
            <View style={styles.rangeHeader}>
              <Info size={11} color={colors.accent} strokeWidth={2.4} />
              <Text style={styles.rangeLabel}>С учётом ± по примерным суммам</Text>
            </View>
            <Text style={styles.rangeValue}>
              {formatMoneyRange(summary.remainingMin, summary.remainingMax)}
            </Text>
          </View>
        ) : (
          <Text style={styles.rangeHint}>Нажмите на сумму, чтобы увидеть диапазон</Text>
        )
      ) : null}

      {summary.unpricedTitles.length > 0 ? (
        <Text style={styles.unpriced} numberOfLines={2}>
          + {summary.unpricedTitles.join(', ')}
        </Text>
      ) : null}

      <View style={styles.metaRow}>
        <Text style={styles.metaText}>
          {summary.paidCount} из {summary.totalCount} оплачено
        </Text>
        <Text style={[styles.metaText, allPaid && styles.metaAccent]}>
          {allPaid ? 'период закрыт' : `${summary.remainingCount} осталось`}
        </Text>
      </View>

      <ProgressBar value={progress} />

      {nextPayday ? (
        <View style={styles.paydayRow}>
          <View style={styles.paydayIcon}>
            <Wallet size={12} color={colors.positive} strokeWidth={2.2} />
          </View>
          <Text style={styles.paydayText}>
            Поступление {formatDayMonth(nextPayday.date)}, {nextPayday.time}
          </Text>
        </View>
      ) : null}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    gap: spacing.sm,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  kicker: {
    ...typography.overline,
    fontSize: 10.5,
    letterSpacing: 1.2,
  },
  editButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  pressed: {
    opacity: 0.7,
  },
  editLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.textSecondary,
    letterSpacing: 0.1,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: 2,
  },
  amount: {
    ...typography.display,
    fontSize: 44,
    lineHeight: 50,
    flexShrink: 1,
  },
  rangeToggle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  rangeToggleActive: {
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  rangeChevronOpen: {
    transform: [{ rotate: '180deg' }],
  },
  rangeBubble: {
    gap: 3,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  rangeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  rangeLabel: {
    ...typography.caption,
    fontSize: 11,
    color: colors.accent,
    fontWeight: '600',
  },
  rangeValue: {
    ...typography.headline,
    fontSize: 16,
    color: colors.textPrimary,
  },
  rangeHint: {
    ...typography.caption,
    fontSize: 11,
    color: colors.textMuted,
    marginTop: -2,
  },
  unpriced: {
    ...typography.headline,
    fontSize: 17,
    color: colors.textSecondary,
    marginTop: -6,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginTop: spacing.xxs,
  },
  metaText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.textMuted,
    letterSpacing: 0.1,
  },
  metaAccent: {
    color: colors.positive,
  },
  paydayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.xxs,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  paydayIcon: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.positiveSoft,
  },
  paydayText: {
    ...typography.caption,
    fontSize: 12,
    color: colors.textSecondary,
  },
});
