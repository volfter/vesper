import { forwardRef, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type AccessibilityState,
  type PressableInstance,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

/** Сплошной сдвиг крафтового штампа чернил позади плашки-иконки. */
const PAPER_BACKPLATE_OFFSET = 3;
/** Ход нажатого крафтового штампа к его сдвинутой подложке. */
const PAPER_PRESS_SHIFT = 1.5;

type AppIconButtonSize = 'sm' | 'md' | number;
type AppIconButtonShape = 'circle' | 'rounded';
type AppIconButtonVariant = 'default' | 'destructive' | 'ghost';

export interface AppIconButtonProps {
  icon: ReactNode;
  onPress: () => void;
  /** `sm` — 36 px, `md` — 44 px; число сохраняет легаси-диаметр плашки. */
  size?: AppIconButtonSize;
  /** Круглые кнопки навигации против квадратных кнопок панели со скруглением. */
  shape?: AppIconButtonShape;
  /** `default` — плашка с рамкой/поверхностью, `destructive` — опасная, `ghost` — без рамки. */
  variant?: AppIconButtonVariant;
  /** Акцентная плашка для переключателей вроде режима правки категорий. */
  active?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityState?: AccessibilityState;
  hitSlop?: PressableProps['hitSlop'];
  style?: StyleProp<ViewStyle>;
  /** Непрозрачность отклика нажатия ghost на любой теме (по умолчанию 0.7). */
  pressedOpacity?: number;
}

/**
 * Общая кнопка только с иконкой: три варианта и две формы. Крафтовый блокнот
 * (`light-minimal`) держит свою плашку из бумаги в рамке с той же жёсткой
 * чернильной подложкой и ходом вниз при нажатии, что у `AppButton`, так что
 * иконочные контролы читаются одинаково на любом экране и шите. `ghost`
 * везде остаётся без рамки и только затухает при нажатии.
 */
export const AppIconButton = forwardRef<PressableInstance, AppIconButtonProps>(
  function AppIconButton(
    {
      icon,
      onPress,
      size = 'md',
      shape = 'circle',
      variant = 'default',
      active = false,
      disabled = false,
      accessibilityLabel,
      accessibilityHint,
      accessibilityState,
      hitSlop,
      style,
      pressedOpacity = 0.7,
    },
    ref,
  ) {
    const theme = useTheme();
    const styles = useThemedStyles(createStyles);
    const isLightMinimal = theme.id === 'light-minimal';
    const resolvedSize = size === 'sm' ? 36 : size === 'md' ? 44 : size;
    const shapeStyle = shape === 'circle' ? styles.shapeCircle : styles.shapeRounded;
    const isPaperPlate = isLightMinimal && variant !== 'ghost';
    const hasPaperBackplate = isPaperPlate && !disabled;
    const resolvedHitSlop =
      hitSlop ??
      (resolvedSize < MIN_TOUCH ? Math.ceil((MIN_TOUCH - resolvedSize) / 2) : undefined);

    const button = (
      <Pressable
        ref={ref}
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        accessibilityState={accessibilityState}
        hitSlop={resolvedHitSlop}
        style={({ pressed }) => {
          if (variant === 'ghost') {
            return [
              styles.base,
              shapeStyle,
              { width: resolvedSize, height: resolvedSize },
              style,
              pressed && !disabled && { opacity: pressedOpacity },
            ];
          }
          if (isLightMinimal) {
            return [
              styles.base,
              shapeStyle,
              { width: resolvedSize, height: resolvedSize },
              styles.paperPlate,
              variant === 'destructive' && styles.paperDestructive,
              active && variant === 'default' && styles.paperActive,
              disabled && styles.paperDisabled,
              style,
              pressed && !disabled && hasPaperBackplate && styles.paperPressed,
            ];
          }
          return [
            styles.base,
            shapeStyle,
            { width: resolvedSize, height: resolvedSize },
            styles.plate,
            variant === 'destructive' && styles.destructive,
            active && variant === 'default' && styles.active,
            style,
            pressed && !disabled && { opacity: pressedOpacity },
          ];
        }}
      >
        {icon}
      </Pressable>
    );

    if (!isPaperPlate) {
      return button;
    }

    return (
      <View style={[styles.paperFrame, hasPaperBackplate && styles.paperFrameBackplate]}>
        {hasPaperBackplate ? (
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[styles.paperBackplate, shapeStyle]}
          />
        ) : null}
        {button}
      </View>
    );
  },
);

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    base: {
      flexShrink: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    shapeCircle: {
      borderRadius: radius.pill,
    },
    shapeRounded: {
      borderRadius: radius.sm,
    },
    /** Плашка по умолчанию для тем, кроме крафтовой. */
    plate: {
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    destructive: {
      borderColor: theme.colors.dangerBorder,
      backgroundColor: theme.colors.dangerSoft,
    },
    active: {
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.accentBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.accentSoft,
    },
    /** Крафтовый блокнот: место под сплошную чернильную подложку за плашкой. */
    paperFrame: {
      position: 'relative',
    },
    paperFrameBackplate: {
      paddingRight: PAPER_BACKPLATE_OFFSET,
      paddingBottom: PAPER_BACKPLATE_OFFSET,
      overflow: 'visible',
    },
    paperBackplate: {
      position: 'absolute',
      top: PAPER_BACKPLATE_OFFSET,
      left: PAPER_BACKPLATE_OFFSET,
      right: 0,
      bottom: 0,
      backgroundColor: theme.colors.border,
    },
    paperPlate: {
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    paperDestructive: {
      borderColor: theme.colors.danger,
      backgroundColor: theme.colors.surface,
    },
    paperActive: {
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    paperDisabled: {
      borderColor: theme.colors.textSecondary,
      backgroundColor: theme.colors.surface,
    },
    paperPressed: {
      transform: [
        { translateX: PAPER_PRESS_SHIFT },
        { translateY: PAPER_PRESS_SHIFT },
      ],
    },
  });
