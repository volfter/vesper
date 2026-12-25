import { ChevronRight } from 'lucide-react-native';
import type { ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

import { AppSwitch } from './AppSwitch';

interface SwitchRowProps {
  title: string;
  hint?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  accessibilityLabel?: string;
  disabled?: boolean;
  /** `warning` красит состояние паузы вместо обычного акцента. */
  tone?: 'accent' | 'warning';
  style?: StyleProp<ViewStyle>;
}

/**
 * Строка-переключатель в стиле настроек: текст слева и тематический
 * `AppSwitch` справа. Одна высота нажатия 44 px и общий ритм для всех шторок
 * и карточек настроек.
 */
export function SwitchRow({
  title,
  hint,
  value,
  onValueChange,
  accessibilityLabel,
  disabled = false,
  tone = 'accent',
  style,
}: SwitchRowProps) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={[styles.row, style]}>
      <View style={styles.text}>
        <Text style={styles.title}>{title}</Text>
        {hint ? <Text style={styles.secondary}>{hint}</Text> : null}
      </View>
      <AppSwitch
        value={value}
        onValueChange={onValueChange}
        accessibilityLabel={accessibilityLabel}
        disabled={disabled}
        tone={tone}
      />
    </View>
  );
}

interface LinkRowProps {
  title: string;
  /** Необязательная вторая строка под заголовком. */
  subtitle?: string;
  /** Псевдоним `subtitle` для строк со значением. */
  value?: string;
  /** Иконка слева; передавай с `size={16}`, чтобы все строки держали ритм. */
  icon?: ReactNode;
  /** Свой элемент справа; заменяет стандартный шеврон. */
  trailing?: ReactNode;
  /** Скрыть стандартный шеврон справа (например, для удаления в конце списка). */
  showChevron?: boolean;
  danger?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Строка навигации или действия: необязательная иконка 16 px, заголовок с тихим
 * подзаголовком и либо свой элемент справа, либо общий шеврон 16 px. Используется
 * одна в карточках или в сгруппированных списках со своими тонкими разделителями.
 */
export function LinkRow({
  title,
  subtitle,
  value,
  icon,
  trailing,
  showChevron = true,
  danger = false,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  style,
}: LinkRowProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const secondary = subtitle ?? value;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [styles.row, pressed && styles.pressed, style]}
    >
      {icon}
      <View style={styles.text}>
        <Text style={[styles.title, danger && styles.danger]}>{title}</Text>
        {secondary ? <Text style={styles.secondary}>{secondary}</Text> : null}
      </View>
      {trailing ?? (showChevron ? (
        <ChevronRight size={16} strokeWidth={2.4} color={theme.colors.textMuted} />
      ) : null)}
    </Pressable>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    row: {
      minHeight: MIN_TOUCH,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    text: {
      flex: 1,
      gap: 2,
    },
    title: {
      ...typography.body,
      fontSize: 14,
      color: theme.colors.textPrimary,
    },
    secondary: {
      flexShrink: 1,
      fontSize: 12,
      fontWeight: '400',
      lineHeight: 16,
      color: theme.colors.textMuted,
    },
    danger: {
      color: theme.colors.danger,
    },
    pressed: {
      opacity: 0.7,
    },
  });
