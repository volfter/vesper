import type { ReactNode, Ref } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableInstance,
} from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

/** Solid offset of the kraft ink stamp behind a button. */
const PAPER_BACKPLATE_OFFSET = 3;
/** Pressed kraft stamp travel toward its offset backplate. */
const PAPER_PRESS_SHIFT = 1.5;

type AppButtonVariant = 'primary' | 'secondary' | 'destructive' | 'link';
type AppButtonSize = 'md' | 'sm';

interface AppButtonProps {
  /** Omitted only by icon-only buttons. */
  label?: string;
  onPress: () => void;
  /** `primary` carries the main action, `secondary` a quiet companion. */
  variant?: AppButtonVariant;
  /** `sm` is the compact 38 px variant used inside dense panels. */
  size?: AppButtonSize;
  disabled?: boolean;
  /** Skip the explicit disabled state for quiet companion actions. */
  omitDisabledState?: boolean;
  /** Lets the button share a row equally with a sibling. */
  flex?: boolean;
  /** Compact square control with only an icon (add category). */
  iconOnly?: boolean;
  /** Pins a compact control to the leading edge instead of stretching. */
  selfStart?: boolean;
  /** Leading icon, tinted with the resolved label ink. */
  icon?: (color: string) => ReactNode;
  /** Trailing icon (for example a chevron on a quiet link). */
  iconRight?: (color: string) => ReactNode;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  numberOfLines?: number;
  adjustsFontSizeToFit?: boolean;
  minimumFontScale?: number;
  /** Lets a dialog return screen-reader focus to the first action. */
  buttonRef?: Ref<PressableInstance>;
}

/**
 * Shared action button with four canonical variants and two sizes.
 * The Kraft notebook (`light-minimal`) keeps its ink-stamp treatment:
 * the primary action is a solid ink stamp with a paper label and the
 * secondary action is a framed paper plate, both with the same hard ink
 * backplate behind them.
 */
export function AppButton({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  disabled = false,
  omitDisabledState = false,
  flex = false,
  iconOnly = false,
  selfStart = false,
  icon,
  iconRight,
  accessibilityLabel,
  accessibilityHint,
  numberOfLines,
  adjustsFontSizeToFit,
  minimumFontScale,
  buttonRef,
}: AppButtonProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isLightMinimal = theme.id === 'light-minimal';
  const hasPaperBackplate = isLightMinimal && !disabled && variant !== 'link';

  let labelColor: string;
  if (variant === 'primary') {
    labelColor = isLightMinimal
      ? disabled
        ? theme.colors.textSecondary
        : theme.colors.surface
      : theme.variant === 'mono'
        ? theme.colors.monoPrimaryInk
        : theme.colors.textOnAccent;
  } else if (variant === 'secondary') {
    labelColor = isLightMinimal
      ? disabled
        ? theme.colors.textSecondary
        : theme.colors.textPrimary
      : theme.colors.textSecondary;
  } else if (variant === 'destructive') {
    labelColor = isLightMinimal && disabled ? theme.colors.textSecondary : theme.colors.danger;
  } else {
    labelColor = isLightMinimal
      ? disabled
        ? theme.colors.textSecondary
        : theme.colors.textPrimary
      : theme.colors.accent;
  }

  const button = (
    <Pressable
      ref={buttonRef}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={omitDisabledState ? undefined : { disabled }}
      hitSlop={
        variant === 'link'
          ? { top: 10, bottom: 10 }
          : size === 'sm'
            ? { top: 3, bottom: 3 }
            : undefined
      }
      style={({ pressed }) => {
        if (variant === 'link') {
          return [
            styles.link,
            selfStart && styles.buttonSelfStart,
            flex && styles.flex,
            pressed && styles.linkPressed,
          ];
        }
        return [
          styles.base,
          size === 'sm' && styles.baseSm,
          variant === 'primary' && styles.primary,
          variant === 'secondary' && styles.secondary,
          variant === 'destructive' && styles.destructive,
          variant === 'primary' && size === 'sm' && styles.primarySm,
          !isLightMinimal && iconOnly && styles.iconOnly,
          isLightMinimal && styles.paperBase,
          isLightMinimal && variant === 'primary' && styles.paperPrimary,
          isLightMinimal && variant === 'secondary' && styles.paperSecondary,
          isLightMinimal && variant === 'destructive' && styles.paperDestructive,
          isLightMinimal && size === 'sm' && styles.paperSm,
          isLightMinimal && iconOnly && styles.paperIconOnly,
          isLightMinimal && disabled && styles.paperDisabled,
          isLightMinimal && selfStart && styles.buttonSelfStart,
          !isLightMinimal && flex && styles.flex,
          pressed && !isLightMinimal && styles.pressed,
          pressed && isLightMinimal && hasPaperBackplate && styles.paperPressed,
        ];
      }}
    >
      {icon ? icon(labelColor) : null}
      {!iconOnly && label !== undefined ? (
        <Text
          numberOfLines={numberOfLines}
          adjustsFontSizeToFit={adjustsFontSizeToFit}
          minimumFontScale={minimumFontScale}
          style={[
            styles.label,
            variant === 'primary' && styles.labelPrimary,
            variant === 'secondary' && styles.labelSecondary,
            variant === 'destructive' && styles.labelDestructive,
            variant === 'link' && styles.labelLink,
            size === 'sm' && variant === 'primary' && styles.labelPrimarySm,
            isLightMinimal && variant === 'primary' && styles.labelPaperPrimary,
            isLightMinimal && variant === 'secondary' && styles.labelPaperSecondary,
            isLightMinimal && variant === 'destructive' && styles.labelPaperDestructive,
            isLightMinimal && variant === 'link' && styles.labelPaperLink,
            isLightMinimal && disabled && styles.labelPaperDisabled,
          ]}
        >
          {label}
        </Text>
      ) : null}
      {iconRight ? iconRight(labelColor) : null}
    </Pressable>
  );

  if (!isLightMinimal || variant === 'link') {
    return button;
  }

  return (
    <View
      style={[
        styles.paperFrame,
        hasPaperBackplate && styles.paperFrameBackplate,
        flex && styles.flex,
        selfStart && styles.paperFrameSelfStart,
      ]}
    >
      {hasPaperBackplate ? (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.paperBackplate,
            variant === 'primary' && styles.paperBackplatePrimary,
          ]}
        />
      ) : null}
      {button}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    base: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      height: MIN_TOUCH + 4,
      minHeight: MIN_TOUCH + 4,
      paddingHorizontal: spacing.md,
      borderRadius: theme.controlRadius,
    },
    baseSm: {
      height: 38,
      minHeight: 38,
      paddingHorizontal: 14,
    },
    flex: {
      flex: 1,
    },
    primary: {
      borderWidth: 1,
      borderColor: theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accent,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accent,
      ...(theme.controlGlowShadow ? { boxShadow: theme.controlGlowShadow } : {}),
    },
    /** Compact primary keeps the same solid plate at the `sm` height. */
    primarySm: {
      height: 38,
      minHeight: 38,
    },
    secondary: {
      borderWidth: 1,
      borderColor: theme.colors.fieldEdge,
      backgroundColor: theme.colors.fieldFill,
    },
    destructive: {
      borderWidth: 1,
      borderColor: theme.colors.dangerBorder,
      backgroundColor: theme.colors.dangerSoft,
    },
    link: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.xs,
    },
    linkPressed: {
      opacity: 0.65,
    },
    label: {
      textAlign: 'center',
    },
    labelPrimary: {
      fontSize: 14,
      fontWeight: '800',
      color: theme.variant === 'mono' ? theme.colors.monoPrimaryInk : theme.colors.textOnAccent,
    },
    labelPrimarySm: {
      fontSize: 12.5,
      fontWeight: '700',
      color: theme.variant === 'mono' ? theme.colors.monoPrimaryInk : theme.colors.textOnAccent,
    },
    labelSecondary: {
      ...typography.label,
      fontSize: 13,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
    labelDestructive: {
      fontSize: 14,
      fontWeight: '800',
      color: theme.colors.danger,
      textAlign: 'center',
    },
    labelLink: {
      fontSize: 13,
      fontWeight: '700',
      color: theme.colors.accent,
      textAlign: 'center',
    },
    /**
     * Kraft notebook: room for the solid offset backplate behind the plate;
     * the frame stretches like the old full-width buttons did.
     */
    paperFrame: {
      position: 'relative',
      alignSelf: 'stretch',
    },
    paperFrameBackplate: {
      paddingRight: PAPER_BACKPLATE_OFFSET,
      paddingBottom: PAPER_BACKPLATE_OFFSET,
      overflow: 'visible',
    },
    paperFrameSelfStart: {
      alignSelf: 'flex-start',
    },
    paperBackplate: {
      position: 'absolute',
      top: PAPER_BACKPLATE_OFFSET,
      left: PAPER_BACKPLATE_OFFSET,
      right: 0,
      bottom: 0,
      borderRadius: theme.controlRadius,
      backgroundColor: theme.colors.border,
    },
    /** Kraft primary stamp: kraft-page offset separates the dark face cleanly. */
    paperBackplatePrimary: {
      backgroundColor: theme.colors.background,
    },
    paperBase: {
      borderRadius: theme.controlRadius,
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
    },
    paperPrimary: {
      backgroundColor: theme.colors.textPrimary,
    },
    paperSecondary: {
      backgroundColor: theme.colors.surface,
    },
    paperDestructive: {
      borderColor: theme.colors.danger,
      backgroundColor: theme.colors.surface,
    },
    paperSm: {
      height: 38,
      minHeight: 38,
    },
    iconOnly: {
      width: 44,
      height: 44,
      minHeight: 44,
      gap: 0,
      paddingHorizontal: 0,
    },
    paperIconOnly: {
      width: 44,
      height: 44,
      minHeight: 44,
      gap: 0,
      paddingHorizontal: 0,
    },
    paperDisabled: {
      borderColor: theme.colors.textSecondary,
      backgroundColor: theme.colors.surface,
    },
    buttonSelfStart: {
      width: 'auto',
      alignSelf: 'flex-start',
    },
    paperPressed: {
      transform: [
        { translateX: PAPER_PRESS_SHIFT },
        { translateY: PAPER_PRESS_SHIFT },
      ],
    },
    labelPaperPrimary: {
      color: theme.colors.surface,
    },
    labelPaperSecondary: {
      color: theme.colors.textPrimary,
    },
    labelPaperDestructive: {
      color: theme.colors.danger,
    },
    labelPaperLink: {
      color: theme.colors.textPrimary,
    },
    labelPaperDisabled: {
      color: theme.colors.textSecondary,
    },
    pressed: {
      opacity: 0.7,
    },
  });
