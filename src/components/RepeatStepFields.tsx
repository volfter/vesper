import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

import { ChoiceChips, type SegmentOption } from './SegmentedControl';

/** Step size of an `interval` schedule, mirrored by the payment form. */
export type RepeatUnit = 'month' | 'week' | 'day' | 'year';

const UNIT_OPTIONS: readonly SegmentOption<RepeatUnit>[] = [
  { value: 'month', label: 'Мес.' },
  { value: 'week', label: 'Нед.' },
  { value: 'day', label: 'Дни' },
  { value: 'year', label: 'Годы' },
];

const COMPACT_UNITS: readonly RepeatUnit[] = ['month', 'week'];

interface RepeatStepFieldsProps {
  /** Raw step input; digits are filtered here. */
  stepText: string;
  unit: RepeatUnit;
  onStepChange: (text: string) => void;
  onUnitChange: (unit: RepeatUnit) => void;
  error?: string;
  /** Keeps day/year behind "Ещё" so the full form stays compact. */
  collapsible?: boolean;
}

/**
 * "Каждые N раз в …" control shared by the payment and income forms. Both
 * write the same `interval` schedule, so the input must not drift apart.
 */
export function RepeatStepFields({
  stepText,
  unit,
  onStepChange,
  onUnitChange,
  error,
  collapsible = false,
}: RepeatStepFieldsProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [showAllUnits, setShowAllUnits] = useState(
    () => !COMPACT_UNITS.includes(unit),
  );

  const visibleUnits =
    !collapsible || showAllUnits
      ? UNIT_OPTIONS
      : UNIT_OPTIONS.filter((option) => COMPACT_UNITS.includes(option.value));

  return (
    <View style={styles.root}>
      <View style={styles.inlineRow}>
        <Text style={styles.inlineLabel}>Каждые</Text>
        <View style={styles.stepShell}>
          <TextInput
            value={stepText}
            onChangeText={(text) => onStepChange(text.replace(/[^\d]/g, '').slice(0, 3))}
            placeholder="1"
            placeholderTextColor={theme.colors.textMuted}
            keyboardType="number-pad"
            accessibilityLabel="Шаг расписания"
            style={[styles.stepInput, error ? styles.inputError : null]}
          />
        </View>
        <Text style={styles.inlineLabel}>раз в</Text>
        {collapsible && showAllUnits ? (
          <Pressable
            onPress={() => setShowAllUnits(false)}
            accessibilityRole="button"
            accessibilityLabel="Скрыть дни и годы"
            style={({ pressed }) => [styles.moreButton, pressed && styles.pressed]}
          >
            <Text style={styles.moreLabel}>Меньше</Text>
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <ChoiceChips options={visibleUnits} value={unit} onChange={onUnitChange} />

      {collapsible && !showAllUnits ? (
        <Pressable
          onPress={() => setShowAllUnits(true)}
          accessibilityRole="button"
          accessibilityLabel="Показать дни, недели и годы"
          style={({ pressed }) => [styles.moreRow, pressed && styles.pressed]}
        >
          <Text style={styles.moreLabel}>Ещё: дни и годы</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: {
      gap: spacing.sm,
    },
    inlineRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    inlineLabel: {
      ...typography.body,
      fontSize: 13.5,
      color: theme.colors.textSecondary,
    },
    stepShell: {
      width: 64,
    },
    stepInput: {
      minHeight: MIN_TOUCH,
      paddingVertical: spacing.xs,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
      color: theme.colors.textPrimary,
      fontSize: 15,
      fontWeight: '600',
      textAlign: 'center',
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
    moreRow: {
      alignSelf: 'flex-start',
      justifyContent: 'center',
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.xxs,
    },
    moreButton: {
      marginLeft: 'auto',
      justifyContent: 'center',
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.xxs,
    },
    moreLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: theme.colors.accent,
    },
    pressed: {
      opacity: 0.75,
    },
  });
