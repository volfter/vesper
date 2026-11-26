import dayjs from 'dayjs';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, radius, spacing, typography } from '@/theme';
import { toISODate } from '@/utils/dateEngine';
import { formatDateInput, parseDateInput } from '@/utils/format';

interface DateFieldProps {
  label: string;
  value: string;
  onChange: (iso: string) => void;
  /** Quick offsets in days from today, e.g. 0 / 7 / 30. */
  quickPicks?: readonly { label: string; offset: number }[];
  hint?: string;
  onValidityChange?: (valid: boolean) => void;
}

/**
 * Manual date entry ("ДД.ММ.ГГГГ") with optional quick picks.
 * The text stays local so partially typed dates are visible; the parent only
 * receives fully parsed ISO dates.
 */
export function DateField({
  label,
  value,
  onChange,
  quickPicks,
  hint,
  onValidityChange,
}: DateFieldProps) {
  const [text, setText] = useState(() => formatDateInput(value));
  const [isValid, setValid] = useState(true);

  const commit = (next: string) => {
    setText(next);
    const iso = parseDateInput(next);
    const valid = iso !== null;
    setValid(valid);
    onValidityChange?.(valid);
    if (iso !== null) {
      onChange(iso);
    }
  };

  const applyOffset = (offset: number) => {
    const iso = toISODate(dayjs().add(offset, 'day'));
    setText(formatDateInput(iso));
    setValid(true);
    onValidityChange?.(true);
    onChange(iso);
  };

  return (
    <View style={styles.root}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={text}
        onChangeText={commit}
        placeholder="ДД.ММ.ГГГГ"
        placeholderTextColor={colors.textMuted}
        keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
        autoCorrect={false}
        maxLength={10}
        accessibilityLabel={label}
        style={[styles.input, !isValid && styles.inputInvalid]}
      />
      {quickPicks && quickPicks.length > 0 ? (
        <View style={styles.quickRow}>
          {quickPicks.map((pick) => (
            <Pressable
              key={pick.label}
              onPress={() => applyOffset(pick.offset)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.quickChip, pressed && styles.pressed]}
            >
              <Text style={styles.quickText}>{pick.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {!isValid ? (
        <Text style={styles.error}>Дата в формате ДД.ММ.ГГГГ</Text>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.xs,
  },
  label: {
    ...typography.label,
    fontSize: 11,
    letterSpacing: 0.6,
  },
  input: {
    height: 42,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  inputInvalid: {
    borderColor: colors.danger,
  },
  quickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  quickChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  pressed: {
    opacity: 0.7,
  },
  quickText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  error: {
    ...typography.caption,
    fontSize: 11.5,
    color: colors.danger,
  },
  hint: {
    ...typography.caption,
    fontSize: 11.5,
    lineHeight: 15,
  },
});
