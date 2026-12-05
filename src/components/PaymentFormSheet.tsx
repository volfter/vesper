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
  ScheduleType,
} from '@/types';
import { CATEGORY_PRESETS } from '@/utils/categories';
import { confirmAction } from '@/utils/confirm';
import { formatAmountLabel, parseAmountInput } from '@/utils/format';
import { hapticImpactLight, hapticWarning } from '@/utils/haptics';

import { DateField } from './DateField';
import { ChoiceChips, SegmentedControl, type SegmentOption } from './SegmentedControl';

type RepeatMode = 'once' | 'recurring';
type RepeatUnit = 'month' | 'week' | 'day' | 'year';

const REPEAT_OPTIONS: readonly SegmentOption<RepeatMode>[] = [
  { value: 'once', label: 'Разовый' },
  { value: 'recurring', label: 'Повторяющийся' },
];

const UNIT_OPTIONS: readonly SegmentOption<RepeatUnit>[] = [
  { value: 'month', label: 'Мес.' },
  { value: 'week', label: 'Нед.' },
  { value: 'day', label: 'Дни' },
  { value: 'year', label: 'Годы' },
];

const QUICK_DATES = [
  { label: 'Сегодня', offset: 0 },
  { label: 'Завтра', offset: 1 },
  { label: '+7 дней', offset: 7 },
] as const;

interface PaymentFormSheetProps {
  /** `null` opens the form in create mode. */
  initialPayment: Payment | null;
  /** Pre-selected date for new payments (picked day or today). */
  defaultDate: string;
  /** Starting schedule for new payments; the FAB's long press sends `recurring`. */
  initialRepeat?: RepeatMode;
  /** Categories offered in the chip row (presets plus already used ones). */
  categories?: readonly string[];
  onClose: () => void;
  onSubmit: (values: PaymentFormValues) => void;
  /** Only present when an existing payment is being edited. */
  onDelete: (() => void) | null;
}

interface FormErrors {
  title?: string;
  amount?: string;
  variance?: string;
  step?: string;
  startDate?: string;
  endDate?: string;
}

function digitsOnly(text: string, limit: number): string {
  return text.replace(/[^\d]/g, '').slice(0, limit);
}

function initialUnit(payment: Payment | null): RepeatUnit {
  if (payment === null || payment.scheduleType === 'once') {
    return 'month';
  }
  return payment.scheduleType === 'monthly_date' ? 'month' : payment.intervalUnit;
}

function initialStep(payment: Payment | null): number {
  if (payment === null || payment.scheduleType !== 'interval') {
    return 1;
  }
  return Math.max(1, payment.intervalValue);
}

/**
 * Single payment form (#10): the amount is just a field — empty means "без
 * суммы" — and the schedule is binary, with units behind "Ещё". Confirmed
 * occurrence sums live in `OccurrenceAmountModal`, pause and stop date in
 * here (#12). Validation messages appear on save, not as a dead button.
 */
export function PaymentFormSheet({
  initialPayment,
  defaultDate,
  initialRepeat = 'once',
  categories = CATEGORY_PRESETS,
  onClose,
  onSubmit,
  onDelete,
}: PaymentFormSheetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const isEditing = initialPayment !== null;

  const [title, setTitle] = useState(initialPayment?.title ?? '');
  const [category, setCategory] = useState<string | null>(initialPayment?.category ?? null);
  const [amountText, setAmountText] = useState(() =>
    initialPayment?.amount !== null && initialPayment?.amount !== undefined
      ? String(initialPayment.amount)
      : '',
  );
  const [varianceText, setVarianceText] = useState(() =>
    initialPayment?.variance ? String(initialPayment.variance) : '',
  );
  const [isApproximate, setApproximate] = useState(initialPayment?.isApproximate ?? false);
  const [repeat, setRepeat] = useState<RepeatMode>(
    initialPayment === null
      ? initialRepeat
      : initialPayment.scheduleType === 'once'
        ? 'once'
        : 'recurring',
  );
  const [unit, setUnit] = useState<RepeatUnit>(() => initialUnit(initialPayment));
  const [showAllUnits, setShowAllUnits] = useState(() => {
    const current = initialUnit(initialPayment);
    return current === 'day' || current === 'year';
  });
  const [stepText, setStepText] = useState(() => String(initialStep(initialPayment)));
  const [onceDate, setOnceDate] = useState(
    initialPayment?.scheduleType === 'once' ? initialPayment.startDate : defaultDate,
  );
  const [isOnceDateValid, setOnceDateValid] = useState(true);
  const [startDate, setStartDate] = useState(
    initialPayment !== null && initialPayment.scheduleType !== 'once'
      ? initialPayment.startDate
      : defaultDate,
  );
  const [isStartDateValid, setStartDateValid] = useState(true);
  const [hasEndDate, setHasEndDate] = useState(initialPayment?.endDate != null);
  const [endDate, setEndDate] = useState(initialPayment?.endDate ?? '');
  const [isEndDateValid, setEndDateValid] = useState(true);
  const [isActive, setActive] = useState(initialPayment?.isActive ?? true);
  const [errors, setErrors] = useState<FormErrors>({});
  const [isDirtyNow, setDirtyNow] = useState(false);

  const trimmedTitle = title.trim();
  const amountValue = parseAmountInput(amountText);
  const varianceValue = parseAmountInput(varianceText);
  const step = Number(stepText);
  const hasAmount = amountValue !== null;

  const amountPreview =
    amountValue === null
      ? null
      : formatAmountLabel(amountValue, {
          variance: varianceValue,
          isApproximate,
        });

  const resolveScheduleType = (): ScheduleType => {
    if (repeat === 'once') {
      return 'once';
    }
    return unit === 'month' && step === 1 ? 'monthly_date' : 'interval';
  };

  const buildValues = (): PaymentFormValues => {
    const scheduleType = resolveScheduleType();
    const start = repeat === 'once' ? onceDate : startDate;
    return {
      title: trimmedTitle,
      category: category ?? undefined,
      amount: amountValue,
      variance: amountValue === null ? null : varianceValue,
      isApproximate: amountValue !== null && isApproximate,
      scheduleType,
      dayOfMonth: scheduleType === 'monthly_date' ? dayjs(start).date() : null,
      intervalValue: scheduleType === 'interval' ? Math.max(1, Math.trunc(step) || 1) : 1,
      intervalUnit: (scheduleType === 'interval' ? unit : 'month') as IntervalUnit,
      startDate: start,
      endDate: repeat === 'once' || !hasEndDate || endDate === '' ? null : endDate,
      isActive,
    };
  };

  const [baseline] = useState(() => JSON.stringify(buildValues()));
  const isDirty = isDirtyNow || JSON.stringify(buildValues()) !== baseline;

  const validate = (): FormErrors => {
    const next: FormErrors = {};
    if (trimmedTitle.length === 0) {
      next.title = 'Введите название платежа';
    }
    if (amountText.trim() !== '' && (amountValue === null || amountValue <= 0)) {
      next.amount = 'Сумма должна быть больше нуля';
    }
    if (varianceText.trim() !== '' && (varianceValue === null || varianceValue <= 0)) {
      next.variance = 'Вилка должна быть больше нуля';
    }
    if (!hasAmount && varianceText.trim() !== '') {
      next.variance = 'Сначала введите сумму';
    }
    if (repeat === 'once') {
      if (!isOnceDateValid) {
        next.startDate = 'Введите дату в формате ДД.ММ.ГГГГ';
      }
    } else {
      if (!isStartDateValid) {
        next.startDate = 'Введите дату в формате ДД.ММ.ГГГГ';
      }
      if (!Number.isInteger(step) || step < 1) {
        next.step = 'Шаг должен быть не меньше 1';
      }
      if (hasEndDate) {
        if (!isEndDateValid || endDate === '') {
          next.endDate = 'Введите дату в формате ДД.ММ.ГГГГ';
        } else if (endDate < startDate) {
          next.endDate = 'Дата окончания раньше начала';
        }
      }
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

  const visibleUnits = showAllUnits
    ? UNIT_OPTIONS
    : UNIT_OPTIONS.filter((option) => option.value === 'month' || option.value === 'week');

  const categoryOptions: readonly SegmentOption<string>[] = [
    { value: '', label: 'Без категории' },
    ...categories.map((item) => ({ value: item, label: item })),
  ];

  return (
    <Modal visible transparent animationType="slide" statusBarTranslucent onRequestClose={requestClose}>
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={requestClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть форму платежа"
        />

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.keyboard}
        >
          <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
            <LinearGradient
              colors={theme.gradients.sheen}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />

            <View style={styles.header}>
              <View style={styles.headerText}>
                <Text style={styles.overline}>
                  {isEditing ? 'РЕДАКТИРОВАНИЕ' : 'НОВЫЙ ПЛАТЁЖ'}
                </Text>
                <Text style={styles.sheetTitle}>
                  {isEditing ? 'Изменить платёж' : 'Добавить платёж'}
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
              <View style={styles.section}>
                <Text style={styles.fieldLabel}>Название</Text>
                <TextInput
                  value={title}
                  onChangeText={(text) => {
                    setTitle(text);
                    setDirtyNow(true);
                    if (errors.title) {
                      setErrors((current) => ({ ...current, title: undefined }));
                    }
                  }}
                  placeholder="Например, аренда квартиры"
                  placeholderTextColor={theme.colors.textMuted}
                  maxLength={64}
                  autoCorrect={false}
                  accessibilityLabel="Название платежа"
                  style={[styles.input, errors.title ? styles.inputError : null]}
                />
                {errors.title ? <Text style={styles.error}>{errors.title}</Text> : null}
              </View>

              <View style={styles.section}>
                <Text style={styles.fieldLabel}>Категория</Text>
                <ChoiceChips
                  options={categoryOptions}
                  value={category ?? ''}
                  onChange={(value) => {
                    setCategory(value === '' ? null : value);
                    setDirtyNow(true);
                  }}
                />
                <Text style={styles.hint}>
                  Категория становится вкладкой ленты. Без категории платёж виден во вкладке
                  «Платежи».
                </Text>
              </View>

              <View style={styles.section}>
                <Text style={styles.fieldLabel}>Сумма</Text>
                <View style={styles.moneyRow}>
                  <View
                    style={[
                      styles.inputShell,
                      styles.flex,
                      errors.amount ? styles.inputError : null,
                    ]}
                  >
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
                      accessibilityLabel="Сумма платежа"
                      style={[styles.input, styles.inputBare]}
                    />
                    <Text style={styles.inputSuffix}>₽</Text>
                    {hasAmount ? (
                      <Pressable
                        onPress={() => {
                          setApproximate((value) => !value);
                          setDirtyNow(true);
                        }}
                        accessibilityRole="switch"
                        accessibilityState={{ checked: isApproximate }}
                        accessibilityLabel="Примерная сумма"
                        style={[
                          styles.approxButton,
                          isApproximate && styles.approxButtonActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.approxMark,
                            isApproximate && styles.approxMarkActive,
                          ]}
                        >
                          ≈
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
                {errors.amount ? <Text style={styles.error}>{errors.amount}</Text> : null}

                {hasAmount ? (
                  <>
                    <View style={styles.moneyRow}>
                      <View
                        style={[
                          styles.varianceShell,
                          errors.variance ? styles.inputError : null,
                        ]}
                      >
                        <Text style={styles.inputPrefix}>±</Text>
                        <TextInput
                          value={varianceText}
                          onChangeText={(text) => {
                            setVarianceText(digitsOnly(text, 7));
                            setDirtyNow(true);
                            if (errors.variance) {
                              setErrors((current) => ({ ...current, variance: undefined }));
                            }
                          }}
                          placeholder="0"
                          placeholderTextColor={theme.colors.textMuted}
                          keyboardType="number-pad"
                          accessibilityLabel="Вилка отклонения в рублях"
                          style={[styles.input, styles.inputBare]}
                        />
                        <Text style={styles.inputSuffix}>₽</Text>
                      </View>
                      <Text style={styles.hintInline}>вилка, если сумма плавает</Text>
                    </View>
                    {errors.variance ? <Text style={styles.error}>{errors.variance}</Text> : null}
                    {amountPreview ? <Text style={styles.preview}>{amountPreview}</Text> : null}
                  </>
                ) : (
                  <Text style={styles.hint}>
                    Без суммы — в итоге будет «+ {trimmedTitle || 'название'}» и не войдёт в
                    сумму периода.
                  </Text>
                )}
              </View>

              <View style={styles.section}>
                <Text style={styles.fieldLabel}>Расписание</Text>
                <SegmentedControl
                  options={REPEAT_OPTIONS}
                  value={repeat}
                  onChange={(value) => {
                    setRepeat(value);
                    setDirtyNow(true);
                    setErrors({});
                  }}
                />

                {repeat === 'once' ? (
                  <DateField
                    label="Дата платежа"
                    value={onceDate}
                    onChange={(iso) => {
                      setOnceDate(iso);
                      setDirtyNow(true);
                    }}
                    onValidityChange={setOnceDateValid}
                    quickPicks={QUICK_DATES}
                    error={errors.startDate}
                  />
                ) : (
                  <>
                    <View style={styles.inlineRow}>
                      <Text style={styles.inlineLabel}>Каждые</Text>
                      <View style={styles.stepShell}>
                        <TextInput
                          value={stepText}
                          onChangeText={(text) => {
                            setStepText(digitsOnly(text, 3));
                            setDirtyNow(true);
                            if (errors.step) {
                              setErrors((current) => ({ ...current, step: undefined }));
                            }
                          }}
                          placeholder="1"
                          placeholderTextColor={theme.colors.textMuted}
                          keyboardType="number-pad"
                          accessibilityLabel="Шаг расписания"
                          style={[
                            styles.input,
                            styles.stepInput,
                            errors.step ? styles.inputError : null,
                          ]}
                        />
                      </View>
                      <Text style={styles.inlineLabel}>раз в</Text>
                      {visibleUnits.length === 4 ? (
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
                    {errors.step ? <Text style={styles.error}>{errors.step}</Text> : null}

                    <ChoiceChips
                      options={visibleUnits}
                      value={unit}
                      onChange={(value) => {
                        setUnit(value);
                        setDirtyNow(true);
                      }}
                    />
                    {!showAllUnits ? (
                      <Pressable
                        onPress={() => setShowAllUnits(true)}
                        accessibilityRole="button"
                        accessibilityLabel="Показать дни, недели и годы"
                        style={({ pressed }) => [styles.moreRow, pressed && styles.pressed]}
                      >
                        <Text style={styles.moreLabel}>Ещё: дни и годы</Text>
                      </Pressable>
                    ) : null}

                    <DateField
                      label="Начиная с"
                      value={startDate}
                      onChange={(iso) => {
                        setStartDate(iso);
                        setDirtyNow(true);
                      }}
                      onValidityChange={setStartDateValid}
                      quickPicks={QUICK_DATES}
                      error={errors.startDate}
                    />

                    <View style={styles.switchRow}>
                      <View style={styles.switchText}>
                        <Text style={styles.switchTitle}>Ограничить датой окончания</Text>
                        <Text style={styles.hint}>
                          Вхождения после неё не создаются, история оплат остаётся
                        </Text>
                      </View>
                      <Switch
                        value={hasEndDate}
                        onValueChange={(value) => {
                          setHasEndDate(value);
                          setDirtyNow(true);
                        }}
                        trackColor={{ true: theme.colors.accent, false: theme.colors.glassStrong }}
                        thumbColor={theme.colors.textPrimary}
                      />
                    </View>

                    {hasEndDate ? (
                      <DateField
                        label="До"
                        value={endDate === '' ? startDate : endDate}
                        onChange={(iso) => {
                          setEndDate(iso);
                          setDirtyNow(true);
                        }}
                        onValidityChange={setEndDateValid}
                        minimumDate={startDate}
                        error={errors.endDate}
                      />
                    ) : null}
                  </>
                )}
              </View>

              {isEditing ? (
                <View style={styles.section}>
                  <View style={styles.switchRow}>
                    <View style={styles.switchText}>
                      <Text style={styles.switchTitle}>Пауза</Text>
                      <Text style={styles.hint}>
                        Платёж не попадает в период, напоминания и точки календаря
                      </Text>
                    </View>
                    <Switch
                      value={!isActive}
                      onValueChange={(value) => {
                        setActive(!value);
                        setDirtyNow(true);
                      }}
                      trackColor={{ true: theme.colors.warning, false: theme.colors.glassStrong }}
                      thumbColor={theme.colors.textPrimary}
                    />
                  </View>
                </View>
              ) : null}
            </ScrollView>

            <View style={styles.footer}>
              <Pressable
                onPress={handleSave}
                accessibilityRole="button"
                accessibilityLabel={isEditing ? 'Сохранить платёж' : 'Создать платёж'}
                style={({ pressed }) => [styles.saveWrap, pressed && styles.pressed]}
              >
                <LinearGradient
                  colors={theme.gradients.accent}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.saveButton}
                >
                  <Text style={styles.saveText}>
                    {isEditing ? 'Сохранить' : 'Создать платёж'}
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
                  accessibilityLabel="Удалить платёж"
                  style={({ pressed }) => [styles.deleteButton, pressed && styles.pressed]}
                >
                  <Trash2 size={14} color={theme.colors.danger} strokeWidth={2.2} />
                  <Text style={styles.deleteText}>Удалить платёж</Text>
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
    moneyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    flex: {
      flex: 1,
    },
    varianceShell: {
      flex: 1,
      minHeight: MIN_TOUCH,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.sm,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    hintInline: {
      ...typography.caption,
      flexShrink: 1,
      fontSize: 11.5,
      color: theme.colors.textMuted,
    },
    inputShell: {
      minHeight: MIN_TOUCH,
      flexDirection: 'row',
      alignItems: 'center',
      paddingLeft: spacing.sm,
      paddingRight: 2,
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
    inputPrefix: {
      fontSize: 14,
      fontWeight: '700',
      color: theme.colors.textSecondary,
      marginRight: 2,
      flexShrink: 0,
    },
    inputSuffix: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textMuted,
      marginLeft: 2,
      marginRight: spacing.xs,
      flexShrink: 0,
    },
    approxButton: {
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    approxButtonActive: {
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    approxMark: {
      fontSize: 18,
      fontWeight: '700',
      color: theme.colors.textMuted,
    },
    approxMarkActive: {
      color: theme.colors.accent,
    },
    preview: {
      ...typography.caption,
      fontSize: 12,
      color: theme.colors.textSecondary,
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
      textAlign: 'center',
      fontSize: 15,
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
