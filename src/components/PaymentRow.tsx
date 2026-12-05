import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment, PaymentOccurrence } from '@/types';
import { daysBetween } from '@/utils/dateEngine';
import { formatDayMonth, formatMoney, pluralRu } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

import { PaidCheckbox } from './PaidCheckbox';

interface PaymentRowProps {
  payment: Payment;
  occurrence: PaymentOccurrence;
  /** Today's ISO date, used to mark overdue charges (#14). */
  today: string;
  onToggle: (occurrenceId: string) => void;
  /** Row tap: open the full payment form (#3). */
  onEdit: (payment: Payment, occurrence: PaymentOccurrence) => void;
  /** Amount tap: edit this charge only (#10). */
  onEditAmount: (payment: Payment, occurrence: PaymentOccurrence) => void;
}

/**
 * One occurrence of the period as a narrow feed strip: "Аренда · 10 дек" on the
 * left, the sum and a compact check on the right. Tactile matte plates: open
 * charges sit on graphite with a slim accent bar, paid ones settle into a
 * muted emerald plate. Receipts ("поступление") read the same way but never
 * grow a debt: no overdue plate, a "+" on the sum and "получено" as the
 * closing state.
 */
export function PaymentRow({
  payment,
  occurrence,
  today,
  onToggle,
  onEdit,
  onEditAmount,
}: PaymentRowProps) {
  const styles = useThemedStyles(createStyles);

  const isPaid = occurrence.isPaid;
  const isIncome = payment.kind === 'income';
  const effectiveAmount = occurrence.actualAmount ?? payment.amount;
  const isOverdue = !isIncome && !isPaid && occurrence.dueDate < today;
  const overdueDays = isOverdue ? Math.max(1, daysBetween(occurrence.dueDate, today)) : 0;
  const isPaused = !payment.isActive;
  const dayLabel = formatDayMonth(occurrence.dueDate);
  const statusLabel = isIncome
    ? isPaid
      ? 'получено'
      : null
    : isPaid
      ? 'оплачено'
      : isOverdue
        ? `просрочено ${overdueDays} ${pluralRu(overdueDays, ['день', 'дня', 'дней'])}`
        : null;
  const stateLabel = isIncome
    ? isPaid
      ? 'получено'
      : 'не получено'
    : isPaid
      ? 'оплачено'
      : 'не оплачено';

  return (
    <View
      style={[
        styles.row,
        isPaid ? styles.rowPaid : styles.rowUnpaid,
        isOverdue ? styles.rowOverdue : null,
      ]}
    >
      <Pressable
        onPress={() => {
          hapticSelection();
          onEdit(payment, occurrence);
        }}
        accessibilityRole="button"
        accessibilityLabel={[
          payment.title,
          isIncome ? 'поступление' : null,
          dayLabel,
          effectiveAmount === null ? 'без суммы' : formatMoney(effectiveAmount),
          statusLabel,
          isPaused ? 'на паузе' : null,
        ]
          .filter((part): part is string => Boolean(part))
          .join(', ')}
        accessibilityHint={isIncome ? 'Открыть форму поступления' : 'Открыть форму платежа'}
        style={({ pressed }) => [styles.body, pressed && styles.bodyPressed]}
      >
        <View
          style={[
            styles.accent,
            isIncome ? styles.accentIncome : isPaid ? styles.accentPaid : styles.accentUnpaid,
            isOverdue ? styles.accentOverdue : null,
          ]}
        />
        <Text style={styles.text} numberOfLines={1}>
          <Text style={[styles.title, isPaid ? styles.titlePaid : null]}>{payment.title}</Text>
          <Text style={[styles.date, isOverdue ? styles.dateOverdue : null]}> · {dayLabel}</Text>
          {isPaused ? <Text style={styles.paused}> · пауза</Text> : null}
        </Text>
      </Pressable>

      {effectiveAmount !== null ? (
        <Pressable
          onPress={() => {
            hapticSelection();
            onEditAmount(payment, occurrence);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Изменить сумму этого ${isIncome ? 'поступления' : 'платежа'}: ${formatMoney(effectiveAmount)}`}
          style={({ pressed }) => [styles.amountHit, pressed && styles.pressed]}
        >
          <Text
            style={[styles.amount, isIncome ? styles.amountIncome : isPaid ? styles.amountPaid : null]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {isIncome ? '+' : ''}
            {payment.isApproximate ? '≈\u00A0' : ''}
            {formatMoney(effectiveAmount)}
          </Text>
        </Pressable>
      ) : (
        <View style={styles.amountHit} />
      )}

      <Pressable
        onPress={() => onToggle(occurrence.id)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: isPaid }}
        accessibilityLabel={`${payment.title}: ${stateLabel}`}
        accessibilityHint={
          isIncome
            ? isPaid
              ? 'Снять отметку о получении'
              : 'Отметить как получено'
            : isPaid
              ? 'Снять отметку об оплате'
              : 'Отметить как оплаченный'
        }
        style={({ pressed }) => [styles.checkHit, pressed && styles.pressed]}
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
      gap: 2,
      minHeight: 46,
      paddingLeft: spacing.xs,
      paddingRight: spacing.xxs,
      borderRadius: radius.md,
      borderWidth: 1,
    },
    rowUnpaid: {
      borderColor: theme.colors.pendingBorder,
      backgroundColor: theme.colors.pendingSurface,
    },
    rowPaid: {
      borderColor: theme.colors.paidBorder,
      backgroundColor: theme.colors.paidSurface,
    },
    rowOverdue: {
      borderColor: theme.colors.dangerBorder,
      backgroundColor: theme.colors.dangerSurface,
    },
    body: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: MIN_TOUCH,
      paddingRight: spacing.xxs,
      borderRadius: radius.sm,
    },
    bodyPressed: {
      backgroundColor: theme.colors.glassStrong,
    },
    accent: {
      width: 3,
      height: 18,
      borderRadius: 2,
    },
    accentUnpaid: {
      backgroundColor: theme.colors.accent,
    },
    /** Money in keeps the emerald bar in both states. */
    accentIncome: {
      backgroundColor: theme.colors.paid,
    },
    accentPaid: {
      backgroundColor: theme.colors.paid,
    },
    accentOverdue: {
      backgroundColor: theme.colors.danger,
    },
    text: {
      flex: 1,
      minWidth: 0,
      paddingVertical: spacing.xs,
    },
    title: {
      fontSize: 13.5,
      fontWeight: '700',
      letterSpacing: -0.1,
      color: theme.colors.textPrimary,
    },
    titlePaid: {
      color: theme.colors.textSecondary,
    },
    date: {
      fontSize: 12.5,
      fontWeight: '500',
      color: theme.colors.textMuted,
    },
    dateOverdue: {
      color: theme.colors.danger,
      fontWeight: '700',
    },
    paused: {
      fontSize: 11,
      fontWeight: '600',
      color: theme.colors.textMuted,
    },
    amountHit: {
      minWidth: 52,
      minHeight: MIN_TOUCH,
      justifyContent: 'center',
      alignItems: 'flex-end',
      paddingHorizontal: spacing.xxs,
      borderRadius: radius.sm,
    },
    amount: {
      fontSize: 13,
      fontWeight: '700',
      letterSpacing: -0.1,
      color: theme.colors.textPrimary,
    },
    amountPaid: {
      color: theme.colors.paid,
      fontWeight: '600',
    },
    amountIncome: {
      color: theme.colors.paid,
    },
    checkHit: {
      width: 40,
      height: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
    },
    pressed: {
      backgroundColor: theme.colors.glassStrong,
    },
  });
