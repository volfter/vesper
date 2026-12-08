import { Trash2, X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import {
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeyboardScroll } from '@/hooks/useKeyboardScroll';
import type { Theme } from '@/theme';
import { MIN_TOUCH, glassBackdropFilter, radius, spacing, typography, webInputReset } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment, PaymentFormValues, RepeatMode } from '@/types';
import { digitsOnly, formatDateInput, parseAmountInput, validateDateInput } from '@/utils/format';
import { paymentScheduleValues } from '@/utils/paymentValues';
import { hapticImpactLight, hapticWarning } from '@/utils/haptics';

import { AppSwitch } from './AppSwitch';
import { ConfirmDialog } from './ConfirmDialog';
import { DateField } from './DateField';
import { GlassBackdrop } from './GlassSurface';
import { KeyboardAwareView } from './KeyboardAwareView';
import { RepeatStepFields, type RepeatUnit } from './RepeatStepFields';

/** Name a receipt gets when the user leaves the field empty. */
export const DEFAULT_INCOME_TITLE = 'Зачисление';

const QUICK_DATES = [
  { label: 'Сегодня', offset: 0 },
  { label: 'Завтра', offset: 1 },
  { label: '+7 дн.', offset: 7 },
] as const;

interface IncomeFormSheetProps {
  /** `null` opens the form in create mode. */
  initialIncome: Payment | null;
  /** Pre-selected date for new receipts (picked day or today). */
  defaultDate: string;
  /** Starting regularity for new receipts; the add menu decides it. */
  initialRepeat?: RepeatMode;
  onClose: () => void;
  onSubmit: (values: PaymentFormValues) => void;
  /** Only present when an existing receipt is being edited. */
  onDelete: (() => void) | null;
}

interface FormErrors {
  amount?: string;
  step?: string;
  date?: string;
}

function initialRepeat(income: Payment | null, fallback: RepeatMode): RepeatMode {
  if (income === null) {
    return fallback;
  }
  return income.scheduleType === 'once' ? 'once' : 'recurring';
}

function initialUnit(income: Payment | null): RepeatUnit {
  if (income === null || income.scheduleType === 'once') {
    return 'month';
  }
  return income.scheduleType === 'monthly_date' ? 'month' : income.intervalUnit;
}

function initialStep(income: Payment | null): number {
  if (income === null || income.scheduleType !== 'interval') {
    return 1;
  }
  return Math.max(1, income.intervalValue);
}

/**
 * Receipt form ("поступление"): the date is the main field, the name and the
 * sum are optional — an empty name becomes "Зачисление" and an empty sum just
 * marks the money without a figure. `remindOnDate` nudges on the receipt day
 * itself. Editing keeps the same entry, only the money direction is fixed.
 */
export function IncomeFormSheet({
  initialIncome,
  defaultDate,
  initialRepeat: startingRepeat = 'once',
  onClose,
  onSubmit,
  onDelete,
}: IncomeFormSheetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const isEditing = initialIncome !== null;

  const [title, setTitle] = useState(() => {
    const stored = initialIncome?.title ?? '';
    return stored === DEFAULT_INCOME_TITLE ? '' : stored;
  });
  const [amountText, setAmountText] = useState(() =>
    initialIncome?.amount !== null && initialIncome?.amount !== undefined
      ? String(initialIncome.amount)
      : '',
  );
  // The "+" menu and the widget row decide the regularity; the form never
  // re-asks it (#46).
  const repeat = initialRepeat(initialIncome, startingRepeat);
  const [unit, setUnit] = useState<RepeatUnit>(() => initialUnit(initialIncome));
  const [stepText, setStepText] = useState(() => String(initialStep(initialIncome)));
  const [date, setDate] = useState(initialIncome?.startDate ?? defaultDate);
  const [dateText, setDateText] = useState(() => formatDateInput(date));
  const [remindOnDate, setRemindOnDate] = useState(initialIncome?.remindOnDate ?? false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [isConfirmOpen, setConfirmOpen] = useState(false);
  /** The whole sum line focuses the digits, not just the rendered text. */
  const amountInputRef = useRef<TextInputInstance>(null);
  const { ref: scrollRef, onInputFocus } = useKeyboardScroll();

  const trimmedTitle = title.trim();
  const amountValue = parseAmountInput(amountText);
  const step = Number(stepText);

  const draft = { title, amountText, repeat, unit, stepText, dateText, remindOnDate };

  const buildValues = (): PaymentFormValues => {
    return {
      kind: 'income',
      title: trimmedTitle === '' ? DEFAULT_INCOME_TITLE : trimmedTitle,
      category: undefined,
      amount: amountValue,
      variance: null,
      isApproximate: false,
      ...paymentScheduleValues({
        repeat, unit, stepText,
        dayOfMonthText: initialIncome?.dayOfMonth == null ? '' : String(initialIncome.dayOfMonth),
      }, date),
      startDate: date,
      endDate: repeat === 'once' ? null : initialIncome?.endDate ?? null,
      isActive: initialIncome?.isActive ?? true,
      remindOnDate,
      remindEnabled: initialIncome?.remindEnabled ?? false,
      remindDaysBefore: initialIncome?.remindDaysBefore ?? 3,
    };
  };

  const [baseline] = useState(() => JSON.stringify(draft));
  // Raw input includes incomplete dates and steps, not only saved values.
  const isDirty = JSON.stringify(draft) !== baseline;

  const validate = (): FormErrors => {
    const next: FormErrors = {};
    if (amountText.trim() !== '' && (amountValue === null || amountValue <= 0)) {
      next.amount = 'Сумма должна быть больше нуля';
    }
    const parsedDate = validateDateInput(dateText);
    if (!parsedDate.ok) {
      next.date = 'Введите дату в формате ДД.ММ.ГГГГ';
    } else if (repeat === 'recurring' && initialIncome?.endDate &&
      parsedDate.iso > initialIncome.endDate) {
      next.date = 'Дата начала позже даты окончания';
    }
    if (repeat === 'recurring' && (!Number.isInteger(step) || step < 1)) {
      next.step = 'Шаг должен быть не меньше 1';
    }
    return next;
  };

  const requestClose = () => {
    if (!isDirty) {
      onClose();
      return;
    }
    Keyboard.dismiss();
    setConfirmOpen(true);
  };

  const handleSave = () => {
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      hapticWarning();
      return;
    }
    hapticImpactLight();
    onSubmit(buildValues());
  };

  return (
    <Modal visible transparent animationType="slide" statusBarTranslucent onRequestClose={requestClose}>
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={requestClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть форму поступления"
        />

        <KeyboardAwareView style={styles.keyboard} pointerEvents="box-none">
          <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.xl) }]}>
            <GlassBackdrop tone="sheet" radius={theme.sheetRadius} />
            <View style={styles.header}>
              <View style={styles.headerText}>
                <Text style={styles.overline}>
                  {isEditing ? 'РЕДАКТИРОВАНИЕ' : 'НОВОЕ ПОСТУПЛЕНИЕ'}
                </Text>
                <Text style={styles.sheetTitle}>
                  {isEditing ? 'Изменить поступление' : 'Добавить поступление'}
                </Text>
              </View>
              <Pressable
                onPress={requestClose}
                accessibilityRole="button"
                accessibilityLabel="Закрыть"
                style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
              >
                <X size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />
              </Pressable>
            </View>

            <ScrollView
              ref={scrollRef}
              style={styles.scroll}
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {/* Two open lines: the name and the sum share one underline (#45). */}
              <View style={styles.hero}>
                <View style={styles.heroField}>
                  <TextInput
                    value={title}
                    onChangeText={(text) => {
                      setTitle(text);
                    }}
                    placeholder="Название поступления, например Зарплата"
                    placeholderTextColor={theme.colors.textMuted}
                    maxLength={64}
                    autoCorrect={false}
                    accessibilityLabel="Название поступления"
                    onFocus={onInputFocus}
                    style={styles.heroTitleInput}
                  />
                </View>

                <View style={[styles.heroField, errors.amount ? styles.heroFieldInvalid : null]}>
                  {/* The hit area spans the whole line, so any tap opens the
                      keyboard instead of only the rendered digits. */}
                  <Pressable
                    onPress={() => amountInputRef.current?.focus()}
                    style={styles.amountHit}
                    accessible={false}
                  >
                    <TextInput
                      ref={amountInputRef}
                      value={amountText}
                      onChangeText={(text) => {
                        setAmountText(digitsOnly(text, 9));
                        if (errors.amount) {
                          setErrors((current) => ({ ...current, amount: undefined }));
                        }
                      }}
                      placeholder="0"
                      placeholderTextColor={theme.colors.textMuted}
                      keyboardType="number-pad"
                      accessibilityLabel="Сумма поступления"
                      onFocus={onInputFocus}
                      style={[
                        styles.heroAmountInput,
                        { width: Math.max(amountText.length * 17 + 16, 96) },
                      ]}
                    />
                    <Text style={styles.heroCurrency}>₽</Text>
                  </Pressable>
                </View>
                {errors.amount ? <Text style={styles.error}>{errors.amount}</Text> : null}
              </View>

              <DateField
                label={repeat === 'once' ? 'Дата поступления' : 'Первое поступление'}
                value={date}
                onChange={(iso) => {
                  setDate(iso);
                }}
                draftValue={dateText}
                onDraftChange={setDateText}
                quickPicks={QUICK_DATES}
                defaultValue={defaultDate}
                onInputFocus={onInputFocus}
                error={errors.date}
                compact
              />

              {repeat === 'recurring' ? (
                <View style={styles.section}>
                  <Text style={styles.fieldLabel}>Регулярность</Text>
                  {isEditing ? (
                    <View style={styles.typeRow}>
                      <Text style={styles.typeValue}>Повторяющееся</Text>
                    </View>
                  ) : null}
                  <RepeatStepFields
                    stepText={stepText}
                    unit={unit}
                    error={errors.step}
                    onInputFocus={onInputFocus}
                    onStepChange={(text) => {
                      setStepText(text);
                      if (errors.step) {
                        setErrors((current) => ({ ...current, step: undefined }));
                      }
                    }}
                    onUnitChange={(value) => {
                      setUnit(value);
                    }}
                  />
                </View>
              ) : null}

              <View style={styles.section}>
                <View style={styles.switchRow}>
                  <View style={styles.switchText}>
                    <Text style={styles.switchTitle}>Напомнить в день поступления</Text>
                  </View>
                  <AppSwitch
                    value={remindOnDate}
                    onValueChange={(value) => {
                      setRemindOnDate(value);
                    }}
                    accessibilityLabel="Напомнить в день поступления"
                  />
                </View>
              </View>
            </ScrollView>

            <View style={styles.footer}>
              <Pressable
                onPress={handleSave}
                accessibilityRole="button"
                accessibilityLabel={isEditing ? 'Сохранить поступление' : 'Добавить поступление'}
                style={({ pressed }) => [styles.saveButton, pressed && styles.pressed]}
              >
                <Text style={styles.saveText}>
                  {isEditing ? 'Сохранить' : 'Добавить поступление'}
                </Text>
              </Pressable>

              {onDelete ? (
                <Pressable
                  onPress={() => {
                    hapticImpactLight();
                    onDelete();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Удалить поступление"
                  style={({ pressed }) => [styles.deleteButton, pressed && styles.pressed]}
                >
                  <Trash2 size={14} color={theme.colors.danger} strokeWidth={2.2} />
                  <Text style={styles.deleteText}>Удалить поступление</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </KeyboardAwareView>

        <ConfirmDialog
          visible={isConfirmOpen}
          title="Отменить изменения?"
          message="Введённые данные не сохранятся."
          cancelLabel="Продолжить"
          confirmLabel="Не сохранять"
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => {
            setConfirmOpen(false);
            onClose();
          }}
        />
      </View>
    </Modal>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: theme.colors.overlay,
    },
    keyboard: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    sheet: {
      maxHeight: '92%',
      borderTopLeftRadius: theme.sheetRadius,
      borderTopRightRadius: theme.sheetRadius,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorderStrong,
      /* Monochrome panes are matte graphite; glass stays transparent. */
      backgroundColor:
        theme.variant === 'mono'
          ? theme.colors.monoSheet
          : theme.variant === 'glass'
            ? 'transparent'
            : theme.colors.sheetSurface,
      overflow: 'hidden',
      ...glassBackdropFilter(theme, theme.sheetBackdropBlur),
      ...theme.shadows.card,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
      paddingHorizontal: 22,
      paddingTop: 20,
      paddingBottom: 0,
      marginBottom: 20,
    },
    headerText: {
      flex: 1,
      gap: 2,
    },
    overline: {
      ...typography.overline,
      fontSize: 10,
      letterSpacing: 1.2,
      color: theme.colors.textMuted,
    },
    sheetTitle: {
      ...typography.headline,
      fontSize: 19,
      color: theme.colors.textPrimary,
    },
    closeButton: {
      width: 32,
      height: 32,
      borderRadius: radius.xs,
      alignItems: 'center',
      justifyContent: 'center',
    },
    scroll: {
      flexGrow: 0,
      flexShrink: 1,
    },
    scrollContent: {
      gap: 22,
      paddingHorizontal: 22,
      paddingTop: 0,
      paddingBottom: 24,
    },
    /* ---------- Hero: the name and the sum are two open underline lines ---------- */
    hero: {
      gap: 14,
      paddingBottom: 2,
    },
    /** Open row: no frame, only the hairline that closes the line. */
    heroField: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
      backgroundColor: 'transparent',
    },
    heroFieldInvalid: {
      borderBottomColor: theme.colors.danger,
    },
    heroTitleInput: {
      flex: 1,
      minWidth: 0,
      paddingHorizontal: 0,
      paddingVertical: 4,
      fontSize: 18,
      fontWeight: '600',
      color: theme.colors.textPrimary,
      ...webInputReset,
    },
    /** The sum keeps a real hit width, so the caret is never squeezed to "0". */
    heroAmountInput: {
      flexGrow: 0,
      flexShrink: 0,
      minWidth: 96,
      paddingHorizontal: 0,
      paddingVertical: 4,
      fontSize: 26,
      fontWeight: '700',
      letterSpacing: -0.4,
      color: theme.colors.textPrimary,
      ...webInputReset,
    },
    heroCurrency: {
      fontSize: 22,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    /** Whole line left of the edge: a tap here focuses the input. */
    amountHit: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    section: {
      gap: 10,
    },
    fieldLabel: {
      ...typography.label,
      fontSize: 11,
      letterSpacing: 0.6,
      color: theme.colors.textSecondary,
    },
    error: {
      ...typography.caption,
      fontSize: 11.5,
      fontWeight: '600',
      color: theme.colors.danger,
    },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 40,
    },
    typeRow: {
      gap: 2,
    },
    typeValue: {
      ...typography.body,
      fontSize: 14,
      color: theme.colors.textPrimary,
    },
    switchText: {
      flex: 1,
      gap: 2,
    },
    switchTitle: {
      ...typography.body,
      fontSize: 14,
      color: theme.colors.textPrimary,
    },
    footer: {
      gap: spacing.xxs,
      paddingHorizontal: 22,
      paddingTop: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.divider,
      backgroundColor:
        theme.variant === 'mono'
          ? theme.colors.monoSheet
          : theme.variant === 'glass'
            ? 'transparent'
            : theme.colors.backgroundElevated,
    },
    saveButton: {
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accent,
    },
    saveText: {
      fontSize: 15,
      fontWeight: '600',
      letterSpacing: 0.2,
      color: theme.variant === 'mono' ? theme.colors.monoPrimaryInk : theme.colors.textOnAccent,
    },
    deleteButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      minHeight: MIN_TOUCH,
      borderRadius: radius.pill,
    },
    deleteText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.colors.danger,
    },
    pressed: {
      opacity: 0.75,
    },
  });
