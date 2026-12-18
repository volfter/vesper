import { LinearGradient } from 'expo-linear-gradient';
import { useId } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient as SvgLinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

import { CONTENT_MAX_WIDE } from '@/theme';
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

/** 9 × 7 micro-dot grid: 56px steps fading radially from the centre. */
const DOT_GRID = { cols: 9, rows: 7, step: 56, radius: 2.2 } as const;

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
}

function DotMatrix({ cx, cy, color, peakOpacity }: DotMatrixProps) {
  return (
    <>
      {MICRO_DOTS.map((dot, index) => (
        <Circle
          key={index}
          cx={cx + dot.dx}
          cy={cy + dot.dy}
          r={DOT_GRID.radius}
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

/** Normalized widths and heights of the far and near skyline layers (each sums to 1). */
const SKYLINE_FAR = [
  { w: 0.14, h: 0.72 },
  { w: 0.08, h: 0.94 },
  { w: 0.11, h: 0.54 },
  { w: 0.16, h: 0.82 },
  { w: 0.07, h: 0.62 },
  { w: 0.13, h: 0.88 },
  { w: 0.09, h: 0.58 },
  { w: 0.15, h: 0.78 },
  { w: 0.07, h: 0.92 },
] as const;

const SKYLINE_NEAR = [
  { w: 0.12, h: 0.48 },
  { w: 0.09, h: 0.68 },
  { w: 0.15, h: 0.36 },
  { w: 0.07, h: 0.58 },
  { w: 0.13, h: 0.44 },
  { w: 0.1, h: 0.74 },
  { w: 0.14, h: 0.4 },
  { w: 0.08, h: 0.62 },
  { w: 0.12, h: 0.46 },
] as const;

/** Lit-window slots inside a near building; only a few panes wake up. */
const NIGHT_WINDOW_SLOTS = [
  { fx: 0.18, fy: 0.22, opacity: 0.5 },
  { fx: 0.62, fy: 0.4, opacity: 0.32 },
  { fx: 0.36, fy: 0.66, opacity: 0.42 },
  { fx: 0.8, fy: 0.8, opacity: 0.24 },
] as const;

/** Window box (px) and quiet margins that keep the reading column clear. */
const NIGHT_WINDOW_SIZE = { width: 2.8, height: 4 } as const;
const NIGHT_EDGE_PAD = 10;
const NIGHT_COLUMN_PAD = 14;
const NIGHT_WINDOWS_PER_SIDE = 4;

type SkylineProfile = readonly { readonly w: number; readonly h: number }[];

interface SkylineSegment {
  x: number;
  width: number;
  height: number;
}

interface NightWindow {
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
}

const roundPx = (value: number) => Math.round(value * 100) / 100;

function buildSkyline(
  profile: SkylineProfile,
  width: number,
  baseHeight: number,
): SkylineSegment[] {
  let x = 0;
  return profile.map((block) => {
    const segment = { x, width: block.w * width, height: block.h * baseHeight };
    x += segment.width;
    return segment;
  });
}

/** One stepped silhouette path anchored to the bottom edge of the screen. */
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
    d += `V${roundPx(height - segment.height)}H${roundPx(segment.x + segment.width)}`;
  }
  return `${d}V${roundPx(height)}Z`;
}

/**
 * Warm lit windows of the night city. Only panes that fall completely inside
 * the outer side margins survive, so the centre behind the cards stays calm on
 * phones with no real margins and on wide desktops alike.
 */
function buildNightWindows(
  segments: readonly SkylineSegment[],
  width: number,
  height: number,
  contentLeft: number,
  contentRight: number,
): NightWindow[] {
  const leftLimit = contentLeft - NIGHT_COLUMN_PAD;
  const rightStart = contentRight + NIGHT_COLUMN_PAD;
  /** Narrow screens have no real side margins: keep the centre fully calm. */
  if (leftLimit - NIGHT_EDGE_PAD < NIGHT_WINDOW_SIZE.width) {
    return [];
  }
  const left: NightWindow[] = [];
  const right: NightWindow[] = [];
  segments.forEach((segment, segmentIndex) => {
    const top = height - segment.height;
    NIGHT_WINDOW_SLOTS.forEach((slot, slotIndex) => {
      /** Deterministic sparse mask: only a couple of panes wake per block. */
      if ((segmentIndex * 5 + slotIndex * 3) % 4 === 0) {
        return;
      }
      const x = segment.x + segment.width * slot.fx - NIGHT_WINDOW_SIZE.width / 2;
      const y = top + segment.height * slot.fy;
      const pane: NightWindow = {
        x,
        y,
        width: NIGHT_WINDOW_SIZE.width,
        height: NIGHT_WINDOW_SIZE.height,
        opacity: slot.opacity,
      };
      if (
        left.length < NIGHT_WINDOWS_PER_SIDE &&
        x >= NIGHT_EDGE_PAD &&
        x + NIGHT_WINDOW_SIZE.width <= leftLimit
      ) {
        left.push(pane);
      } else if (
        right.length < NIGHT_WINDOWS_PER_SIDE &&
        x >= rightStart &&
        x + NIGHT_WINDOW_SIZE.width <= width - NIGHT_EDGE_PAD
      ) {
        right.push(pane);
      }
    });
  });
  return [...left, ...right];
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
  const columnWidth = Math.min(width, CONTENT_MAX_WIDE);
  const contentLeft = (width - columnWidth) / 2;
  const contentRight = contentLeft + columnWidth;
  /** Night city exists only on the nocturnal glass theme. */
  const nightCity = theme.id === 'dark-glass' ? (backdropScene?.nightCity ?? null) : null;
  const skylineBase = Math.min(Math.max(height * 0.16, 84), 176);
  const nightFar = nightCity ? buildSkyline(SKYLINE_FAR, width, skylineBase) : [];
  const nightNear = nightCity ? buildSkyline(SKYLINE_NEAR, width, skylineBase * 0.72) : [];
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
  /** Upper-left and lower-right sparkle clusters mirror each other across the column. */
  const upperCluster = { x: Math.max(120, contentLeft - 40), y: 220 };
  const lowerCluster = {
    x: Math.min(width - 120, contentRight + 40),
    y: height - 240,
  };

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
            />
            <StarGlyph
              cx={upperCluster.x}
              cy={upperCluster.y}
              size={380}
              stroke="#FBBF24"
              strokeOpacity={0.20}
              strokeWidth={1.6}
              fill="rgba(229, 169, 92, 0.035)"
            />
            <StarGlyph
              cx={upperCluster.x + 170}
              cy={upperCluster.y + 150}
              size={150}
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
            />
            <StarGlyph
              cx={lowerCluster.x}
              cy={lowerCluster.y}
              size={420}
              stroke="#8B98D8"
              strokeOpacity={0.20}
              strokeWidth={1.6}
              fill="rgba(139, 152, 216, 0.035)"
            />
            <StarGlyph
              cx={lowerCluster.x - 180}
              cy={lowerCluster.y - 160}
              size={170}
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
          high in the sky, two dark skyline layers on the bottom edge and only
          a few warm lit windows in the outer side margins, so the reading
          column stays calm on phones and wide screens alike. */}
      {nightCity && hasViewport ? (
        <Svg
          width="100%"
          height="100%"
          viewBox={viewBox}
          style={StyleSheet.absoluteFill}
        >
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
          <Path d={skylinePath(nightFar, width, height)} fill={nightCity.skylineFar} />
          <Path d={skylinePath(nightNear, width, height)} fill={nightCity.skylineNear} />
          <G>
            {nightWindows.map((pane, index) => (
              <Rect
                key={`night-window-${index}`}
                x={pane.x}
                y={pane.y}
                width={pane.width}
                height={pane.height}
                fill={nightCity.window}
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
});
