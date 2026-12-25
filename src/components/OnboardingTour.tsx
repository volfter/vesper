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
  MOTION_DURATION,
  MOTION_EASING,
  radius,
  spacing,
  typography,
  useResponsive,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticImpactLight, hapticSelection } from '@/utils/haptics';

import { AppButton } from './AppButton';
import { HintCard } from './HintCard';

/** Плашка, на которую указывает бейдж: все они живут на главном экране. */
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

/** Скругления прожектора: реальный радиус плашки, которую он обнимает. */
type HintShape = 'pill' | 'card' | 'control' | 'md' | 'sm';

export interface HintItem {
  id: HintTargetId;
  shape: HintShape;
  title: string;
  /** Живое описание плашки: что она делает, без воды. */
  text: string;
  /** Повседневные сцены: карточка прячет ссылку, если списка нет. */
  examples?: readonly string[];
}

/** Диаметр круглого бейджа «?» на каждой плашке. */
const BADGE_SIZE = 28;
/** Отступ между плашкой и её акцентной рамкой. */
const SPOT_PAD = 5;
/** Отступ между рамкой и карточкой с объяснением. */
const CARD_GAP = 14;
/** Карточка остаётся компактной на десктопе, а не растягивается на всё окно. */
const CARD_MAX_WIDTH = 420;
/** Карточка никогда не сжимается ниже этого, даже в очень тесном месте. */
const CARD_MIN_HEIGHT = 140;
/** Примерная высота карточки до первой раскладки. */
const CARD_RESERVE = 240;
/** Примерная высота панели режима до первой раскладки. */
const PANEL_HEIGHT = 52;
/** Зазор между правым краем панели и плавающей кнопкой «+». */
const FAB_CLEARANCE = 68;
/**
 * Затемнение в обычном режиме: достаточно лёгкое, чтобы лента оставалась
 * читаемой, а не просматривалась сквозь чёрную пелену.
 */
const IDLE_SCRIM_DARK = 'rgba(0, 0, 0, 0.36)';
const IDLE_SCRIM_LIGHT = 'rgba(15, 23, 42, 0.24)';
/**
 * Внутренний свет подсвеченной плашки: прожектор греет блок, а не только
 * обводит его. Тёмным темам хватит шёпота, светлым — читаемой заливки.
 */
const SPOT_GLOW_DARK = 'rgba(255, 255, 255, 0.09)';
const SPOT_GLOW_LIGHT = 'rgba(255, 255, 255, 0.35)';
/** Одна маска на единственный прожектор режима подсказок. */
const MASK_ID = 'vesper-hint-spot';

/** Все подсказки главного экрана: тексты режима живут здесь. */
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
    text: 'Кружок справа отмечает оплату (внизу сразу появится кнопка «Отменить», если нажал случайно). Нажатие на сумму или «+ Сумма» позволяет вписать реальную цифру из чека или актуального платежа — для повторяющихся платежей она применится только к ближайшему списанию. Нажатие на саму строку или свайп вправо открывает редактирование, свайп влево — паузу и удаление. Красная метка «−N дн.» рядом с датой показывает, на сколько дней просрочен платёж.',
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
    text: 'Здесь можно войти в аккаунт, чтобы платежи сохранялись в облаке и не терялись при смене телефона. Тут же подключается Telegram-бот — с ним напоминания приходят даже при закрытом приложении.',
    examples: [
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

/** Реальный радиус плашки: рамка повторяет скругление того, что объясняет. */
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
   * Главная лента: бейджи едут за ней при прокрутке. Режим перекрывает касания
   * экрана, так что смещение почти не меняется — опрос просто держит бейджи
   * на их плашках после любой программной прокрутки.
   */
  scrollOffsetRef?: RefObject<number>;
}

/**
 * Режим подсказок главного экрана: экран тёмнеет, на ключевых плашках
 * появляются круглые бейджи «?», а тап открывает плотную карточку с прожектором
 * вокруг плашки. Сам тур ничего не открывает и не ведёт — пользователь читает
 * подсказки в любом порядке и выходит одним тапом.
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

  /** Панель управления режима: снизу слева, подальше от плавающей кнопки «+». */
  const panelBottomOffset = Math.max(insets.bottom, 12) + 8;
  const panelTop = windowHeight - panelBottomOffset - panelHeight;
  /** Её правый край не доходит до «+», чтобы бейдж добавления оставался читаемым. */
  const panelRight = windowWidth - (responsive.columnInset + responsive.gutter + FAB_CLEARANCE);

  /** Каждую плашку измеряем в координатах окна: бейджи сидят на реальных пикселях. */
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

  // Сначала первая отрисовка, затем один поздний догон под шрифты и раскладку ленты.
  useEffect(() => {
    const first = setTimeout(measureAll, 60);
    const settle = setTimeout(measureAll, 420);
    return () => {
      clearTimeout(first);
      clearTimeout(settle);
    };
  }, [measureAll]);

  // Поворот и изменение размера окна сдвигают плашки под бейджами.
  useEffect(() => {
    const timer = setTimeout(measureAll, 120);
    return () => clearTimeout(timer);
  }, [measureAll, windowHeight, windowWidth]);

  // Затемнение проявляется один раз, так что бейджи не мигают на холодном кадре.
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

  // Одна общая пульсация: все бейджи дышат в такт.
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

  // Бейджи следуют за прокруткой ленты: смещение опрашивается, а не рендерится заново.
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

  /** Акцентная рамка вокруг плашки открытой подсказки, обрезанная по окну. */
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

  /** Сторона рамки, которую занимает карточка, и доступная там высота. */
  const cardBox = useMemo(() => {
    const floor = insets.top + 12;
    // Карточка никогда не наезжает на подсвеченную плашку или панель под лентой.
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
    // Карточка выбирает место под плашкой, а если нет — над ней.
    const below = spaceBelow >= Math.min(cardEstimate, spaceAbove);
    const space = Math.max(below ? spaceBelow : spaceAbove, 0);
    // Она прокручивается внутри своей стороны, а не растёт поверх подсвеченной плашки.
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
      {/* Затемнение режима: маска вырезает из него плашку открытой подсказки. */}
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
            /* Когда выбираешь бейдж, лента остаётся читаемой; открытая карточка затемняет её. */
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

      {/* Круглые бейджи плашек: скрыты, пока открыта карточка. */}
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
            /* Под углом плашки, внутри окна и в стороне от панели. */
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

      {/* Пояснение открытой подсказки: строго над или под её плашкой. */}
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

      {/* Панель управления режима: снизу слева, подальше от плавающей «+». */}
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
        <AppButton
          variant="primary"
          size="sm"
          label="Готово"
          onPress={handleFinish}
          accessibilityLabel="Готово, закрыть подсказки"
        />
      </View>
    </Animated.View>
  );
}

interface OnboardingWelcomeProps {
  onStart: () => void;
  onDismiss: () => void;
}

/**
 * Приглашение при первом запуске: одна компактная непрозрачная карточка поверх
 * затемнённого экрана. «Показать подсказки» включает режим бейджей, «Позже»
 * сохраняет флаг и оставляет ленту в покое.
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

        <AppButton
          label="Показать подсказки"
          onPress={() => {
            hapticImpactLight();
            onStart();
          }}
          accessibilityLabel="Показать подсказки"
        />

        <AppButton
          variant="secondary"
          label="Позже"
          onPress={() => {
            hapticSelection();
            onDismiss();
          }}
          accessibilityLabel="Позже"
        />
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    /** Акцентная рамка подсвеченной плашки: тонкая линия и ореол, без заливки. */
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
    /** Подсвеченная плашка: полупрозрачная заливка, поднимающая блок из затемнения. */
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
    /** Круглый «?»: акцентный диск с мягкой тенью поверх плашки. */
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
    /** Моно: тот же серебристый основной диск, что у любого моно-действия. */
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
    /** Карточка висит на оверлее, а не в раскладке ленты. */
    cardAnchor: {
      position: 'absolute',
    },
    /** Панель управления: текст слева, единственное действие справа. */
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
    welcomeRoot: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
      backgroundColor: theme.colors.overlay,
    },
    /** Плотная приветственная плашка: сквозь затемнение видна лента, а не карточка. */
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
    pressed: {
      opacity: 0.75,
    },
  });
