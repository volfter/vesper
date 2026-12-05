import { PauseCircle } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment, PaymentOccurrence } from '@/types';
import { daysBetween } from '@/utils/dateEngine';
import { formatAmountLabel, formatDayWithWeekday, pluralRu } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

import { PaidCheckbox } from './PaidCheckbox';

interface PaymentRowProps {
  payment: Payment;
  occurrence: PaymentOccurrence;
  /** Today's ISO date, used to mark overdue charges (#14). */
  today: string;
  isLast: boolean;
  onToggle: (occurrenceId: string) => void;
  /** Row tap: open the full payment form (#3). */
  onEdit: (payment: Payment, occurrence: PaymentOccurrence) => void;
  /** Amount tap: edit this charge only (#10). */
  onEditAmount: (payment: Payment, occurrence: PaymentOccurrence) => void;
}

/**
 * One charge of the period. There is no pencil any more (#3): the row itself
 * opens the form, while the sum opens the micro-window for the actual bill.
 */
export function PaymentRow({
  payment,
  occurrence,
  today,
  isLast,
  onToggle,
  onEdit,
  onEditAmount,
}: PaymentRowProps) {
  const styles = useThemedStyles(createStyles);
  const theme = useTheme();

  const isPaid = occurrence.isPaid;
  const effectiveAmount = occurrence.actualAmount ?? payment.amount;
  const amountLabel =
    effectiveAmount === null
      ? 'Без суммы'
      : formatAmountLabel(effectiveAmount, {
          variance: payment.variance,
          isApproximate: payment.isApproximate,
        });
  const initial = payment.title.trim().charAt(0).toUpperCase() || '•';
  const isOverdue = !isPaid && occurrence.dueDate < today;
  const overdueDays = isOverdue ? Math.max(1, daysBetween(occurrence.dueDate, today)) : 0;
  const isPaused = !payment.isActive;

  const dayLabel = formatDayWithWeekday(occurrence.dueDate);
  const statusLabel = isPaid
    ? 'оплачено'
    : isOverdue
      ? `просрочено ${overdueDays} ${pluralRu(overdueDays, ['день', 'дня', 'дней'])}`
      : null;

  return (
    <View style={[styles.row, !isLast && styles.rowDivider]}>
      <Pressable
        onPress={() => {
          hapticSelection();
          onEdit(payment, occurrence);
        }}
        accessibilityRole="button"
        accessibilityLabel={[
          payment.title,
          dayLabel,
          amountLabel,
          statusLabel,
          isPaused ? 'на паузе' : null,
        ]
          .filter((part): part is string => Boolean(part))
          .join(', ')}
        accessibilityHint="Открыть форму платежа"
        style={({ pressed }) => [styles.bodyPress, pressed && styles.bodyPressed]}
      >
        <View style={[styles.badge, isPaid && styles.badgePaid, isOverdue && styles.badgeOverdue]}>
          <Text
            style={[
              styles.badgeText,
              isPaid && styles.badgeTextPaid,
              isOverdue && styles.badgeTextOverdue,
            ]}
          >
            {initial}
          </Text>
        </View>

        <View style={styles.body}>
          <View style={styles.titleRow}>
            <Text style={[styles.title, isPaid && styles.titlePaid]} numberOfLines={1}>
              {payment.title}
            </Text>
            {isPaused ? (
              <View style={styles.pauseBadge}>
                <PauseCircle size={10} color={theme.colors.textMuted} strokeWidth={2.4} />
                <Text style={styles.pauseBadgeText}>пауза</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.meta} numberOfLines={2}>
            {dayLabel}
            {statusLabel ? (
              <Text style={isPaid ? styles.metaPaid : styles.metaOverdue}>
                {' · '}
                {statusLabel}
              </Text>
            ) : null}
          </Text>
        </View>
      </Pressable>

      <Pressable
        onPress={() => {
          hapticSelection();
          onEditAmount(payment, occurrence);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Изменить сумму этой оплаты: ${amountLabel}`}
        style={({ pressed }) => [styles.amountHit, pressed && styles.amountPressed]}
      >
        <Text
          style={[
            styles.amount,
            isPaid && styles.amountPaid,
            isOverdue && styles.amountOverdue,
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
        >
          {amountLabel}
        </Text>
      </Pressable>

      <Pressable
        onPress={() => {
          hapticSelection();
          onToggle(occurrence.id);
        }}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: isPaid }}
        accessibilityLabel={`${payment.title}: ${isPaid ? 'оплачено' : 'не оплачено'}`}
        accessibilityHint={isPaid ? 'Снять отметку об оплате' : 'Отметить как оплаченный'}
        style={({ pressed }) => [styles.checkHit, pressed && styles.checkPressed]}
      >
        <PaidCheckbox checked={isPaid} />
      </Pressable>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.xxs,
      paddingVertical: spacing.xxs,
    },
    rowDivider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.divider,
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
      backgroundColor: theme.colors.inputFill,
    },
    badge: {
      width: 40,
      height: 40,
      borderRadius: radius.md - 2,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    badgePaid: {
      borderColor: theme.colors.paidSoft,
      backgroundColor: theme.colors.paidSoft,
    },
    badgeOverdue: {
      borderColor: theme.colors.dangerSoft,
      backgroundColor: theme.colors.dangerSoft,
    },
    badgeText: {
      fontSize: 16,
      fontWeight: '700',
      color: theme.colors.accent,
    },
    badgeTextPaid: {
      color: theme.colors.paid,
    },
    badgeTextOverdue: {
      color: theme.colors.danger,
    },
    body: {
      flex: 1,
      gap: 3,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xxs,
    },
    title: {
      ...typography.headline,
      flexShrink: 1,
      fontSize: 15.5,
      letterSpacing: -0.1,
      color: theme.colors.textPrimary,
    },
    titlePaid: {
      color: theme.colors.textMuted,
      textDecorationLine: 'line-through',
    },
    pauseBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: 5,
      paddingVertical: 1,
      borderRadius: radius.xs,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    pauseBadgeText: {
      fontSize: 9.5,
      fontWeight: '700',
      letterSpacing: 0.3,
      color: theme.colors.textMuted,
    },
    meta: {
      ...typography.caption,
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    metaPaid: {
      color: theme.colors.paid,
      fontWeight: '600',
    },
    metaOverdue: {
      color: theme.colors.danger,
      fontWeight: '700',
    },
    amountHit: {
      minHeight: MIN_TOUCH,
      minWidth: MIN_TOUCH,
      justifyContent: 'center',
      alignItems: 'flex-end',
      paddingHorizontal: spacing.xs,
      borderRadius: radius.md,
    },
    amountPressed: {
      backgroundColor: theme.colors.inputFill,
    },
    amount: {
      fontSize: 14.5,
      fontWeight: '700',
      color: theme.colors.textPrimary,
      maxWidth: 110,
    },
    amountPaid: {
      color: theme.colors.textMuted,
      fontWeight: '600',
    },
    amountOverdue: {
      color: theme.colors.danger,
    },
    checkHit: {
      minWidth: MIN_TOUCH,
      minHeight: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
    },
    checkPressed: {
      opacity: 0.7,
    },
  });
