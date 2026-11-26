import { Pencil } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing, typography } from '@/theme';
import type { Payment, PaymentOccurrence } from '@/types';
import { formatAmountLabel, formatDayWithWeekday } from '@/utils/format';

import { PaidCheckbox } from './PaidCheckbox';

interface PaymentRowProps {
  payment: Payment;
  occurrence: PaymentOccurrence;
  isLast: boolean;
  onToggle: (occurrenceId: string) => void;
  onEdit: (payment: Payment, occurrence: PaymentOccurrence) => void;
}

export function PaymentRow({
  payment,
  occurrence,
  isLast,
  onToggle,
  onEdit,
}: PaymentRowProps) {
  const isPaid = occurrence.isPaid;
  const amountLabel = formatAmountLabel(occurrence.actualAmount, {
    variance: payment.variance,
    isApproximate: payment.isApproximate,
  });
  const initial = payment.title.trim().charAt(0).toUpperCase() || '•';

  return (
    <View style={[styles.row, !isLast && styles.rowDivider]}>
      <Pressable
        onPress={() => onEdit(payment, occurrence)}
        accessibilityRole="button"
        accessibilityLabel={`${payment.title}, ${formatDayWithWeekday(occurrence.dueDate)}, ${amountLabel}`}
        accessibilityHint="Открыть форму платежа"
        style={({ pressed }) => [styles.bodyPress, pressed && styles.bodyPressed]}
      >
        <View style={[styles.badge, isPaid && styles.badgePaid]}>
          <Text style={[styles.badgeText, isPaid && styles.badgeTextPaid]}>{initial}</Text>
        </View>

        <View style={styles.body}>
          <Text style={[styles.title, isPaid && styles.titlePaid]} numberOfLines={1}>
            {payment.title}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {formatDayWithWeekday(occurrence.dueDate)}
            <Text style={styles.metaSeparator}> · </Text>
            <Text style={[styles.metaAmount, isPaid && styles.metaAmountPaid]}>{amountLabel}</Text>
            {isPaid ? <Text style={styles.metaPaid}> · оплачено</Text> : null}
          </Text>
        </View>

        <Pencil size={12} color={colors.textMuted} strokeWidth={2} />
      </Pressable>

      <Pressable
        onPress={() => onToggle(occurrence.id)}
        hitSlop={10}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: isPaid }}
        accessibilityLabel={isPaid ? 'Отметить как неоплаченный' : 'Отметить как оплаченный'}
        style={({ pressed }) => [styles.checkHit, pressed && styles.checkPressed]}
      >
        <PaidCheckbox checked={isPaid} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xxs,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  bodyPress: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xxs,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
  },
  bodyPressed: {
    backgroundColor: 'rgba(255, 255, 255, 0.035)',
  },
  badge: {
    width: 40,
    height: 40,
    borderRadius: radius.md - 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  badgePaid: {
    borderColor: 'rgba(91, 227, 176, 0.28)',
    backgroundColor: colors.positiveSoft,
  },
  badgeText: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.accent,
  },
  badgeTextPaid: {
    color: colors.positive,
  },
  body: {
    flex: 1,
    gap: 3,
  },
  title: {
    ...typography.headline,
    fontSize: 15.5,
    letterSpacing: -0.1,
  },
  titlePaid: {
    color: colors.textMuted,
    textDecorationLine: 'line-through',
  },
  meta: {
    ...typography.caption,
    fontSize: 12,
  },
  metaSeparator: {
    color: colors.textMuted,
    opacity: 0.6,
  },
  metaAmount: {
    color: colors.textSecondary,
    fontWeight: '700',
  },
  metaAmountPaid: {
    color: colors.textMuted,
    fontWeight: '600',
  },
  metaPaid: {
    color: colors.positive,
    fontWeight: '600',
  },
  checkHit: {
    padding: spacing.xs,
    borderRadius: radius.pill,
  },
  checkPressed: {
    opacity: 0.7,
  },
});
