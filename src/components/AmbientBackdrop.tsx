import { LinearGradient } from 'expo-linear-gradient';
import { Platform, StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient as SvgLinearGradient,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';

import { withAlpha } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * `react-native-svg` has no Gaussian filter, so every ribbon is painted as a
 * stack of vertically shifted taps — a cheap five-tap blur that feathers both
 * hems into the night. Weights sum to `1`, and each tap's alpha is derived as
 * `1 - (1 - opacity) ^ weight`: the overlapped core then reproduces exactly
 * the band's own opacity while the edges step down to nothing.
 */
const RIBBON_TAPS = [
  { dy: -24, weight: 0.1 },
  { dy: -12, weight: 0.2 },
  { dy: 0, weight: 0.4 },
  { dy: 12, weight: 0.2 },
  { dy: 24, weight: 0.1 },
] as const;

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

/**
 * Screen backdrop (#36, #44). Paint only: the layer is pinned to the screen box
 * and stays out of the layout flow, so it never adds height to the scrolling
 * content above it. Matte themes are one solid plate; the glass and brand
 * themes paint a scene of soft light orbs, a broad vector ribbon behind the
 * hero block and thin orbital arcs underneath, so the translucent cards and
 * frosted sheets above really show the colour through.
 */
export function AmbientBackdrop() {
  const theme = useTheme();
  const { colors, backdropGradient, backdropScene } = theme;
  /** The scene owns its own deepest plate; glass themes share it with the palette. */
  const base = backdropScene?.base ?? colors.background;
  /** Neon styling lives in the scene; without it the arcs stay hair-thin. */
  const neon = backdropScene?.neon ?? null;
  const neonArcs = neon ? backdropScene?.arcs ?? [] : [];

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

      {/* Ribbons keep their own 390 × 844 canvas and cover it, so the S-band
          holds its shape instead of stretching with the screen. */}
      {backdropScene?.ribbons?.length ? (
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 390 844"
          preserveAspectRatio="xMidYMin slice"
          style={StyleSheet.absoluteFill}
        >
          <Defs>
            {backdropScene.ribbons.map((ribbon, index) => (
              <SvgLinearGradient
                key={`ribbon-${index}`}
                id={`ribbon-${index}`}
                x1="0%"
                y1="0%"
                x2="100%"
                y2="70%"
              >
                {ribbon.stops.map((stop) => (
                  <Stop
                    key={`${stop.offset}`}
                    offset={`${stop.offset * 100}%`}
                    stopColor={stop.color}
                    stopOpacity={stop.opacity}
                  />
                ))}
              </SvgLinearGradient>
            ))}
            {/* Contour ramps: the hairlines fade in and out along the band, so
                no stroke ever ends on a visible cut. */}
            {backdropScene.ribbons.map((ribbon, index) =>
              (ribbon.contours ?? []).map((contour, contourIndex) => (
                <SvgLinearGradient
                  key={`contour-${index}-${contourIndex}`}
                  id={`contour-${index}-${contourIndex}`}
                  x1="0%"
                  y1="0%"
                  x2="100%"
                  y2="0%"
                >
                  <Stop offset="0%" stopColor={contour.color} stopOpacity={0} />
                  <Stop offset="20%" stopColor={contour.color} stopOpacity={contour.opacity} />
                  <Stop offset="80%" stopColor={contour.color} stopOpacity={contour.opacity} />
                  <Stop offset="100%" stopColor={contour.color} stopOpacity={0} />
                </SvgLinearGradient>
              )),
            )}
          </Defs>

          {backdropScene.ribbons.map((ribbon, index) => (
            <G key={`band-${index}`}>
              {RIBBON_TAPS.map((tap) => (
                <Path
                  key={`tap-${tap.dy}`}
                  d={ribbon.d}
                  fill={`url(#ribbon-${index})`}
                  opacity={1 - Math.pow(1 - ribbon.opacity, tap.weight)}
                  transform={tap.dy === 0 ? undefined : `translate(0 ${tap.dy})`}
                />
              ))}
              {/* Light hairlines over the edges: they sit above the fill
                  opacity, so the crest still glints on the dark plate. */}
              {ribbon.contours?.map((contour, contourIndex) => (
                <Path
                  key={`contour-${contourIndex}`}
                  d={contour.d}
                  fill="none"
                  stroke={`url(#contour-${index}-${contourIndex})`}
                  strokeWidth={contour.width}
                  strokeLinecap="round"
                />
              ))}
            </G>
          ))}
        </Svg>
      ) : null}

      {/* Vesper: the decorative orbits glow. Each arc is drawn three times and
          the whole group carries a CSS drop-shadow where the browser can paint
          one, so the lines read as neon rather than as grey threads. */}
      {neon && neonArcs.length > 0 ? (
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 390 844"
          preserveAspectRatio="xMidYMin slice"
          style={StyleSheet.absoluteFill}
        >
          <Defs>
            {NEON_LAYERS.map((layer) => (
              <SvgLinearGradient
                key={`arc-${layer.key}`}
                id={`arc-${layer.key}`}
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
                    stroke={`url(#arc-${layer.key})`}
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
              <RadialGradient key={`orb-${index}`} id={`orb-${index}`} cx="50%" cy="50%" r="50%">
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
              fill={`url(#orb-${index})`}
            />
          ))}

          {/* Concentric orbital arcs: barely visible structure, no noise. The
              brand scene swaps these threads for its own neon orbits. */}
          {neon ? null : (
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

      {/* Extra accent sweep of the frosted themes; the brand scene is complete. */}
      {backdropGradient && theme.variant === 'glass' ? (
        <LinearGradient
          colors={['transparent', withAlpha(colors.accent, 0.12), 'transparent']}
          start={{ x: 0, y: 1 }}
          end={{ x: 1, y: 0.15 }}
          style={StyleSheet.absoluteFill}
        />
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
