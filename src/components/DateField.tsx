import dayjs from 'dayjs';
import { Calendar, RotateCcw, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import type { InputFocusHandler } from '@/hooks/useKeyboardScroll';
import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography, webInputReset } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { shiftISODate, toISODate } from '@/utils/dateEngine';
import type { DateInputError } from '@/utils/format';
import { formatDateInput, maskDateInput, validateDateInput } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

import { AnimatedDialog } from './AnimatedSheet';
import { DayGridPicker } from './DayGridPicker';

interface DateFieldProps {
  label: string;
  value: string;
  onChange: (iso: string) => void;
  /** Quick offsets in days from today, e.g. 0 / 7 / 30. */
  quickPicks?: readonly { label: string; offset: number }[];
  /** Reports incomplete input as well, for unsaved-draft protection. */
  onDraftChange?: (text: string) => void;
  /** Controlled raw input survives hiding and reopening an optional field. */
  draftValue?: string;
  hint?: string;
  /** Validation message shown instead of the hint. */
  error?: string | null;
  onValidityChange?: (valid: boolean) => void;
  /** Hides the native picker button (manual entry only). */
  withPicker?: boolean;
  /** Earliest selectable day, ISO date. */
  minimumDate?: string | null;
  /** ISO date the reset action restores; today when omitted. */
  defaultValue?: string;
  /** Overrides reset visibility, e.g. an optional end date that clears. */
  canReset?: boolean;
  /** Custom reset action; by default the field returns to `defaultValue`. */
  onReset?: () => void;
  /** Accessible name for the reset action. */
  resetLabel?: string;
  /** "clear" reads as removing the value, "restore" as returning to default. */
  resetIcon?: 'restore' | 'clear';
  /** Scrolls the host form to this input when it takes focus (#32). */
  onInputFocus?: InputFocusHandler;
  /**
   * Dense layout of the forms (#45): the label, the date capsule and the
   * quick chips share two tight rows instead of three loose ones.
   */
  compact?: boolean;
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
  onDraftChange,
  draftValue,
  hint,
  error,
  onValidityChange,
  withPicker = true,
  minimumDate = null,
  defaultValue,
  canReset,
  onReset,
  resetLabel,
  resetIcon = 'restore',
  onInputFocus,
  compact = false,
}: DateFieldProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [localText, setText] = useState(() => (value ? formatDateInput(value) : ''));
  const text = draftValue ?? localText;
  const [dateError, setDateError] = useState<DateInputError | null>(() => {
    const result = validateDateInput(text);
    return result.ok ? null : result.reason;
  });
  const [isPickerOpen, setPickerOpen] = useState(false);
  const lastValue = useRef(value);

  // Parents can move `value` (reset, clamped end date); mirror it without
  // clobbering a partially typed string on every keystroke.
  useEffect(() => {
    if (value === lastValue.current) {
      return;
    }
    lastValue.current = value;
    const nextText = value ? formatDateInput(value) : '';
    setText(nextText);
    onDraftChange?.(nextText);
    setDateError(null);
    onValidityChange?.(true);
  }, [onDraftChange, onValidityChange, value]);

  const commit = (next: string) => {
    setText(next);
    onDraftChange?.(next);
    const result = validateDateInput(next);
    setDateError(result.ok ? null : result.reason);
    onValidityChange?.(result.ok);
    if (result.ok) {
      lastValue.current = result.iso;
      onChange(result.iso);
    }
  };

  const commitDate = (date: Date) => {
    const iso = toISODate(date);
    setText(formatDateInput(iso));
    onDraftChange?.(formatDateInput(iso));
    setDateError(null);
    lastValue.current = iso;
    onValidityChange?.(true);
    onChange(iso);
  };

  const applyOffset = (offset: number) => {
    commitDate(dayjs(shiftISODate(todayIso, offset)).toDate());
  };

  // Reset returns to the day the form opened with, not necessarily today (#43).
  const todayIso = toISODate(dayjs().toDate());
  const defaultIso = defaultValue ?? todayIso;
  const pickerValue = dayjs(value).isValid() ? value : defaultIso;
  const showReset = canReset ?? (dateError !== null || value !== defaultIso);
  const resetLabelText = resetLabel ?? 'Вернуть дату по умолчанию';
  const reset = () => {
    hapticSelection();
    if (onReset) {
      onReset();
      return;
    }
    commitDate(dayjs(defaultIso).toDate());
  };

  const openPicker = () => {
    // A visible keyboard would cover the picker modal (#32).
    Keyboard.dismiss();
    // One custom sheet on every platform: the native dialogs render a whole
    // different control on iOS, Android and web.
    setPickerOpen(true);
  };

  const localMessage =
    dateError === 'calendar'
      ? 'Такой даты нет — проверьте день и месяц'
      : dateError === 'format'
        ? 'Введите дату как ДД.ММ.ГГГГ'
        : null;
  // A concrete input problem is more useful than the form's generic message.
  const message = localMessage ?? error ?? null;

  const labelNode = <Text style={styles.label}>{label}</Text>;

  const fieldNode = (
    <View style={[styles.field, message !== null && styles.fieldInvalid]}>
      <TextInput
        value={text}
        onChangeText={(next) => commit(maskDateInput(next))}
        placeholder="ДД.ММ.ГГГГ"
        placeholderTextColor={theme.colors.textMuted}
        keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
        autoCorrect={false}
        maxLength={10}
        accessibilityLabel={label}
        onFocus={onInputFocus}
        style={[styles.input, compact ? styles.compactInput : null]}
      />
      {showReset ? (
        <Pressable
          onPress={reset}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={resetLabelText}
          accessibilityHint={
            resetIcon === 'clear'
              ? 'Дата окончания будет убрана'
              : `Вернёт ${formatDateInput(defaultIso)}`
          }
          style={({ pressed }) => [styles.inlineIcon, pressed && styles.pressed]}
        >
          {resetIcon === 'clear' ? (
            <X size={16} color={theme.colors.textMuted} strokeWidth={2} />
          ) : (
            <RotateCcw size={16} color={theme.colors.textMuted} strokeWidth={2} />
          )}
        </Pressable>
      ) : null}
      {withPicker ? (
        <Pressable
          onPress={openPicker}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={`Выбрать ${label.toLowerCase()} в календаре`}
          style={({ pressed }) => [styles.inlineIcon, pressed && styles.pressed]}
        >
          <Calendar size={18} color={theme.colors.accent} strokeWidth={2} />
        </Pressable>
      ) : null}
    </View>
  );

  const quickRow =
    quickPicks && quickPicks.length > 0 ? (
      <View style={styles.quickRow}>
        {quickPicks.map((pick) => {
          const iso = shiftISODate(todayIso, pick.offset);
          const isSelected = value === iso;
          const isDisabled = minimumDate !== null && iso < minimumDate;
          return (
            <Pressable
              key={pick.label}
              onPress={() => applyOffset(pick.offset)}
              disabled={isDisabled}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel={pick.label}
              accessibilityState={{ selected: isSelected, disabled: isDisabled }}
              style={({ pressed }) => [
                styles.quickChip,
                isSelected && styles.quickChipSelected,
                isDisabled && styles.quickChipDisabled,
                pressed && !isDisabled && styles.pressed,
              ]}
            >
              <Text
                style={[
                  styles.quickText,
                  isSelected && styles.quickTextSelected,
                  isDisabled && styles.quickTextDisabled,
                ]}
              >
                {pick.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    ) : null;

  const messageNode =
    message !== null ? (
      <Text style={styles.error}>{message}</Text>
    ) : hint ? (
      <Text style={styles.hint}>{hint}</Text>
    ) : null;

  return (
    <View style={styles.root}>
      {labelNode}
      {/* The capsule sits left, the quick chips flow to its right on one line. */}
      <View style={styles.head}>
        {fieldNode}
        {quickRow}
      </View>
      {messageNode}

      {isPickerOpen ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setPickerOpen(false)}>
          <View style={styles.pickerOverlay}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setPickerOpen(false)}
              accessibilityRole="button"
              accessibilityLabel="Закрыть календарь"
            />
            <AnimatedDialog style={styles.pickerCard}>
              <View style={styles.pickerHeader}>
                <Text style={styles.pickerTitle}>{label}</Text>
                <Pressable
                  onPress={() => setPickerOpen(false)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Закрыть"
                  style={({ pressed }) => [styles.pickerClose, pressed && styles.pressed]}
                >
                  <X size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />
                </Pressable>
              </View>
              <DayGridPicker
                value={pickerValue}
                minimumDate={minimumDate}
                quickPicks={quickPicks?.map((pick) => {
                  const iso = shiftISODate(todayIso, pick.offset);
                  return {
                    label: pick.label,
                    date: iso,
                    disabled: minimumDate !== null && iso < minimumDate,
                  };
                })}
                onQuickPick={(iso) => {
                  commitDate(dayjs(iso).toDate());
                  setPickerOpen(false);
                }}
                onSelect={(iso) => {
                  commitDate(dayjs(iso).toDate());
                  setPickerOpen(false);
                }}
              />
              <Pressable
                onPress={() => setPickerOpen(false)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.pickerDone, pressed && styles.pressed]}
              >
                <Text style={styles.pickerDoneText}>Готово</Text>
              </Pressable>
            </AnimatedDialog>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: {
      gap: 10,
    },
    label: {
      ...typography.label,
      fontSize: 11,
      letterSpacing: 0.6,
      color: theme.colors.textSecondary,
    },
    /** One row: the date capsule left, the quick chips flow to its right. */
    head: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 8,
    },
    /** Content-sized capsule: the mask is never squeezed by a fixed width. */
    field: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 36,
      alignSelf: 'flex-start',
      flexShrink: 0,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.controlEdge,
      backgroundColor: theme.colors.controlFill,
    },
    fieldInvalid: {
      borderColor: theme.colors.danger,
    },
    /**
     * Native measures the mask itself, so a larger system font grows the
     * capsule instead of scrolling the day digit out of view. Web inputs have
     * no intrinsic width, so they keep an explicit one.
     */
    input: {
      ...(Platform.OS === 'web' ? { width: 104 } : { minWidth: 84 }),
      paddingVertical: 4,
      color: theme.colors.textPrimary,
      fontSize: 15,
      fontWeight: '600',
      letterSpacing: 0.4,
      ...webInputReset,
    },
    compactInput: {
      ...(Platform.OS === 'web' ? { width: 96 } : { minWidth: 78 }),
      fontSize: 14,
    },
    inlineIcon: {
      width: 30,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
    },
    quickRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 8,
    },
    quickChip: {
      height: 36,
      justifyContent: 'center',
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.controlEdge,
      backgroundColor: theme.colors.controlFill,
    },
    quickChipSelected: {
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.accentBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.accentSoft,
    },
    quickChipDisabled: {
      opacity: 0.45,
    },
    pressed: {
      opacity: 0.7,
    },
    quickText: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    quickTextSelected: {
      color: theme.variant === 'mono' ? theme.colors.monoTabActiveInk : theme.colors.accent,
    },
    quickTextDisabled: {
      color: theme.colors.textMuted,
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
      borderRadius: theme.variant === 'mono' ? theme.cardRadius : radius.xl,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorderStrong,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoSheet : theme.colors.sheetSurface,
      ...theme.shadows.card,
    },
    pickerTitle: {
      ...typography.headline,
      color: theme.colors.textPrimary,
    },
    pickerHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
    },
    pickerClose: {
      width: 32,
      height: 32,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.sm,
    },
    pickerDone: {
      minHeight: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accentSoft,
    },
    pickerDoneText: {
      ...typography.label,
      fontSize: 13,
      color: theme.variant === 'mono' ? theme.colors.monoPrimaryInk : theme.colors.accent,
    },
  });
