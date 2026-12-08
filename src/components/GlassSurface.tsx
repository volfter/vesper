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
 */
export function GlassBackdrop({ tone = 'card', radius = 0, corners = 'top' }: GlassBackdropProps) {
  const theme = useTheme();

  if (theme.variant !== 'glass') {
    return null;
  }

  const clip =
    corners === 'all'
      ? { borderRadius: radius }
      : { borderTopLeftRadius: radius, borderTopRightRadius: radius };
  const sheen = theme.isDark
    ? (['rgba(255, 255, 255, 0.18)', 'transparent'] as const)
    : (['rgba(255, 255, 255, 0.95)', 'transparent'] as const);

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

      <LinearGradient
        colors={sheen as unknown as [string, string]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={styles.sheen}
      />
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
  edge: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
  },
});
