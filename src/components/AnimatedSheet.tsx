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
 * Вход модальной панели: одно затухание плюс один GPU-трансформ, стартует при
 * монтировании и ведётся нативным драйвером. Геометрия здесь не трогается,
 * так что панель никогда не вызывает перерасчёт вёрстки во время движения.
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
 * Панель нижнего шита. Нативный `Modal` владеет выходом — `slide`, пока шит
 * пристыкован к низу телефона, `fade`, когда он становится центрированной
 * карточкой, — так что здесь только мягкая доводка сверху: короткий подъём на
 * телефоне, небольшой scale-in на широком экране.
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
 * Панель центрированного диалога и алерта-подтверждения: то же затухание с
 * более плотным масштабом, чуть короче шита, потому что ничего не скользит.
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
