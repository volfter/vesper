import { useEffect, useState, type ReactNode } from 'react';
import { Animated, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';

import type { ResponsiveLayout } from '@/theme';
import {
  MOTION_DURATION,
  MOTION_EASING,
  MOTION_SCALE,
  MOTION_SHIFT,
} from '@/theme/motion';

/**
 * Entry of a modal pane: one fade plus one GPU transform, started on mount and
 * carried by the native driver. Nothing here touches geometry, so the pane
 * never triggers a layout pass while it moves.
 */
function useEnterProgress(duration: number) {
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration,
      easing: MOTION_EASING,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [duration, progress]);

  return progress;
}

interface PaneProps extends Omit<ViewProps, 'style' | 'children'> {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}

interface AnimatedSheetProps extends PaneProps {
  layout: ResponsiveLayout;
}

/**
 * Pane of a bottom sheet. The native `Modal` owns the exit — `slide` while the
 * sheet is docked to the bottom of a phone, `fade` once it becomes a centred
 * card — so this only adds the softer settle on top: a short lift up on a
 * phone, a small scale-in on a wide screen.
 */
export function AnimatedSheet({ layout, style, children, ...rest }: AnimatedSheetProps) {
  const progress = useEnterProgress(
    layout.isWide ? MOTION_DURATION.pane : MOTION_DURATION.normal,
  );

  return (
    <Animated.View
      {...rest}
      style={[
        style,
        { opacity: progress },
        layout.isWide
          ? {
              transform: [
                {
                  scale: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [MOTION_SCALE.pane, 1],
                  }),
                },
              ],
            }
          : {
              transform: [
                {
                  translateY: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [MOTION_SHIFT.sheet, 0],
                  }),
                },
              ],
            },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Pane of a centred dialog and of an alert confirmation: the same fade with a
 * tighter scale, a touch shorter than a sheet because nothing slides.
 */
export function AnimatedDialog({ style, children, ...rest }: PaneProps) {
  const progress = useEnterProgress(MOTION_DURATION.dialog);

  return (
    <Animated.View
      {...rest}
      style={[
        style,
        {
          opacity: progress,
          transform: [
            {
              scale: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [MOTION_SCALE.dialog, 1],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}
