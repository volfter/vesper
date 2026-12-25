import { Platform, type TextStyle, type ViewStyle } from 'react-native';

import {
  DEFAULT_THEME_ID,
  THEME_META,
  backdropSceneFor,
  chartPaletteFor,
  lighten,
  paletteFor,
  type BackdropScene,
  type Colors,
  type ThemeId,
} from './colors';
import type { ResponsiveLayout } from './layout';

/**
 * Визуальный характер палитры (#36). Компоненты читают его, чтобы менять геометрию,
 * размытие и отделку — не только цвета: minimal матовый, glass полупрозрачный,
 * mono редакционный и плоский, vellum — тёплая бумага. BWR едет на плоской
 * отделке `mono` и лишь меняет оттенки на чёрно-графитово-красный набор.
 */
export type ThemeVariant = 'minimal' | 'glass' | 'mono' | 'vellum';

/**
 * Градиентные переходы. Обе точки берутся из акцента темы, так что сегменты
 * и галочки следуют любой палитре без захардкоженных цветов.
 */
type GradientSet = {
  accent: readonly [string, string];
  paid: readonly [string, string];
};

interface Structure {
  variant: ThemeVariant;
  /** Радиус секций и карточек: 16 матовый, 22 стекло, 10 редакционный. */
  cardRadius: number;
  /** Радиус полей ввода, клавиш, строк списка и кнопок действий. */
  controlRadius: number;
  /** Верхние скругления нижних шторок. */
  sheetRadius: number;
  borderWidth: number;
  /** Диаметр контрола галочки оплаты. */
  checkSize: number;
  /** Скругления этого контрола: круг или скруглённая плитка в BWR. */
  checkRadius: number;
  /** Тонкая линия просроченной строки на монохромных темах. */
  overdueBorderWidth: number;
  /** Веб-размытие фона за полупрозрачными стеклянными карточками. */
  cardBackdropBlur: number;
  /** Более сильное размытие тел шторок на том же фоне (#44). */
  sheetBackdropBlur: number;
  /** Более светлый верхний край стеклянных карточек; `null` на матовых и моно-темах. */
  cardHighlight: string | null;
  /** Мягкий верхний блик стеклянных панелей; если не задан, они остаются плоскими. */
  glassSheen?: string | null;
  /** Высота этой полосы блика в px; не используется, если `glassSheen` не задан. */
  glassSheenHeight?: number;
  /**
   * Холодный световой залив полированной матовой карточки: градиент из двух точек
   * от верхнего блика к чистому фону. `null` оставляет плашку плоской.
   */
  cardGlow?: readonly [string, string] | null;
  /**
   * Более светлый верхний край модальных шторок. Поднимает его только брендовая
   * палитра, поэтому у остальных тем атрибут отсутствует.
   */
  sheetHighlight?: string;
  /** Цвет веб-ореола вокруг активного чипа и основной кнопки. */
  controlGlow?: string | null;
  /**
   * Готовый к разворачиванию веб-`boxShadow` этого ореола, чтобы его размытие и смещение
   * жили в палитре, а не перенабирались инлайном на каждом экране.
   */
  controlGlowShadow: string | null;
  /** Заливка экрана; `null` оставляет фон одной сплошной плашкой. */
  backdropGradient: readonly string[] | null;
  /** Композиция световых пятен под стеклянными карточками (#44). */
  backdropScene: BackdropScene | null;
  /**
   * Насыщенность веб-`backdrop-filter`; стеклянные темы держат 160 %.
   * Читается только когда размытие реально рисуется.
   */
  backdropSaturate?: number;
  /**
   * Градиент полосы доли оплаченного. Светит её только брендовая палитра — от
   * закатного коралла к янтарно-золотой звезде; `null` оставляет плоскую заливку.
   */
  progressRamp: readonly [string, string] | null;
  /**
   * Ореол вокруг акцентных контролов на вебе (`boxShadow`) и цвет тени для натива.
   * `null` оставляет все контролы плоскими.
   */
  accentGlow: string | null;
}

const VESPER_CONTROL_GLOW = 'rgba(212, 152, 74, 0.16)';

const STRUCTURES: Record<ThemeId, Structure> = {
  'vesper': {
    variant: 'minimal',
    /** Вечернее стекло: плашки 20 px, контролы 14 px, полностью круглые галочки. */
    cardRadius: 20,
    controlRadius: 14,
    sheetRadius: 22,
    borderWidth: 1,
    /** Одно лунное кольцо 22 px держит золотую галочку. */
    checkSize: 22,
    checkRadius: 999,
    overdueBorderWidth: 1,
    /** Веб: векторные ленты размываются в чистый стеклянный оттенок за каждой плашкой. */
    cardBackdropBlur: 12,
    /** Шторки держат более плотную панель, чтобы ленты не бликовали сквозь форму. */
    sheetBackdropBlur: 28,
    /** Лунно-белый блик по верхнему краю каждой стеклянной плашки. */
    cardHighlight: 'rgba(255, 255, 255, 0.22)',
    /** Тот же блик поверх сумеречного стекла модальных шторок. */
    sheetHighlight: 'rgba(243, 241, 237, 0.22)',
    /** Янтарный ореол активного чипа и основного действия. */
    controlGlow: VESPER_CONTROL_GLOW,
    /** Плотный ореол брендовых контролов: на маленьких экранах всё остаётся чётким. */
    controlGlowShadow: `0 2px 8px ${VESPER_CONTROL_GLOW}`,
    backdropGradient: null,
    backdropScene: backdropSceneFor('vesper'),
    backdropSaturate: 165,
    /** Коралловый закат в приглушённый янтарь, с ореолом звезды вокруг полосы. */
    progressRamp: ['#F28B66', '#D4984A'],
    accentGlow: 'rgba(212, 152, 74, 0.45)',
  },
  'dark-minimal': {
    variant: 'minimal',
    cardRadius: 16,
    controlRadius: 12,
    sheetRadius: 22,
    borderWidth: 1,
    checkSize: 28,
    checkRadius: 14,
    overdueBorderWidth: 1,
    cardBackdropBlur: 0,
    sheetBackdropBlur: 0,
    cardHighlight: null,
    /** Ледяная заливка, падающая с верхнего края обсидиановых плашек. */
    cardGlow: ['rgba(56, 189, 248, 0.08)', 'rgba(20, 21, 23, 0)'],
    /** Контролы Obsidian остаются матовыми: без ореола, только чёткая тонкая линия чипа. */
    controlGlow: null,
    controlGlowShadow: null,
    backdropGradient: null,
    backdropScene: null,
    progressRamp: null,
    accentGlow: null,
  },
  'dark-glass': {
    variant: 'glass',
    cardRadius: 22,
    controlRadius: 14,
    sheetRadius: 26,
    borderWidth: 1,
    checkSize: 28,
    checkRadius: 14,
    overdueBorderWidth: 1,
    cardBackdropBlur: 24,
    sheetBackdropBlur: 28,
    /** Чёткий тонкий верхний край ночного стекла вместо широкого свечения. */
    cardHighlight: 'rgba(255, 255, 255, 0.14)',
    /** Глубокое ночное небо: чистый ночной синий от зенита к горизонту. */
    backdropGradient: ['#04060B', '#070B14', '#0B1220'],
    /** Без верхней заливки 96 px: ночное стекло держит только чёткий край 1 px. */
    glassSheen: null,
    backdropScene: backdropSceneFor('dark-glass'),
    progressRamp: null,
    controlGlowShadow: null,
    accentGlow: null,
  },
  'dark-mono': {
    variant: 'mono',
    /** Геометрия бенто: крупные колодцы карточек, более плотные контролы (виджетный UI OLED). */
    cardRadius: 24,
    controlRadius: 14,
    sheetRadius: 28,
    borderWidth: 1,
    /** Галочка бенто сжимается в один плотный кружок 22 px. */
    checkSize: 22,
    checkRadius: 999,
    /** Просроченные строки держат ту же тонкую линию; контраст даёт заливка. */
    overdueBorderWidth: 1,
    cardBackdropBlur: 0,
    sheetBackdropBlur: 0,
    cardHighlight: null,
    backdropGradient: null,
    backdropScene: null,
    progressRamp: null,
    controlGlowShadow: null,
    accentGlow: null,
  },
  'bwr': {
    variant: 'mono',
    /** Плашки BWR: карточки 20 px, контролы 14 px, полностью круглые пилюли. */
    cardRadius: 20,
    controlRadius: 14,
    sheetRadius: 20,
    borderWidth: 1,
    /** Галочка — белая плитка 22 px со скруглением 7 px, а не круг. */
    checkSize: 22,
    checkRadius: 7,
    /** Опоздавший платёж держит тонкую красную рамку вместо светящейся тени. */
    overdueBorderWidth: 1,
    cardBackdropBlur: 0,
    sheetBackdropBlur: 0,
    cardHighlight: null,
    backdropGradient: null,
    backdropScene: null,
    progressRamp: null,
    controlGlowShadow: null,
    accentGlow: null,
  },
  'light-minimal': {
    variant: 'minimal',
    /** Геометрия крафтового блокнота: плашки 16/12 в чётких чернильных обводках 1.5 px. */
    cardRadius: 16,
    controlRadius: 12,
    sheetRadius: 22,
    borderWidth: 1.5,
    /** Более плотное чернильное кольцо галочки 24 px читается легче на крафте, чем чип Obsidian 28 px. */
    checkSize: 24,
    checkRadius: 12,
    overdueBorderWidth: 1.5,
    cardBackdropBlur: 0,
    sheetBackdropBlur: 0,
    cardHighlight: null,
    /** Тёплая бумага остаётся плоской: без ледяного залива карточки, только чистые белые плашки. */
    cardGlow: null,
    /** Бумажные контролы остаются матовыми: без ореола, только чёткая тонкая линия чипа. */
    controlGlow: null,
    controlGlowShadow: null,
    backdropGradient: null,
    backdropScene: null,
    progressRamp: null,
    accentGlow: null,
  },
  'light-glass': {
    variant: 'glass',
    cardRadius: 22,
    controlRadius: 14,
    sheetRadius: 26,
    borderWidth: 1,
    checkSize: 28,
    checkRadius: 14,
    overdueBorderWidth: 1,
    cardBackdropBlur: 24,
    sheetBackdropBlur: 28,
    cardHighlight: 'rgba(255, 255, 255, 0.95)',
    backdropGradient: ['#E8EEF5', '#E7E6FB', '#EDE9FE'],
    /** Матовое стекло держит свою яркую полосу блика; тёмная тема её приглушает. */
    glassSheen: 'rgba(255, 255, 255, 0.95)',
    glassSheenHeight: 96,
    backdropScene: backdropSceneFor('light-glass'),
    progressRamp: null,
    controlGlowShadow: null,
    accentGlow: null,
  },
  'light-mono': {
    variant: 'mono',
    cardRadius: 10,
    controlRadius: 8,
    sheetRadius: 12,
    borderWidth: 1,
    /** Швейцарский журнал выравнивает галочку по своей сетке 8 px. */
    checkSize: 22,
    checkRadius: 999,
    overdueBorderWidth: 1.5,
    cardBackdropBlur: 0,
    sheetBackdropBlur: 0,
    cardHighlight: null,
    backdropGradient: null,
    backdropScene: null,
    progressRamp: null,
    controlGlowShadow: null,
    accentGlow: null,
  },
  'vellum': {
    variant: 'vellum',
    cardRadius: 16,
    controlRadius: 12,
    sheetRadius: 22,
    borderWidth: 1,
    checkSize: 28,
    checkRadius: 14,
    overdueBorderWidth: 1,
    cardBackdropBlur: 0,
    sheetBackdropBlur: 0,
    cardHighlight: null,
    /** Бумага остаётся плоской и матовой: без ледяного залива, блика и ореола. */
    cardGlow: null,
    controlGlow: null,
    controlGlowShadow: null,
    backdropGradient: null,
    backdropScene: null,
    progressRamp: null,
    accentGlow: null,
  },
};

const FALLBACK_STRUCTURE = STRUCTURES[DEFAULT_THEME_ID];

export interface Theme extends Structure {
  id: ThemeId;
  name: string;
  isDark: boolean;
  colors: Colors;
  /** Семь фиксированных оттенков графиков категорий, настроенных под эту палитру. */
  chartPalette: readonly string[];
  gradients: GradientSet;
  shadows: { card: ViewStyle; pill: ViewStyle };
}

export function buildTheme(id: ThemeId = DEFAULT_THEME_ID): Theme {
  const meta = THEME_META.find((candidate) => candidate.id === id) ?? THEME_META[0];
  const colors = paletteFor(id);
  const isDark = meta?.isDark ?? true;
  const structure = STRUCTURES[id] ?? FALLBACK_STRUCTURE;
  const isFlat = structure.variant === 'mono' || structure.variant === 'vellum';
  /**
   * Брендовая палитра сохраняет мягкий подъём, но рисует галочку оплаты одним
   * сплошным янтарным диском — без градиента по плитке 22 px. Крафт держит галочку
   * оплаты одной плоской мятной плашкой с чернильной отметкой, в тон пастельным карточкам.
   */
  const isSolidCheck = isFlat || id === 'vesper' || id === 'light-minimal';

  return {
    ...structure,
    id,
    name: meta?.name ?? 'Обсидиан',
    isDark,
    colors,
    chartPalette: chartPaletteFor(id),
    gradients: {
      /* Монохром остаётся плоским: один и тот же тон дважды, без блика и градиента. */
      accent:
        isFlat
          ? [colors.accent, colors.accent]
          : [colors.accent, lighten(colors.accent, 0.22)],
      /* Галочка оплаты следует цвету чекбокса: `paid`, если тема не отделяет маленький
         индикатор от зарезервированного цвета оплаты. */
      paid:
        isSolidCheck
          ? [colors.checkboxChecked, colors.checkboxChecked]
          : [colors.checkboxChecked, lighten(colors.checkboxChecked, 0.18)],
    },
    shadows: {
      card: {
        shadowColor: colors.shadow,
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: isFlat ? 0 : isDark ? 0.3 : 0.1,
        shadowRadius: 18,
        elevation: isFlat ? 0 : 6,
      },
      pill: {
        shadowColor: colors.shadow,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: isFlat ? 0 : isDark ? 0.3 : 0.14,
        shadowRadius: 12,
        elevation: isFlat ? 0 : 5,
      },
    },
  };
}

/**
 * Веб-`backdrop-filter` для полупрозрачных панелей (#44). Нативные сборки получают
 * настоящее размытие из `expo-blur` в `GlassSurface`; брендовое стекло полагается
 * только на полупрозрачные заливки. Нулевое размытие ничего не рисует, так что
 * матовые темы держат плоские плашки.
 */
export function glassBackdropFilter(theme: Theme, blur: number): ViewStyle {
  if (Platform.OS !== 'web' || blur <= 0) {
    return {};
  }
  const saturate = theme.backdropSaturate ?? 160;
  return {
    backdropFilter: `blur(${blur}px) saturate(${saturate}%)`,
  } as unknown as ViewStyle;
}

/**
 * Общая отделка карточки секции: радиус, тонкая линия, верхний стеклянный блик и
 * веб-размытие фона. Разворачивай в стиль карточки после отступов.
 */
export function surfaceChrome(theme: Theme): ViewStyle {
  return {
    borderRadius: theme.cardRadius,
    borderWidth: theme.borderWidth,
    borderColor: theme.colors.border,
    ...(theme.cardHighlight !== null ? { borderTopColor: theme.cardHighlight } : {}),
    ...glassBackdropFilter(theme, theme.cardBackdropBlur),
  };
}

/**
 * Каноническая поверхность карточки на любом экране: заливка карточки активной темы
 * плюс общая отделка (радиус, тонкая линия, верхний блик, веб-размытие).
 * Внутри карточки сочетай с `GlassBackdrop tone="card"`, чтобы нативные стеклянные
 * темы получили ту же матовую панель, что и главная лента.
 */
export function cardSurface(theme: Theme): ViewStyle {
  return {
    backgroundColor: theme.colors.surface,
    ...surfaceChrome(theme),
  };
}

/** Отделка строки списка: та же стеклянная оптика, скругления под высоту контрола. */
export function rowChrome(theme: Theme): ViewStyle {
  return {
    borderRadius: theme.controlRadius,
    borderWidth: theme.borderWidth,
    borderColor: theme.variant === 'glass' ? theme.colors.glassBorder : theme.colors.border,
    ...glassBackdropFilter(theme, theme.cardBackdropBlur),
  };
}

/**
 * Рамочная ширина любой модальной панели (#38): во всю ширину на телефоне, а на
 * широком экране — панель по центру окна, ограниченная общей шириной шторки.
 * Диалоги со своей высотой и радиусом разворачивают это первым.
 */
export function sheetFrame(
  layout: ResponsiveLayout,
  maxWidth: number = layout.sheetMaxWidth,
): ViewStyle {
  return {
    width: '100%',
    maxWidth: Math.min(maxWidth, layout.sheetMaxWidth),
    alignSelf: 'center',
  };
}

/**
 * Оболочка нижней шторки (#38): общая рама ширины, ограничение высоты текущего
 * экрана и скругления панели — только сверху, пока шторка прижата к низу телефона,
 * и со всех четырёх сторон, когда она становится центрированной панелью на широком
 * экране. Разворачивай в стиль шторки до её собственных отступов.
 */
export function sheetShell(
  theme: Theme,
  layout: ResponsiveLayout,
  maxWidth?: number,
): ViewStyle {
  return {
    ...sheetFrame(layout, maxWidth),
    maxHeight: layout.sheetMaxHeight,
    ...(layout.isWide
      ? { borderRadius: theme.sheetRadius }
      : {
          borderTopLeftRadius: theme.sheetRadius,
          borderTopRightRadius: theme.sheetRadius,
        }),
  };
}

/**
 * Веб-сброс фокусного кольца браузера. Chrome и Safari рисуют оранжевый `outline`
 * вокруг сфокусированного поля, игнорируя оформление темы, поэтому каждый
 * форм-`TextInput` разворачивает это в свой стиль.
 */
export const webInputReset: TextStyle =
  Platform.OS === 'web'
    ? ({ outlineStyle: 'none', outlineWidth: 0 } as unknown as TextStyle)
    : {};

/** Стеклянные темы показывают двойной градиент; остальные четыре остаются плоскими матовыми. */
export {
  DEFAULT_THEME_ID,
  THEME_IDS,
  THEME_META,
  chartPaletteFor,
  isThemeId,
  type Colors,
  type ColorToken,
  type ThemeId,
  type ThemeMeta,
} from './colors';
export {
  BREAKPOINT_WIDE,
  CONTENT_MAX_WIDE,
  MIN_TOUCH,
  SHEET_MAX_WIDE,
  SHORT_WINDOW_HEIGHT,
  getResponsiveLayout,
  radius,
  spacing,
  useResponsive,
  type ResponsiveLayout,
} from './layout';
export {
  MOTION_DURATION,
  MOTION_EASING,
  MOTION_EASING_PROGRESS,
  MOTION_OPACITY,
  MOTION_SCALE,
  MOTION_SHIFT,
} from './motion';
export { typography } from './typography';
export type { TypographyToken } from './typography';
