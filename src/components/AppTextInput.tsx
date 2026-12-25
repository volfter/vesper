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
/** Плашка поля из каждой легаси-формы для тем, кроме крафтовой. */
type AppTextInputSurface = 'well' | 'field' | 'glass' | 'mono' | 'bare';
/** Радиус углов оболочки поля; `inline` по умолчанию — пилюля. */
type AppTextInputShape = 'control' | 'sm' | 'md' | 'pill';

export interface AppTextInputProps extends TextInputProps {
  /** Ведущий глиф внутри оболочки (почта, замок, поиск, префикс). */
  leftIcon?: ReactNode;
  /** Завершающее содержимое внутри оболочки (суффикс, пикер, кнопка очистки). */
  rightSlot?: ReactNode;
  /** `inline` — компактное числовое/шаговое поле 36 px. */
  variant?: AppTextInputVariant;
  /** Красит границу токеном опасности. */
  hasError?: boolean;
  /**
   * Плашка поля. Если не передана, палитра выбирает свою: `mono`-токены на
   * монохромных темах и `field` везде остальном (крафт всегда рисует своё
   * плоское бумажное поле). `bare` держит открытые линии-подчёркивания героя
   * без рамки на всех темах.
   */
  surface?: AppTextInputSurface;
  shape?: AppTextInputShape;
  /** Переопределения вёрстки для оболочки поля (flex, width, gaps). */
  containerStyle?: StyleProp<ViewStyle>;
}

/**
 * Общий текстовый инпут. В крафтовом блокноте (`light-minimal`) каждый
 * обрамлённый инпут — плоское бумажное поле: более светлая заливка шита,
 * чёткий контур чернил 1 px и без сдвинутой подложки, чтобы поля читались
 * отлично от кнопок-штампов. Все остальные темы сохраняют свои заливки,
 * границы, радиусы и типографику.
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
    /** Непереданные поля следуют палитре: чернила mono на моно-темах, плашка field в остальных. */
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
    /** Строки со слотом центрируют глифы и инпуты; строки без слота дают инпуту растянуться. */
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
    /** Инлайн-поля со слотом держат пилюлю, но паддинги как у обычного поля. */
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
    /** Открытые линии героя: без рамки, без паддинга — хост рисует своё подчёркивание. */
    surfaceBare: {
      minHeight: 0,
      paddingHorizontal: 0,
      borderRadius: 0,
      borderWidth: 0,
      backgroundColor: 'transparent',
    },
    /** Крафтовый блокнот: плоское утопленное бумажное поле, чёткий контур чернил 1 px. */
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
    /** Инлайн-поля без слота — узкие числовые коробки: цифры по центру. */
    inputInlineCentered: {
      textAlign: 'center',
    },
    inputBare: {
      minHeight: 0,
      paddingVertical: 0,
    },
  });
