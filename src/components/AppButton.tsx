import type { ReactNode, Ref } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableInstance,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, cardSurface, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

import { GlassBackdrop } from './GlassSurface';

/** Solid offset of the kraft ink stamp behind a button. */
const PAPER_BACKPLATE_OFFSET = 3;
/** Pressed kraft stamp travel toward its offset backplate. */
const PAPER_PRESS_SHIFT = 1.5;

type AppButtonVariant = 'primary' | 'secondary';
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
  accessibilityLabel?: string;
  accessibilityHint?: string;
  numberOfLines?: number;
  adjustsFontSizeToFit?: boolean;
  minimumFontScale?: number;
  /** Lets a dialog return screen-reader focus to the first action. */
  buttonRef?: Ref<PressableInstance>;
  /**
   * Original per-screen plate of a migrated button on every theme except the
   * Kraft notebook, so the shared component never restyles them.
   */
  legacyStyle?: StyleProp<ViewStyle>;
  legacyTextStyle?: StyleProp<TextStyle>;
  /** Pressed opacity of the migrated button on themes other than Kraft. */
  legacyPressedOpacity?: number;
}

/**
 * Shared action button. Every theme keeps its original accent plate except the
 * Kraft notebook (`light-minimal`): there the primary action is a solid ink
 * stamp with a paper label and the secondary action is a framed paper plate,
 * both with the same hard ink backplate behind them.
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
  accessibilityLabel,
  accessibilityHint,
  numberOfLines,
  adjustsFontSizeToFit,
  minimumFontScale,
  buttonRef,
  legacyStyle,
  legacyTextStyle,
  legacyPressedOpacity,
}: AppButtonProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isLightMinimal = theme.id === 'light-minimal';
  const hasPaperBackplate = isLightMinimal && !disabled;
  const usesLegacy = !isLightMinimal && legacyStyle !== undefined;

  const labelColor =
    variant === 'primary'
      ? isLightMinimal
        ? disabled
          ? theme.colors.textSecondary
          : theme.colors.surface
        : size === 'sm'
          ? theme.colors.accent
          : theme.variant === 'mono'
            ? theme.colors.monoPrimaryInk
            : theme.colors.accent
      : isLightMinimal
        ? disabled
          ? theme.colors.textSecondary
          : theme.colors.textPrimary
        : theme.colors.textSecondary;

  const button = (
    <Pressable
      ref={buttonRef}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={omitDisabledState ? undefined : { disabled }}
      hitSlop={size === 'sm' ? { top: 3, bottom: 3 } : undefined}
      style={({ pressed }) => {
        if (usesLegacy) {
          return [
            legacyStyle,
            flex && styles.flex,
            pressed && { opacity: legacyPressedOpacity ?? 0.75 },
          ];
        }
        return [
          styles.base,
          size === 'sm' && styles.baseSm,
          variant === 'primary' ? styles.primary : styles.secondary,
          size === 'sm' && variant === 'primary' && styles.primarySm,
          isLightMinimal && styles.paperBase,
          isLightMinimal && variant === 'primary' && styles.paperPrimary,
          isLightMinimal && variant === 'secondary' && styles.paperSecondary,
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
      {variant === 'secondary' && !isLightMinimal && !usesLegacy ? (
        <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
      ) : null}
      {icon ? icon(labelColor) : null}
      {!iconOnly && label !== undefined ? (
        <Text
          numberOfLines={numberOfLines}
          adjustsFontSizeToFit={adjustsFontSizeToFit}
          minimumFontScale={minimumFontScale}
          style={
            usesLegacy
              ? [styles.label, legacyTextStyle]
              : [
                  styles.label,
                  variant === 'primary' ? styles.labelPrimary : styles.labelSecondary,
                  size === 'sm' && variant === 'primary' && styles.labelPrimarySm,
                  isLightMinimal && variant === 'primary' && styles.labelPaperPrimary,
                  isLightMinimal && variant === 'secondary' && styles.labelPaperSecondary,
                  isLightMinimal && disabled && styles.labelPaperDisabled,
                ]
          }
        >
          {label}
        </Text>
      ) : null}
    </Pressable>
  );

  if (!isLightMinimal) {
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
          style={styles.paperBackplate}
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
      minHeight: MIN_TOUCH + 4,
      paddingHorizontal: spacing.md,
      borderRadius: radius.pill,
    },
    baseSm: {
      width: '100%',
      height: 38,
      minHeight: 38,
      paddingHorizontal: 14,
    },
    flex: {
      flex: 1,
    },
    primary: {
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accentBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accentSoft,
    },
    /** Compact charge action keeps the accent plate on every theme. */
    primarySm: {
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    secondary: {
      minHeight: 48,
      borderRadius: theme.cardRadius,
      ...cardSurface(theme),
    },
    label: {
      textAlign: 'center',
    },
    labelPrimary: {
      fontSize: 14,
      fontWeight: '800',
      color: theme.variant === 'mono' ? theme.colors.monoPrimaryInk : theme.colors.accent,
    },
    labelPrimarySm: {
      fontSize: 12.5,
      fontWeight: '700',
      color: theme.colors.accent,
    },
    labelSecondary: {
      ...typography.label,
      fontSize: 13,
      color: theme.colors.textSecondary,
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
    paperSm: {
      height: 38,
      minHeight: 38,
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
    labelPaperDisabled: {
      color: theme.colors.textSecondary,
    },
    pressed: {
      opacity: 0.7,
    },
  });
