import { useState } from 'react';
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import type { Theme } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';

/** Dash geometry: a 4/4 pattern, as if drawn with `strokeDasharray="4,4"`. */
const DASH_WIDTH = 4;
const DASH_GAP = 4;
const STEP = DASH_WIDTH + DASH_GAP;
/** Fully faded inside this radius around the centred control… */
const FADE_IN = 16;
/** …and fully lit from this radius on. */
const FADE_OUT = 58;

interface DashedDividerProps {
  style?: StyleProp<ViewStyle>;
  /** Fades the dashes toward the middle, leaving room for a centred control. */
  fade?: boolean;
}

/**
 * Hairline of readable 4/4 dashes drawn straight on the screen background.
 * With `fade` the strokes dissolve around the centre so a chevron can rest on
 * the line without a plate behind it.
 */
export function DashedDivider({ style, fade = false }: DashedDividerProps) {
  const styles = useThemedStyles(createStyles);
  const [width, setWidth] = useState(0);

  // As many whole 4/4 cycles as fit; measured so the pattern never stretches.
  const count = width > 0 ? Math.max(3, Math.floor((width + DASH_GAP) / STEP)) : 0;
  const contentWidth = count * DASH_WIDTH + Math.max(0, count - 1) * DASH_GAP;
  const startX = (width - contentWidth) / 2;

  const handleLayout = (event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.width);
    if (next !== width) {
      setWidth(next);
    }
  };

  return (
    <View style={[styles.root, style]} pointerEvents="none" onLayout={handleLayout}>
      {Array.from({ length: count }, (_, index) => {
        const centre = startX + index * STEP + DASH_WIDTH / 2;
        return (
          <View
            key={`dash-${index}`}
            style={[styles.dash, fade ? { opacity: dashOpacity(centre, width) } : null]}
          />
        );
      })}
    </View>
  );
}

/** 1 at the edges, 0 under the centred chevron, a soft ramp in between. */
function dashOpacity(centre: number, width: number): number {
  const distance = Math.abs(centre - width / 2);
  return Math.min(1, Math.max(0, (distance - FADE_IN) / (FADE_OUT - FADE_IN)));
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: DASH_GAP,
      height: 1,
    },
    dash: {
      width: DASH_WIDTH,
      height: 1,
      borderRadius: 1,
      /** Readable on the matte plate in both themes. */
      backgroundColor: theme.isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(18, 20, 26, 0.30)',
    },
  });
