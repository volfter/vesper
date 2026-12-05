import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';

/**
 * Flat matte backdrop. The tactile redesign retired the blurred indigo and
 * violet blobs: the screen is one deep obsidian plate (`#0B0C0E`) and the
 * graphite cards carry the depth instead.
 */
export function AmbientBackdrop() {
  const { colors } = useTheme();

  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}
    />
  );
}
