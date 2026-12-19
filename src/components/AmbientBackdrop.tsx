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
 * Every decorative arc is painted three times: a wide bloom, a mid glow and one
 * thin core. The layers stay dim on purpose: the orbits are a distant afterglow
 * behind the interface, not a neon sign competing with it.
 */
const NEON_LAYERS = [
  { key: 'halo', width: 14, opacity: 0.08 },
  { key: 'glow', width: 5, opacity: 0.18 },
  { key: 'core', width: 1.6, opacity: 0.58 },
] as const;

/** Ramp stops of a neon layer, spread evenly over the arc box. */
const NEON_OFFSETS = ['0%', '50%', '100%'] as const;

/** Concave four-point Vesper star glyph (24 × 24 artwork box). */
const SPARKLE_PATH =
  'M12 2c.5 5 4.5 9 9.5 9.5-5 .5-9 4.5-9.5 9.5-.5-5-4.5-9-9.5-9.5C7.5 11 11.5 7 12 2Z';

/**
 * Reference width the desktop corner stars were drawn for. Narrow screens
 * scale the artwork down proportionally so it stays a delicate edge accent.
 */
const VESPER_STAR_REFERENCE_WIDTH = 900;
const VESPER_STAR_MIN_SCALE = 0.34;
const VESPER_STAR_MAX_SCALE = 0.46;

/** One corner leaf PNG of the vellum backdrop with its natural proportions. */
interface VellumLeafAsset {
  corner: VellumLeafCorner;
  source: ImageSourcePropType;
  /** Natural width / height of the artwork, so `contain` never stretches. */
  aspect: number;
  /** Visual-mass multiplier balancing narrow and wide sprigs. */
  scale: number;
}

interface VellumLeafPlacement {
  corner: VellumLeafCorner;
  source: ImageSourcePropType;
  style: ImageStyle;
}

type VellumLeafCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

const VELLUM_LEAF_MAX_SIDE = 220;
/** Tiny phones trim the sprigs very gently instead of hiding them. */
const VELLUM_LEAF_TINY_WIDTH = 360;
const VELLUM_LEAF_TINY_SCALE = 0.88;
const VELLUM_LEAF_OPACITY = 0.55;

/** Four transparent watercolor leaves mapped to the vellum backdrop corners. */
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
    /** Tall, narrow sprig: boost so it matches the wider top corners. */
    scale: 1.22,
  },
  {
    corner: 'bottom-right',
    source: require('../../assets/vellum-leaf-br.png'),
    aspect: 346 / 465,
    /** Slight lift to sit visually level with the top corners. */
    scale: 1.08,
  },
];

/**
 * Positions the four vellum leaf PNGs flush in their outer corners at a stable
 * generous size across phones, tablets and desktop. Only the tiniest phones
 * trim them gently; leaves may sit behind opaque cards without affecting layout.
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

/** 9 × 7 micro-dot grid: 56px steps fading radially from the centre. */
const DOT_GRID = { cols: 9, rows: 7, step: 56, radius: 2.2 } as const;

/**
 * Kraft notebook (light-minimal): a quiet 20 px dot-grid texture over the kraft
 * page and one dashed margin rule centred in the content column's left gutter.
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
  /** Shrinks the grid pitch and dot radius together on narrow screens. */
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

/** Sparse upper-sky stars of the nocturnal glass: viewport fractions and dim sizes. */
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

/** Small penthouse or mechanical box on the roof (fractions of the roof). */
interface RooftopBoxSpec {
  readonly fx: number;
  readonly w: number;
  readonly h: number;
}

/** Thin mast or spire rising from the roof; `beacon` adds a dim warning dot. */
interface RooftopMastSpec {
  readonly fx: number;
  readonly h: number;
  readonly beacon?: boolean;
}

/** One flat-topped or stepped rectangular building block of a skyline layer. */
interface SkylineBlock {
  readonly w: number;
  readonly h: number;
  /** Narrower top tier (setback) that turns a plain block into a stepped one. */
  readonly tier?: { readonly inset: number; readonly rise: number };
  /** Penthouses, mechanical boxes and parapet ledges scattered along the roof. */
  readonly boxes?: readonly RooftopBoxSpec[];
  /** Thin antennas, masts and an occasional slender spire. */
  readonly masts?: readonly RooftopMastSpec[];
}

/**
 * Normalized widths and heights of the three silhouette layers (each sums to
 * 1): bold mid-rise apartment blocks and wider low buildings, never dense
 * towers. Layer bases sit at 37 / 35 / 33 % of the viewport, so the average
 * building mass fills roughly the bottom third on phones and desktop alike.
 * Rooftop boxes, parapet offsets and masts break the roofline into an
 * asymmetric, lived-in city skyline.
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
    /** The tallest distant tower carries the slender spire and its warning dot. */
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
 * Shared window geometry and finish (px): all panes keep the same crisp box,
 * subtle corner radius and floor/column grid pitch, while warmth and opacity
 * vary across three calm levels drawn from the warm scene tokens. The same
 * levels are scaled down behind the content column on narrow screens.
 */
const NIGHT_WINDOW_SIZE = { width: 8, height: 12 } as const;
const NIGHT_WINDOW_RADIUS = 2.2;
const NIGHT_WINDOW_COL_PITCH = 21;
const NIGHT_WINDOW_FLOOR_PITCH = 28;
const NIGHT_WINDOW_FACADE_PAD = 8;
const NIGHT_WINDOW_TOP_PAD = 10;
const NIGHT_WINDOW_BOTTOM_PAD = 10;
/** Chance that a lit group starts at a grid column; short strips are rare. */
const NIGHT_WINDOW_START_CHANCE = 0.14;
const NIGHT_WINDOW_STRIP_SHARE = 0.12;
const NIGHT_WINDOW_PAIR_SHARE = 0.38;
/** Three calm levels: soft dim gold, warm amber, a little brighter amber. */
const NIGHT_WINDOW_LEVELS = [
  { soft: true, opacity: 0.44, glow: 0.28 },
  { soft: false, opacity: 0.56, glow: 0.38 },
  { soft: false, opacity: 0.7, glow: 0.5 },
] as const;
/** Behind translucent cards the warmth is dimmed so text contrast stays calm. */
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
  /** Height of the body below the top tier; equals `height` for plain blocks. */
  bodyHeight: number;
  /** Width of the top tier; equals `width` for plain blocks. */
  tierWidth: number;
  tiered: boolean;
  /** Roof boxes and masts resolved to pixel coordinates on the top roof. */
  boxes: RooftopBox[];
  masts: RooftopMast[];
}

interface NightWindow {
  x: number;
  y: number;
  /** Uses the softer gold token instead of the warm amber one. */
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

/** One flat-topped or stepped silhouette path anchored to the bottom edge. */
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

/** Deterministic pseudo-random value in [0, 1): stable per building, row, col. */
function nightHash(seed: number, col: number, row: number): number {
  let h = Math.imul(seed + 1, 374761393);
  h = (h + Math.imul(col + 1, 668265263)) | 0;
  h = (h + Math.imul(row + 1, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Warm lit windows of the night city, snapped to each near building's floor
 * and column grid. Every floor mixes single panes, pairs and occasional short
 * strips of three, with calm gaps and per-building asymmetric hashing. The
 * layout is identical on every viewport: brightness alone follows the window's
 * horizontal position — full calm glow outside the centred content column and
 * dimmed opacity/glow where it sits behind the content so cards stay legible.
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
    /** Stay below the full-width body roof, even on stepped buildings. */
    const roofTop = height - segment.bodyHeight + NIGHT_WINDOW_TOP_PAD;
    const firstFloorY = height - NIGHT_WINDOW_BOTTOM_PAD - NIGHT_WINDOW_SIZE.height;
    const maxCols = Math.floor(
      (facadeRight - facadeLeft - NIGHT_WINDOW_SIZE.width) / NIGHT_WINDOW_COL_PITCH,
    );
    if (maxCols < 0 || firstFloorY < roofTop) {
      return;
    }
    /** Each building owns its own seed: left and right stay asymmetric. */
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
        /** Singles dominate; pairs follow, short strips of three are occasional. */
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
          /** Keep every pane clear of the screen edges on all viewports. */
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
          /** Outer side margins keep full calm brightness; the content column dims. */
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
        /** One dark column after every group keeps gaps natural, never touching. */
        col += length + 1;
      }
    }
  });
  /** Sparse warmth behind the content, hash-ranked so every building gets its share. */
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

/** Penthouses, parapet ledges, masts and the distant beacon on each layer. */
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
 * Screen backdrop (#36, #44, #64). Paint only: the layer is pinned to the
 * screen box and stays out of the layout flow, so it never adds height to the
 * scrolling content above it. Matte themes are one solid plate; the glass and
 * brand themes paint a scene of soft light orbs, anchored orbital arcs and,
 * for Vesper, subtle sparkle and dot-matrix accents in the opposite corners.
 * The nocturnal glass theme instead opens a quiet window onto a night city.
 */
export function AmbientBackdrop() {
  const uid = useId().replace(/:/g, '');
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const { colors, backdropGradient, backdropScene } = theme;
  /** The scene owns its own deepest plate; glass themes share it with the palette. */
  const base = backdropScene?.base ?? colors.background;
  /** Neon styling lives in the scene; without it the arcs stay hair-thin. */
  const neon = backdropScene?.neon ?? null;
  const hasViewport = width > 0 && height > 0;
  const layout = getResponsiveLayout(width);
  const columnWidth = Math.min(width, CONTENT_MAX_WIDE);
  const contentLeft = (width - columnWidth) / 2;
  const contentRight = contentLeft + columnWidth;
  /** Kraft paper paints a dot grid and margin rule; other themes keep none. */
  const isKraft = theme.id === 'light-minimal';
  /** Vellum only: four watermark-style leaf PNGs in the outer viewport corners. */
  const vellumLeaves = theme.id === 'vellum' ? buildVellumLeaves(width) : [];
  /** Dashed margin rule sits half a gutter inside the reading column edge. */
  const kraftMarginX = isKraft ? contentLeft + layout.gutter / 2 : 0;
  /** Night city exists only on the nocturnal glass theme. */
  const nightCity = theme.id === 'dark-glass' ? (backdropScene?.nightCity ?? null) : null;
  /** Three tonal layers; their bases put the average mass near the bottom third. */
  const nightFar = nightCity ? buildSkyline(SKYLINE_FAR, width, height * 0.37) : [];
  const nightMid = nightCity ? buildSkyline(SKYLINE_MID, width, height * 0.35) : [];
  const nightNear = nightCity ? buildSkyline(SKYLINE_NEAR, width, height * 0.33) : [];
  const nightWindows = nightCity
    ? buildNightWindows(nightNear, width, height, contentLeft, contentRight)
    : [];
  /** Two concentric arcs hug the viewport's top-right; one rises from its lower-left. */
  const neonArcs = neon
    ? [
        { cx: width + 40, cy: -20, r: 220 },
        { cx: width + 40, cy: -20, r: 300 },
        { cx: -40, cy: height + 20, r: 240 },
      ]
    : [];
  const viewBox = `0 0 ${width} ${height}`;
  /**
   * Upper-left and lower-right sparkle clusters mirror each other across the
   * column. On wide screens they keep their generous framing; on phones they
   * shrink with the viewport and tuck into the outer corners as quiet accents.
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

      {/* Kraft notebook (light-minimal): a full-viewport dot grid in soft ink
          plus one dashed terracotta margin rule down the left reading gutter.
          Pure paint pinned to the screen box, never in the layout flow. */}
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

      {/* Vesper: the decorative orbits glow. Each arc is drawn three times and
          the whole group carries a CSS drop-shadow where the browser can paint
          one, so the lines read as neon rather than as grey threads. The
          viewport-sized viewBox anchors them to the reading column instead of
          cropping a fixed canvas. */}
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

          {/* The shadow is a web-only CSS function; the three strokes alone
              carry the glow on native. */}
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

      {/* Orbs keep the classic 0…100 square: they are soft light, so stretching
          with the screen is exactly the intent. The faint hairline circles only
          survive on themes without a neon recipe — vesper draws its own arcs. */}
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

          {/* Concentric orbital arcs: barely visible structure, no noise. The
              brand scene swaps these threads for its own neon orbits, and the
              night city keeps an open sky for its stars. */}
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

      {/* Vellum (#67): transparent watercolor leaf PNGs anchored flush to the
          four outer corners as quiet watermark accents. They keep one stable
          generous size across viewports and may tuck behind opaque cards. */}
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

      {/* Vesper corner accents: mirrored sparkle + dot-matrix clusters in the
          upper-left and lower-right keep wide and phone corners balanced. */}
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

      {/* Extra accent sweep of the frosted themes; the brand scene is complete. */}
      {backdropGradient && theme.variant === 'glass' ? (
        <LinearGradient
          colors={['transparent', withAlpha(colors.accent, 0.12), 'transparent']}
          start={{ x: 0, y: 1 }}
          end={{ x: 1, y: 0.15 }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}

      {/* Nocturnal glass (#64): a quiet window onto a night city — sparse stars
          high in the sky, three tonal layers of bold flat-topped apartment
          blocks with penthouses, parapets and masts filling the bottom third,
          soft horizon mist between them and warm lit windows on each facade's
          floor grid. One layout spans every width: panes outside the centred
          content column glow at full calm brightness, while panes behind the
          glass cards dim down so text and amounts stay legible. */}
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
          {/* Mist rising from the horizon separates the silhouettes from the
              sky and each tonal layer from the next one. */}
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
 * Strictly a background layer: pinned to all four edges of the screen with no
 * intrinsic size, so it paints behind the content and never takes flow space.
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
