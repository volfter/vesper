import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import dayjs from 'dayjs';
import { CalendarDays } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { toISODate } from '@/utils/dateEngine';
import { formatDateInput, parseDateInput } from '@/utils/format';

import { DayGridPicker } from './DayGridPicker';

interface DateFieldProps {
  label: string;
  value: string;
  onChange: (iso: string) => void;
  /** Quick offsets in days from today, e.g. 0 / 7 / 30. */
  quickPicks?: readonly { label: string; offset: number }[];
  hint?: string;
  /** Validation message shown instead of the hint. */
  error?: string | null;
  onValidityChange?: (valid: boolean) => void;
  /** Hides the native picker button (manual entry only). */
  withPicker?: boolean;
  /** Earliest selectable day, ISO date. */
  minimumDate?: string | null;
}

/**
 * Date entry with a native picker (#10) and manual "ДД.ММ.ГГГГ" as a fallback.
 * The text stays local so partially typed dates are visible; the parent only
 * receives fully parsed ISO dates.
 */
export function DateField({
  label,
  value,
  onChange,
  quickPicks,
  hint,
  error,
  onValidityChange,
  withPicker = true,
  minimumDate = null,
}: DateFieldProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [text, setText] = useState(() => formatDateInput(value));
  const [isValid, setValid] = useState(true);
  const [isPickerOpen, setPickerOpen] = useState(false);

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

  const commitDate = (date: Date) => {
    const iso = toISODate(date);
    setText(formatDateInput(iso));
    setValid(true);
    onValidityChange?.(true);
    onChange(iso);
  };

  const applyOffset = (offset: number) => {
    commitDate(dayjs().add(offset, 'day').toDate());
  };

  const openPicker = () => {
    const initial = dayjs(value).toDate();
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: initial,
        mode: 'date',
        onChange: (event, date) => {
          if (event.type === 'set' && date) {
            commitDate(date);
          }
        },
        minimumDate: minimumDate ? dayjs(minimumDate).toDate() : undefined,
      });
      return;
    }
    // iOS shows the inline native picker in the modal below; web has no native
    // build, so the same modal hosts `DayGridPicker` instead (#22).
    setPickerOpen(true);
  };

  const message = error ?? (!isValid ? 'Дата в формате ДД.ММ.ГГГГ' : null);

  return (
    <View style={styles.root}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.row}>
        <TextInput
          value={text}
          onChangeText={commit}
          placeholder="ДД.ММ.ГГГГ"
          placeholderTextColor={theme.colors.textMuted}
          keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
          autoCorrect={false}
          maxLength={10}
          accessibilityLabel={label}
          style={[styles.input, message !== null && styles.inputInvalid]}
        />
        {withPicker ? (
          <Pressable
            onPress={openPicker}
            accessibilityRole="button"
            accessibilityLabel={`Выбрать ${label.toLowerCase()} в календаре`}
            style={({ pressed }) => [styles.pickerButton, pressed && styles.pressed]}
          >
            <CalendarDays size={18} color={theme.colors.accent} strokeWidth={2.2} />
          </Pressable>
        ) : null}
      </View>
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
      {message !== null ? (
        <Text style={styles.error}>{message}</Text>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}

      {isPickerOpen ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setPickerOpen(false)}>
          <View style={styles.pickerOverlay}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setPickerOpen(false)}
              accessibilityRole="button"
              accessibilityLabel="Закрыть календарь"
            />
            <View style={styles.pickerCard}>
              <Text style={styles.pickerTitle}>{label}</Text>
              {Platform.OS === 'web' ? (
                <DayGridPicker
                  value={value}
                  minimumDate={minimumDate}
                  onSelect={(iso) => {
                    commitDate(dayjs(iso).toDate());
                    setPickerOpen(false);
                  }}
                />
              ) : (
                <DateTimePicker
                  value={dayjs(value).toDate()}
                  mode="date"
                  display="inline"
                  themeVariant={theme.isDark ? 'dark' : 'light'}
                  accentColor={theme.colors.accent}
                  minimumDate={minimumDate ? dayjs(minimumDate).toDate() : undefined}
                  onChange={(event, date) => {
                    if (event.type === 'set' && date) {
                      commitDate(date);
                      setPickerOpen(false);
                    }
                  }}
                />
              )}
              <Pressable
                onPress={() => setPickerOpen(false)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.pickerDone, pressed && styles.pressed]}
              >
                <Text style={styles.pickerDoneText}>Готово</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: {
      gap: spacing.xs,
    },
    label: {
      ...typography.label,
      fontSize: 11,
      letterSpacing: 0.6,
      color: theme.colors.textSecondary,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: spacing.xs,
    },
    input: {
      flex: 1,
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
      color: theme.colors.textPrimary,
      fontSize: 15,
      fontWeight: '600',
      letterSpacing: 0.4,
    },
    inputInvalid: {
      borderColor: theme.colors.danger,
    },
    pickerButton: {
      width: MIN_TOUCH,
      minHeight: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    quickRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.xs,
    },
    quickChip: {
      minHeight: MIN_TOUCH,
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    pressed: {
      opacity: 0.7,
    },
    quickText: {
      fontSize: 11.5,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    error: {
      ...typography.caption,
      fontSize: 11.5,
      color: theme.colors.danger,
    },
    hint: {
      ...typography.caption,
      fontSize: 11.5,
      lineHeight: 15,
      color: theme.colors.textMuted,
    },
    pickerOverlay: {
      flex: 1,
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
      backgroundColor: theme.colors.overlay,
    },
    pickerCard: {
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: theme.colors.glassBorderStrong,
      backgroundColor: theme.colors.sheetSurface,
      ...theme.shadows.card,
    },
    pickerTitle: {
      ...typography.headline,
      color: theme.colors.textPrimary,
    },
    pickerDone: {
      minHeight: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
      backgroundColor: theme.colors.accentSoft,
    },
    pickerDoneText: {
      ...typography.label,
      fontSize: 13,
      color: theme.colors.accent,
    },
  });
