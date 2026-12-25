import { LinearGradient } from 'expo-linear-gradient';
import { useId } from 'react';
import {
  Image,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
  type ImageSourcePropType,
  type ImageStyle,
} from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient as SvgLinearGradient,
  Path,
  Pattern,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

import { CONTENT_MAX_WIDE, getResponsiveLayout } from '@/theme';
import { withAlpha } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Каждая декоративная дуга рисуется трижды: широкое свечение, средний ореол и
 * тонкое ядро. Слои намеренно приглушены: орбиты — далёкий отсвет позади
 * интерфейса, а не неоновая вывеска, спорящая с ним.
 */
const NEON_LAYERS = [
  { key: 'halo', width: 14, opacity: 0.08 },
  { key: 'glow', width: 5, opacity: 0.18 },
  { key: 'core', width: 1.6, opacity: 0.58 },
] as const;

/** Опорные точки градиента неонового слоя, равномерно распределённые по квадрату дуги. */
const NEON_OFFSETS = ['0%', '50%', '100%'] as const;

/** Вогнутая четырёхлучевая звезда Vesper (артборд 24 × 24). */
const SPARKLE_PATH =
  'M12 2c.5 5 4.5 9 9.5 9.5-5 .5-9 4.5-9.5 9.5-.5-5-4.5-9-9.5-9.5C7.5 11 11.5 7 12 2Z';

/**
 * Эталонная ширина, под которую рисовали угловые звёзды десктопа. Узкие экраны
 * пропорционально уменьшают арт, чтобы он оставался деликатным акцентом у края.
 */
const VESPER_STAR_REFERENCE_WIDTH = 900;
const VESPER_STAR_MIN_SCALE = 0.34;
const VESPER_STAR_MAX_SCALE = 0.46;

/** Один угловой PNG-лист веленевого фона с естественными пропорциями. */
interface VellumLeafAsset {
  corner: VellumLeafCorner;
  source: ImageSourcePropType;
  /** Натуральная ширина / высота арта, чтобы `contain` никогда его не растягивал. */
  aspect: number;
  /** Множитель визуальной массы, уравновешивающий узкие и широкие веточки. */
  scale: number;
}

interface VellumLeafPlacement {
  corner: VellumLeafCorner;
  source: ImageSourcePropType;
  style: ImageStyle;
}

type VellumLeafCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

const VELLUM_LEAF_MAX_SIDE = 220;
/** Крошечные телефоны чуть подрезают веточки, а не прячут их. */
const VELLUM_LEAF_TINY_WIDTH = 360;
const VELLUM_LEAF_TINY_SCALE = 0.88;
const VELLUM_LEAF_OPACITY = 0.55;

/** Четыре прозрачных акварельных листа, привязанных к углам веленевого фона. */
const VELLUM_CORNER_LEAVES: readonly VellumLeafAsset[] = [
  {
    corner: 'top-left',
    source: require('../../assets/vellum-leaf-tl.png'),
    aspect: 424 / 310,
    scale: 1,
  },
  {
    corner: 'top-right',
    source: require('../../assets/vellum-leaf-tr.png'),
    aspect: 418 / 516,
    scale: 1,
  },
  {
    corner: 'bottom-left',
    source: require('../../assets/vellum-leaf-bl.png'),
    aspect: 482 / 727,
    /** Высокая узкая веточка: усиливаем, чтобы совпадала с более широкими верхними углами. */
    scale: 1.22,
  },
  {
    corner: 'bottom-right',
    source: require('../../assets/vellum-leaf-br.png'),
    aspect: 346 / 465,
    /** Лёгкий подъём, чтобы визуально стоять вровень с верхними углами. */
    scale: 1.08,
  },
];

/**
 * Расставляет четыре PNG-листа веленевого фона вплотную к внешним углам,
 * держа стабильный щедрый размер на телефонах, планшетах и десктопе. Только
 * самые крошечные телефоны чуть их подрезают; листья могут лежать за непрозрачными
 * карточками, не влияя на вёрстку.
 */
function buildVellumLeaves(width: number): VellumLeafPlacement[] {
  if (width <= 0) {
    return [];
  }
  const viewportScale =
    width < VELLUM_LEAF_TINY_WIDTH
      ? Math.max(VELLUM_LEAF_TINY_SCALE, width / VELLUM_LEAF_TINY_WIDTH)
      : 1;
  return VELLUM_CORNER_LEAVES.map((leaf) => {
    const cap = VELLUM_LEAF_MAX_SIDE * leaf.scale * viewportScale;
    const leafWidth = cap * Math.min(1, leaf.aspect);
    const leafHeight = leafWidth / leaf.aspect;
    const horizontal: ImageStyle =
      leaf.corner === 'top-left' || leaf.corner === 'bottom-left'
        ? { left: 0 }
        : { right: 0 };
    const vertical: ImageStyle =
      leaf.corner === 'top-left' || leaf.corner === 'top-right'
        ? { top: 0 }
        : { bottom: 0 };
    return {
      corner: leaf.corner,
      source: leaf.source,
      style: {
        width: leafWidth,
        height: leafHeight,
        opacity: VELLUM_LEAF_OPACITY,
        ...horizontal,
        ...vertical,
      },
    };
  });
}

/** Сетка из микро-точек 9 × 7: шаг 56 px, затухающая по радиусу от центра. */
const DOT_GRID = { cols: 9, rows: 7, step: 56, radius: 2.2 } as const;

/**
 * Крафтовый блокнот (light-minimal): тихая точечная текстура с шагом 20 px
 * по крафтовой странице и одна пунктирная линия поля по центру левого жёлоба
 * контентной колонки.
 */
const KRAFT_DOT_STEP = 20;
const KRAFT_DOT_RADIUS = 1;
const KRAFT_DOT_OPACITY = 0.16;
const KRAFT_MARGIN_STROKE_WIDTH = 1;
const KRAFT_MARGIN_DASH = '4,4';
const KRAFT_MARGIN_OPACITY = 0.45;

const MICRO_DOTS = Array.from(
  { length: DOT_GRID.cols * DOT_GRID.rows },
  (_, index) => {
    const col = index % DOT_GRID.cols;
    const row = Math.floor(index / DOT_GRID.cols);
    const nx = (col - (DOT_GRID.cols - 1) / 2) / ((DOT_GRID.cols - 1) / 2);
    const ny = (row - (DOT_GRID.rows - 1) / 2) / ((DOT_GRID.rows - 1) / 2);
    const fade = Math.max(0, 1 - Math.hypot(nx, ny));
    return {
      dx: (col - (DOT_GRID.cols - 1) / 2) * DOT_GRID.step,
      dy: (row - (DOT_GRID.rows - 1) / 2) * DOT_GRID.step,
      falloff: fade * fade * (3 - 2 * fade),
    };
  },
);

interface DotMatrixProps {
  cx: number;
  cy: number;
  color: string;
  peakOpacity: number;
  /** Уменьшает шаг сетки и радиус точек вместе на узких экранах. */
  scale?: number;
}

function DotMatrix({ cx, cy, color, peakOpacity, scale = 1 }: DotMatrixProps) {
  return (
    <>
      {MICRO_DOTS.map((dot, index) => (
        <Circle
          key={index}
          cx={cx + dot.dx * scale}
          cy={cy + dot.dy * scale}
          r={DOT_GRID.radius * scale}
          fill={color}
          opacity={peakOpacity * dot.falloff}
        />
      ))}
    </>
  );
}

interface StarGlyphProps {
  cx: number;
  cy: number;
  size: number;
  stroke: string;
  strokeOpacity: number;
  strokeWidth: number;
  fill: string;
}

function StarGlyph({
  cx,
  cy,
  size,
  stroke,
  strokeOpacity,
  strokeWidth,
  fill,
}: StarGlyphProps) {
  const scale = size / 24;
  return (
    <Path
      d={SPARKLE_PATH}
      transform={`translate(${cx - 12 * scale} ${cy - 12 * scale}) scale(${scale})`}
      fill={fill}
      stroke={stroke}
      strokeOpacity={strokeOpacity}
      strokeWidth={strokeWidth / scale}
      strokeLinejoin="round"
    />
  );
}

/** Редкие звёзды верхнего неба «ночного стекла»: доли экрана и приглушённые размеры. */
const NIGHT_STARS = [
  { x: 0.05, y: 0.08, r: 1.1, opacity: 0.44 },
  { x: 0.12, y: 0.18, r: 0.8, opacity: 0.28 },
  { x: 0.18, y: 0.06, r: 1.3, opacity: 0.5 },
  { x: 0.24, y: 0.25, r: 0.7, opacity: 0.22 },
  { x: 0.31, y: 0.12, r: 0.9, opacity: 0.34 },
  { x: 0.37, y: 0.3, r: 1, opacity: 0.26 },
  { x: 0.44, y: 0.07, r: 0.8, opacity: 0.38 },
  { x: 0.52, y: 0.21, r: 0.7, opacity: 0.2 },
  { x: 0.59, y: 0.11, r: 1.2, opacity: 0.42 },
  { x: 0.66, y: 0.28, r: 0.8, opacity: 0.24 },
  { x: 0.72, y: 0.08, r: 0.9, opacity: 0.36 },
  { x: 0.79, y: 0.19, r: 1.1, opacity: 0.32 },
  { x: 0.86, y: 0.34, r: 0.7, opacity: 0.2 },
  { x: 0.91, y: 0.12, r: 1.3, opacity: 0.46 },
  { x: 0.96, y: 0.25, r: 0.8, opacity: 0.26 },
  { x: 0.08, y: 0.37, r: 0.7, opacity: 0.16 },
  { x: 0.27, y: 0.39, r: 0.6, opacity: 0.14 },
  { x: 0.64, y: 0.4, r: 0.6, opacity: 0.14 },
  { x: 0.88, y: 0.43, r: 0.7, opacity: 0.16 },
] as const;

/** Небольшая надстройка или технический короб на крыше (доли крыши). */
interface RooftopBoxSpec {
  readonly fx: number;
  readonly w: number;
  readonly h: number;
}

/** Тонкая мачта или шпиль с крыши; `beacon` добавляет тусклую сигнальную точку. */
interface RooftopMastSpec {
  readonly fx: number;
  readonly h: number;
  readonly beacon?: boolean;
}

/** Один прямоугольный блок скайлайна с плоской или ступенчатой крышей. */
interface SkylineBlock {
  readonly w: number;
  readonly h: number;
  /** Более узкий верхний ярус (уступ), превращающий простой блок в ступенчатый. */
  readonly tier?: { readonly inset: number; readonly rise: number };
  /** Надстройки, технические короба и выступы парапета, разбросанные по крыше. */
  readonly boxes?: readonly RooftopBoxSpec[];
  /** Тонкие антенны, мачты и изредка стройный шпиль. */
  readonly masts?: readonly RooftopMastSpec[];
}

/**
 * Нормализованные ширины и высоты трёх слоёв силуэтов (каждая сумма равна 1):
 * плотные среднеэтажные жилые блоки и более широкие низкие здания, никогда не
 * частокол башен. Основания слоёв сидят на 37 / 35 / 33 % экрана, так что
 * средняя масса зданий занимает примерно нижнюю треть и на телефонах, и на
 * десктопе. Короба на крышах, уступы парапетов и мачты ломают линию крыш в
 * асимметричный, живой городской скайлайн.
 */
const SKYLINE_FAR: readonly SkylineBlock[] = [
  {
    w: 0.22,
    h: 0.94,
    boxes: [{ fx: 0.2, w: 0.34, h: 0.05 }],
    masts: [{ fx: 0.37, h: 0.1 }],
  },
  {
    w: 0.14,
    h: 1,
    tier: { inset: 0.24, rise: 0.14 },
    /** Самая высокая дальняя башня несёт стройный шпиль и его сигнальную точку. */
    masts: [{ fx: 0.5, h: 0.18, beacon: true }],
  },
  {
    w: 0.18,
    h: 0.84,
    boxes: [
      { fx: 0.08, w: 0.4, h: 0.035 },
      { fx: 0.58, w: 0.18, h: 0.075 },
    ],
  },
  {
    w: 0.26,
    h: 0.96,
    tier: { inset: 0.2, rise: 0.08 },
    boxes: [{ fx: 0.56, w: 0.26, h: 0.05 }],
    masts: [{ fx: 0.18, h: 0.09 }],
  },
  {
    w: 0.2,
    h: 0.88,
    boxes: [{ fx: 0.6, w: 0.26, h: 0.065 }],
    masts: [{ fx: 0.73, h: 0.12 }],
  },
];

const SKYLINE_MID: readonly SkylineBlock[] = [
  {
    w: 0.26,
    h: 0.92,
    boxes: [{ fx: 0.1, w: 0.24, h: 0.055 }],
    masts: [{ fx: 0.72, h: 0.09 }],
  },
  {
    w: 0.18,
    h: 1,
    tier: { inset: 0.26, rise: 0.12 },
    boxes: [{ fx: 0.3, w: 0.34, h: 0.055 }],
    masts: [{ fx: 0.82, h: 0.13 }],
  },
  {
    w: 0.3,
    h: 0.86,
    boxes: [
      { fx: 0.12, w: 0.5, h: 0.03 },
      { fx: 0.7, w: 0.16, h: 0.07 },
    ],
    masts: [{ fx: 0.24, h: 0.08 }],
  },
  {
    w: 0.14,
    h: 0.96,
    boxes: [{ fx: 0.22, w: 0.42, h: 0.045 }],
    masts: [{ fx: 0.78, h: 0.14 }],
  },
  {
    w: 0.12,
    h: 0.9,
    boxes: [{ fx: 0.2, w: 0.5, h: 0.05 }],
  },
];

const SKYLINE_NEAR: readonly SkylineBlock[] = [
  {
    w: 0.28,
    h: 0.9,
    boxes: [
      { fx: 0.12, w: 0.26, h: 0.05 },
      { fx: 0.68, w: 0.18, h: 0.07 },
    ],
    masts: [{ fx: 0.3, h: 0.07 }],
  },
  {
    w: 0.22,
    h: 0.82,
    tier: { inset: 0.3, rise: 0.16 },
    masts: [{ fx: 0.44, h: 0.08 }],
  },
  {
    w: 0.3,
    h: 0.94,
    boxes: [{ fx: 0.54, w: 0.28, h: 0.045 }],
    masts: [{ fx: 0.78, h: 0.09 }],
  },
  {
    w: 0.2,
    h: 0.86,
    boxes: [{ fx: 0.16, w: 0.44, h: 0.055 }],
    masts: [{ fx: 0.76, h: 0.1 }],
  },
];

/**
 * Общая геометрия и отделка окон (px): у всех стёкол один чёткий короб,
 * мягкий радиус углов и шаг сетки этажей/колонок, а теплота и непрозрачность
 * меняются по трём спокойным уровням из тёплых токенов сцены. На узких экранах
 * те же уровни масштабируются под контентной колонкой.
 */
const NIGHT_WINDOW_SIZE = { width: 8, height: 12 } as const;
const NIGHT_WINDOW_RADIUS = 2.2;
const NIGHT_WINDOW_COL_PITCH = 21;
const NIGHT_WINDOW_FLOOR_PITCH = 28;
const NIGHT_WINDOW_FACADE_PAD = 8;
const NIGHT_WINDOW_TOP_PAD = 10;
const NIGHT_WINDOW_BOTTOM_PAD = 10;
/** Вероятность, что освещённая группа начинается с колонки сетки; короткие полосы редки. */
const NIGHT_WINDOW_START_CHANCE = 0.14;
const NIGHT_WINDOW_STRIP_SHARE = 0.12;
const NIGHT_WINDOW_PAIR_SHARE = 0.38;
/** Три спокойных уровня: мягкое тусклое золото, тёплый янтарь, чуть более яркий янтарь. */
const NIGHT_WINDOW_LEVELS = [
  { soft: true, opacity: 0.44, glow: 0.28 },
  { soft: false, opacity: 0.56, glow: 0.38 },
  { soft: false, opacity: 0.7, glow: 0.5 },
] as const;
/** За полупрозрачными карточками теплота приглушается, чтобы контраст текста оставался спокойным. */
const NIGHT_WINDOW_CENTER_OPACITY_SCALE = 0.42;
const NIGHT_WINDOW_CENTER_GLOW_SCALE = 0.35;
const NIGHT_MAST_WIDTH = 1.2;
const NIGHT_BEACON_RADIUS = 1.6;
const NIGHT_BEACON_OPACITY = 0.62;
const NIGHT_EDGE_PAD = 12;
const NIGHT_WINDOWS_PER_SIDE = 20;
const NIGHT_WINDOWS_BEHIND_CONTENT = 16;

interface RooftopBox {
  x: number;
  width: number;
  height: number;
}

interface RooftopMast {
  x: number;
  height: number;
  beacon: boolean;
}

interface SkylineSegment {
  x: number;
  width: number;
  height: number;
  /** Высота корпуса ниже верхнего яруса; равна `height` у простых блоков. */
  bodyHeight: number;
  /** Ширина верхнего яруса; равна `width` у простых блоков. */
  tierWidth: number;
  tiered: boolean;
  /** Короба на крыше и мачты, разрешённые в пиксельные координаты на верхней крыше. */
  boxes: RooftopBox[];
  masts: RooftopMast[];
}

interface NightWindow {
  x: number;
  y: number;
  /** Использует более мягкий золотой токен вместо тёплого янтаря. */
  soft: boolean;
  opacity: number;
  glow: number;
}

const roundPx = (value: number) => Math.round(value * 100) / 100;

function buildSkyline(
  profile: readonly SkylineBlock[],
  width: number,
  baseHeight: number,
): SkylineSegment[] {
  let x = 0;
  return profile.map((block) => {
    const segmentWidth = block.w * width;
    const height = block.h * baseHeight;
    const tier = block.tier;
    const bodyHeight = height * (tier ? 1 - tier.rise : 1);
    const tierWidth = segmentWidth * (tier ? 1 - 2 * tier.inset : 1);
    const roofLeft = x + (segmentWidth - tierWidth) / 2;
    const boxes: RooftopBox[] =
      block.boxes?.map((box) => ({
        x: roofLeft + tierWidth * box.fx,
        width: tierWidth * box.w,
        height: height * box.h,
      })) ?? [];
    const masts: RooftopMast[] =
      block.masts?.map((mast) => ({
        x: roofLeft + tierWidth * mast.fx,
        height: height * mast.h,
        beacon: mast.beacon === true,
      })) ?? [];
    const segment: SkylineSegment = {
      x,
      width: segmentWidth,
      height,
      bodyHeight,
      tierWidth,
      tiered: tier !== undefined,
      boxes,
      masts,
    };
    x += segment.width;
    return segment;
  });
}

/** Один путь силуэта с плоской или ступенчатой крышей, привязанный к нижнему краю. */
function skylinePath(
  segments: readonly SkylineSegment[],
  width: number,
  height: number,
): string {
  if (segments.length === 0) {
    return '';
  }
  let d = `M0 ${roundPx(height)}`;
  for (const segment of segments) {
    const right = segment.x + segment.width;
    const bodyY = height - segment.bodyHeight;
    if (segment.tiered) {
      const topY = height - segment.height;
      const tierLeft = segment.x + (segment.width - segment.tierWidth) / 2;
      const tierRight = tierLeft + segment.tierWidth;
      d +=
        `V${roundPx(bodyY)}H${roundPx(tierLeft)}` +
        `V${roundPx(topY)}H${roundPx(tierRight)}` +
        `V${roundPx(bodyY)}H${roundPx(right)}`;
    } else {
      d += `V${roundPx(bodyY)}H${roundPx(right)}`;
    }
  }
  return `${d}V${roundPx(height)}Z`;
}

/** Детерминированное псевдослучайное значение в [0, 1): стабильно для здания, ряда, колонки. */
function nightHash(seed: number, col: number, row: number): number {
  let h = Math.imul(seed + 1, 374761393);
  h = (h + Math.imul(col + 1, 668265263)) | 0;
  h = (h + Math.imul(row + 1, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Тёплые светящиеся окна ночного города, привязанные к сетке этажей и колонок
 * каждого ближнего здания. На каждом этаже смешаны одиночные стёкла, пары и
 * изредка короткие полосы по три, со спокойными промежутками и асимметричным
 * хешированием по зданиям. Раскладка одинакова на любом экране: яркость следует
 * только горизонтальной позиции окна — полное спокойное свечение снаружи
 * центрированной контентной колонки и приглушённая непрозрачность/свечение
 * там, где окно за контентом, чтобы карточки оставались читаемыми.
 */
function buildNightWindows(
  segments: readonly SkylineSegment[],
  width: number,
  height: number,
  contentLeft: number,
  contentRight: number,
): NightWindow[] {
  const left: NightWindow[] = [];
  const right: NightWindow[] = [];
  const centerPool: { pane: NightWindow; score: number }[] = [];
  segments.forEach((segment, segmentIndex) => {
    const facadeLeft = segment.x + NIGHT_WINDOW_FACADE_PAD;
    const facadeRight = segment.x + segment.width - NIGHT_WINDOW_FACADE_PAD;
    /** Остаёмся ниже крыши корпуса на всю ширину, даже у ступенчатых зданий. */
    const roofTop = height - segment.bodyHeight + NIGHT_WINDOW_TOP_PAD;
    const firstFloorY = height - NIGHT_WINDOW_BOTTOM_PAD - NIGHT_WINDOW_SIZE.height;
    const maxCols = Math.floor(
      (facadeRight - facadeLeft - NIGHT_WINDOW_SIZE.width) / NIGHT_WINDOW_COL_PITCH,
    );
    if (maxCols < 0 || firstFloorY < roofTop) {
      return;
    }
    /** У каждого здания свой seed: левая и правая части остаются асимметричными. */
    const seed = segmentIndex * 131 + 17;
    for (let row = 0; ; row += 1) {
      const y = firstFloorY - row * NIGHT_WINDOW_FLOOR_PITCH;
      if (y < roofTop) {
        break;
      }
      let col = 0;
      while (col <= maxCols) {
        if (nightHash(seed, col, row) >= NIGHT_WINDOW_START_CHANCE) {
          col += 1;
          continue;
        }
        /** Одиночки доминируют; пары идут следом, короткие полосы по три — изредка. */
        const lengthRoll = nightHash(seed + 71, col, row);
        let length = 1;
        if (lengthRoll < NIGHT_WINDOW_STRIP_SHARE) {
          length = 3;
        } else if (lengthRoll < NIGHT_WINDOW_STRIP_SHARE + NIGHT_WINDOW_PAIR_SHARE) {
          length = 2;
        }
        const levelRoll = nightHash(seed + 149, col, row);
        let level: (typeof NIGHT_WINDOW_LEVELS)[number] = NIGHT_WINDOW_LEVELS[1];
        if (levelRoll < 0.4) {
          level = NIGHT_WINDOW_LEVELS[0];
        } else if (levelRoll >= 0.78) {
          level = NIGHT_WINDOW_LEVELS[2];
        }
        for (let offset = 0; offset < length && col + offset <= maxCols; offset += 1) {
          const x = facadeLeft + (col + offset) * NIGHT_WINDOW_COL_PITCH;
          /** Каждое стекло держится подальше от краёв экрана на любом вьюпорте. */
          if (
            x < NIGHT_EDGE_PAD ||
            x + NIGHT_WINDOW_SIZE.width > width - NIGHT_EDGE_PAD
          ) {
            continue;
          }
          const pane: NightWindow = {
            x,
            y,
            soft: level.soft,
            opacity: level.opacity,
            glow: level.glow,
          };
          /** Внешние боковые поля держат полную спокойную яркость; контентная колонка приглушается. */
          if (x + NIGHT_WINDOW_SIZE.width <= contentLeft) {
            if (left.length < NIGHT_WINDOWS_PER_SIDE) {
              left.push(pane);
            }
          } else if (x >= contentRight) {
            if (right.length < NIGHT_WINDOWS_PER_SIDE) {
              right.push(pane);
            }
          } else {
            centerPool.push({
              pane: {
                ...pane,
                opacity: pane.opacity * NIGHT_WINDOW_CENTER_OPACITY_SCALE,
                glow: pane.glow * NIGHT_WINDOW_CENTER_GLOW_SCALE,
              },
              score: nightHash(seed + 211, col + offset, row),
            });
          }
        }
        /** Одна тёмная колонка после каждой группы делает промежутки естественными, без касаний. */
        col += length + 1;
      }
    }
  });
  /** Редкая теплота за контентом, ранжированная хешем, чтобы каждому зданию досталась доля. */
  const center =
    centerPool.length > NIGHT_WINDOWS_BEHIND_CONTENT
      ? [...centerPool]
          .sort((a, b) => a.score - b.score)
          .slice(0, NIGHT_WINDOWS_BEHIND_CONTENT)
          .map((entry) => entry.pane)
      : centerPool.map((entry) => entry.pane);
  return [...left, ...right, ...center];
}

interface SkylineRooftopsProps {
  segments: readonly SkylineSegment[];
  height: number;
  fill: string;
  beaconColor: string;
}

/** Надстройки, выступы парапета, мачты и дальний маяк на каждом слое. */
function SkylineRooftops({ segments, height, fill, beaconColor }: SkylineRooftopsProps) {
  return (
    <>
      {segments.map((segment, segmentIndex) => {
        const roofY = height - segment.height;
        return (
          <G key={`roof-${segmentIndex}`}>
            {segment.boxes.map((box, boxIndex) => (
              <Rect
                key={`roof-box-${boxIndex}`}
                x={box.x}
                y={roofY - box.height}
                width={box.width}
                height={box.height + 0.6}
                fill={fill}
              />
            ))}
            {segment.masts.map((mast, mastIndex) => (
              <G key={`roof-mast-${mastIndex}`}>
                <Rect
                  x={mast.x - NIGHT_MAST_WIDTH / 2}
                  y={roofY - mast.height}
                  width={NIGHT_MAST_WIDTH}
                  height={mast.height + 0.6}
                  fill={fill}
                />
                {mast.beacon ? (
                  <Circle
                    cx={mast.x}
                    cy={roofY - mast.height}
                    r={NIGHT_BEACON_RADIUS}
                    fill={beaconColor}
                    opacity={NIGHT_BEACON_OPACITY}
                  />
                ) : null}
              </G>
            ))}
          </G>
        );
      })}
    </>
  );
}

/**
 * Фон экрана (#36, #44, #64). Только рисование: слой прибит к коробке экрана
 * и выведен из потока вёрстки, поэтому никогда не добавляет высоту
 * прокручиваемому контенту над ним. Матовые темы — одна сплошная плашка;
 * стеклянные и фирменная темы рисуют сцену из мягких световых орбов,
 * закреплённых орбитальных дуг и, для Vesper, тонких искр и точечных акцентов
 * в противоположных углах. «Ночное стекло» вместо этого открывает тихое окно
 * в ночной город.
 */
export function AmbientBackdrop() {
  const uid = useId().replace(/:/g, '');
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const { colors, backdropGradient, backdropScene } = theme;
  /** Сцена сама владеет самой глубокой плашкой; стеклянные темы делят её с палитрой. */
  const base = backdropScene?.base ?? colors.background;
  /** Неоновая стилизация живёт в сцене; без неё дуги остаются волосяными. */
  const neon = backdropScene?.neon ?? null;
  const hasViewport = width > 0 && height > 0;
  const layout = getResponsiveLayout(width);
  const columnWidth = Math.min(width, CONTENT_MAX_WIDE);
  const contentLeft = (width - columnWidth) / 2;
  const contentRight = contentLeft + columnWidth;
  /** Крафтовая бумага рисует точечную сетку и линию поля; остальные темы не рисуют ничего. */
  const isKraft = theme.id === 'light-minimal';
  /** Только веленевая: четыре PNG-листа-водяных знака во внешних углах экрана. */
  const vellumLeaves = theme.id === 'vellum' ? buildVellumLeaves(width) : [];
  /** Пунктирная линия поля сидит на полжелоба внутрь от края читающей колонки. */
  const kraftMarginX = isKraft ? contentLeft + layout.gutter / 2 : 0;
  /** Ночной город существует только в теме «ночное стекло». */
  const nightCity = theme.id === 'dark-glass' ? (backdropScene?.nightCity ?? null) : null;
  /** Три тональных слоя; их основания ставят среднюю массу около нижней трети. */
  const nightFar = nightCity ? buildSkyline(SKYLINE_FAR, width, height * 0.37) : [];
  const nightMid = nightCity ? buildSkyline(SKYLINE_MID, width, height * 0.35) : [];
  const nightNear = nightCity ? buildSkyline(SKYLINE_NEAR, width, height * 0.33) : [];
  const nightWindows = nightCity
    ? buildNightWindows(nightNear, width, height, contentLeft, contentRight)
    : [];
  /** Две концентрические дуги прижимаются к верхнему правому углу экрана; одна поднимается из нижнего левого. */
  const neonArcs = neon
    ? [
        { cx: width + 40, cy: -20, r: 220 },
        { cx: width + 40, cy: -20, r: 300 },
        { cx: -40, cy: height + 20, r: 240 },
      ]
    : [];
  const viewBox = `0 0 ${width} ${height}`;
  /**
   * Скопления искр верхнего левого и нижнего правого углов зеркалят друг
   * друга относительно колонки. На широких экранах они держат щедрое
   * обрамление; на телефонах уменьшаются вместе с экраном и прячутся во
   * внешние углы как тихие акценты.
   */
  const starScale = layout.isWide
    ? 1
    : Math.max(
        VESPER_STAR_MIN_SCALE,
        Math.min(VESPER_STAR_MAX_SCALE, width / VESPER_STAR_REFERENCE_WIDTH),
      );
  const upperCluster = layout.isWide
    ? { x: Math.max(120, contentLeft - 40), y: 220 }
    : { x: Math.max(44, width * 0.12), y: 150 };
  const lowerCluster = layout.isWide
    ? { x: Math.min(width - 120, contentRight + 40), y: height - 240 }
    : { x: width - Math.max(44, width * 0.12), y: height - 190 };
  const upperLargeSize = 380 * starScale;
  const upperSmallSize = 150 * starScale;
  const upperOffset = { x: 170 * starScale, y: 150 * starScale };
  const lowerLargeSize = 420 * starScale;
  const lowerSmallSize = 170 * starScale;
  const lowerOffset = { x: 180 * starScale, y: 160 * starScale };

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.root, { backgroundColor: base }]}
    >
      {backdropGradient ? (
        <LinearGradient
          colors={backdropGradient as unknown as [string, string, ...string[]]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0.85, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}

      {/* Крафтовый блокнот (light-minimal): точечная сетка на весь экран
          мягкими чернилами плюс одна пунктирная терракотовая линия поля вдоль
          левого читающего жёлоба. Чистое рисование, прибитое к коробке экрана,
          никогда не в потоке вёрстки. */}
      {isKraft && hasViewport ? (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={StyleSheet.absoluteFill}
        >
          <Svg
            width="100%"
            height="100%"
            viewBox={viewBox}
            style={StyleSheet.absoluteFill}
          >
            <Defs>
              <Pattern
                id={`${uid}-kraft-dots`}
                x={0}
                y={0}
                width={KRAFT_DOT_STEP}
                height={KRAFT_DOT_STEP}
                patternUnits="userSpaceOnUse"
              >
                <Circle
                  cx={KRAFT_DOT_STEP / 2}
                  cy={KRAFT_DOT_STEP / 2}
                  r={KRAFT_DOT_RADIUS}
                  fill={colors.textPrimary}
                  opacity={KRAFT_DOT_OPACITY}
                />
              </Pattern>
            </Defs>
            <Rect
              x={0}
              y={0}
              width={width}
              height={height}
              fill={`url(#${uid}-kraft-dots)`}
            />
            <Line
              x1={kraftMarginX}
              y1={0}
              x2={kraftMarginX}
              y2={height}
              stroke={colors.danger}
              strokeWidth={KRAFT_MARGIN_STROKE_WIDTH}
              strokeDasharray={KRAFT_MARGIN_DASH}
              strokeOpacity={KRAFT_MARGIN_OPACITY}
            />
          </Svg>
        </View>
      ) : null}

      {/* Vesper: декоративные орбиты светятся. Каждая дуга рисуется трижды,
          а вся группа несёт CSS drop-shadow там, где браузер может его нарисовать,
          так что линии читаются как неон, а не как серые нити. viewBox размером
          с экран привязывает их к читающей колонке вместо обрезки фиксированного холста. */}
      {neon && hasViewport && neonArcs.length > 0 ? (
        <Svg
          width="100%"
          height="100%"
          viewBox={viewBox}
          style={StyleSheet.absoluteFill}
        >
          <Defs>
            {NEON_LAYERS.map((layer) => (
              <SvgLinearGradient
                key={`arc-${layer.key}`}
                id={`${uid}-arc-${layer.key}`}
                x1="0%"
                y1="0%"
                x2="100%"
                y2="100%"
              >
                {neon[layer.key].map((color, index) => (
                  <Stop
                    key={`${layer.key}-${index}`}
                    offset={NEON_OFFSETS[index]}
                    stopColor={color}
                  />
                ))}
              </SvgLinearGradient>
            ))}
          </Defs>

          {/* Тень — CSS-функция только для веба; три штриха сами по себе
              несут свечение на нативе. */}
          <G filter={Platform.OS === 'web' ? neon.shadow : undefined}>
            {neonArcs.map((arc, index) => (
              <G key={`arc-${index}`}>
                {NEON_LAYERS.map((layer) => (
                  <Circle
                    key={layer.key}
                    cx={arc.cx}
                    cy={arc.cy}
                    r={arc.r}
                    fill="none"
                    stroke={`url(#${uid}-arc-${layer.key})`}
                    strokeWidth={layer.width}
                    strokeOpacity={layer.opacity}
                  />
                ))}
              </G>
            ))}
          </G>
        </Svg>
      ) : null}

      {/* Орбы держат классический квадрат 0…100: это мягкий свет, так что
          растягиваться по экрану — ровно то, что задумано. Бледные волосяные
          окружности выживают только на темах без неонового рецепта — vesper рисует свои дуги. */}
      {backdropScene ? (
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          style={StyleSheet.absoluteFill}
        >
          <Defs>
            {backdropScene.orbs.map((orb, index) => (
              <RadialGradient key={`orb-${index}`} id={`${uid}-orb-${index}`} cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor={orb.color} stopOpacity={orb.opacity} />
                <Stop
                  offset="0.55"
                  stopColor={orb.glow}
                  stopOpacity={orb.opacity * 0.6}
                />
                <Stop offset="1" stopColor={orb.glow} stopOpacity={0} />
              </RadialGradient>
            ))}
          </Defs>

          {backdropScene.orbs.map((orb, index) => (
            <Ellipse
              key={`ellipse-${index}`}
              cx={orb.cx * 100}
              cy={orb.cy * 100}
              rx={orb.rx * 100}
              ry={orb.ry * 100}
              fill={`url(#${uid}-orb-${index})`}
            />
          ))}

          {/* Концентрические орбитальные дуги: едва видимая структура, без шума.
              Фирменная сцена меняет эти нити на свои неоновые орбиты, а ночной город
              оставляет открытое небо для звёзд. */}
          {neon || nightCity ? null : (
            <>
              <Circle
                cx={84}
                cy={10}
                r={58}
                fill="none"
                stroke={backdropScene.arc}
                strokeOpacity={0.08}
                strokeWidth={0.25}
              />
              <Circle
                cx={84}
                cy={10}
                r={74}
                fill="none"
                stroke={backdropScene.arc}
                strokeOpacity={0.08}
                strokeWidth={0.25}
              />
              <Circle
                cx={12}
                cy={92}
                r={52}
                fill="none"
                stroke={backdropScene.arc}
                strokeOpacity={0.08}
                strokeWidth={0.25}
              />
            </>
          )}
        </Svg>
      ) : null}

      {/* Веленевая (#67): прозрачные акварельные PNG-листья, прибитые вплотную к
          четырём внешним углам как тихие акценты-водяные знаки. Держат один
          стабильный щедрый размер на всех экранах и могут прятаться за непрозрачными карточками. */}
      {vellumLeaves.length > 0 ? (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={StyleSheet.absoluteFill}
        >
          {vellumLeaves.map((leaf) => (
            <Image
              key={leaf.corner}
              source={leaf.source}
              resizeMode="contain"
              accessible={false}
              fadeDuration={0}
              style={[styles.vellumLeaf, leaf.style]}
            />
          ))}
        </View>
      ) : null}

      {/* Угловые акценты Vesper: зеркальные скопления искр и точечной матрицы в
          верхнем левом и нижнем правом углах уравновешивают широкие и телефонные углы. */}
      {neon && hasViewport ? (
        <Svg
          width="100%"
          height="100%"
          viewBox={viewBox}
          style={StyleSheet.absoluteFill}
        >
          <G>
            <DotMatrix
              cx={upperCluster.x}
              cy={upperCluster.y}
              color="#F3F1ED"
              peakOpacity={0.18}
              scale={starScale}
            />
            <StarGlyph
              cx={upperCluster.x}
              cy={upperCluster.y}
              size={upperLargeSize}
              stroke="#FBBF24"
              strokeOpacity={0.20}
              strokeWidth={1.6}
              fill="rgba(229, 169, 92, 0.035)"
            />
            <StarGlyph
              cx={upperCluster.x + upperOffset.x}
              cy={upperCluster.y + upperOffset.y}
              size={upperSmallSize}
              stroke="#8B98D8"
              strokeOpacity={0.22}
              strokeWidth={1.4}
              fill="rgba(139, 152, 216, 0.035)"
            />
          </G>

          <G>
            <DotMatrix
              cx={lowerCluster.x}
              cy={lowerCluster.y}
              color="#8B98D8"
              peakOpacity={0.18}
              scale={starScale}
            />
            <StarGlyph
              cx={lowerCluster.x}
              cy={lowerCluster.y}
              size={lowerLargeSize}
              stroke="#8B98D8"
              strokeOpacity={0.20}
              strokeWidth={1.6}
              fill="rgba(139, 152, 216, 0.035)"
            />
            <StarGlyph
              cx={lowerCluster.x - lowerOffset.x}
              cy={lowerCluster.y - lowerOffset.y}
              size={lowerSmallSize}
              stroke="#FBBF24"
              strokeOpacity={0.22}
              strokeWidth={1.4}
              fill="rgba(229, 169, 92, 0.035)"
            />
          </G>
        </Svg>
      ) : null}

      {/* Дополнительный акцентный мазок морозных тем; фирменная сцена уже полная. */}
      {backdropGradient && theme.variant === 'glass' ? (
        <LinearGradient
          colors={['transparent', withAlpha(colors.accent, 0.12), 'transparent']}
          start={{ x: 0, y: 1 }}
          end={{ x: 1, y: 0.15 }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}

      {/* Ночное стекло (#64): тихое окно в ночной город — редкие звёзды высоко в
          небе, три тональных слоя плотных жилых блоков с плоскими крышами,
          надстройками, парапетами и мачтами, заполняющие нижнюю треть, мягкая
          дымка у горизонта между ними и тёплые светящиеся окна на сетке этажей
          каждого фасада. Одна раскладка на любую ширину: стёкла снаружи
          центрированной контентной колонки светятся полной спокойной яркостью,
          а стёкла за стеклянными карточками приглушаются, чтобы текст и суммы
          оставались читаемыми. */}
      {nightCity && hasViewport ? (
        <Svg
          width="100%"
          height="100%"
          viewBox={viewBox}
          style={StyleSheet.absoluteFill}
        >
          <Defs>
            <SvgLinearGradient id={`${uid}-night-haze`} x1="0" y1="1" x2="0" y2="0">
              <Stop offset="0" stopColor={nightCity.horizonGlow} stopOpacity={0.32} />
              <Stop offset="0.45" stopColor={nightCity.horizonGlow} stopOpacity={0.14} />
              <Stop offset="1" stopColor={nightCity.horizonGlow} stopOpacity={0} />
            </SvgLinearGradient>
            <RadialGradient id={`${uid}-night-window-glow`} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={nightCity.window} stopOpacity={0.5} />
              <Stop offset="1" stopColor={nightCity.window} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <G>
            {NIGHT_STARS.map((star, index) => (
              <Circle
                key={`night-star-${index}`}
                cx={star.x * width}
                cy={star.y * height}
                r={star.r}
                fill={nightCity.star}
                opacity={star.opacity}
              />
            ))}
          </G>
          {/* Дымка, поднимающаяся от горизонта, отделяет силуэты от неба
              и один тональный слой от следующего. */}
          <Rect
            x={0}
            y={height * 0.28}
            width={width}
            height={height * 0.72}
            fill={`url(#${uid}-night-haze)`}
          />
          <Path d={skylinePath(nightFar, width, height)} fill={nightCity.skylineFar} />
          <SkylineRooftops
            segments={nightFar}
            height={height}
            fill={nightCity.skylineFar}
            beaconColor={nightCity.windowSoft}
          />
          <Rect
            x={0}
            y={height * 0.28}
            width={width}
            height={height * 0.72}
            fill={`url(#${uid}-night-haze)`}
            opacity={0.5}
          />
          <Path d={skylinePath(nightMid, width, height)} fill={nightCity.skylineMid} />
          <SkylineRooftops
            segments={nightMid}
            height={height}
            fill={nightCity.skylineMid}
            beaconColor={nightCity.windowSoft}
          />
          <Path d={skylinePath(nightNear, width, height)} fill={nightCity.skylineNear} />
          <SkylineRooftops
            segments={nightNear}
            height={height}
            fill={nightCity.skylineNear}
            beaconColor={nightCity.windowSoft}
          />
          <G>
            {nightWindows.map((pane, index) => (
              <Circle
                key={`night-window-glow-${index}`}
                cx={pane.x + NIGHT_WINDOW_SIZE.width / 2}
                cy={pane.y + NIGHT_WINDOW_SIZE.height / 2}
                r={NIGHT_WINDOW_SIZE.width * 2.4}
                fill={`url(#${uid}-night-window-glow)`}
                opacity={pane.glow}
              />
            ))}
          </G>
          <G>
            {nightWindows.map((pane, index) => (
              <Rect
                key={`night-window-${index}`}
                x={pane.x}
                y={pane.y}
                width={NIGHT_WINDOW_SIZE.width}
                height={NIGHT_WINDOW_SIZE.height}
                rx={NIGHT_WINDOW_RADIUS}
                fill={pane.soft ? nightCity.windowSoft : nightCity.window}
                opacity={pane.opacity}
              />
            ))}
          </G>
        </Svg>
      ) : null}
    </View>
  );
}

/**
 * Строго фоновый слой: прибит ко всем четырём краям экрана без собственного
 * размера, так что рисуется позади контента и никогда не занимает место в потоке.
 */
const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  vellumLeaf: {
    position: 'absolute',
  },
});
