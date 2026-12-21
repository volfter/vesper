import { forwardRef, type ReactNode } from 'react';
import {
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputInstance,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, webInputReset } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

type AppTextInputVariant = 'default' | 'inline';
/** Field plate kept from each legacy form on themes other than Kraft. */
type AppTextInputSurface = 'well' | 'field' | 'glass' | 'mono' | 'bare';
/** Corner radius of the field shell; `inline` defaults to a pill. */
type AppTextInputShape = 'control' | 'sm' | 'md' | 'pill';

export interface AppTextInputProps extends TextInputProps {
  /** Leading glyph rendered inside the shell (mail, lock, search, prefix). */
  leftIcon?: ReactNode;
  /** Trailing content rendered inside the shell (suffix, picker, clear button). */
  rightSlot?: ReactNode;
  /** `inline` is the compact 36 px numeric/step field. */
  variant?: AppTextInputVariant;
  /** Paints the border with the danger token. */
  hasError?: boolean;
  /**
   * Field plate. When omitted the palette picks its own default: `mono`
   * tokens on monochrome themes and the `field` plate everywhere else
   * (Kraft always paints its flat paper field). `bare` keeps the
   * open-underline hero lines frameless everywhere.
   */
  surface?: AppTextInputSurface;
  shape?: AppTextInputShape;
  /** Layout overrides for the field shell (flex, width, gaps). */
  containerStyle?: StyleProp<ViewStyle>;
}

/**
 * Shared text input. On the Kraft notebook (`light-minimal`) every framed
 * input is a flat paper field: lighter sheet fill, crisp 1 px ink outline and
 * no offset backplate, so fields read distinct from the ink-stamp buttons.
 * All other themes keep their original fills, edges, radii and typography.
 */
export const AppTextInput = forwardRef<TextInputInstance, AppTextInputProps>(
  function AppTextInput(
    {
      leftIcon,
      rightSlot,
      variant = 'default',
      hasError = false,
      surface,
      shape = 'control',
      containerStyle,
      style,
      ...inputProps
    },
    ref,
  ) {
    const theme = useTheme();
    const styles = useThemedStyles(createStyles);
    const isLightMinimal = theme.id === 'light-minimal';
    const hasSlots = leftIcon !== undefined || rightSlot !== undefined;
    /** Omitted fields follow the palette: mono ink on mono themes, field plate elsewhere. */
    const resolvedSurface: AppTextInputSurface =
      surface ?? (theme.variant === 'mono' ? 'mono' : 'field');
    const isBare = resolvedSurface === 'bare';

    return (
      <View
        style={[
          styles.shell,
          hasSlots && styles.shellRow,
          variant === 'inline' && styles.shellInline,
          variant === 'inline' && hasSlots && styles.shellInlineSlots,
          shape === 'sm' && styles.shapeSm,
          shape === 'md' && styles.shapeMd,
          shape === 'pill' && styles.shapePill,
          !isLightMinimal && resolvedSurface === 'field' && styles.surfaceField,
          !isLightMinimal && resolvedSurface === 'glass' && styles.surfaceGlass,
          !isLightMinimal && resolvedSurface === 'mono' && styles.surfaceMono,
          isBare && styles.surfaceBare,
          isLightMinimal && !isBare && styles.paperShell,
          hasError && styles.shellError,
          containerStyle,
        ]}
      >
        {leftIcon !== undefined ? <View style={styles.leftSlot}>{leftIcon}</View> : null}
        <TextInput
          ref={ref}
          placeholderTextColor={theme.colors.textMuted}
          {...inputProps}
          style={[
            styles.input,
            variant === 'inline' && styles.inputInline,
            variant === 'inline' && !hasSlots && styles.inputInlineCentered,
            isBare && styles.inputBare,
            style,
          ]}
        />
        {rightSlot !== undefined ? <View style={styles.rightSlot}>{rightSlot}</View> : null}
      </View>
    );
  },
);

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    shell: {
      minHeight: MIN_TOUCH,
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    /** Slot rows centre glyphs and inputs; slotless rows let the input stretch. */
    shellRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-start',
    },
    shellInline: {
      height: 36,
      minHeight: 36,
      paddingHorizontal: 0,
      borderRadius: radius.pill,
    },
    /** Slotted inline fields keep the pill but pad glyphs like a regular field. */
    shellInlineSlots: {
      paddingHorizontal: spacing.sm,
      gap: spacing.xs,
    },
    shapeSm: {
      borderRadius: radius.sm,
    },
    shapeMd: {
      borderRadius: radius.md,
    },
    shapePill: {
      borderRadius: radius.pill,
    },
    surfaceField: {
      borderColor: theme.colors.fieldEdge,
      backgroundColor: theme.colors.fieldFill,
    },
    surfaceGlass: {
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    surfaceMono: {
      borderColor: theme.colors.monoInputBorder,
      backgroundColor: theme.colors.monoInput,
    },
    /** Open hero lines: no frame, no padding — the host draws its underline. */
    surfaceBare: {
      minHeight: 0,
      paddingHorizontal: 0,
      borderRadius: 0,
      borderWidth: 0,
      backgroundColor: 'transparent',
    },
    /** Kraft notebook: flat recessed paper field, crisp 1 px ink outline. */
    paperShell: {
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    shellError: {
      borderColor: theme.colors.danger,
    },
    leftSlot: {
      flexShrink: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rightSlot: {
      flexShrink: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    input: {
      minHeight: MIN_TOUCH - 2,
      paddingVertical: spacing.xs,
      color: theme.colors.textPrimary,
      fontSize: 15,
      ...webInputReset,
    },
    inputInline: {
      height: 34,
      minHeight: 34,
      paddingVertical: 4,
      fontSize: 14,
      fontWeight: '600',
    },
    /** Slotless inline fields are narrow numeric boxes: digits sit centred. */
    inputInlineCentered: {
      textAlign: 'center',
    },
    inputBare: {
      minHeight: 0,
      paddingVertical: 0,
    },
  });
