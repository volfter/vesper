import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, cardSurface, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

import { GlassBackdrop } from './GlassSurface';

/** Solid offset of the kraft ink stamp behind a primary button. */
const PAPER_BACKPLATE_OFFSET = 3;
/** Pressed kraft stamp travel toward its offset backplate. */
const PAPER_PRESS_SHIFT = 1.5;

type AppButtonVariant = 'primary' | 'secondary';
type AppButtonSize = 'md' | 'sm';

interface AppButtonProps {
  label: string;
  onPress: () => void;
  /** `primary` carries the main action, `secondary` a quiet companion. */
  variant?: AppButtonVariant;
  /** `sm` is the compact 38 px variant used inside dense panels. */
  size?: AppButtonSize;
  disabled?: boolean;
  /** Leading icon, tinted with the resolved label ink. */
  icon?: (color: string) => ReactNode;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

/**
 * Shared action button. Every theme keeps its original accent plate except the
 * Kraft notebook (`light-minimal`): there the primary action is a solid ink
 * stamp with a paper label and the secondary action is a framed paper plate.
 */
export function AppButton({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  disabled = false,
  icon,
  accessibilityLabel,
  accessibilityHint,
}: AppButtonProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isLightMinimal = theme.id === 'light-minimal';
  const hasPaperBackplate = isLightMinimal && variant === 'primary' && !disabled;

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
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      hitSlop={size === 'sm' ? { top: 3, bottom: 3 } : undefined}
      style={({ pressed }) => [
        styles.base,
        size === 'sm' && styles.baseSm,
        variant === 'primary' ? styles.primary : styles.secondary,
        size === 'sm' && variant === 'primary' && styles.primarySm,
        isLightMinimal && styles.paperBase,
        isLightMinimal && variant === 'primary' && styles.paperPrimary,
        isLightMinimal && variant === 'secondary' && styles.paperSecondary,
        isLightMinimal && size === 'sm' && styles.paperSm,
        isLightMinimal && disabled && styles.paperDisabled,
        pressed && !isLightMinimal && styles.pressed,
        pressed && isLightMinimal && hasPaperBackplate && styles.paperPrimaryPressed,
        pressed && isLightMinimal && !disabled && variant === 'secondary' && styles.paperSecondaryPressed,
      ]}
    >
      {variant === 'secondary' ? (
        <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
      ) : null}
      {icon ? icon(labelColor) : null}
      <Text
        style={[
          styles.label,
          variant === 'primary' ? styles.labelPrimary : styles.labelSecondary,
          size === 'sm' && variant === 'primary' && styles.labelPrimarySm,
          isLightMinimal && variant === 'primary' && styles.labelPaperPrimary,
          isLightMinimal && variant === 'secondary' && styles.labelPaperSecondary,
          isLightMinimal && disabled && styles.labelPaperDisabled,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );

  if (!isLightMinimal) {
    return button;
  }

  return (
    <View style={[styles.paperFrame, hasPaperBackplate && styles.paperFrameBackplate]}>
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
     * Kraft notebook: room for the solid offset backplate behind the primary
     * stamp; the frame stretches like the old full-width buttons did.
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
    paperBackplate: {
      position: 'absolute',
      top: PAPER_BACKPLATE_OFFSET,
      left: PAPER_BACKPLATE_OFFSET,
      right: 0,
      bottom: 0,
      borderRadius: theme.controlRadius,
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
    paperSm: {
      height: 38,
      minHeight: 38,
    },
    paperDisabled: {
      borderColor: theme.colors.textSecondary,
      backgroundColor: theme.colors.surface,
    },
    paperPrimaryPressed: {
      transform: [
        { translateX: PAPER_PRESS_SHIFT },
        { translateY: PAPER_PRESS_SHIFT },
      ],
    },
    paperSecondaryPressed: {
      backgroundColor: theme.colors.backgroundElevated,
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
