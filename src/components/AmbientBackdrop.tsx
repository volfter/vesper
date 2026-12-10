import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  RadialGradient,
  Stop,
} from 'react-native-svg';

import { withAlpha } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Screen backdrop (#36, #44). Paint only: the layer is pinned to the screen box
 * and stays out of the layout flow, so it never adds height to the scrolling
 * content above it. Matte themes are one solid plate; the glass themes paint a
 * scene of three large light orbs with thin orbital arcs underneath, so the
 * translucent cards and frosted sheets above really show the colour through.
 */
export function AmbientBackdrop() {
  const theme = useTheme();
  const { colors, backdropGradient, backdropScene } = theme;

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.root, { backgroundColor: colors.background }]}
    >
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
