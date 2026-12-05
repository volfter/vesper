import dayjs from 'dayjs';
import { LinearGradient } from 'expo-linear-gradient';
import { Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type {
  IntervalUnit,
  Payment,
  PaymentFormValues,
  RepeatMode,
  ScheduleType,
} from '@/types';
import { confirmAction } from '@/utils/confirm';
import { parseAmountInput } from '@/utils/format';
import { hapticImpactLight, hapticWarning } from '@/utils/haptics';

import { DateField } from './DateField';
import { RepeatStepFields, type RepeatUnit } from './RepeatStepFields';
import { SegmentedControl, type SegmentOption } from './SegmentedControl';

/** Name a receipt gets when the user leaves the field empty. */
export const DEFAULT_INCOME_TITLE = 'Зачисление';

const REPEAT_OPTIONS: readonly SegmentOption<RepeatMode>[] = [
  { value: 'once', label: 'Разовое' },
  { value: 'recurring', label: 'Повторяющееся' },
];

const QUICK_DATES = [
  { label: 'Сегодня', offset: 0 },
  { label: 'Завтра', offset: 1 },
  { label: '+7 дней', offset: 7 },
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

function digitsOnly(text: string, limit: number): string {
  return text.replace(/[^\d]/g, '').slice(0, limit);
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
  const [repeat, setRepeat] = useState<RepeatMode>(() =>
    initialRepeat(initialIncome, startingRepeat),
  );
  const [unit, setUnit] = useState<RepeatUnit>(() => initialUnit(initialIncome));
  const [stepText, setStepText] = useState(() => String(initialStep(initialIncome)));
  const [date, setDate] = useState(initialIncome?.startDate ?? defaultDate);
  const [isDateValid, setDateValid] = useState(true);
  const [remindOnDate, setRemindOnDate] = useState(initialIncome?.remindOnDate ?? false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [isDirtyNow, setDirtyNow] = useState(false);

  const trimmedTitle = title.trim();
  const amountValue = parseAmountInput(amountText);
  const step = Number(stepText);

  const resolveScheduleType = (): ScheduleType => {
    if (repeat === 'once') {
      return 'once';
    }
    return unit === 'month' && step === 1 ? 'monthly_date' : 'interval';
  };

  const buildValues = (): PaymentFormValues => {
    const scheduleType = resolveScheduleType();
    return {
      kind: 'income',
      title: trimmedTitle === '' ? DEFAULT_INCOME_TITLE : trimmedTitle,
      category: undefined,
      amount: amountValue,
      variance: null,
      isApproximate: false,
      scheduleType,
      dayOfMonth: scheduleType === 'monthly_date' ? dayjs(date).date() : null,
      intervalValue: scheduleType === 'interval' ? Math.max(1, Math.trunc(step) || 1) : 1,
      intervalUnit: (scheduleType === 'interval' ? unit : 'month') as IntervalUnit,
      startDate: date,
      endDate: null,
      isActive: initialIncome?.isActive ?? true,
      remindOnDate,
    };
  };

  const [baseline] = useState(() => JSON.stringify(buildValues()));
  const isDirty = isDirtyNow || JSON.stringify(buildValues()) !== baseline;

  const validate = (): FormErrors => {
    const next: FormErrors = {};
    if (amountText.trim() !== '' && (amountValue === null || amountValue <= 0)) {
      next.amount = 'Сумма должна быть больше нуля';
    }
    if (!isDateValid) {
      next.date = 'Введите дату в формате ДД.ММ.ГГГГ';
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
    void confirmAction({
      title: 'Отменить изменения?',
      message: 'Введённые данные не сохранятся.',
      confirmLabel: 'Не сохранять',
      cancelLabel: 'Продолжить',
      destructive: true,
    }).then((confirmed) => {
      if (confirmed) {
        onClose();
      }
    });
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

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.keyboard}
        >
          <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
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
              style={styles.scroll}
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <DateField
                label={repeat === 'once' ? 'Дата поступления' : 'Первое поступление'}
                value={date}
                onChange={(iso) => {
                  setDate(iso);
                  setDirtyNow(true);
                }}
                onValidityChange={setDateValid}
                quickPicks={QUICK_DATES}
                error={errors.date}
                hint="В одном месяце можно добавить сколько угодно поступлений"
              />

              <View style={styles.section}>
                <Text style={styles.fieldLabel}>Название</Text>
                <TextInput
                  value={title}
                  onChangeText={(text) => {
                    setTitle(text);
                    setDirtyNow(true);
                  }}
                  placeholder={DEFAULT_INCOME_TITLE}
                  placeholderTextColor={theme.colors.textMuted}
                  maxLength={64}
                  autoCorrect={false}
                  accessibilityLabel="Название поступления"
                  style={styles.input}
                />
                <Text style={styles.hint}>
                  Необязательно: пустое поле сохранится как «{DEFAULT_INCOME_TITLE}»
                </Text>
              </View>

              <View style={styles.section}>
                <Text style={styles.fieldLabel}>Сумма</Text>
                <View style={[styles.inputShell, errors.amount ? styles.inputError : null]}>
                  <TextInput
                    value={amountText}
                    onChangeText={(text) => {
                      setAmountText(digitsOnly(text, 9));
                      setDirtyNow(true);
                      if (errors.amount) {
                        setErrors((current) => ({ ...current, amount: undefined }));
                      }
                    }}
                    placeholder="Можно оставить пустым"
                    placeholderTextColor={theme.colors.textMuted}
                    keyboardType="number-pad"
                    accessibilityLabel="Сумма поступления"
                    style={[styles.input, styles.inputBare]}
                  />
                  <Text style={styles.inputSuffix}>₽</Text>
                </View>
                {errors.amount ? <Text style={styles.error}>{errors.amount}</Text> : null}
                <Text style={styles.hint}>
                  {amountValue === null
                    ? 'Без суммы поступление не войдёт в денежные итоги'
                    : 'Сумму можно уточнить позже в ленте'}
                </Text>
              </View>

              <View style={styles.section}>
                <Text style={styles.fieldLabel}>Регулярность</Text>
                <SegmentedControl
                  options={REPEAT_OPTIONS}
                  value={repeat}
                  onChange={(value) => {
                    setRepeat(value);
                    setDirtyNow(true);
                    setErrors({});
                  }}
                />

                {repeat === 'recurring' ? (
                  <RepeatStepFields
                    stepText={stepText}
                    unit={unit}
                    error={errors.step}
                    onStepChange={(text) => {
                      setStepText(text);
                      setDirtyNow(true);
                      if (errors.step) {
                        setErrors((current) => ({ ...current, step: undefined }));
                      }
                    }}
                    onUnitChange={(value) => {
                      setUnit(value);
                      setDirtyNow(true);
                    }}
                  />
                ) : null}
              </View>

              <View style={styles.section}>
                <View style={styles.switchRow}>
                  <View style={styles.switchText}>
                    <Text style={styles.switchTitle}>Напомнить в день поступления</Text>
                    <Text style={styles.hint}>
                      Уведомление придёт в день поступления, если напоминания включены в
                      настройках
                    </Text>
                  </View>
                  <Switch
                    value={remindOnDate}
                    onValueChange={(value) => {
                      setRemindOnDate(value);
                      setDirtyNow(true);
                    }}
                    trackColor={{ true: theme.colors.accent, false: theme.colors.glassStrong }}
                    thumbColor={theme.colors.textPrimary}
                  />
                </View>
              </View>
            </ScrollView>

            <View style={styles.footer}>
              <Pressable
                onPress={handleSave}
                accessibilityRole="button"
                accessibilityLabel={isEditing ? 'Сохранить поступление' : 'Добавить поступление'}
                style={({ pressed }) => [styles.saveWrap, pressed && styles.pressed]}
              >
                <LinearGradient
                  colors={theme.gradients.accent}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.saveButton}
                >
                  <Text style={styles.saveText}>
                    {isEditing ? 'Сохранить' : 'Добавить поступление'}
                  </Text>
                </LinearGradient>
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
        </KeyboardAvoidingView>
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
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      borderWidth: 1,
      borderColor: theme.colors.glassBorderStrong,
      backgroundColor: theme.colors.sheetSurface,
      overflow: 'hidden',
      ...theme.shadows.card,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: spacing.xs,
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
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    scroll: {
      flexGrow: 0,
      flexShrink: 1,
    },
    scrollContent: {
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.xs,
      paddingBottom: spacing.md,
    },
    section: {
      gap: spacing.sm,
    },
    fieldLabel: {
      ...typography.label,
      fontSize: 11,
      letterSpacing: 0.6,
      color: theme.colors.textSecondary,
    },
    input: {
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
    },
    inputError: {
      borderColor: theme.colors.danger,
    },
    inputShell: {
      minHeight: MIN_TOUCH,
      flexDirection: 'row',
      alignItems: 'center',
      paddingLeft: spacing.sm,
      paddingRight: spacing.sm,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    inputBare: {
      flex: 1,
      // Without `minWidth: 0` the input's intrinsic width pushes the ₽ suffix
      // past the shell border on web.
      minWidth: 0,
      minHeight: MIN_TOUCH - 2,
      paddingHorizontal: spacing.xxs,
      paddingVertical: 0,
      borderWidth: 0,
      backgroundColor: 'transparent',
      fontSize: 16,
    },
    inputSuffix: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textMuted,
      marginLeft: 2,
      flexShrink: 0,
    },
    hint: {
      ...typography.caption,
      fontSize: 11.5,
      lineHeight: 15,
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
      minHeight: MIN_TOUCH,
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
      gap: spacing.xs,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.divider,
      backgroundColor: theme.colors.backgroundElevated,
    },
    saveWrap: {
      borderRadius: radius.pill,
      overflow: 'hidden',
      ...theme.shadows.pill,
    },
    saveButton: {
      minHeight: MIN_TOUCH + 2,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.xs,
    },
    saveText: {
      fontSize: 14.5,
      fontWeight: '800',
      letterSpacing: 0.2,
      color: theme.colors.textOnAccent,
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
