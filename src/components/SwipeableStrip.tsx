import { Pause, Pencil, Play, Trash2 } from 'lucide-react-native';
import { useCallback, useEffect, useRef, type ReactNode } from 'react';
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
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment } from '@/types';
import { hapticImpactLight, hapticSelection } from '@/utils/haptics';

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

/** Press guards handed to the strip content so taps and swipes never collide. */
export interface SwipeableStripHandlers {
  takePress: (event: GestureResponderEvent) => void;
  tap: (action: () => void) => (event: GestureResponderEvent) => void;
}

interface SwipeableStripProps {
  /** Stable row key: drives the swipe host id and the one-open-row registry. */
  id: string;
  payment: Payment;
  /** Noun for action labels: «платёж» or «поступление». */
  entryLabel: string;
  /** First row only: a one-time peek that hints at the hidden actions (#31). */
  peekEdit?: boolean;
  /** Fires as the peek starts, so the hint is never replayed (#31). */
  onPeekEditShown?: () => void;
  /** Spot of the tour: the strip of the first row of the feed. */
  spotlightRef?: HintTarget;
  onEdit: (payment: Payment) => void;
  onTogglePause: (payment: Payment) => void;
  onDelete: (payment: Payment) => void;
  /** Row body; receives the press guards for its tap zones. */
  children: (handlers: SwipeableStripHandlers) => ReactNode;
}

/**
 * Renders the strip body behind a component boundary: the press guards close
 * over refs, so invoking the render prop inside `SwipeableStrip` itself reads
 * them during render and trips the React compiler's refs rule.
 */
function StripBody({
  render,
  handlers,
}: {
  render: (handlers: SwipeableStripHandlers) => ReactNode;
  handlers: SwipeableStripHandlers;
}) {
  return <>{render(handlers)}</>;
}

/**
 * Shared swipe shell of the feed: right reveals «Изменить», left keeps two
 * compact plates — pause/resume and delete — pinned open (#31). The content
 * owns its own layout and tap zones while the strip owns the gesture, the
 * action panels and the one-time peek hint.
 */
export function SwipeableStrip({
  id,
  payment,
  entryLabel,
  peekEdit = false,
  onPeekEditShown,
  spotlightRef,
  onEdit,
  onTogglePause,
  onDelete,
  children,
}: SwipeableStripProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  const isPaused = !payment.isActive;

  /** The web container of the strip; `useWebPanYTouchAction` finds it by id. */
  const swipeHostId = swipeRowHostId(id);
  useWebPanYTouchAction(swipeHostId);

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
  useEffect(() => registerSwipeRow(id, closeSwipe), [closeSwipe, id]);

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
        noteSwipeRowOpened(id);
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
        noteSwipeRowClosed(id);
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
            <Pencil
              size={15}
              color={theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.accent}
              strokeWidth={2.4}
            />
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
        <StripBody render={children} handlers={{ takePress, tap }} />
      </Animated.View>
    </ReanimatedSwipeable>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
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
      color: theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.accent,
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
