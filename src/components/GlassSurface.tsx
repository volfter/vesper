import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Platform, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';

interface GlassBackdropProps {
  /** Sheets blur harder than the cards floating on the feed. */
  tone?: 'sheet' | 'card';
  /** Corner radius of the pane, so blur and sheen stay inside the frame. */
  radius?: number;
  /** Bottom sheets round only their top edge; floating cards round all four. */
  corners?: 'top' | 'all';
}

/**
 * Real glass optics for the two glass themes (#44): a blurred copy of the
 * colourful backdrop, the translucent tint plate, the light sheen along the
 * top edge and the glowing hairline. On web the blur comes from the CSS
 * `backdrop-filter` of the host style; on native this renders `BlurView`.
 * The brand palette keeps its own two-layer sheet pane further below.
 */
/**
 * Sunset wash of the brand sheets: amber, coral, indigo, then clear. The stops
 * are spaced so the last hue has a long way to dissolve instead of ending on a
 * visible edge.
 */
const VESPER_WASH = [
  'rgba(245, 158, 11, 0.14)',
  'rgba(244, 63, 94, 0.10)',
  'rgba(99, 102, 241, 0.12)',
  'transparent',
] as const;

/** Positions of `VESPER_WASH`: the tail fades over the last 38 % of the band. */
const VESPER_WASH_STOPS = [0, 0.34, 0.62, 1] as const;

/** Neon hairline of the brand sheets: the same ramp as the arcs. */
const VESPER_EDGE = ['#F59E0B', '#F43F5E', '#818CF8'] as const;

export function GlassBackdrop({ tone = 'card', radius = 0, corners = 'top' }: GlassBackdropProps) {
  const theme = useTheme();
  const clip =
    corners === 'all'
      ? { borderRadius: radius }
      : { borderTopLeftRadius: radius, borderTopRightRadius: radius };

  /**
   * Brand palette: its sheets are dusk glass, so they borrow the sunset ramp
   * of the ribbons behind the hero block — a soft wash falling from the top
   * edge plus one neon hairline. The ramp runs top to bottom and ends in clear
   * colour, so the pane never shows a hard seam where the band stops. Vesper
   * rides the `minimal` variant, so it never reaches the frosted flow below and
   * receives only these two layers; the eight other themes keep their exact
   * optics.
   */
  if (theme.id === 'vesper') {
    if (tone !== 'sheet') {
      return null;
    }
    return (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, clip, styles.clip]}>
        <LinearGradient
          colors={VESPER_WASH as unknown as [string, string, string, string]}
          locations={VESPER_WASH_STOPS as unknown as [number, number, number, number]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.wash}
        />
        <LinearGradient
          colors={VESPER_EDGE as unknown as [string, string, string]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.neonEdge}
        />
      </View>
    );
  }

  if (theme.variant !== 'glass') {
    return null;
  }

  const sheen = theme.glassSheen ?? null;

  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, clip, styles.clip]}
    >
      {Platform.OS === 'web' ? null : (
        <>
          <BlurView
            intensity={tone === 'sheet' ? 55 : 35}
            tint={theme.isDark ? 'dark' : 'light'}
            style={StyleSheet.absoluteFill}
          />
          <View
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor:
                  tone === 'sheet' ? theme.colors.sheetSurface : theme.colors.glass,
              },
            ]}
          />
        </>
      )}

      {sheen !== null ? (
        <LinearGradient
          colors={[sheen, 'transparent'] as unknown as [string, string]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={[styles.sheen, { height: theme.glassSheenHeight ?? 96 }]}
        />
      ) : null}
      <View
        style={[styles.edge, { backgroundColor: theme.cardHighlight ?? 'transparent' }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
  /** Soft light falling from the top edge of every glass pane. */
  sheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 96,
  },
  /** Brand pane: the sunset ribbons bleeding through the top 200 px. */
  wash: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 200,
  },
  /** Brand pane: one neon hairline along the very top edge. */
  neonEdge: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    opacity: 0.75,
  },
  edge: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
  },
});
