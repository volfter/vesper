import { LinearGradient } from 'expo-linear-gradient';
import { Check } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import type { Theme } from '@/theme';
import { MOTION_DURATION, MOTION_EASING, MOTION_SCALE } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

interface PaidCheckboxProps {
  checked: boolean;
  /** Нажатие обрабатывает строка, поэтому она передаёт касание вниз флагом. */
  pressed?: boolean;
}

/**
 * Галочка заливается сразу при отметке. Состояние читается прямо из `checked`,
 * так что галочка рисуется в тот же кадр, когда меняются данные: ничего не
 * стартует с нуля, не проявляется и не повторяется, когда лента двигает полоску.
 * Единственное движение — сама рамка слегка проседает под пальцем.
 */
export function PaidCheckbox({ checked, pressed = false }: PaidCheckboxProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  const [dip] = useState(() => new Animated.Value(1));

  useEffect(() => {
    const animation = Animated.timing(dip, {
      toValue: pressed ? MOTION_SCALE.check : 1,
      duration: MOTION_DURATION.touch,
      easing: MOTION_EASING,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [dip, pressed]);

  return (
    <Animated.View
      style={[
        styles.ring,
        isMono && styles.ringMono,
        checked && styles.ringChecked,
        { transform: [{ scale: dip }] },
      ]}
    >
      {checked ? (
        <View style={[styles.fillClip, isMono && styles.fillClipMono]}>
          {isMono ? (
            // Плоская отделка: белая (или чернильная) плитка с инверсной галочкой.
            <View style={[styles.fill, styles.fillMono]}>
              <Check size={12} color={theme.colors.monoCheckInk} strokeWidth={3.6} />
            </View>
          ) : (
            <LinearGradient
              // «Оплачено» следует цвету оплаты темы (#1, #36): изумрудный на
              // цветных палитрах, чистый серый на двух монохромных.
              colors={theme.gradients.paid}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.fill}
            >
              <Check size={14} color={theme.colors.checkboxCheck} strokeWidth={3.2} />
            </LinearGradient>
          )}
        </View>
      ) : null}
    </Animated.View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    /** Геометрия из темы: чип 28 px или скруглённая плитка 22 px. */
    ring: {
      width: theme.checkSize,
      height: theme.checkSize,
      borderRadius: theme.checkRadius,
      borderWidth: 1.5,
      borderColor: theme.colors.checkboxBorder,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ringChecked: {
      borderColor: 'transparent',
    },
    /** Плоская отделка: графитовая обводка вместо цветного кольца чекбокса. */
    ringMono: {
      borderColor: theme.colors.monoCheckBorder,
    },
    fillClip: {
      position: 'absolute',
      top: 1,
      left: 1,
      right: 1,
      bottom: 1,
      borderRadius: theme.checkRadius,
      overflow: 'hidden',
    },
    fillClipMono: {
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
    },
    fill: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    fillMono: {
      backgroundColor: theme.colors.monoCheckFill,
    },
  });
