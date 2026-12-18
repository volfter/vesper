import { Pause, Pencil, Play, Trash2 } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type ViewStyle,
} from 'react-native';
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

import {
  noteSwipeActionTouch,
  noteSwipeRowClosed,
  noteSwipeRowOpened,
  registerSwipeRow,
  swipeRowHostId,
} from '@/lib/swipeRows';
import type { Theme } from '@/theme';
import {
  MIN_TOUCH,
  MOTION_DURATION,
  MOTION_EASING,
  MOTION_OPACITY,
  glassBackdropFilter,
  radius,
  spacing,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/colors';
import type { Payment, PaymentOccurrence } from '@/types';
import { overdueDays } from '@/utils/dateEngine';
import { formatDayMonth, formatDaysShort, formatMoney } from '@/utils/format';
import { hapticImpactLight, hapticSelection } from '@/utils/haptics';

import { PaidCheckbox } from './PaidCheckbox';
import type { HintTarget } from './OnboardingTour';

/** Revealed width of the «Изменить» panel: the pill plus its 8 px air. */
const LEFT_ACTION_WIDTH = 104;
/**
 * Panel behind a left swipe: two equal pills plus the 8 px that keeps the last
 * one clear of the clip edge.
 */
const RIGHT_ACTION_WIDTH = 148;
/** Air between the slid strip and the panel that follows its edge (#31). */
const ACTION_GAP = 8;
/** Horizontal travel that activates the pan, so vertical scrolling stays free. */
const SWIPE_ACTIVATE_X = 20;
/** Travel at which a released row settles into its open position. */
const SWIPE_THRESHOLD = 44;
/**
 * Travel that turns a press into a drag. The browser fires `click` right after
 * the release, so a tap that moved is never a tap (#31).
 */
const TAP_SLOP = 5;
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
 * RNGH 3.x paints `touch-action: none` on the web view it attaches to, and an
 * inline value beats the `pan-y` from `WEB_DRAG_STYLE`. `none` cancels the
 * browser's own vertical panning, so a touch that starts on a row can no longer
 * scroll the feed on mobile Safari or in a PWA. Put `pan-y` back once the
 * library has attached, and keep it pinned: the value is rewritten whenever a
 * handler is attached, enabled or disabled.
 */
function useWebPanYTouchAction(hostId: string) {
  useEffect(() => {
    if (Platform.OS !== 'web') {
      return;
    }
    const host = document.getElementById(hostId);
    if (host === null) {
      return;
    }
    const pin = (node: HTMLElement) => {
      if (node.style.touchAction === 'none') {
        node.style.touchAction = 'pan-y';
      }
    };
    const pinAll = () => {
      pin(host);
      for (const node of host.querySelectorAll<HTMLElement>('[style]')) {
        pin(node);
      }
    };
    pinAll();
    /* The strip rewrites its own transform every frame, so the watch stays on
       one attribute and only reads a string before writing anything. */
    const observer = new MutationObserver(pinAll);
    observer.observe(host, { subtree: true, attributes: true, attributeFilter: ['style'] });
    return () => observer.disconnect();
  }, [hostId]);
}

/**
 * The action panel rides the strip's own edge instead of sitting still under it
 * (#31). `ReanimatedSwipeable` mounts both panels as `absoluteFill` layers
 * behind the children, so a panel that never moves shows through every
 * translucent card — glass and horizon themes included. Here the panel is
 * pushed fully outside the clip while the strip is closed and follows the pan
 * one-to-one, which keeps it strictly inside the space the strip has vacated.
 * `reveal` carries the one-time hint, which nudges the strip without a pan.
 *
 * The panel box paints nothing: a fill across the whole width ran a full-height
 * stripe through the 8 px air beside the strip (#31), so the fill, the frame
 * and the corners belong to the pills alone.
 */
function SwipePlate({
  side,
  progress,
  translation,
  width,
  reveal,
  style,
  box,
  children,
}: {
  /** Side of the strip the panel emerges from. */
  side: 'left' | 'right';
  progress: SharedValue<number>;
  translation: SharedValue<number>;
  width: number;
  reveal?: SharedValue<number>;
  style: ViewStyle;
  /** Transparent box that travels with the strip and only carries the pills. */
  box: ViewStyle;
  children: ReactNode;
}) {
  const slide = useAnimatedStyle(() => {
    const drag = translation.value;
    const peek = (reveal?.value ?? 0) * HINT_PEEK;
    const travel =
      side === 'left'
        ? drag + peek - width - ACTION_GAP
        : drag + width + ACTION_GAP;

    return {
      transform: [{ translateX: travel }],
      opacity: Math.min(1, Math.max(progress.value, reveal?.value ?? 0)),
    };
  });

  // The box stays untransformed on purpose: the strip measures the panel through
  // a sibling spacer, and a shifted box reports a shifted edge, which makes the
  // row settle at the wrong width. Only the box travels.
  return (
    <View style={style}>
      <Animated.View style={[box, slide]} onTouchStart={noteSwipeActionTouch}>
        {children}
      </Animated.View>
    </View>
  );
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
  /** Spot of the tour: the strip of the first row of the feed. */
  spotlightRef?: HintTarget;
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
  spotlightRef,
}: PaymentRowProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  /** The web container of the strip; `useWebPanYTouchAction` finds it by id. */
  const swipeHostId = swipeRowHostId(occurrence.id);
  useWebPanYTouchAction(swipeHostId);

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
  /** BWR keeps the red wash and frame of a late charge on its flat row. */
  const isBwr = theme.id === 'bwr';
  /** Vesper: one calm sapphire plate, an indigo marker and muted settled ink. */
  const isVesper = theme.id === 'vesper';
  /** Obsidian: the flat plates keep a cut top edge that catches the light. */
  const isDarkMinimal = theme.id === 'dark-minimal';
  /**
   * BWR drops the slim bar for three round dots: a late charge burns all three
   * red, an open one keeps a red head over two matte-silver dots, and a settled
   * row fades all three into graphite.
   */
  const bwrDotInks: readonly (string | undefined)[] = isOverdue
    ? [theme.colors.accent, theme.colors.accent, theme.colors.accent]
    : isPaid
      ? [theme.colors.textMuted, theme.colors.textMuted, theme.colors.textMuted]
      : [theme.colors.accent, theme.colors.rowAccent, theme.colors.rowAccent];
  /**
   * A settled row steps back a touch so the open charges stay in front. The
   * walk runs on the UI thread and only touches opacity, so the row never
   * re-lays out and never blinks when the feed moves it to another group.
   */
  const rowInk = useSharedValue(isPaid ? MOTION_OPACITY.rowPaid : 1);
  const rowFade = useAnimatedStyle(() => ({ opacity: rowInk.value }));

  useEffect(() => {
    rowInk.set(
      withTiming(isPaid ? MOTION_OPACITY.rowPaid : 1, {
        duration: MOTION_DURATION.normal,
        easing: MOTION_EASING,
      }),
    );
  }, [isPaid, rowInk]);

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

  /** X the current press started at, so a moved press is not a tap (#31). */
  const pressStartX = useRef<number | null>(null);
  /** The pan took over, so the release is a drag and not a tap (#31). */
  const dragMoved = useRef(false);
  /** A panel is pinned open, so a tap on the strip only folds it back (#31). */
  const swipeOpen = useRef(false);
  /** The check dips under the finger; the row owns the press of its circle. */
  const [checkPressed, setCheckPressed] = useState(false);

  /** Remembers where the press began; runs for every tap zone of the strip. */
  const takePress = useCallback((event: GestureResponderEvent) => {
    pressStartX.current = event.nativeEvent.pageX;
    dragMoved.current = false;
  }, []);

  /**
   * A real tap: it neither travelled nor landed on a pinned-open strip. A drag
   * release reaches here as `click` on web — that one is dropped, and a tap on
   * an opened row folds the panel instead of opening the form (#31).
   */
  const tap = useCallback(
    (action: () => void) => (event: GestureResponderEvent) => {
      const start = pressStartX.current;
      pressStartX.current = null;
      const moved = start !== null && Math.abs(event.nativeEvent.pageX - start) > TAP_SLOP;
      if (dragMoved.current || moved) {
        dragMoved.current = false;
        return;
      }
      if (swipeOpen.current) {
        closeSwipe();
        return;
      }
      action();
    },
    [closeSwipe],
  );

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
      /* `id` is a plain `View` prop that reaches RNGH's web container; the
         swipeable's own prop types just do not list the pass-through. */
      {...({ id: swipeHostId } as object)}
      leftThreshold={SWIPE_THRESHOLD}
      rightThreshold={SWIPE_THRESHOLD}
      overshootLeft={false}
      overshootRight={false}
      dragOffsetFromLeft={SWIPE_ACTIVATE_X}
      dragOffsetFromRight={-SWIPE_ACTIVATE_X}
      containerStyle={[styles.swipe, isMono ? styles.swipeMono : null, WEB_DRAG_STYLE]}
      onSwipeableOpenStartDrag={() => {
        dragMoved.current = true;
        noteSwipeRowOpened(occurrence.id);
      }}
      onSwipeableCloseStartDrag={() => {
        dragMoved.current = true;
      }}
      onSwipeableWillOpen={() => hapticSelection()}
      onSwipeableOpen={(direction) => {
        swipeOpen.current = true;
        // A right swipe is a shortcut for the form itself (#31).
        if (direction === SwipeDirection.RIGHT) {
          editFromSwipe();
        }
      }}
      onSwipeableClose={() => {
        swipeOpen.current = false;
        noteSwipeRowClosed(occurrence.id);
        settlePause();
      }}
      renderLeftActions={(progress, translation) => (
        <SwipePlate
          side="left"
          progress={progress}
          translation={translation}
          width={LEFT_ACTION_WIDTH}
          reveal={hint}
          style={styles.actionEditPlate}
          box={styles.plateBox}
        >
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
      renderRightActions={(progress, translation) => (
        <SwipePlate
          side="right"
          progress={progress}
          translation={translation}
          width={RIGHT_ACTION_WIDTH}
          style={styles.actionsPlate}
          box={styles.plateBox}
        >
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
      <Animated.View ref={spotlightRef} style={hintPeek}>
        <Animated.View
          style={[
            styles.row,
            isMono
              ? styles.rowMono
              : isGlass
                ? styles.rowGlass
                : isVesper
                  ? styles.rowVesper
                  : isPaid
                    ? styles.rowPaid
                    : styles.rowUnpaid,
            isMono && isPaid ? styles.rowPaidMono : null,
            isVellum ? styles.rowVellum : null,
            isOverdue
              ? isMono && !isBwr
                ? styles.rowOverdueMono
                : styles.rowOverdue
              : null,
            isOverdue ? { borderWidth: theme.overdueBorderWidth } : null,
            isDarkMinimal ? styles.rowDarkMinimal : null,
            rowFade,
          ]}
        >
          <Pressable
            onPressIn={takePress}
            onPress={tap(editRule)}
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
              isMono && isOverdue && showAccentBar && !isBwr
                ? styles.bodyOverdueMono
                : null,
              pressed && (isMono ? styles.pressedMono : styles.bodyPressed),
            ]}
          >
            {showAccentBar ? (
              isBwr ? (
                <View style={[styles.glyphDots, isPaid ? styles.glyphDotsPaid : null]}>
                  <View style={[styles.glyphDot, { backgroundColor: bwrDotInks[0] }]} />
                  <View style={[styles.glyphDot, { backgroundColor: bwrDotInks[1] }]} />
                  <View style={[styles.glyphDot, { backgroundColor: bwrDotInks[2] }]} />
                </View>
              ) : (
                <View
                  style={[
                    styles.accent,
                    isIncome ? styles.accentIncome : isPaid ? styles.accentPaid : styles.accentUnpaid,
                    isOverdue ? styles.accentOverdue : null,
                    isMono && isOverdue ? styles.accentOverdueMono : null,
                    /* The brand rail of an open charge carries its own light. */
                    isVesper && !isPaid && !isIncome
                      ? isOverdue
                        ? styles.accentGlowOverdue
                        : styles.accentGlowUpcoming
                      : null,
                  ]}
                />
              )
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
                  isVesper && isPaid ? styles.titlePaidVesper : null,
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
                    style={[styles.metaOverdue, isBwr ? styles.metaOverdueBwr : null]}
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
              onPressIn={takePress}
              onPress={tap(() => {
                hapticSelection();
                onEditAmount(payment, occurrence);
              })}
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
                    isVesper && isPaid ? styles.amountVesperPaid : null,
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
              onPressIn={(event) => {
                takePress(event);
                setCheckPressed(true);
              }}
              onPressOut={() => setCheckPressed(false)}
              onPress={tap(() => onToggle(occurrence.id))}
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
              /* The circle itself answers the finger, so the hit area stays calm
                 instead of washing out under it. */
              style={styles.checkHit}
            >
              <PaidCheckbox checked={isPaid} pressed={checkPressed} />
            </Pressable>
          </View>
        </Animated.View>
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
    /** Obsidian: the top hairline catches light like a bevelled stone edge. */
    rowDarkMinimal: {
      borderTopColor: theme.colors.cardTopHighlight,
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
    /** Vesper: one evening glass plate for every state, with a moon sheen. */
    rowVesper: {
      borderColor: theme.colors.border,
      borderTopColor: theme.cardHighlight ?? theme.colors.border,
      backgroundColor: theme.colors.surface,
      ...glassBackdropFilter(theme, theme.cardBackdropBlur),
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
    /** BWR feed glyph: three round dots stacked where the slim bar sits. */
    glyphDots: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
    },
    /** A settled row steps back, so its glyph fades with it. */
    glyphDotsPaid: {
      opacity: 0.45,
    },
    glyphDot: {
      width: 3,
      height: 3,
      borderRadius: 999,
    },
    accentUnpaid: {
      backgroundColor:
        theme.variant === 'vellum'
          ? theme.colors.warning
          : theme.variant === 'mono'
            ? theme.colors.rowAccent
            : theme.id === 'vesper'
              ? theme.colors.rowAccentBright
              : theme.colors.rowAccent,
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
      backgroundColor:
        theme.id === 'vesper' ? theme.colors.overdueAccentBright : theme.colors.overdueAccent,
    },
    /**
     * Brand rail: the marker itself glows, so a 3 px line still reads on the
     * night plate. Native paints one shadow, web two halos — a tight core and
     * a wide bloom; no other theme carries a halo here.
     */
    accentGlowUpcoming: {
      ...(Platform.OS === 'web'
        ? {
            boxShadow:
              `0 0 5px ${withAlpha(theme.colors.rowAccentBright, 0.9)}, ` +
              `0 0 14px ${withAlpha(theme.colors.rowAccentDeep, 0.75)}`,
          }
        : {
            shadowColor: theme.colors.rowAccentDeep,
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 0.95,
            shadowRadius: 8,
          }),
    },
    accentGlowOverdue: {
      ...(Platform.OS === 'web'
        ? {
            boxShadow: `0 0 8px ${withAlpha(theme.colors.overdueAccentBright, 0.65)}`,
          }
        : {
            shadowColor: theme.colors.overdueAccentBright,
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 0.65,
            shadowRadius: 6,
          }),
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
    /** BWR: the debt chip turns solid red with white ink. */
    metaOverdueBwr: {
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
    /** Vesper: a settled title sinks to the quiet twilight grey. */
    titlePaidVesper: {
      color: theme.colors.textMuted,
    },
    /**
     * Amount tap zone: a big invisible target over the digits, 10 px clear of
     * the round check. No fill — a dark well behind the sum read as a hole.
     */
    amountPill: {
      /** Room for "12 830,50 ₽": kopecks must never fold into an ellipsis. */
      minWidth: 84,
      minHeight: MIN_TOUCH,
      flexShrink: 1,
      marginRight: 10,
      paddingHorizontal: 8,
      borderRadius: 8,
      justifyContent: 'center',
      alignItems: 'flex-end',
    },
    amount: {
      flexShrink: 0,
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
    /** Vesper: the settled sum steps back with the title, no green cue. */
    amountVesperPaid: {
      color: theme.colors.textMuted,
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
    /**
     * Width anchor of a swipe panel. It never moves: the strip measures its
     * panels through a sibling spacer, so the box must keep its layout edge.
     */
    actionEditPlate: {
      width: LEFT_ACTION_WIDTH,
      /** No plate of its own: the air around the pills stays see-through. */
      backgroundColor: 'transparent',
    },
    /**
     * The box that slides out of the clip together with the strip. It only
     * carries the pills — a fill of its own painted the 8 px air beside the
     * strip as a full-height stripe (#31).
     */
    plateBox: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: 'transparent',
    },
    /**
     * «Изменить» pill: the only painted surface on this side, with its own
     * fill, frame and corners, so the air before the strip reads as one gap.
     */
    actionEdit: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      /** The leading 8 px stay inside the clip, clear of the pill. */
      marginLeft: ACTION_GAP,
      paddingLeft: 10,
      /** The trailing 8 px sit outside the clip, so the ink stays whole. */
      paddingRight: ACTION_GAP,
      borderRadius: theme.cardRadius,
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    actionEditText: {
      flexShrink: 1,
      fontSize: 10.5,
      fontWeight: '700',
      letterSpacing: 0.1,
      color: theme.colors.accent,
    },
    /** Left swipe: two equal pills pinned open until the next gesture. */
    actionsPlate: {
      width: RIGHT_ACTION_WIDTH,
      /** No plate of its own: the air around the pills stays see-through. */
      backgroundColor: 'transparent',
    },
    actions: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: 6,
      /** No left inset: the 8 px air before «Пауза» is the slide's own gap. */
      paddingRight: ACTION_GAP,
    },
    action: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
      borderRadius: theme.cardRadius,
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.glassStrong,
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
