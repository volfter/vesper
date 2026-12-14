import { useCallback, useEffect, useMemo, useState, type RefObject } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Mask, Rect } from 'react-native-svg';

import { useOnboarding } from '@/hooks/useOnboarding';
import type { Theme } from '@/theme';
import {
  MIN_TOUCH,
  MOTION_DURATION,
  MOTION_EASING,
  radius,
  spacing,
  typography,
  useResponsive,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticImpactLight, hapticSelection } from '@/utils/haptics';

import { HintCard } from './HintCard';

/** Plate a badge points at: every one of them lives on the home screen. */
export type HintTargetId =
  | 'period'
  | 'categories'
  | 'summary'
  | 'stats'
  | 'calculator'
  | 'calendar'
  | 'allPayments'
  | 'row'
  | 'add'
  | 'account'
  | 'settings';

export type HintTarget = RefObject<ViewInstance | null>;
export type HintTargets = Partial<Record<HintTargetId, HintTarget>>;

interface TargetRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Corners of the spotlight: the real radius of the plate it hugs. */
type HintShape = 'pill' | 'card' | 'control' | 'md' | 'sm';

export interface HintItem {
  id: HintTargetId;
  shape: HintShape;
  title: string;
  /** Living description of the plate: what it does, no filler. */
  text: string;
  /** Everyday scenes: the card hides the link when the list is absent. */
  examples?: readonly string[];
}

/** Diameter of the round «?» badge on every plate. */
const BADGE_SIZE = 28;
/** Space between the plate and its accent frame. */
const SPOT_PAD = 5;
/** Space between the frame and the explanation card. */
const CARD_GAP = 14;
/** Card stays compact on a desktop instead of stretching over the window. */
const CARD_MAX_WIDTH = 420;
/** A card never crushes below this, even in a very tight spot. */
const CARD_MIN_HEIGHT = 140;
/** Height guess of the card before its first layout. */
const CARD_RESERVE = 240;
/** Height guess of the mode panel before its first layout. */
const PANEL_HEIGHT = 52;
/** Air between the right edge of the panel and the floating «+» disc. */
const FAB_CLEARANCE = 68;
/**
 * Idle dim of the mode: light enough to keep the whole feed readable, so the
 * user scans the screen instead of reading it through a blackout.
 */
const IDLE_SCRIM_DARK = 'rgba(0, 0, 0, 0.36)';
const IDLE_SCRIM_LIGHT = 'rgba(15, 23, 42, 0.24)';
/**
 * Inner light of the lit plate: the spotlight warms the block up instead of
 * only outlining it. Dark themes need a whisper, light ones a readable wash.
 */
const SPOT_GLOW_DARK = 'rgba(255, 255, 255, 0.09)';
const SPOT_GLOW_LIGHT = 'rgba(255, 255, 255, 0.35)';
/** One mask serves the single spotlight of the hint mode. */
const MASK_ID = 'vesper-hint-spot';

/** Every hint of the home screen: the copy of the mode lives here. */
export const HINT_ITEMS: readonly HintItem[] = [
  {
    id: 'period',
    shape: 'md',
    title: 'Твой отрезок до ближайших денег',
    text: 'В Vesper ты считаешь деньги не календарными месяцами, а отрезком от сегодня до следующей зарплаты или аванса. Нажми на даты, чтобы задать границы вручную или выбрать готовый интервал: до ближайшего поступления (если оно добавлено), на 7, 14 или 30 дней.',
    examples: [
      'Аванс 25-го, зарплата 10-го: выставил отрезок до 10-го и сразу видишь, сколько нужно отложить с аванса, чтобы спокойно дожить до зарплаты.',
    ],
  },
  {
    id: 'categories',
    shape: 'pill',
    title: 'Фильтр по категориям',
    text: 'Появляются автоматически, когда в периоде есть счета из разных категорий. Нажатие на вкладку оставляет в списке только эту категорию. Карточка сводки выше продолжает показывать суммы по всему активному периоду.',
  },
  {
    id: 'summary',
    shape: 'card',
    title: 'Сколько отложить и когда придут деньги',
    text: 'Слева — сколько ещё нужно отложить, сумма просрочки и кнопка «+ N без суммы» (открывает список счетов, где цифра пока неизвестна). Справа — поступления за период и дата ближайшего зачисления; нажатие открывает весь список доходов.',
    examples: [
      'Счета по счётчикам (свет, вода): добавляешь платёж без суммы — Vesper напомнит о нём в нужный день (если включено напоминание) и вынесет в отдельный список.',
    ],
  },
  {
    id: 'stats',
    shape: 'control',
    title: 'Графики и структура расходов',
    text: 'Открывает экран с динамикой расходов и поступлений по неделям, месяцам и годам. Нажатие на любой столбик графика показывает разбивку трат по категориям именно за этот отрезок. Лучше один раз посмотреть, чем несколько раз перечитать это сообщение. И обрати внимание: началом длинных периодов можно выбрать любую дату — например, день зарплаты.',
  },
  {
    id: 'calculator',
    shape: 'control',
    title: 'Калькулятор',
    text: 'Калькулятор, который уже знает цифры твоего периода. Внутри можно в один тап подставить суммы «Осталось», «Всего», «Оплачено» или «Поступление», либо раскрыть список счетов периода и галочками вычесть из баланса карты только выбранные платежи. Поэкспериментируй — это правда удобно.',
    examples: [
      'Проверить, сколько можно потратить на выходных: вбил текущий баланс карты, нажал «−» и готовую кнопку «Осталось» — сразу виден чистый остаток.',
    ],
  },
  {
    id: 'calendar',
    shape: 'control',
    title: 'Календарь платежей по дням',
    text: 'Открывает сетку месяца с отметками просрочки, платежей и поступлений. Нажатие на любой день показывает записи на эту дату, позволяет сразу добавить платёж на пустой день или отфильтровать главный экран под выбранную дату через «Показать в списке ›».',
  },
  {
    id: 'allPayments',
    shape: 'sm',
    title: 'Общий список всех записей',
    text: 'На главном экране видны только счета выбранного периода, а здесь собраны все твои платежи и поступления за всё время — с поиском по названию, фильтром по валюте (₽, $, €, ₸), постановкой на паузу и подсчётом среднемесячных трат.',
  },
  {
    id: 'row',
    shape: 'control',
    title: 'Отметка, актуальная сумма и редактирование',
    text: 'Кружок справа отмечает оплату (внизу сразу появится кнопка «Отменить», если нажал случайно). Нажатие на сумму или «+ Сумма» позволяет вписать реальную цифру из чека или актуального платежа — для повторяющихся платежей она применится только к ближайшему списанию. Нажатие на саму строку или свайп вправо открывает редактирование, свайп влево — паузу и удаление.',
    examples: [
      'Квитанция пришла на другую сумму: в шаблоне стоит 5 000 ₽, а по чеку вышло 4 320 ₽ — тапнул по сумме, вписал факт, и в следующем месяце снова подставится 5 000 ₽.',
    ],
  },
  {
    id: 'add',
    shape: 'pill',
    title: 'Добавить платёж или поступление',
    text: 'Открывает выбор: создать разовый или повторяющийся платёж, либо разовое или регулярное поступление. Внутри можно оставить сумму пустой, задать примерную вилку ±, выбрать быстрые даты или включить персональное напоминание.',
    examples: [
      'Платёж 31-го числа: в коротком месяце (февраль, апрель) Vesper не потеряет счёт, а сам перенесёт его на последний день месяца. Важно помнить: раз в месяц и раз в 30 дней — не одно и то же.',
    ],
  },
  {
    id: 'account',
    shape: 'pill',
    title: 'Аккаунт, синхронизация и Telegram',
    text: 'Здесь можно войти в аккаунт, чтобы платежи сохранялись в облаке и не терялись при смене телефона. Тут же приглашается партнёр в общий семейный бюджет по коду и подключается Telegram-бот — с ним напоминания приходят даже при закрытом приложении.',
    examples: [
      'Общий бюджет: отправил код партнёру — вы оба видите общие счета и сразу замечаете, кто что уже оплатил.',
      'Надёжные уведомления: если телефон усыпляет фоновые пуши, бот в Telegram доставит напоминание точно в срок.',
    ],
  },
  {
    id: 'settings',
    shape: 'pill',
    title: 'Оформление, напоминания и данные',
    text: 'Здесь можно поменять тему, задать время и срок напоминаний о поступлении денег по умолчанию. Также тут находятся категории, делается резервная копия (экспорт/импорт) и перезапускаются эти подсказки.',
  },
];

/** Real radius of a plate: the frame hugs the corner it explains. */
function shapeRadius(shape: HintShape, theme: Theme): number {
  switch (shape) {
    case 'pill':
      return radius.pill;
    case 'card':
      return radius.card;
    case 'control':
      return theme.controlRadius;
    case 'md':
      return radius.md;
    default:
      return radius.sm;
  }
}

interface HintOverlayProps {
  targets: HintTargets;
  /**
   * Home feed: the badges follow it when the list scrolls. The mode blocks the
   * touches of the screen itself, so the offset rarely moves — the polling just
   * keeps every badge on its real plate after any programmatic scroll.
   */
  scrollOffsetRef?: RefObject<number>;
}

/**
 * Hint mode of the home screen: the screen dims, a round «?» badge lands on
 * every key plate and a tap opens a dense card with a rounded spotlight of
 * that plate. Nothing is opened or navigated by the tour itself — the user
 * reads any hint in any order and leaves with one tap.
 */
export function HintOverlay({ targets, scrollOffsetRef }: HintOverlayProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { finishHints } = useOnboarding();
  const isMono = theme.variant === 'mono';
  const isDark = theme.isDark;

  const [rects, setRects] = useState<Partial<Record<HintTargetId, TargetRect>>>({});
  const [activeId, setActiveId] = useState<HintTargetId | null>(null);
  const [cardHeight, setCardHeight] = useState(0);
  const [panelHeight, setPanelHeight] = useState(PANEL_HEIGHT);
  const [scrimOpacity] = useState(() => new Animated.Value(0));
  const [pulse] = useState(() => new Animated.Value(0));

  const activeItem =
    activeId === null ? null : HINT_ITEMS.find((item) => item.id === activeId) ?? null;
  const activeRect = activeId === null ? null : rects[activeId] ?? null;

  /** Control strip of the mode: bottom-left, clear of the floating «+» disc. */
  const panelBottomOffset = Math.max(insets.bottom, 12) + 8;
  const panelTop = windowHeight - panelBottomOffset - panelHeight;
  /** Its right edge stops short of the «+», so the add badge stays readable. */
  const panelRight = windowWidth - (responsive.columnInset + responsive.gutter + FAB_CLEARANCE);

  /** Every plate is measured in window space: the badges sit on real pixels. */
  const measureAll = useCallback(() => {
    const found: Partial<Record<HintTargetId, TargetRect>> = {};
    let pending = 0;
    for (const item of HINT_ITEMS) {
      const node = targets[item.id]?.current;
      if (!node) {
        continue;
      }
      pending += 1;
      node.measureInWindow((x, y, width, height) => {
        if (width > 0 && height > 0) {
          found[item.id] = { x, y, width, height };
        }
        pending -= 1;
        if (pending === 0) {
          setRects({ ...found });
        }
      });
    }
    if (pending === 0) {
      setRects({});
    }
  }, [targets]);

  // First paint, then one late settle for the fonts and the feed layout.
  useEffect(() => {
    const first = setTimeout(measureAll, 60);
    const settle = setTimeout(measureAll, 420);
    return () => {
      clearTimeout(first);
      clearTimeout(settle);
    };
  }, [measureAll]);

  // Rotation and window resizes move every plate under its badge.
  useEffect(() => {
    const timer = setTimeout(measureAll, 120);
    return () => clearTimeout(timer);
  }, [measureAll, windowHeight, windowWidth]);

  // The dim fades in once, so the badges never blink on a cold frame.
  useEffect(() => {
    const animation = Animated.timing(scrimOpacity, {
      toValue: 1,
      duration: MOTION_DURATION.normal,
      easing: MOTION_EASING,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [scrimOpacity]);

  // One shared pulse: every badge breathes in step.
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          easing: MOTION_EASING,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 900,
          easing: MOTION_EASING,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  // The badges follow a scrolling feed: the offset is polled, not re-rendered.
  useEffect(() => {
    if (!scrollOffsetRef) {
      return;
    }
    let frame = 0;
    let lastOffset = scrollOffsetRef.current ?? 0;
    let lastAt = 0;
    const tick = () => {
      const offset = scrollOffsetRef.current ?? 0;
      const now = Date.now();
      if (offset !== lastOffset && now - lastAt > 100) {
        lastOffset = offset;
        lastAt = now;
        measureAll();
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [measureAll, scrollOffsetRef]);

  /** Accent frame around the plate of the open hint, clipped to the window. */
  const spot = useMemo(() => {
    if (activeRect === null) {
      return null;
    }
    const left = Math.max(4, activeRect.x - SPOT_PAD);
    const top = Math.max(4, activeRect.y - SPOT_PAD);
    return {
      left,
      top,
      width: Math.max(0, Math.min(windowWidth - left - 4, activeRect.width + SPOT_PAD * 2)),
      height: Math.max(0, Math.min(windowHeight - top - 4, activeRect.height + SPOT_PAD * 2)),
    };
  }, [activeRect, windowHeight, windowWidth]);

  const frameRadius =
    activeItem === null ? theme.controlRadius : shapeRadius(activeItem.shape, theme);

  const cardWidth = Math.min(windowWidth - responsive.gutter * 2, CARD_MAX_WIDTH);
  const cardEstimate = cardHeight > 0 ? cardHeight : CARD_RESERVE;

  /** Side of the frame the card takes and the height it may use there. */
  const cardBox = useMemo(() => {
    const floor = insets.top + 12;
    // The card never slides over the lit plate or the panel under the feed.
    const bottomCap = Math.max(panelTop - 10, floor + CARD_MIN_HEIGHT);
    if (spot === null) {
      const height = Math.min(cardEstimate, bottomCap - floor);
      return {
        top: Math.max(floor, floor + (bottomCap - floor - height) / 2),
        limit: Math.max(CARD_MIN_HEIGHT, height),
      };
    }
    const spaceBelow = bottomCap - CARD_GAP - (spot.top + spot.height);
    const spaceAbove = spot.top - CARD_GAP - floor;
    // The card prefers the room under the plate, then the room above it.
    const below = spaceBelow >= Math.min(cardEstimate, spaceAbove);
    const space = Math.max(below ? spaceBelow : spaceAbove, 0);
    // It scrolls inside its side instead of growing over the lit plate.
    const height = Math.min(cardEstimate, Math.max(space, CARD_MIN_HEIGHT));
    const raw = below ? spot.top + spot.height + CARD_GAP : spot.top - CARD_GAP - height;
    const ceiling = bottomCap - height;
    return { top: Math.min(Math.max(raw, floor), Math.max(floor, ceiling)), limit: height };
  }, [cardEstimate, insets.top, panelTop, spot]);

  const badgeScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] });

  const handleFinish = () => {
    hapticImpactLight();
    finishHints();
  };

  const openHint = (id: HintTargetId) => {
    hapticSelection();
    setCardHeight(0);
    setActiveId(id);
  };

  const closeHint = () => {
    hapticSelection();
    setCardHeight(0);
    setActiveId(null);
  };

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: scrimOpacity }]}>
      {/* Dim of the mode: a mask cuts the plate of the open hint out of it. */}
      <View
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Defs>
            <Mask
              id={MASK_ID}
              maskUnits="userSpaceOnUse"
              maskContentUnits="userSpaceOnUse"
              x={0}
              y={0}
              width={windowWidth}
              height={windowHeight}
            >
              <Rect x={0} y={0} width={windowWidth} height={windowHeight} fill="white" />
              {spot === null ? null : (
                <Rect
                  x={spot.left}
                  y={spot.top}
                  width={spot.width}
                  height={spot.height}
                  rx={frameRadius}
                  ry={frameRadius}
                  fill="black"
                />
              )}
            </Mask>
          </Defs>
          <Rect
            x={0}
            y={0}
            width={windowWidth}
            height={windowHeight}
            /* Choosing a badge keeps the feed readable; an open card dims it. */
            fill={
              activeId === null
                ? isDark
                  ? IDLE_SCRIM_DARK
                  : IDLE_SCRIM_LIGHT
                : theme.colors.overlay
            }
            mask={`url(#${MASK_ID})`}
          />
        </Svg>
      </View>

      {spot === null ? null : (
        <View
          pointerEvents="none"
          style={[
            styles.spotlight,
            isDark ? styles.spotGlowDark : styles.spotGlowLight,
            {
              left: spot.left,
              top: spot.top,
              width: spot.width,
              height: spot.height,
              borderRadius: frameRadius,
            },
          ]}
        />
      )}

      {/* Round badges of the plates: hidden while one card is open. */}
      {activeId === null
        ? HINT_ITEMS.map((item) => {
            const rect = rects[item.id];
            if (!rect) {
              return null;
            }
            const left = Math.min(
              Math.max(rect.x + rect.width - BADGE_SIZE, 6),
              windowWidth - BADGE_SIZE - 6,
            );
            /* Under the plate's corner, inside the window and clear of the panel. */
            let top = Math.min(
              Math.max(rect.y - BADGE_SIZE / 2, insets.top + 4),
              windowHeight - insets.bottom - BADGE_SIZE - 6,
            );
            if (top + BADGE_SIZE > panelTop - 4 && left < panelRight + 4) {
              top = Math.max(insets.top + 4, panelTop - BADGE_SIZE - 6);
            }
            return (
              <Animated.View
                key={item.id}
                style={[styles.badgeWrap, { left, top, transform: [{ scale: badgeScale }] }]}
              >
                <Pressable
                  onPress={() => openHint(item.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Подсказка: ${item.title}`}
                  accessibilityHint="Открыть объяснение"
                  hitSlop={6}
                  style={({ pressed }) => [
                    styles.badge,
                    isMono ? styles.badgeMono : null,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.badgeText, isMono ? styles.badgeTextMono : null]}>?</Text>
                </Pressable>
              </Animated.View>
            );
          })
        : null}

      {/* Explanation of the open hint: strictly above or below its plate. */}
      {activeItem === null ? null : (
        <View
          style={[
            styles.cardAnchor,
            { left: (windowWidth - cardWidth) / 2, top: cardBox.top, width: cardWidth },
          ]}
        >
          <HintCard
            title={activeItem.title}
            text={activeItem.text}
            examples={activeItem.examples}
            onClose={closeHint}
            onExit={handleFinish}
            width={cardWidth}
            maxHeight={cardBox.limit}
            onHeight={(height) => setCardHeight((current) => (current === height ? current : height))}
            onExpanded={() => setCardHeight(0)}
          />
        </View>
      )}

      {/* Control strip of the mode: bottom-left, clear of the floating «+». */}
      <View
        onLayout={(event) => {
          const next = Math.round(event.nativeEvent.layout.height);
          setPanelHeight((current) => (current === next ? current : next));
        }}
        style={[
          styles.panel,
          isMono ? styles.panelMono : null,
          {
            bottom: panelBottomOffset,
            left: responsive.columnInset + responsive.gutter,
            right: responsive.columnInset + responsive.gutter + FAB_CLEARANCE,
          },
        ]}
      >
        <Text style={styles.panelText} numberOfLines={2}>
          Нажми на любой «?», чтобы узнать о кнопке
        </Text>
        <Pressable
          onPress={handleFinish}
          accessibilityRole="button"
          accessibilityLabel="Готово, закрыть подсказки"
          style={({ pressed }) => [
            styles.panelButton,
            isMono ? styles.panelButtonMono : null,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.panelButtonText}>Готово</Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

interface OnboardingWelcomeProps {
  onStart: () => void;
  onDismiss: () => void;
}

/**
 * First-launch invitation: one compact opaque card over the dimmed screen.
 * «Показать подсказки» turns the badge mode on, «Позже» stores the flag and
 * lets the feed be.
 */
export function OnboardingWelcome({ onStart, onDismiss }: OnboardingWelcomeProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const { width: windowWidth } = useWindowDimensions();
  const isMono = theme.variant === 'mono';
  const cardWidth = Math.min(windowWidth - responsive.gutter * 2, CARD_MAX_WIDTH);

  return (
    <View style={[StyleSheet.absoluteFill, styles.welcomeRoot]}>
      <View
        style={[
          styles.welcomeCard,
          isMono ? styles.welcomeCardMono : null,
          { width: cardWidth },
        ]}
      >
        <Text style={styles.title}>Показать подсказки по экрану?</Text>
        <Text style={styles.text}>
          На кнопках появятся значки «?». Нажимай на любой, чтобы коротко узнать, как он работает и
          чем полезен.
        </Text>

        <Pressable
          onPress={() => {
            hapticImpactLight();
            onStart();
          }}
          accessibilityRole="button"
          accessibilityLabel="Показать подсказки"
          style={({ pressed }) => [
            styles.primaryButton,
            isMono ? styles.primaryButtonMono : null,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.primaryText}>Показать подсказки</Text>
        </Pressable>

        <Pressable
          onPress={() => {
            hapticSelection();
            onDismiss();
          }}
          accessibilityRole="button"
          accessibilityLabel="Позже"
          style={({ pressed }) => [
            styles.ghostButton,
            isMono ? styles.ghostButtonMono : null,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.ghostText}>Позже</Text>
        </Pressable>
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    /** Accent frame of the lit plate: a hairline, a halo, no fill. */
    spotlight: {
      position: 'absolute',
      borderWidth: 2,
      borderColor: theme.colors.accent,
      shadowColor: theme.colors.accent,
      shadowOpacity: 0.45,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 0 },
      elevation: 6,
      ...(theme.accentGlow !== null ? { boxShadow: `0 0 18px ${theme.accentGlow}` } : {}),
    },
    /** Lit plate: a translucent wash that raises the block out of the dim. */
    spotGlowDark: {
      backgroundColor: SPOT_GLOW_DARK,
    },
    spotGlowLight: {
      backgroundColor: SPOT_GLOW_LIGHT,
    },
    badgeWrap: {
      position: 'absolute',
      width: BADGE_SIZE,
      height: BADGE_SIZE,
    },
    /** The round «?»: one accent disc with a soft shadow over the plate. */
    badge: {
      width: BADGE_SIZE,
      height: BADGE_SIZE,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.accent,
      shadowColor: theme.colors.accent,
      shadowOpacity: 0.45,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 2 },
      elevation: 5,
    },
    /** Mono: the same silver primary disc as every mono action. */
    badgeMono: {
      backgroundColor: theme.colors.monoPrimary,
      shadowColor: theme.colors.monoPrimary,
      shadowOpacity: 0.3,
    },
    badgeText: {
      fontSize: 15,
      fontWeight: '800',
      lineHeight: 17,
      color: theme.colors.textOnAccent,
    },
    badgeTextMono: {
      color: theme.colors.monoPrimaryInk,
    },
    /** The card hangs from the overlay, never from the feed layout. */
    cardAnchor: {
      position: 'absolute',
    },
    /** Control strip: text left, the one action right. */
    panel: {
      position: 'absolute',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
      borderRadius: theme.cardRadius,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
      ...theme.shadows.card,
    },
    panelMono: {
      borderColor: theme.colors.monoInputBorder,
      backgroundColor: theme.colors.monoSheet,
    },
    panelText: {
      flex: 1,
      fontSize: 12.5,
      lineHeight: 17,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    panelButton: {
      minHeight: 34,
      minWidth: 76,
      paddingHorizontal: spacing.sm,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
      backgroundColor: theme.colors.accent,
    },
    panelButtonMono: {
      backgroundColor: theme.colors.monoPrimary,
    },
    panelButtonText: {
      fontSize: 12.5,
      fontWeight: '800',
      color: theme.variant === 'mono' ? theme.colors.monoPrimaryInk : theme.colors.textOnAccent,
    },
    welcomeRoot: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
      backgroundColor: theme.colors.overlay,
    },
    /** Dense welcome plate: the feed shows through the scrim, never the card. */
    welcomeCard: {
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: theme.cardRadius,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
      ...theme.shadows.card,
    },
    welcomeCardMono: {
      borderColor: theme.colors.monoInputBorder,
      backgroundColor: theme.colors.monoSheet,
    },
    title: {
      ...typography.headline,
      fontSize: 17,
      color: theme.colors.textPrimary,
    },
    text: {
      ...typography.body,
      fontSize: 13.5,
      lineHeight: 19,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    ghostButton: {
      minHeight: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    ghostButtonMono: {
      borderColor: theme.colors.monoInputBorder,
      backgroundColor: theme.colors.monoInput,
    },
    ghostText: {
      fontSize: 13.5,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    primaryButton: {
      minHeight: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
      backgroundColor: theme.colors.accent,
      ...(theme.controlGlow ? { boxShadow: `0 4px 16px ${theme.controlGlow}` } : {}),
    },
    primaryButtonMono: {
      backgroundColor: theme.colors.monoPrimary,
    },
    primaryText: {
      fontSize: 13.5,
      fontWeight: '800',
      color: theme.variant === 'mono' ? theme.colors.monoPrimaryInk : theme.colors.textOnAccent,
    },
    pressed: {
      opacity: 0.75,
    },
  });
