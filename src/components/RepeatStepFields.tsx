import { StyleSheet, Text, View } from 'react-native';

import type { InputFocusHandler } from '@/hooks/useKeyboardScroll';
import type { Theme } from '@/theme';
import { spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

import { AppTextInput } from './AppTextInput';
import { ChoiceChip } from './ChoiceChip';

/** Размер шага расписания `interval`, повторяется в форме платежа. */
export type RepeatUnit = 'month' | 'week' | 'day' | 'year';

const UNIT_OPTIONS: readonly { value: RepeatUnit; label: string }[] = [
  { value: 'month', label: 'Месяц' },
  { value: 'week', label: 'Неделя' },
  { value: 'day', label: 'День' },
  { value: 'year', label: 'Год' },
];

interface RepeatStepFieldsProps {
  /** Сырой ввод шага; цифры фильтруются здесь. */
  stepText: string;
  unit: RepeatUnit;
  onStepChange: (text: string) => void;
  onUnitChange: (unit: RepeatUnit) => void;
  error?: string;
  /** Прокручивает форму-хост к полю шага, когда оно получает фокус (#32). */
  onInputFocus?: InputFocusHandler;
}

/**
 * Контрол "Каждые N раз в …", общий для форм платежа и поступления. Обе
 * пишут одно и то же расписание `interval`, поэтому ввод не должен разойтись.
 * Всё лежит в одном ряду с переносом: широкие экраны получают одну строку, узкие
 * складывают чипы единиц ниже, а не прячут их за "Ещё".
 */
export function RepeatStepFields({
  stepText,
  unit,
  onStepChange,
  onUnitChange,
  error,
  onInputFocus,
}: RepeatStepFieldsProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const unitChips = UNIT_OPTIONS.map((option) => (
    <ChoiceChip
      key={option.value}
      size="md"
      label={option.label}
      selected={option.value === unit}
      accessibilityLabel={option.label}
      onPress={() => onUnitChange(option.value)}
    />
  ));

  return (
    <View style={styles.root}>
      <View style={styles.row}>
        <Text style={styles.inlineLabel}>Каждые</Text>
        <AppTextInput
          value={stepText}
          onChangeText={(text) => onStepChange(text.replace(/[^\d]/g, '').slice(0, 3))}
          placeholder="1"
          placeholderTextColor={theme.colors.textMuted}
          keyboardType="number-pad"
          accessibilityLabel="Шаг расписания"
          onFocus={onInputFocus}
          variant="inline"
          hasError={Boolean(error)}
          containerStyle={styles.stepShell}
        />
        <Text style={styles.inlineLabel}>раз в</Text>
        {unitChips}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: {
      gap: spacing.xs,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      columnGap: 6,
      rowGap: 8,
    },
    inlineLabel: {
      ...typography.body,
      fontSize: 12.5,
      color: theme.colors.textSecondary,
    },
    stepShell: {
      width: 48,
    },
    error: {
      ...typography.caption,
      fontSize: 11.5,
      fontWeight: '600',
      color: theme.colors.danger,
    },
  });
