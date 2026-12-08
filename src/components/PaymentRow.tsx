import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, glassBackdropFilter, radius, spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment, PaymentOccurrence } from '@/types';
import { overdueDays } from '@/utils/dateEngine';
import { formatDayMonth, formatMoney, pluralRu } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

import { PaidCheckbox } from './PaidCheckbox';

interface PaymentRowProps {
  payment: Payment;
  occurrence: PaymentOccurrence;
  /** Today's ISO date, used to mark overdue charges (#14). */
  today: string;
  /** Horizon panel: the closing row drops its bottom hairline. */
  isLast?: boolean;
  onToggle: (occurrenceId: string) => void;
  /** Row tap: open the full payment form (#3). */
  onEdit: (payment: Payment) => void;
  /** Amount tap: edit this charge only (#10). */
  onEditAmount: (payment: Payment, occurrence: PaymentOccurrence) => void;
}

/**
 * One occurrence of the period as a narrow feed strip: "Аренда · 10 дек" on the
 * left, the sum and a compact check on the right. Tactile matte plates: open
 * charges sit on graphite with a slim accent bar, paid ones settle into a
 * muted emerald plate. The atmospheric themes drop the plate entirely and read
 * as open rows on the evening panel, separated by a hairline. Receipts
 * ("поступление") read the same way but never grow a debt: no overdue mark, a
 * "+" on the sum and "получено" as the closing state.
 */
export function PaymentRow({
  payment,
  occurrence,
  today,
  isLast = false,
  onToggle,
  onEdit,
  onEditAmount,
}: PaymentRowProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  const isPaid = occurrence.isPaid;
  const isIncome = payment.kind === 'income';
  const effectiveAmount = occurrence.actualAmount ?? payment.amount;
  const isOverdue = payment.isActive && !isIncome && !isPaid && occurrence.dueDate < today;
  const daysLate = isOverdue ? overdueDays(occurrence.dueDate, today) : 0;
  const isPaused = !payment.isActive;
  const isGlass = theme.variant === 'glass';
  const isMono = theme.variant === 'mono';
  /** The horizon themes read as open rows on the evening panel. */
  const isHorizon = theme.variant === 'horizon';
  /** The OLED theme reads the state from the check, the tone and the badge. */
  const isOled = theme.id === 'dark-mono';
  const showAccentBar = !isOled && !isHorizon;
  /** Feed grouping (#29); "Без категории" is never stored, so empty means none. */
  const rawCategory = payment.category?.trim();
  const category = rawCategory && rawCategory !== 'Без категории' ? rawCategory : null;
  const dayLabel = formatDayMonth(occurrence.dueDate);
  const statusLabel = isIncome
    ? isPaid
      ? 'получено'
      : null
    : isPaid
      ? 'оплачено'
      : isOverdue
        ? `просрочено ${daysLate} ${pluralRu(daysLate, ['день', 'дня', 'дней'])}`
        : null;
  const stateLabel = isIncome
    ? isPaid
      ? 'получено'
      : 'не получено'
    : isPaid
      ? 'оплачено'
      : 'не оплачено';

  const editRule = () => {
    hapticSelection();
    onEdit(payment);
  };

  return (
    <View
      style={[
        styles.row,
        isMono
          ? styles.rowMono
          : isHorizon
            ? isPaid
              ? styles.rowHorizonPaid
              : styles.rowHorizon
            : isGlass
              ? styles.rowGlass
              : isPaid
                ? styles.rowPaid
                : styles.rowUnpaid,
        isMono && isPaid ? styles.rowPaidMono : null,
        isOverdue
          ? isMono
            ? styles.rowOverdueMono
            : isHorizon
              ? null
              : styles.rowOverdue
          : null,
        /* The horizon rows have no plate to outline: the chip marks the debt. */
        isOverdue && !isHorizon ? { borderWidth: theme.overdueBorderWidth } : null,
        isHorizon && isLast ? styles.rowHorizonLast : null,
      ]}
    >
      <Pressable
        onPress={editRule}
        onLongPress={editRule}
        accessibilityRole="button"
        accessibilityLabel={[
          payment.title,
          category,
          isIncome ? 'поступление' : null,
          dayLabel,
          effectiveAmount === null ? 'без суммы' : formatMoney(effectiveAmount),
          statusLabel,
          isPaused ? 'на паузе' : null,
        ]
          .filter((part): part is string => Boolean(part))
          .join(', ')}
        accessibilityHint={isIncome ? 'Открыть форму поступления' : 'Открыть форму платежа'}
        style={({ pressed }) => [
          styles.body,
          isMono ? styles.bodyMono : null,
          isOled ? styles.bodyMonoOled : null,
          isHorizon ? styles.bodyHorizon : null,
          isMono && isOverdue && showAccentBar ? styles.bodyOverdueMono : null,
          pressed && (isMono ? styles.pressedMono : isHorizon ? styles.pressedHorizon : styles.bodyPressed),
        ]}
      >
        {showAccentBar ? (
          <View
            style={[
              styles.accent,
              isIncome ? styles.accentIncome : isPaid ? styles.accentPaid : styles.accentUnpaid,
              isOverdue ? styles.accentOverdue : null,
              isMono && isOverdue ? styles.accentOverdueMono : null,
            ]}
          />
        ) : null}
        <View style={[styles.text, isHorizon ? styles.textHorizon : null]}>
          <Text
            style={[
              styles.title,
              isPaid ? styles.titlePaid : null,
              isMono && isPaid ? styles.titlePaidMono : null,
              isHorizon ? styles.titleHorizon : null,
              isHorizon && isPaid ? styles.titleHorizonPaid : null,
            ]}
            numberOfLines={1}
          >
            {payment.title}
          </Text>
          {/* Second line stays quiet: day · category, and on a late charge a
              plain red "просрочено" tail instead of a burgundy chip. */}
          <Text
            style={[
              styles.meta,
              isMono ? styles.metaMono : null,
              isMono && isPaid ? styles.metaPaidMono : null,
              isHorizon ? styles.metaHorizon : null,
            ]}
            numberOfLines={1}
          >
            {dayLabel}
            {category ? ` · ${category}` : ''}
            {isOverdue && statusLabel !== null ? (
              <Text style={styles.metaOverdue}>{` · ${statusLabel}`}</Text>
            ) : null}
          </Text>
        </View>
      </Pressable>

      <View
        style={[
          styles.trailing,
          isMono ? styles.trailingMono : null,
          isOled ? styles.trailingMonoOled : null,
        ]}
      >
        {/* Silent 64×34 target over the digits, 10 px clear of the check. */}
        <Pressable
          onPress={() => {
            hapticSelection();
            onEditAmount(payment, occurrence);
          }}
          onLongPress={editRule}
          accessibilityRole="button"
          accessibilityLabel={
            effectiveAmount !== null
              ? `Изменить сумму этого ${isIncome ? 'поступления' : 'платежа'}: ${formatMoney(effectiveAmount)}`
              : `Указать сумму этого ${isIncome ? 'поступления' : 'платежа'}`
          }
          accessibilityHint={isIncome ? 'Фактическая сумма этого поступления' : 'Фактическая сумма этой оплаты'}
          style={({ pressed }) => [
            styles.amountPill,
            pressed && (isMono ? styles.pressedMono : isHorizon ? styles.pressedHorizon : styles.pressed),
          ]}
        >
          {effectiveAmount !== null ? (
            <Text
              style={[
                styles.amount,
                isHorizon ? styles.amountHorizon : null,
                isIncome ? styles.amountIncome : isPaid ? styles.amountPaid : null,
                /* A settled payment loses its cue: the sum steps back with the title. */
                isHorizon && isPaid && !isIncome ? styles.amountHorizonPaid : null,
                isMono ? styles.amountMono : null,
                isMono && isPaid ? styles.amountMonoPaid : null,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {isIncome ? '+' : ''}
              {payment.isApproximate && occurrence.actualAmount === null ? '≈\u00A0' : ''}
              {formatMoney(effectiveAmount)}
            </Text>
          ) : (
            /* One tap opens the charge sum dialog, even when nothing is priced. */
            <Text
              style={[
                styles.amountPlaceholder,
                isHorizon ? styles.amountPlaceholderHorizon : null,
              ]}
            >
              + Сумма
            </Text>
          )}
        </Pressable>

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
          style={({ pressed }) => [
            styles.checkHit,
            pressed && (isMono ? styles.pressedMono : isHorizon ? styles.pressedHorizon : styles.pressed),
          ]}
        >
          <PaidCheckbox checked={isPaid} />
        </Pressable>
      </View>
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
      borderRadius: theme.controlRadius,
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
    /** Glass themes float the row on a frosted pane instead of a tinted plate. */
    rowGlass: {
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
      ...glassBackdropFilter(theme, theme.cardBackdropBlur),
    },
    rowOverdue: {
      /* Soft red wash on hued themes; contrast plate on monochrome ones. */
      borderColor: theme.colors.overdueBorder,
      backgroundColor: theme.colors.overdueSurface,
    },
    /* Monochrome: a two-tone tactile capsule — text on the left plate,
       money and the check on a deeper right plate behind a hairline. */
    rowMono: {
      gap: 0,
      paddingLeft: 0,
      paddingRight: 0,
      /** OLED keeps the 18px capsule; the Swiss ledger snaps to its 8px grid. */
      borderRadius: theme.isDark ? 18 : theme.controlRadius,
      borderColor: theme.colors.monoRowBorder,
      backgroundColor: theme.colors.monoRowLeft,
      overflow: 'hidden',
    },
    rowOverdueMono: {
      /** Same hairline as every card: the fill alone marks the debt. */
      borderColor: theme.colors.monoRowBorder,
      backgroundColor: theme.colors.overdueSurface,
    },
    /**
     * Horizon themes: open rows on the continuous evening panel — no fill, no
     * corners, no frame. The 14 px of air lives on the tap surface itself, so
     * the hairline sits right under the last line of content.
     */
    rowHorizon: {
      minHeight: 0,
      paddingLeft: 0,
      paddingRight: 0,
      borderRadius: 0,
      borderWidth: 0,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.panelDivider,
      backgroundColor: 'transparent',
    },
    /** Settled charges keep the open row: only their ink steps back. */
    rowHorizonPaid: {
      minHeight: 0,
      paddingLeft: 0,
      paddingRight: 0,
      borderRadius: 0,
      borderWidth: 0,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.panelDivider,
      backgroundColor: 'transparent',
    },
    /** The closing row of the panel: the panel edge is the last line. */
    rowHorizonLast: {
      borderBottomWidth: 0,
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
    /** Horizon: the tap surface carries the row's 14 px of air. */
    bodyHorizon: {
      paddingVertical: 14,
      borderRadius: 0,
    },
    bodyMono: {
      flex: 1,
      paddingLeft: spacing.xs,
      minHeight: 56,
    },
    /** OLED has no accent bar, so the text keeps its own 18 px inset. */
    bodyMonoOled: {
      paddingLeft: 18,
      paddingRight: 14,
    },
    /** Overdue: the white bar sits flush on the card's inner edge. */
    bodyOverdueMono: {
      paddingLeft: 0,
    },
    /** Right plate of the monochrome capsule: money + round check. */
    trailing: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    /** Mono: one even card, so the money cluster only hugs the right edge. */
    trailingMono: {
      flexShrink: 0,
      alignSelf: 'stretch',
      justifyContent: 'center',
      gap: 0,
      paddingRight: 12,
    },
    /** OLED keeps a slightly wider right inset to match the 18 px text side. */
    trailingMonoOled: {
      paddingRight: 14,
    },
    /** Paid rows sink into a darker plate and step back from the open ones. */
    rowPaidMono: {
      backgroundColor: theme.colors.monoRowPaid,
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
      backgroundColor: theme.colors.overdueAccent,
    },
    /** Monochrome themes thicken the bar: contrast replaces the red hue. */
    accentOverdueMono: {
      width: 4,
      height: 40,
      borderRadius: 0,
      backgroundColor: theme.colors.monoRingArc,
    },
    text: {
      flex: 1,
      minWidth: 0,
      gap: 2,
      paddingVertical: spacing.xs,
    },
    /** The open horizon row already carries its own vertical air. */
    textHorizon: {
      paddingVertical: 0,
    },
    /** Quiet second line: day · category, red only on a late charge. */
    meta: {
      fontSize: 11.5,
      fontWeight: '500',
      letterSpacing: 0.1,
      color: theme.colors.textMuted,
    },
    metaMono: {
      color: theme.colors.textSecondary,
    },
    /** Settled rows mute the day too, so paid cards read as one quiet block. */
    metaPaidMono: {
      color: theme.colors.monoRowDone,
    },
    /** Horizon plates: the tail rests on the navy panel and steps back. */
    metaHorizon: {
      color: theme.colors.listTextMuted,
    },
    /** Late charge tail: plain warm red text, no pill behind it. */
    metaOverdue: {
      fontWeight: '600',
      color: theme.colors.overdueText,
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
    titlePaidMono: {
      color: theme.colors.monoRowDone,
    },
    /** Horizon plates: light ink, settled rows step back one tone. */
    titleHorizon: {
      color: theme.colors.listText,
    },
    titleHorizonPaid: {
      color: theme.colors.listTextMuted,
    },
    /**
     * Amount tap zone: a big invisible target over the digits, 10 px clear of
     * the round check. No fill — a dark well behind the sum read as a hole.
     */
    amountPill: {
      minWidth: 68,
      minHeight: 34,
      marginRight: 10,
      paddingHorizontal: 8,
      borderRadius: 8,
      justifyContent: 'center',
      alignItems: 'flex-end',
    },
    amount: {
      fontSize: 15,
      fontWeight: '700',
      letterSpacing: -0.2,
      color: theme.colors.textPrimary,
    },
    /** No price yet: a quiet "+ Сумма" invite, still a full-size tap zone. */
    amountPlaceholder: {
      fontSize: 12,
      fontWeight: '500',
      letterSpacing: 0.1,
      color: theme.colors.textMuted,
    },
    amountPaid: {
      color: theme.colors.paid,
    },
    amountHorizon: {
      color: theme.colors.listText,
    },
    /** A settled sum keeps the row title ink: no cue, no weight. */
    amountHorizonPaid: {
      color: theme.colors.listTextMuted,
    },
    amountPlaceholderHorizon: {
      color: theme.colors.listTextMuted,
    },
    amountIncome: {
      color: theme.colors.paid,
    },
    amountMono: {
      color: theme.colors.textPrimary,
      fontWeight: '800',
      letterSpacing: -0.2,
    },
    amountMonoPaid: {
      color: theme.colors.monoRowDone,
      fontWeight: '600',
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
    /** Mono plates keep their fill; press reads as a dim instead of a wash. */
    pressedMono: {
      opacity: 0.55,
    },
    /** Horizon plates dim on press as well: no pale wash over the navy. */
    pressedHorizon: {
      opacity: 0.72,
    },
  });
