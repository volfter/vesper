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

/** Ширина открытой панели «Изменить»: пилюля плюс её 8 px воздуха. */
const LEFT_ACTION_WIDTH = 104;
/**
 * Панель за левым свайпом: две равные пилюли плюс 8 px, которые держат
 * последнюю на расстоянии от края обрезки.
 */
const RIGHT_ACTION_WIDTH = 148;
/** Воздух между сдвинутой полосой и панелью, следующей за её краем (#31). */
const ACTION_GAP = 8;
/** Горизонтальный ход, активирующий пан, чтобы вертикальный скролл оставался свободным. */
const SWIPE_ACTIVATE_X = 20;
/** Ход, при котором отпущенная строка встаёт в открытое положение. */
const SWIPE_THRESHOLD = 44;
/**
 * Ход, превращающий нажатие в драг. Браузер шлёт `click` сразу после
 * отпускания, поэтому сдвинувшийся тап никогда не является тапом (#31).
 */
const TAP_SLOP = 5;
/** Подсказка первой строки: лёгкий заглядывающий пик, что действие правки в одном свайпе. */
const HINT_PEEK = 36;

/**
 * Веб сохраняет нативную вертикальную прокрутку и убивает выделение текста,
 * так что горизонтальный драг в iOS Safari / PWA никогда не попадает в
 * собственные жесты браузера.
 */
const WEB_DRAG_STYLE: ViewStyle =
  Platform.OS === 'web'
    ? ({ touchAction: 'pan-y', userSelect: 'none' } as unknown as ViewStyle)
    : {};

/**
 * RNGH 3.x пишет `touch-action: none` на веб-представление, к которому
 * привязывается, а инлайн-значение бьёт `pan-y` из `WEB_DRAG_STYLE`. `none`
 * отменяет собственную вертикальную прокрутку браузера, так что касание,
 * начавшееся на строке, больше не может прокрутить ленту в мобильном Safari
 * или PWA. Возвращаем `pan-y`, как только библиотека привязалась, и держим
 * его прибитым: значение переписывается при каждом attach/enable/disable обработчика.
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
    /* Полоса переписывает свой трансформ каждый кадр, поэтому следим за
       одним атрибутом и читаем строку только перед записью. */
    const observer = new MutationObserver(pinAll);
    observer.observe(host, { subtree: true, attributes: true, attributeFilter: ['style'] });
    return () => observer.disconnect();
  }, [hostId]);
}

/**
 * Панель действий едет по самому краю полосы, а не стоит под ней (#31).
 * `ReanimatedSwipeable` монтирует обе панели слоями `absoluteFill` позади
 * детей, поэтому неподвижная панель просвечивает сквозь каждую
 * полупрозрачную карточку — включая стеклянные и горизонтную темы. Здесь
 * панель выдвинута полностью за обрезку, пока полоса закрыта, и идёт за паном
 * один к одному, оставаясь строго в пространстве, освобождённом полосой.
 * `reveal` несёт одноразовую подсказку, которая толкает полосу без пана.
 *
 * Короб панели ничего не рисует: заливка на всю ширину давала полосу во всю
 * высоту по 8 px воздуха рядом с полосой (#31), поэтому заливка, рамка и
 * скругления принадлежат только пилюлям.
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
  /** Сторона полосы, из которой появляется панель. */
  side: 'left' | 'right';
  progress: SharedValue<number>;
  translation: SharedValue<number>;
  width: number;
  reveal?: SharedValue<number>;
  style: ViewStyle;
  /** Прозрачный короб, едущий с полосой и несущий только пилюли. */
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

  // Короб намеренно остаётся без трансформа: полоса измеряет панель через
  // соседний спейсер, а сдвинутый короб сообщает сдвинутый край, и
  // строка встаёт на неправильную ширину. Двигается только анимированный слой.
  return (
    <View style={style}>
      <Animated.View style={[box, slide]} onTouchStart={noteSwipeActionTouch}>
        {children}
      </Animated.View>
    </View>
  );
}

/** Защиты нажатия, переданные содержимому полосы, чтобы тапы и свайпы не сталкивались. */
export interface SwipeableStripHandlers {
  takePress: (event: GestureResponderEvent) => void;
  tap: (action: () => void) => (event: GestureResponderEvent) => void;
}

interface SwipeableStripProps {
  /** Стабильный ключ строки: ведёт id свайп-хоста и реестр одной открытой строки. */
  id: string;
  payment: Payment;
  /** Существительное для подписей действий: «платёж» или «поступление». */
  entryLabel: string;
  /** Только первая строка: одноразовый пик, намекающий на скрытые действия (#31). */
  peekEdit?: boolean;
  /** Срабатывает при старте пика, чтобы подсказка никогда не повторялась (#31). */
  onPeekEditShown?: () => void;
  /** Место тура: полоса первой строки ленты. */
  spotlightRef?: HintTarget;
  onEdit: (payment: Payment) => void;
  onTogglePause: (payment: Payment) => void;
  onDelete: (payment: Payment) => void;
  /** Тело строки; получает защиты нажатия для своих тап-зон. */
  children: (handlers: SwipeableStripHandlers) => ReactNode;
}

/**
 * Рендерит тело полосы за границей компонента: защиты нажатия замыкаются на
 * рефы, так что вызов render prop внутри самого `SwipeableStrip` читал бы их
 * во время рендера и нарушал правило рефов компилятора React.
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
 * Общая свайп-оболочка ленты: вправо открывает «Изменить», влево держит две
 * компактные плашки — пауза/продолжить и удалить — закреплёнными (#31).
 * Контент отвечает за свою раскладку и зоны нажатия, а полоса — за жест,
 * панели действий и одноразовую подсказку-подгляд.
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

  /** Веб-контейнер полосы; `useWebPanYTouchAction` находит его по id. */
  const swipeHostId = swipeRowHostId(id);
  useWebPanYTouchAction(swipeHostId);

  const swipeRef = useRef<SwipeableMethods>(null);
  /** Нажата «Пауза»: переключаем запись, как только полоса свернулась (#31). */
  const pendingPause = useRef(false);
  const closeSwipe = useCallback(() => {
    swipeRef.current?.close();
  }, []);

  /** X, где началось текущее нажатие, чтобы сдвинутое нажатие не считалось тапом (#31). */
  const pressStartX = useRef<number | null>(null);
  /** Пан перехватил управление, поэтому отпускание — драг, а не тап (#31). */
  const dragMoved = useRef(false);
  /** Панель закреплена открытой, поэтому тап по полосе только сворачивает её (#31). */
  const swipeOpen = useRef(false);

  /** Запоминает, где началось нажатие; срабатывает для каждой тап-зоны полосы. */
  const takePress = useCallback((event: GestureResponderEvent) => {
    pressStartX.current = event.nativeEvent.pageX;
    dragMoved.current = false;
  }, []);

  /**
   * Настоящий тап: не сдвигался и не попал на закреплённую открытую полосу.
   * Отпускание драга доходит сюда как `click` в вебе — его отбрасываем, а тап
   * по открытой строке сворачивает панель вместо открытия формы (#31).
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

  // Одна открытая полоса за раз: следующий свайп сворачивает предыдущую строку (#31).
  useEffect(() => registerSwipeRow(id, closeSwipe), [closeSwipe, id]);

  /** Правый свайп завершён: строка открывает форму и сворачивается сама. */
  const editFromSwipe = useCallback(() => {
    onEdit(payment);
    closeSwipe();
  }, [closeSwipe, onEdit, payment]);

  const togglePause = useCallback(() => {
    hapticSelection();
    // Приостановленная трата уходит из ленты, поэтому даём полосе сначала свернуться: удалять её
    // пока пан ещё жив — гонка с демонтажом жестового обработчика (#31).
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

  // Одноразовая подсказка двигает саму полосу, чтобы плашка позади неё показалась.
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
      /* `id` — обычный проп `View`, доходящий до веб-контейнера RNGH;
         типы самого swipeable просто не перечисляют этот pass-through. */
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
        // Правый свайп — это шорткат к самой форме (#31).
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
      {/* Подсказка двигает только полосу, чтобы плашка позади неё просвечивала. */}
      <Animated.View ref={spotlightRef} style={hintPeek}>
        <StripBody render={children} handlers={{ takePress, tap }} />
      </Animated.View>
    </ReanimatedSwipeable>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    /** Обрезает плашки позади полосы и сохраняет собственные углы строки. */
    swipe: {
      overflow: 'hidden',
      borderRadius: theme.controlRadius,
    },
    swipeMono: {
      /** Тот же угол, что у монохромной капсулы внутри. */
      borderRadius: theme.isDark ? 18 : theme.controlRadius,
    },
    /**
     * Якорь ширины свайп-панели. Он никогда не двигается: полоса измеряет свои
     * панели через соседний спейсер, так что короб должен сохранять вёрсточный край.
     */
    actionEditPlate: {
      width: LEFT_ACTION_WIDTH,
      /** Без собственной плашки: воздух вокруг пилюль остаётся прозрачным. */
      backgroundColor: 'transparent',
    },
    /**
     * Короб, выезжающий из обрезки вместе с полосой. Несёт только пилюли —
     * собственная заливка закрашивала 8 px воздуха рядом с полосой в полосу
     * на всю высоту (#31).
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
     * Пилюля «Изменить»: единственная окрашенная поверхность с этой стороны,
     * со своей заливкой, рамкой и скруглениями, так что воздух перед полосой
     * читается как один зазор.
     */
    actionEdit: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      /** Ведущие 8 px остаются внутри обрезки, вдали от пилюли. */
      marginLeft: ACTION_GAP,
      paddingLeft: 10,
      /** Завершающие 8 px сидят снаружи обрезки, чтобы чернила остались целыми. */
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
    /** Левый свайп: две равные пилюли, закреплённые открытыми до следующего жеста. */
    actionsPlate: {
      width: RIGHT_ACTION_WIDTH,
      /** Без собственной плашки: воздух вокруг пилюль остаётся прозрачным. */
      backgroundColor: 'transparent',
    },
    actions: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: 6,
      /** Без левого отступа: 8 px воздуха перед «Паузой» — собственный зазор слайда. */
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
    /** Разрушительная плашка: опасная заливка активной палитры. */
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
