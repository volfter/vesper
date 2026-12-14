import { StyleSheet, Text, TextInput, View } from 'react-native';

import type { InputFocusHandler } from '@/hooks/useKeyboardScroll';
import type { Theme } from '@/theme';
import { radius, spacing, typography, webInputReset } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

import { ChoiceChip } from './ChoiceChip';

/** Step size of an `interval` schedule, mirrored by the payment form. */
export type RepeatUnit = 'month' | 'week' | 'day' | 'year';

const UNIT_OPTIONS: readonly { value: RepeatUnit; label: string }[] = [
  { value: 'month', label: 'Месяц' },
  { value: 'week', label: 'Неделя' },
  { value: 'day', label: 'День' },
  { value: 'year', label: 'Год' },
];

interface RepeatStepFieldsProps {
  /** Raw step input; digits are filtered here. */
  stepText: string;
  unit: RepeatUnit;
  onStepChange: (text: string) => void;
  onUnitChange: (unit: RepeatUnit) => void;
  error?: string;
  /** Scrolls the host form to the step input when it takes focus (#32). */
  onInputFocus?: InputFocusHandler;
}

/**
 * "Каждые N раз в …" control shared by the payment and income forms. Both
 * write the same `interval` schedule, so the input must not drift apart.
 * Everything sits in one wrapping row: wide screens get a single line, narrow
 * ones fold the unit chips underneath instead of hiding them behind "Ещё".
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
        <View style={styles.stepShell}>
          <TextInput
            value={stepText}
            onChangeText={(text) => onStepChange(text.replace(/[^\d]/g, '').slice(0, 3))}
            placeholder="1"
            placeholderTextColor={theme.colors.textMuted}
            keyboardType="number-pad"
            accessibilityLabel="Шаг расписания"
            onFocus={onInputFocus}
            style={[styles.stepInput, error ? styles.inputError : null]}
          />
        </View>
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
    stepInput: {
      height: 36,
      minHeight: 36,
      paddingVertical: 4,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
      color: theme.colors.textPrimary,
      fontSize: 14,
      fontWeight: '600',
      textAlign: 'center',
      ...webInputReset,
    },
    inputError: {
      borderColor: theme.colors.danger,
    },
    error: {
      ...typography.caption,
      fontSize: 11.5,
      fontWeight: '600',
      color: theme.colors.danger,
    },
  });
