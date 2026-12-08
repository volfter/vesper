import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { InputFocusHandler } from '@/hooks/useKeyboardScroll';
import type { Theme } from '@/theme';
import { radius, spacing, typography, webInputReset } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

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
  const unitChips = UNIT_OPTIONS.map((option) => {
    const isActive = option.value === unit;
    return (
      <Pressable
        key={option.value}
        onPress={() => {
          hapticSelection();
          onUnitChange(option.value);
        }}
        accessibilityRole="button"
        accessibilityLabel={option.label}
        accessibilityState={{ selected: isActive }}
        hitSlop={4}
        style={({ pressed }) => [
          styles.chip,
          isActive && styles.chipActive,
          pressed && styles.pressed,
        ]}
      >
        <Text style={[styles.chipLabel, isActive && styles.chipLabelActive]}>
          {option.label}
        </Text>
      </Pressable>
    );
  });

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
      minHeight: 34,
      paddingVertical: 4,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: theme.colors.controlEdge,
      backgroundColor: theme.colors.controlFill,
      color: theme.colors.textPrimary,
      fontSize: 14,
      fontWeight: '600',
      textAlign: 'center',
      ...webInputReset,
    },
    inputError: {
      borderColor: theme.colors.danger,
    },
    /** Compact chip: keeps the whole schedule on one baseline. */
    chip: {
      height: 30,
      justifyContent: 'center',
      paddingHorizontal: 10,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.chipBorder,
      backgroundColor: theme.colors.chipSurface,
    },
    chipActive: {
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.chipActiveBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.chipActiveSurface,
    },
    chipLabel: {
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.colors.chipText,
    },
    chipLabelActive: {
      color: theme.variant === 'mono' ? theme.colors.monoTabActiveInk : theme.colors.chipActiveText,
      fontWeight: '700',
    },
    error: {
      ...typography.caption,
      fontSize: 11.5,
      fontWeight: '600',
      color: theme.colors.danger,
    },
    pressed: {
      opacity: 0.75,
    },
  });
