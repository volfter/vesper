import { Pause, Pencil, Play, Trash2 } from 'lucide-react-native';
import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import ReanimatedSwipeable, {
  SwipeDirection,
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { noteSwipeRowClosed, noteSwipeRowOpened, registerSwipeRow } from '@/lib/swipeRows';
import type { Theme } from '@/theme';
import { MIN_TOUCH, glassBackdropFilter, radius, spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment, PaymentOccurrence } from '@/types';
import { overdueDays } from '@/utils/dateEngine';
import { formatDayMonth, formatDaysShort, formatMoney } from '@/utils/format';
import { hapticImpactLight, hapticSelection } from '@/utils/haptics';

import { PaidCheckbox } from './PaidCheckbox';

/** Revealed width of the «Изменить» plate on a right swipe. */
const LEFT_ACTION_WIDTH = 96;
/** Two compact plates behind a left swipe: pause/resume and delete. */
const RIGHT_ACTION_WIDTH = 140;
const RIGHT_ACTION_BUTTON_WIDTH = 64;
/** Horizontal travel that activates the pan, so vertical scrolling stays free. */
const SWIPE_ACTIVATE_X = 20;
/** Travel at which a released row settles into its open position. */
const SWIPE_THRESHOLD = 44;
/** First-row hint: a light peek that shows the edit action is one swipe away. */
const HINT_PEEK = 36;

/**
 * Web keeps native vertical panning and kills text selection, so a horizontal
 * drag in iOS Safari / a PWA never lands on the browser's own gestures.
 */
const WEB_DRAG_STYLE: ViewStyle =
  Platform.OS === 'web'
    ? ({ touchAction: 'pan-y', userSelect: 'none' } as unknown as ViewStyle)
    : {};

/**
 * The plate behind a strip is mounted for the row's whole life — the library
 * measures it to size the swipe — and feed rows are often translucent, so an
 * idle plate fades out instead of bleeding through the title and the digits
 * (#31). `reveal` lets the one-time hint show the plate while the row is still
 * closed.
 */
function SwipePlate({
  progress,
  reveal,
  style,
  children,
}: {
  progress: SharedValue<number>;
  reveal?: SharedValue<number>;
  style: ViewStyle;
  children: ReactNode;
}) {
  const fade = useAnimatedStyle(() => ({
    opacity: Math.max(progress.value, reveal?.value ?? 0) > 0.001 ? 1 : 0,
  }));

  return <Animated.View style={[style, fade]}>{children}</Animated.View>;
}

interface PaymentRowProps {
  payment: Payment;
  occurrence: PaymentOccurrence;
  /** Today's ISO date, used to mark overdue charges (#14). */
  today: string;
  onToggle: (occurrenceId: string) => void;
  /** Row tap: open the full payment form (#3). */
  onEdit: (payment: Payment) => void;
  /** Amount tap: edit this charge only (#10). */
  onEditAmount: (payment: Payment, occurrence: PaymentOccurrence) => void;
  /** Left swipe «Пауза» / «Возобновить»: flips `isActive` (#31). */
  onTogglePause: (payment: Payment) => void;
  /** Left swipe «Удалить»: drops the record after a confirmation (#31). */
  onDelete: (payment: Payment) => void;
  /** First row only: a one-time peek that hints at the hidden actions (#31). */
  peekEdit?: boolean;
  /** Fires as the peek starts, so the hint is never replayed (#31). */
  onPeekEditShown?: () => void;
}

/**
 * One occurrence of the period as a narrow feed strip: "Аренда · 10 дек" on the
 * left, the sum and a compact check on the right. Tactile matte plates: open
 * charges sit on graphite with a slim accent bar, paid ones settle into a
 * muted emerald plate. Receipts ("поступление") read the same way but never
 * grow a debt: no overdue mark, a "+" on the sum and "получено" as the
 * closing state.
 *
 * The strip swipes (#31): right reveals «Изменить», left keeps two compact
 * plates — pause/resume and delete — pinned open. A tap on the title still
 * opens the form, which is the desktop / web fallback.
 */
export function PaymentRow({
  payment,
  occurrence,
  today,
  onToggle,
  onEdit,
  onEditAmount,
  onTogglePause,
  onDelete,
  peekEdit = false,
  onPeekEditShown,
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
  const isVellum = theme.variant === 'vellum';
  /** The OLED theme reads the state from the check, the tone and the badge. */
  const isOled = theme.id === 'dark-mono';
  /** Nothing keeps the red wash and frame of a late charge on its flat row. */
  const isNothing = theme.id === 'nothing';
  const showAccentBar = !isOled;
  /** Feed grouping (#29); "Без категории" is never stored, so empty means none. */
  const rawCategory = payment.category?.trim();
  const category = rawCategory && rawCategory !== 'Без категории' ? rawCategory : null;
  const dayLabel = formatDayMonth(occurrence.dueDate);
  const statusLabel = isIncome
    ? isPaid
      ? 'Получено'
      : null
    : isPaid
      ? 'Оплачено'
      : isOverdue
        ? `Просрочено ${formatDaysShort(daysLate)}`
        : null;
  const stateLabel = isIncome
    ? isPaid
      ? 'Получено'
      : 'Не получено'
    : isPaid
      ? 'Оплачено'
      : 'Не оплачено';

  const editRule = () => {
    hapticSelection();
    onEdit(payment);
  };

  const swipeRef = useRef<SwipeableMethods>(null);
  /** «Пауза» tapped: flip the record once the strip has folded (#31). */
  const pendingPause = useRef(false);
  const closeSwipe = useCallback(() => {
    swipeRef.current?.close();
  }, []);

  // One open strip at a time: the next swipe folds the previous row (#31).
  useEffect(
    () => registerSwipeRow(occurrence.id, closeSwipe),
    [closeSwipe, occurrence.id],
  );

  /** Right swipe settled: the row reveals the form and folds itself. */
  const editFromSwipe = useCallback(() => {
    onEdit(payment);
    closeSwipe();
  }, [closeSwipe, onEdit, payment]);

  const togglePause = useCallback(() => {
    hapticSelection();
    // A paused charge leaves the feed, so let the strip fold first: dropping it
    // while the pan is still alive races the gesture handler's teardown (#31).
    pendingPause.current = true;
    closeSwipe();
  }, [closeSwipe]);

  const settlePause = useCallback(() => {
    if (!pendingPause.current) {
      return;
    }
    pendingPause.current = false;
    onTogglePause(payment);
  }, [onTogglePause, payment]);

  const removePayment = useCallback(() => {
    hapticImpactLight();
    closeSwipe();
    onDelete(payment);
  }, [closeSwipe, onDelete, payment]);

  // The one-time hint moves the strip itself, so the plate behind it shows.
  const hint = useSharedValue(0);
  const hintPlayed = useRef(false);

  useEffect(() => {
    if (!peekEdit || hintPlayed.current) {
      return;
    }
    hintPlayed.current = true;
    onPeekEditShown?.();
    hint.value = withSequence(
      withTiming(1, { duration: 300 }),
      withDelay(160, withTiming(0, { duration: 260 })),
    );
    return () => cancelAnimation(hint);
  }, [hint, onPeekEditShown, peekEdit]);

  const hintPeek = useAnimatedStyle(() => ({
    transform: [{ translateX: hint.value * HINT_PEEK }],
  }));

  const entryLabel = isIncome ? 'поступление' : 'платёж';

  return (
    <ReanimatedSwipeable
      ref={swipeRef}
      leftThreshold={SWIPE_THRESHOLD}
      rightThreshold={SWIPE_THRESHOLD}
      overshootLeft={false}
      overshootRight={false}
      dragOffsetFromLeft={SWIPE_ACTIVATE_X}
      dragOffsetFromRight={-SWIPE_ACTIVATE_X}
      containerStyle={[styles.swipe, isMono ? styles.swipeMono : null, WEB_DRAG_STYLE]}
      onSwipeableOpenStartDrag={() => noteSwipeRowOpened(occurrence.id)}
      onSwipeableWillOpen={() => hapticSelection()}
      onSwipeableOpen={(direction) => {
        // A right swipe is a shortcut for the form itself (#31).
        if (direction === SwipeDirection.RIGHT) {
          editFromSwipe();
        }
      }}
      onSwipeableClose={() => {
        noteSwipeRowClosed(occurrence.id);
        settlePause();
      }}
      renderLeftActions={(progress) => (
        <SwipePlate progress={progress} reveal={hint} style={styles.actionEditPlate}>
          <Pressable
            onPress={editFromSwipe}
            accessibilityRole="button"
            accessibilityLabel={`Изменить ${entryLabel}`}
            style={({ pressed }) => [styles.actionEdit, pressed && styles.actionPressed]}
          >
            <Pencil size={15} color={theme.colors.accent} strokeWidth={2.4} />
            <Text style={styles.actionEditText} numberOfLines={1}>
              Изменить
            </Text>
          </Pressable>
        </SwipePlate>
      )}
      renderRightActions={(progress) => (
        <SwipePlate progress={progress} style={styles.actionsPlate}>
          <View style={styles.actions}>
            <Pressable
              onPress={togglePause}
              accessibilityRole="button"
              accessibilityLabel={isPaused ? `Возобновить ${entryLabel}` : `Приостановить ${entryLabel}`}
              style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}
            >
              {isPaused ? (
                <Play size={14} color={theme.colors.textPrimary} strokeWidth={2.2} />
              ) : (
                <Pause size={14} color={theme.colors.textPrimary} strokeWidth={2.2} />
              )}
              <Text style={styles.actionText} numberOfLines={1}>
                {isPaused ? 'Возобновить' : 'Пауза'}
              </Text>
            </Pressable>
            <Pressable
              onPress={removePayment}
              accessibilityRole="button"
              accessibilityLabel={`Удалить ${entryLabel}`}
              style={({ pressed }) => [
                styles.action,
                styles.actionDanger,
                pressed && styles.actionPressed,
              ]}
            >
              <Trash2 size={14} color={theme.colors.danger} strokeWidth={2.2} />
              <Text style={[styles.actionText, styles.actionDangerText]} numberOfLines={1}>
                Удалить
              </Text>
            </Pressable>
          </View>
        </SwipePlate>
      )}
    >
      {/* The hint moves the strip only, so the plate behind it shows through. */}
      <Animated.View style={hintPeek}>
        <View
          style={[
            styles.row,
            isMono
              ? styles.rowMono
              : isGlass
                ? styles.rowGlass
                : isPaid
                  ? styles.rowPaid
                  : styles.rowUnpaid,
            isMono && isPaid ? styles.rowPaidMono : null,
            isVellum ? styles.rowVellum : null,
            isOverdue
              ? isMono && !isNothing
                ? styles.rowOverdueMono
                : styles.rowOverdue
              : null,
            isOverdue ? { borderWidth: theme.overdueBorderWidth } : null,
          ]}
        >
          <Pressable
            onPress={editRule}
            accessibilityRole="button"
            accessibilityLabel={[
              payment.title,
              category,
              isIncome ? 'Поступление' : null,
              dayLabel,
              effectiveAmount === null ? 'без суммы' : formatMoney(effectiveAmount, payment.currency),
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
              isMono && isOverdue && showAccentBar ? styles.bodyOverdueMono : null,
              pressed && (isMono ? styles.pressedMono : styles.bodyPressed),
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
            <View style={[
              styles.text,
              isVellum ? styles.textVellum : null,
            ]}>
              <Text
                style={[
                  styles.title,
                  isPaid ? styles.titlePaid : null,
                  isMono && isPaid ? styles.titlePaidMono : null,
                ]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {payment.title}
              </Text>
              {/* Second line stays quiet: day · category, and on a late charge a
                  compact overdue badge instead of a burgundy chip. */}
              <View style={styles.metaRow}>
                <Text
                  style={[
                    styles.meta,
                    isMono ? styles.metaMono : null,
                    isMono && isPaid ? styles.metaPaidMono : null,
                  ]}
                  numberOfLines={1}
                >
                  {dayLabel}
                  {category ? ` · ${category}` : ''}
                </Text>
                {isOverdue && statusLabel !== null ? (
                  <Text
                    style={[styles.metaOverdue, isNothing ? styles.metaOverdueNothing : null]}
                    numberOfLines={1}
                  >
                    {statusLabel}
                  </Text>
                ) : null}
              </View>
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
              accessibilityRole="button"
              accessibilityLabel={
                effectiveAmount !== null
                  ? `Изменить сумму этого ${isIncome ? 'поступления' : 'платежа'}: ${formatMoney(effectiveAmount, payment.currency)}`
                  : `Указать сумму этого ${isIncome ? 'поступления' : 'платежа'}`
              }
              accessibilityHint={isIncome ? 'Фактическая сумма этого поступления' : 'Фактическая сумма этой оплаты'}
              style={({ pressed }) => [
                styles.amountPill,
                pressed && (isMono ? styles.pressedMono : styles.pressed),
              ]}
            >
              {effectiveAmount !== null ? (
                <Text
                  style={[
                    styles.amount,
                    isIncome ? styles.amountIncome : isPaid ? styles.amountPaid : null,
                    /* A settled payment loses its cue: the sum steps back with the title. */
                    isMono ? styles.amountMono : null,
                    isMono && isPaid ? styles.amountMonoPaid : null,
                    isVellum && isPaid ? styles.amountVellumPaid : null,
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {isIncome ? '+' : ''}
                  {payment.isApproximate && occurrence.actualAmount === null ? '≈\u00A0' : ''}
                  {formatMoney(effectiveAmount, payment.currency)}
                </Text>
              ) : (
                /* One tap opens the charge sum dialog, even when nothing is priced. */
                <Text style={styles.amountPlaceholder}>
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
                pressed && (isMono ? styles.pressedMono : styles.pressed),
              ]}
            >
              <PaidCheckbox checked={isPaid} />
            </Pressable>
          </View>
        </View>
      </Animated.View>
    </ReanimatedSwipeable>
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
    rowVellum: {
      borderColor: theme.colors.border,
      borderBottomColor: theme.colors.divider,
      backgroundColor: theme.colors.surface,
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
      backgroundColor:
        theme.variant === 'vellum'
          ? theme.colors.warning
          : theme.variant === 'mono'
            ? theme.colors.rowAccent
            : theme.colors.accent,
    },
    /** Money in keeps the emerald bar in both states. */
    accentIncome: {
      backgroundColor: theme.colors.paid,
    },
    accentPaid: {
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.rowSettledAccent : theme.colors.paid,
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
    /** Vellum: a truncated title keeps a visible gap before the sum. */
    textVellum: {
      paddingRight: spacing.xs,
    },
    /** Day and category with the overdue badge as its trailing sibling. */
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minWidth: 0,
    },
    /** Quiet second line: day · category, red only on a late charge. */
    meta: {
      flexShrink: 1,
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
    /** Late charge tail: a compact badge with real air around its ink. */
    metaOverdue: {
      marginLeft: 6,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 6,
      fontSize: 11,
      fontWeight: '600',
      color: theme.variant === 'vellum' ? theme.colors.dangerBadgeText : theme.colors.overdueText,
      ...(theme.variant === 'vellum' ? {
        overflow: 'hidden',
        backgroundColor: theme.colors.dangerBadgeSurface,
      } : {}),
    },
    /** Nothing: the debt chip turns solid red with white ink. */
    metaOverdueNothing: {
      overflow: 'hidden',
      color: theme.colors.dangerBadgeText,
      backgroundColor: theme.colors.dangerBadgeSurface,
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
    /**
     * Amount tap zone: a big invisible target over the digits, 10 px clear of
     * the round check. No fill — a dark well behind the sum read as a hole.
     */
    amountPill: {
      minWidth: 68,
      minHeight: MIN_TOUCH,
      flexShrink: 1,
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
    amountVellumPaid: {
      color: theme.colors.textSecondary,
      fontWeight: '600',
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
      width: MIN_TOUCH,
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
    /** Clips the plates behind the strip and keeps the row's own corners. */
    swipe: {
      overflow: 'hidden',
      borderRadius: theme.controlRadius,
    },
    swipeMono: {
      /** Same corner as the monochrome capsule it holds. */
      borderRadius: theme.isDark ? 18 : theme.controlRadius,
    },
    /** Right swipe: one calm plate with the accent ink of the theme. */
    actionEditPlate: {
      width: LEFT_ACTION_WIDTH,
      backgroundColor: theme.colors.surface,
    },
    actionEdit: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingLeft: 10,
    },
    actionEditText: {
      fontSize: 10.5,
      fontWeight: '700',
      letterSpacing: 0.1,
      color: theme.colors.accent,
    },
    /** Left swipe: two compact plates pinned open until the next gesture. */
    actionsPlate: {
      width: RIGHT_ACTION_WIDTH,
    },
    actions: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'stretch',
      justifyContent: 'flex-end',
      gap: 6,
      paddingLeft: 6,
    },
    action: {
      width: RIGHT_ACTION_BUTTON_WIDTH,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
      borderRadius: radius.xs,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    /** Destructive plate: the danger wash of the active palette. */
    actionDanger: {
      borderColor: theme.colors.dangerBorder,
      backgroundColor: theme.colors.dangerSoft,
    },
    actionText: {
      fontSize: 9.5,
      fontWeight: '700',
      letterSpacing: 0.1,
      color: theme.colors.textSecondary,
    },
    actionDangerText: {
      color: theme.colors.danger,
    },
    actionPressed: {
      opacity: 0.65,
    },
  });
