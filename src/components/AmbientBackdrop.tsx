import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';

/** Ambient indigo/violet light behind the content. Purely decorative. */
export function AmbientBackdrop() {
  const { colors, gradients } = useTheme();

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.root]}>
      <LinearGradient
        colors={gradients.backdrop}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.85, y: 0.75 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={[colors.blobIndigo, 'rgba(86, 102, 245, 0.0)']}
        start={{ x: 0.2, y: 0.1 }}
        end={{ x: 1, y: 1 }}
        style={[styles.glow, styles.glowTop]}
      />
      <LinearGradient
        colors={[colors.blobViolet, 'rgba(167, 139, 250, 0.0)']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.glow, styles.glowBottom]}
      />
      <LinearGradient
        colors={[colors.blobSky, 'rgba(110, 231, 249, 0.0)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.glow, styles.glowMid]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    // Glows intentionally bleed past the edges; clipping keeps the web build
    // from growing a horizontal scrollbar.
    overflow: 'hidden',
  },
  glow: {
    position: 'absolute',
    width: 420,
    height: 420,
    borderRadius: 210,
  },
  glowTop: {
    top: -180,
    right: -150,
    opacity: 0.55,
  },
  glowBottom: {
    bottom: -190,
    left: -160,
    opacity: 0.4,
  },
  glowMid: {
    top: 210,
    left: -170,
    width: 300,
    height: 300,
    borderRadius: 150,
    opacity: 0.28,
  },
});
