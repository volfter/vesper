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

/** Solid offset of the kraft ink stamp behind an icon plate. */
const PAPER_BACKPLATE_OFFSET = 3;
/** Pressed kraft stamp travel toward its offset backplate. */
const PAPER_PRESS_SHIFT = 1.5;

type AppIconButtonSize = 'sm' | 'md' | number;
type AppIconButtonShape = 'circle' | 'rounded';
type AppIconButtonVariant = 'default' | 'destructive' | 'ghost';

export interface AppIconButtonProps {
  icon: ReactNode;
  onPress: () => void;
  /** `sm` is 36 px, `md` is 44 px; a number keeps a legacy plate diameter. */
  size?: AppIconButtonSize;
  /** Circular nav buttons versus rounded square toolbar buttons. */
  shape?: AppIconButtonShape;
  /** `default` bordered/surface plate, `destructive` danger plate, `ghost` unframed. */
  variant?: AppIconButtonVariant;
  /** Accent plate for toggles such as the category edit mode. */
  active?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityState?: AccessibilityState;
  hitSlop?: PressableProps['hitSlop'];
  style?: StyleProp<ViewStyle>;
  /** Ghost press feedback opacity on any theme (default 0.7). */
  pressedOpacity?: number;
  /**
   * Original per-screen plate of a migrated icon button on every theme except
   * the Kraft notebook, so the shared component never restyles them.
   */
  legacyStyle?: StyleProp<ViewStyle>;
  legacyPressedStyle?: StyleProp<ViewStyle>;
  /** Pressed opacity of the migrated button on themes other than Kraft. */
  legacyPressedOpacity?: number;
}

/**
 * Shared icon-only button. Every theme keeps its original plate, except the
 * Kraft notebook (`light-minimal`): there `default` and `destructive` plates
 * are framed paper buttons with the same hard ink backplate and press-down
 * travel as `AppButton`, so icon controls read identically on every screen
 * and sheet. `ghost` stays unframed everywhere and only fades on press.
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
      legacyStyle,
      legacyPressedStyle,
      legacyPressedOpacity,
    },
    ref,
  ) {
    const theme = useTheme();
    const styles = useThemedStyles(createStyles);
    const isLightMinimal = theme.id === 'light-minimal';
    const resolvedSize = size === 'sm' ? 36 : size === 'md' ? 44 : size;
    const shapeStyle = shape === 'circle' ? styles.shapeCircle : styles.shapeRounded;
    const usesLegacy = !isLightMinimal && legacyStyle !== undefined;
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
          if (usesLegacy) {
            return [
              legacyStyle,
              style,
              pressed &&
                !disabled &&
                (legacyPressedStyle ?? { opacity: legacyPressedOpacity ?? 0.7 }),
            ];
          }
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
    /** Default plate on themes other than Kraft. */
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
    /** Kraft notebook: room for the solid ink backplate behind the plate. */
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
