import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  LinearGradient as SvgLinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

import { withAlpha } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeProvider';

/** Diameter of the soft light bloom that replaces a hard sun or moon disc. */
const GLOW_SIZE = 220;

/**
 * Screen backdrop (#36, #44). Paint only: the layer is pinned to the screen box
 * and stays out of the layout flow, so it never adds height to the scrolling
 * content above it. Matte themes are one solid plate; the glass themes paint a
 * scene of three large light orbs with thin orbital arcs underneath, so the
 * translucent cards and frosted sheets above really show the colour through.
 * The two horizon themes swap the wash for a flat vector landscape: a layered
 * sky above, ridges and hills in the middle, and a dense navy base under the
 * feed.
 */
export function AmbientBackdrop() {
  const theme = useTheme();
  const { colors, backdropGradient, backdropScene } = theme;
  const isHorizon = theme.variant === 'horizon';

  return (
    <View
      pointerEvents="none"
      style={[styles.root, { backgroundColor: colors.background }]}
    >
      {isHorizon ? <HorizonScenery night={theme.id === 'horizon-night'} /> : null}

      {backdropGradient ? (
        <LinearGradient
          colors={backdropGradient as unknown as [string, string, ...string[]]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0.85, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}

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

          {/* Concentric orbital arcs: barely visible structure, no noise. */}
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
        </Svg>
      ) : null}

      {backdropGradient ? (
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
 * Scattered stars of the night sky. Every dot stays in the upper band, above
 * the ridge line, and stays dim so the period card keeps leading the screen.
 */
const NIGHT_STARS: readonly {
  left: `${number}%`;
  top: `${number}%`;
  size: number;
  opacity: number;
}[] = [
  { left: '8%', top: '5%', size: 2.5, opacity: 0.7 },
  { left: '17%', top: '11%', size: 2, opacity: 0.45 },
  { left: '26%', top: '6%', size: 3, opacity: 0.6 },
  { left: '35%', top: '14%', size: 2, opacity: 0.4 },
  { left: '43%', top: '8%', size: 2.5, opacity: 0.55 },
  { left: '52%', top: '17%', size: 2, opacity: 0.35 },
  { left: '60%', top: '10%', size: 2.5, opacity: 0.6 },
  { left: '14%', top: '20%', size: 2, opacity: 0.4 },
  { left: '31%', top: '23%', size: 2, opacity: 0.35 },
  { left: '47%', top: '22%', size: 2.5, opacity: 0.35 },
];

function HorizonScenery({ night }: { night: boolean }) {
  return night ? <HorizonNight /> : <HorizonDay />;
}

/** Night: indigo sky, a soft moon bloom, three ridges, one forest line and a navy base. */
function HorizonNight() {
  return (
    <>
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <SvgLinearGradient id="vesper-night-sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#091526" />
            <Stop offset="0.32" stopColor="#122C52" />
            <Stop offset="1" stopColor="#1D4273" />
          </SvgLinearGradient>
        </Defs>

        <Rect x={0} y={0} width={100} height={100} fill="url(#vesper-night-sky)" />

        {/* Three ridges: softest blue at the back, deepest navy in front. */}
        <Path
          d="M0 33 L9 27 L17 31 L26 23 L35 30 L44 25 L53 32 L62 26 L72 33 L81 27 L91 34 L100 28 L100 100 L0 100 Z"
          fill="#193A66"
        />
        <Path
          d="M0 38 L10 33 L19 37 L28 30 L38 36 L48 32 L59 38 L69 33 L80 39 L90 34 L100 37 L100 100 L0 100 Z"
          fill="#14305A"
        />
        <Path
          d="M0 43 L11 38 L21 42 L31 36 L42 42 L53 38 L64 43 L75 38 L86 43 L96 39 L100 40 L100 100 L0 100 Z"
          fill="#0F2544"
        />

        {/* Conifer line along the horizon. */}
        <Path
          d="M0 47 L2 43 L4 47 L6 44 L8 47 L10 41.5 L12 47 L14 43.5 L16 47 L18 44 L20 47 L22 41.5 L24 47 L26 43 L28 47 L30 44 L32 47 L34 41.5 L36 47 L38 43.5 L40 47 L42 44 L44 47 L46 41.5 L48 47 L50 43 L52 47 L54 44 L56 47 L58 41.5 L60 47 L62 43.5 L64 47 L66 44 L68 47 L70 41.5 L72 47 L74 43 L76 47 L78 44 L80 47 L82 41.5 L84 47 L86 43.5 L88 47 L90 44 L92 47 L94 41.5 L96 47 L98 43 L100 47 L100 100 L0 100 Z"
          fill="#0B1D36"
        />

        {/* Dense base under the feed: the payment rows rest on it. */}
        <Path
          d="M0 47 C 18 46, 34 48.5, 52 47 C 70 45.6, 86 48.4, 100 47 L100 100 L0 100 Z"
          fill="#0A1424"
        />
      </Svg>

      {NIGHT_STARS.map((star, index) => (
        <View
          key={`star-${index}`}
          style={[
            sceneryStyles.star,
            {
              left: star.left,
              top: star.top,
              width: star.size,
              height: star.size,
              opacity: star.opacity,
            },
          ]}
        />
      ))}

      {/* Soft silver bloom where the moon would rise: atmospheric light, not
          a flat white disc. */}
      <View style={sceneryStyles.moonGlow}>
        <Svg width={GLOW_SIZE} height={GLOW_SIZE} viewBox="0 0 200 200">
          <Defs>
            <RadialGradient id="vesper-night-moon" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#E2E8F0" stopOpacity={0.14} />
              <Stop offset="0.55" stopColor="#BFD3E8" stopOpacity={0.06} />
              <Stop offset="1" stopColor="#BFD3E8" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={100} cy={100} r={100} fill="url(#vesper-night-moon)" />
        </Svg>
      </View>
    </>
  );
}

/** Day: cool sky into warm gold, a low sun, terracotta hills and a river. */
function HorizonDay() {
  return (
    <>
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <SvgLinearGradient id="vesper-day-sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#CBE7EE" />
            <Stop offset="0.22" stopColor="#DFE9E2" />
            <Stop offset="0.46" stopColor="#FDE6CE" />
            <Stop offset="1" stopColor="#F6D7BE" />
          </SvgLinearGradient>
        </Defs>

        <Rect x={0} y={0} width={100} height={100} fill="url(#vesper-day-sky)" />

        {/* Warm ochre and terracotta hills, softest at the back. */}
        <Path
          d="M0 28 C 10 24, 20 23, 30 26 C 42 29.5, 52 24, 64 25.5 C 76 27, 86 23.5, 100 26 L100 100 L0 100 Z"
          fill="#E9987E"
        />
        <Path
          d="M0 33 C 12 29, 24 27, 36 30 C 48 33.5, 58 28.5, 70 30 C 82 31.5, 92 28.5, 100 29.5 L100 100 L0 100 Z"
          fill="#E07A5F"
        />
        <Path
          d="M0 37 C 14 34, 26 32, 40 35 C 52 37.5, 62 34, 76 35.5 C 88 37, 94 34.5, 100 35.5 L100 100 L0 100 Z"
          fill="#C85A48"
        />

        {/* Light river winding down from the horizon. */}
        <Path
          d="M45 27.5 C 51 31, 41 34, 47 37.5 C 53 41, 43 43, 49 46 L56 46 C 50 43, 60 41, 54 37.5 C 48 34, 58 31, 51 27.5 Z"
          fill="#FEF3E2"
          opacity={0.72}
        />

        {/* Dark firs of the foreground, cut by the base below. */}
        <Path
          d="M1 47 L5 39 L9 47 Z M12 47 L15.5 34 L19 47 Z M21 47 L24 41 L27 47 Z M30 47 L34 38 L38 47 Z M40 47 L43 42 L46 47 Z M66 47 L69.5 40 L73 47 Z M75 47 L78.5 43 L82 47 Z M86 47 L89.5 36 L93 47 Z"
          fill="#102038"
        />

        {/* Evening base under the feed: rows sit on this navy. */}
        <Path
          d="M0 46 C 20 44.5, 38 47, 58 45.5 C 78 44, 90 46.6, 100 45.2 L100 100 L0 100 Z"
          fill="#102038"
        />
      </Svg>

      {/* Soft warm bloom instead of a flat white disc: the sky carries the light. */}
      <View style={sceneryStyles.sun}>
        <Svg width={GLOW_SIZE} height={GLOW_SIZE} viewBox="0 0 200 200">
          <Defs>
            <RadialGradient id="vesper-day-sun" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#FFF7ED" stopOpacity={0.5} />
              <Stop offset="0.4" stopColor="#FDBA74" stopOpacity={0.28} />
              <Stop offset="1" stopColor="#FDBA74" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={100} cy={100} r={100} fill="url(#vesper-day-sun)" />
        </Svg>
      </View>

      {/* Five minimalist gulls over the sun. */}
      <View style={sceneryStyles.birds}>
        <Svg width={190} height={70} viewBox="0 0 190 70">
          <Path
            d="M10 36 Q17 27 24 36 Q31 27 38 36"
            fill="none"
            stroke="rgba(124, 74, 58, 0.5)"
            strokeWidth={1.8}
            strokeLinecap="round"
          />
          <Path
            d="M46 24 Q54 13 62 24 Q70 13 78 24"
            fill="none"
            stroke="rgba(124, 74, 58, 0.5)"
            strokeWidth={1.8}
            strokeLinecap="round"
          />
          <Path
            d="M96 40 Q102 33 108 40 Q114 33 120 40"
            fill="none"
            stroke="rgba(124, 74, 58, 0.45)"
            strokeWidth={1.6}
            strokeLinecap="round"
          />
          <Path
            d="M130 26 Q138 16 146 26 Q154 16 162 26"
            fill="none"
            stroke="rgba(124, 74, 58, 0.5)"
            strokeWidth={1.8}
            strokeLinecap="round"
          />
          <Path
            d="M158 48 Q163 42 168 48 Q173 42 178 48"
            fill="none"
            stroke="rgba(124, 74, 58, 0.4)"
            strokeWidth={1.5}
            strokeLinecap="round"
          />
        </Svg>
      </View>
    </>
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

const sceneryStyles = StyleSheet.create({
  star: {
    position: 'absolute',
    borderRadius: 999,
    backgroundColor: '#E2E8F0',
  },
  moonGlow: {
    position: 'absolute',
    top: '2%',
    right: '2%',
    width: GLOW_SIZE,
    height: GLOW_SIZE,
  },
  sun: {
    position: 'absolute',
    top: '30%',
    left: '50%',
    width: GLOW_SIZE,
    height: GLOW_SIZE,
    marginLeft: -GLOW_SIZE / 2,
    marginTop: -GLOW_SIZE / 2,
  },
  birds: {
    position: 'absolute',
    top: '21%',
    left: '50%',
    width: 190,
    height: 70,
    marginLeft: -95,
    marginTop: -35,
  },
});
