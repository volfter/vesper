import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { typography } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';

/** Base face of a sheet heading and the floor it may shrink to. */
const BASE_SIZE = 18;
const MIN_SIZE = 12;
/** Wide enough that the measuring twin is never wrapped by its host. */
const MEASURE_WIDTH = 1000;

interface SheetTitleProps {
  /** Heading copy, always rendered on one line next to the close button. */
  text: string;
}

/**
 * Sheet heading that never truncates. `adjustsFontSizeToFit` is iOS-only, so
 * the longest schedule wording ("Добавить повторяющееся поступление") would
 * silently turn into an ellipsis on Android and web. Instead an invisible twin
 * reports the natural width at `BASE_SIZE` and the visible face is scaled to
 * the width the header actually has.
 */
export function SheetTitle({ text }: SheetTitleProps) {
  const styles = useThemedStyles(createStyles);
  const [boxWidth, setBoxWidth] = useState(0);
  const [naturalWidth, setNaturalWidth] = useState(0);

  const scale = boxWidth > 0 && naturalWidth > boxWidth ? boxWidth / naturalWidth : 1;
  // Tracking stays fixed while the face shrinks, so the linear estimate runs a
  // few pixels wide; the margin keeps the last glyph off the edge.
  const fontSize = Math.max(MIN_SIZE, Math.round(BASE_SIZE * scale * 0.96 * 10) / 10);

  return (
    <View
      style={styles.box}
      onLayout={({ nativeEvent: { layout } }) => setBoxWidth(layout.width)}
    >
      <Text style={[styles.title, { fontSize }]} numberOfLines={1}>
        {text}
      </Text>
      <View
        style={styles.measure}
        pointerEvents="none"
        accessible={false}
        aria-hidden
      >
        <Text
          style={styles.measureText}
          numberOfLines={1}
          onLayout={({ nativeEvent: { layout } }) => setNaturalWidth(layout.width)}
        >
          {text}
        </Text>
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    box: {
      flex: 1,
      justifyContent: 'center',
    },
    title: {
      ...typography.headline,
      fontSize: BASE_SIZE,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    /** Off-screen copy of the heading: it only exists to be measured. */
    measure: {
      position: 'absolute',
      top: 0,
      left: 0,
      width: MEASURE_WIDTH,
      flexDirection: 'row',
      opacity: 0,
    },
    measureText: {
      ...typography.headline,
      flexShrink: 0,
      fontSize: BASE_SIZE,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
  });
