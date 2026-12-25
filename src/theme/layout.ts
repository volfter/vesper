import { useMemo } from 'react';
import { useWindowDimensions, type ViewStyle } from 'react-native';

/** Шкала отступов 4pt — единственный источник маргинов и паддингов. */
export const spacing = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 40,
} as const;

/**
 * Самая маленькая комфортная цель для пальца (#5). Применяется через `minWidth` /
 * `minHeight` или, где визуальный размер должен оставаться маленьким, через `hitSlop`.
 */
export const MIN_TOUCH = 44;

/** С этой ширины окна планшеты и веб получают широкую раскладку (#38). */
export const BREAKPOINT_WIDE = 768;

/**
 * Самое низкое окно, в котором ещё помещается закреплённый футер шторки. Ниже —
 * телефон в ландшафте — калькулятор даёт клавиатуре скроллиться вместе с остальной шторкой.
 */
export const SHORT_WINDOW_HEIGHT = 640;

/**
 * Самая широкая колонка чтения. Лента, шапки экранов и все второстепенные экраны
 * центрируют контент внутри этой ширины, так что на планшетах ничего не съезжает
 * вбок при переходе между экранами.
 */
export const CONTENT_MAX_WIDE = 760;

/**
 * Самая широкая панель модальной шторки. Калькуляторы, календари и формы перестают
 * расти здесь, так что их клавиши и сетки держат реальные пропорции на десктопном мониторе.
 */
export const SHEET_MAX_WIDE = 560;

/** Горизонтальный отступ экрана: плотный на телефонах, на шаг просторнее на широких экранах. */
const GUTTER_PHONE = 16;
const GUTTER_WIDE = 24;

/** Ограничение высоты нижней шторки: затемнённый фон остаётся виден над ней. */
const SHEET_MAX_HEIGHT_PHONE = '92%' as const;
const SHEET_MAX_HEIGHT_WIDE = '86%' as const;

/**
 * Единая посчитанная сетка для текущего окна: флаги брейкпоинта, общие ширины
 * и фрагменты стилей. Экраны, плавающая «+» и все модальные шторки читают геометрию
 * отсюда, а не держат копию чисел у себя.
 */
export interface ResponsiveLayout {
  isWide: boolean;
  /** Горизонтальный отступ экрана: `16` на телефонах и `24` с брейкпоинта. */
  gutter: number;
  contentMaxWidth: number;
  sheetMaxWidth: number;
  /** Левый край центрированной колонки чтения внутри окна. */
  columnInset: number;
  /** Ограничение высоты шторки на этом экране. */
  sheetMaxHeight: `${number}%`;
  /** Центрирующая колонка для всех экранов (`width: '100%'` до ширины колонки). */
  screen: ViewStyle;
  /** Ширина оболочки шторки: во всю ширину на телефоне, центрированная панель на широком. */
  sheet: ViewStyle;
}

/**
 * Чистая математика сетки: тот же вход — та же раскладка. Без хуков, чтобы тесты
 * могли пройти весь диапазон устройств без монтирования React.
 */
export function getResponsiveLayout(width: number): ResponsiveLayout {
  const isWide = width >= BREAKPOINT_WIDE;
  return {
    isWide,
    gutter: isWide ? GUTTER_WIDE : GUTTER_PHONE,
    contentMaxWidth: CONTENT_MAX_WIDE,
    sheetMaxWidth: SHEET_MAX_WIDE,
    columnInset: Math.max(0, (width - CONTENT_MAX_WIDE) / 2),
    sheetMaxHeight: isWide ? SHEET_MAX_HEIGHT_WIDE : SHEET_MAX_HEIGHT_PHONE,
    screen: {
      width: '100%',
      maxWidth: CONTENT_MAX_WIDE,
      alignSelf: 'center',
    },
    sheet: isWide
      ? { width: '100%', maxWidth: SHEET_MAX_WIDE, alignSelf: 'center' }
      : { width: '100%' },
  };
}

/**
 * Реактивная сетка: пересчитывается при повороте и ресайзе окна. Никогда не использует
 * `onLayout` — на первом веб-проходе он отдаёт 0 и схлопнул бы раскладку на кадр.
 */
export function useResponsive(): ResponsiveLayout {
  const { width } = useWindowDimensions();
  return useMemo(() => getResponsiveLayout(width), [width]);
}

/** Радиусы скругления. `pill` используется для капсул и чипов. */
export const radius = {
  xs: 8,
  sm: 12,
  md: 16,
  lg: 22,
  xl: 28,
  /** Матовые карточки контента (статистика, секции настроек, сводки). */
  card: 24,
  pill: 999,
} as const;
