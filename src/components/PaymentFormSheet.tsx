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
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, gradients, radius, shadows, spacing, typography } from '@/theme';
import type {
  IntervalUnit,
  Payment,
  PaymentFormValues,
  PaymentOccurrence,
  ScheduleType,
} from '@/types';
import { dueDateForDay, toISODate } from '@/utils/dateEngine';
import { formatAmountLabel, formatDayWithWeekday, parseAmountInput } from '@/utils/format';

import { DateField } from './DateField';
import { ChoiceChips, SegmentedControl, type SegmentOption } from './SegmentedControl';

type AmountMode = 'exact' | 'approximate' | 'none';

const AMOUNT_OPTIONS: readonly SegmentOption<AmountMode>[] = [
  { value: 'exact', label: 'Точная' },
  { value: 'approximate', label: 'Примерная' },
  { value: 'none', label: 'Без суммы' },
];

const SCHEDULE_OPTIONS: readonly SegmentOption<ScheduleType>[] = [
  { value: 'once', label: 'Разовый' },
  { value: 'monthly_date', label: 'По числу' },
  { value: 'interval', label: 'Каждые N' },
];

const UNIT_OPTIONS: readonly SegmentOption<IntervalUnit>[] = [
  { value: 'day', label: 'Дни' },
  { value: 'week', label: 'Недели' },
  { value: 'month', label: 'Месяцы' },
  { value: 'year', label: 'Годы' },
];

const QUICK_DATES = [
  { label: 'Сегодня', offset: 0 },
  { label: '+7 дней', offset: 7 },
  { label: '+30 дней', offset: 30 },
] as const;

interface PaymentFormSheetProps {
  /** `null` opens the form in create mode. */
  initialPayment: Payment | null;
  /** Occurrence opened from the list; unlocks the confirmed-sum field. */
  occurrence: PaymentOccurrence | null;
  /** Pre-selected date for new payments (picked day or today). */
  defaultDate: string;
  onClose: () => void;
  onSubmit: (values: PaymentFormValues) => void;
  /** Only present when an existing payment is being edited. */
  onDelete: (() => void) | null;
}

function digitsOnly(text: string, limit: number): string {
  return text.replace(/[^\d]/g, '').slice(0, limit);
}

/** First due date for a new monthly payment anchored to `day`. */
function anchorForDay(day: number): string {
  const base = dayjs().startOf('day');
  const thisMonth = dueDateForDay(base, day);
  return toISODate(thisMonth.isBefore(base, 'day') ? dueDateForDay(base.add(1, 'month'), day) : thisMonth);
}

function resolveInitialAmountMode(payment: Payment | null): AmountMode {
  if (payment === null) {
    return 'exact';
  }
  if (payment.amount === null) {
    return 'none';
  }
  if (payment.isApproximate || (payment.variance ?? 0) > 0) {
    return 'approximate';
  }
  return 'exact';
}

export function PaymentFormSheet({
  initialPayment,
  occurrence,
  defaultDate,
  onClose,
  onSubmit,
  onDelete,
}: PaymentFormSheetProps) {
  const insets = useSafeAreaInsets();
  const isEditing = initialPayment !== null;

  const [title, setTitle] = useState(initialPayment?.title ?? '');
  const [amountMode, setAmountMode] = useState<AmountMode>(() =>
    resolveInitialAmountMode(initialPayment),
  );
  const [amountText, setAmountText] = useState(() =>
    initialPayment?.amount !== null && initialPayment?.amount !== undefined
      ? String(initialPayment.amount)
      : '',
  );
  const [varianceText, setVarianceText] = useState(() =>
    initialPayment?.variance ? String(initialPayment.variance) : '',
  );
  const [schedule, setSchedule] = useState<ScheduleType>(initialPayment?.scheduleType ?? 'once');
  const [onceDate, setOnceDate] = useState(
    initialPayment?.scheduleType === 'once' ? initialPayment.startDate : defaultDate,
  );
  const [isOnceDateValid, setOnceDateValid] = useState(true);
  const [dayText, setDayText] = useState(() =>
    initialPayment?.scheduleType === 'monthly_date'
      ? String(initialPayment.dayOfMonth ?? dayjs(initialPayment.startDate).date())
      : String(dayjs(defaultDate).date()),
  );
  const [intervalText, setIntervalText] = useState(() =>
    initialPayment?.scheduleType === 'interval' ? String(initialPayment.intervalValue) : '1',
  );
  const [intervalUnit, setIntervalUnit] = useState<IntervalUnit>(
    initialPayment?.intervalUnit ?? 'month',
  );
  const [intervalStart, setIntervalStart] = useState(
    initialPayment?.scheduleType === 'interval' ? initialPayment.startDate : defaultDate,
  );
  const [isIntervalStartValid, setIntervalStartValid] = useState(true);
  const [actualText, setActualText] = useState(() =>
    occurrence?.actualAmount !== null && occurrence?.actualAmount !== undefined
      ? String(occurrence.actualAmount)
      : '',
  );
  const [isConfirmingDelete, setConfirmingDelete] = useState(false);

  const trimmedTitle = title.trim();
  const amountValue = parseAmountInput(amountText);
  const varianceValue = parseAmountInput(varianceText);
  const actualValue = parseAmountInput(actualText);

  const isAmountValid =
    amountMode === 'none' || (amountValue !== null && amountValue > 0);
  const isVarianceValid =
    amountMode !== 'approximate' || varianceText.trim() === '' || (varianceValue ?? 0) > 0;
  const isActualValid = actualText.trim() === '' || actualValue !== null;

  const dayNumber = Number(dayText);
  const intervalNumber = Number(intervalText);
  const isDayValid = Number.isInteger(dayNumber) && dayNumber >= 1 && dayNumber <= 31;
  const isIntervalValid = Number.isInteger(intervalNumber) && intervalNumber >= 1;

  const isScheduleValid =
    schedule === 'once'
      ? isOnceDateValid
      : schedule === 'monthly_date'
        ? isDayValid
        : isIntervalValid && isIntervalStartValid;

  const canSave =
    trimmedTitle.length > 0 &&
    isAmountValid &&
    isVarianceValid &&
    isActualValid &&
    isScheduleValid;

  const amountPreview =
    amountMode === 'none'
      ? `В расчётах: «+ ${trimmedTitle || 'название'}»`
      : amountValue === null
        ? amountMode === 'approximate'
          ? 'Введите базовую сумму, чтобы увидеть диапазон'
          : 'Введите сумму, чтобы увидеть, как она попадёт в расчёты'
        : formatAmountLabel(amountValue, {
            variance: amountMode === 'approximate' ? varianceValue : null,
            isApproximate: amountMode === 'approximate',
          });

  const handleSave = () => {
    if (!canSave) {
      return;
    }

    let startDate = onceDate;
    let dayOfMonth: number | null = null;

    if (schedule === 'monthly_date') {
      dayOfMonth = dayNumber;
      startDate =
        initialPayment?.scheduleType === 'monthly_date'
          ? initialPayment.startDate
          : anchorForDay(dayNumber);
    } else if (schedule === 'interval') {
      startDate = intervalStart;
    }

    onSubmit({
      title: trimmedTitle,
      amount: amountMode === 'none' ? null : amountValue,
      variance: amountMode === 'approximate' ? varianceValue : null,
      isApproximate: amountMode === 'approximate',
      scheduleType: schedule,
      dayOfMonth,
      intervalValue: schedule === 'interval' ? intervalNumber : 1,
      intervalUnit: schedule === 'interval' ? intervalUnit : 'month',
      startDate,
      actualAmount: occurrence ? parseAmountInput(actualText) : null,
    });
  };

  return (
    <Modal visible transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть форму платежа"
        />

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.keyboard}
        >
          <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
            <LinearGradient
              colors={gradients.sheen}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
            <View style={styles.grabber} />

            <View style={styles.header}>
              <View style={styles.headerText}>
                <Text style={styles.overline}>{isEditing ? 'РЕДАКТИРОВАНИЕ' : 'НОВЫЙ ПЛАТЁЖ'}</Text>
                <Text style={styles.sheetTitle}>
                  {isEditing ? 'Изменить платёж' : 'Добавить платёж'}
                </Text>
              </View>
              <Pressable
                onPress={onClose}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Закрыть"
                style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
              >
                <X size={16} color={colors.textSecondary} strokeWidth={2.4} />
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
                  onChangeText={setTitle}
                  placeholder="Например, аренда квартиры"
                  placeholderTextColor={colors.textMuted}
                  maxLength={64}
                  autoCorrect={false}
                  accessibilityLabel="Название платежа"
                  style={styles.input}
                />
              </View>

              <View style={styles.section}>
                <Text style={styles.fieldLabel}>Тип суммы</Text>
                <SegmentedControl
                  options={AMOUNT_OPTIONS}
                  value={amountMode}
                  onChange={setAmountMode}
                />

                {amountMode === 'none' ? (
                  <Text style={styles.hint}>
                    В итоге периода платёж покажется как «+ {trimmedTitle || 'название'}».
                  </Text>
                ) : (
                  <>
                    <View style={styles.moneyRow}>
                      <View style={[styles.inputShell, styles.flex]}>
                        {amountMode === 'approximate' ? (
                          <Text style={styles.inputPrefix}>≈</Text>
                        ) : null}
                        <TextInput
                          value={amountText}
                          onChangeText={(text) => setAmountText(digitsOnly(text, 9))}
                          placeholder="0"
                          placeholderTextColor={colors.textMuted}
                          keyboardType="number-pad"
                          accessibilityLabel="Сумма платежа"
                          style={[styles.input, styles.inputBare]}
                        />
                        <Text style={styles.inputSuffix}>₽</Text>
                      </View>

                      {amountMode === 'approximate' ? (
                        <View style={[styles.inputShell, styles.varianceShell]}>
                          <Text style={styles.inputPrefix}>±</Text>
                          <TextInput
                            value={varianceText}
                            onChangeText={(text) => setVarianceText(digitsOnly(text, 7))}
                            placeholder="0"
                            placeholderTextColor={colors.textMuted}
                            keyboardType="number-pad"
                            accessibilityLabel="Вилка отклонения в рублях"
                            style={[styles.input, styles.inputBare]}
                          />
                          <Text style={styles.inputSuffix}>₽</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.preview}>{amountPreview}</Text>
                  </>
                )}
              </View>

              <View style={styles.section}>
                <Text style={styles.fieldLabel}>Расписание</Text>
                <SegmentedControl
                  options={SCHEDULE_OPTIONS}
                  value={schedule}
                  onChange={setSchedule}
                />

                {schedule === 'once' ? (
                  <DateField
                    label="Дата платежа"
                    value={onceDate}
                    onChange={setOnceDate}
                    onValidityChange={setOnceDateValid}
                    quickPicks={QUICK_DATES}
                  />
                ) : null}

                {schedule === 'monthly_date' ? (
                  <>
                    <View style={styles.inlineRow}>
                      <Text style={styles.inlineLabel}>Число месяца</Text>
                      <View style={styles.dayShell}>
                        <TextInput
                          value={dayText}
                          onChangeText={(text) => setDayText(digitsOnly(text, 2))}
                          placeholder="1–31"
                          placeholderTextColor={colors.textMuted}
                          keyboardType="number-pad"
                          accessibilityLabel="Число месяца"
                          style={[styles.input, styles.dayInput]}
                        />
                      </View>
                    </View>
                    <Text style={styles.hint}>
                      Если в месяце меньше дней, платёж переносится на последний день.
                    </Text>
                  </>
                ) : null}

                {schedule === 'interval' ? (
                  <>
                    <View style={styles.inlineRow}>
                      <Text style={styles.inlineLabel}>Каждые</Text>
                      <View style={styles.dayShell}>
                        <TextInput
                          value={intervalText}
                          onChangeText={(text) => setIntervalText(digitsOnly(text, 3))}
                          placeholder="1"
                          placeholderTextColor={colors.textMuted}
                          keyboardType="number-pad"
                          accessibilityLabel="Шаг расписания"
                          style={[styles.input, styles.dayInput]}
                        />
                      </View>
                    </View>
                    <ChoiceChips
                      options={UNIT_OPTIONS}
                      value={intervalUnit}
                      onChange={setIntervalUnit}
                    />
                    <DateField
                      label="Дата начала"
                      value={intervalStart}
                      onChange={setIntervalStart}
                      onValidityChange={setIntervalStartValid}
                      quickPicks={QUICK_DATES}
                    />
                  </>
                ) : null}
              </View>

              {occurrence ? (
                <View style={styles.section}>
                  <Text style={styles.fieldLabel}>
                    Фактическая сумма · {formatDayWithWeekday(occurrence.dueDate)}
                  </Text>
                  <View style={styles.inputShell}>
                    <TextInput
                      value={actualText}
                      onChangeText={(text) => setActualText(digitsOnly(text, 9))}
                      placeholder="Сумма из платежа"
                      placeholderTextColor={colors.textMuted}
                      keyboardType="number-pad"
                      accessibilityLabel="Фактическая сумма этой оплаты"
                      style={[styles.input, styles.inputBare]}
                    />
                    <Text style={styles.inputSuffix}>₽</Text>
                  </View>
                  <Text style={styles.hint}>
                    Оставьте пустым, чтобы использовать сумму платежа.
                  </Text>
                </View>
              ) : null}
            </ScrollView>

            <View style={styles.footer}>
              <Pressable
                onPress={handleSave}
                disabled={!canSave}
                accessibilityRole="button"
                accessibilityState={{ disabled: !canSave }}
                style={({ pressed }) => [
                  styles.saveWrap,
                  !canSave && styles.disabled,
                  pressed && canSave && styles.pressed,
                ]}
              >
                <LinearGradient
                  colors={gradients.accent}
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
                    if (isConfirmingDelete) {
                      onDelete();
                    } else {
                      setConfirmingDelete(true);
                    }
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Удалить платёж"
                  style={({ pressed }) => [
                    styles.deleteButton,
                    isConfirmingDelete && styles.deleteConfirm,
                    pressed && styles.pressed,
                  ]}
                >
                  <Trash2
                    size={13}
                    color={isConfirmingDelete ? colors.danger : colors.textMuted}
                    strokeWidth={2.2}
                  />
                  <Text
                    style={[styles.deleteText, isConfirmingDelete && styles.deleteConfirmText]}
                  >
                    {isConfirmingDelete ? 'Удалить навсегда' : 'Удалить платёж'}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(5, 7, 12, 0.66)',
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
    borderColor: colors.glassBorderStrong,
    backgroundColor: 'rgba(15, 19, 33, 0.99)',
    overflow: 'hidden',
    ...shadows.card,
  },
  grabber: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    marginTop: spacing.xs,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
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
  },
  sheetTitle: {
    ...typography.headline,
    fontSize: 19,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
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
  },
  moneyRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  flex: {
    flex: 1,
  },
  varianceShell: {
    width: 128,
  },
  inputShell: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  inputBare: {
    flex: 1,
    // Without `minWidth: 0` the input's intrinsic width pushes the ₽ suffix
    // past the shell border on web.
    minWidth: 0,
    height: 40,
    paddingHorizontal: spacing.xxs,
    borderWidth: 0,
    backgroundColor: 'transparent',
    fontSize: 16,
  },
  inputPrefix: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textSecondary,
    marginRight: 2,
    flexShrink: 0,
  },
  inputSuffix: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
    marginLeft: 2,
    flexShrink: 0,
  },
  preview: {
    ...typography.caption,
    fontSize: 12,
    color: colors.textSecondary,
  },
  hint: {
    ...typography.caption,
    fontSize: 11.5,
    lineHeight: 15,
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  inlineLabel: {
    ...typography.body,
    fontSize: 13.5,
    color: colors.textSecondary,
  },
  dayShell: {
    width: 72,
  },
  dayInput: {
    height: 40,
    textAlign: 'center',
    fontSize: 15,
  },
  footer: {
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  saveWrap: {
    borderRadius: radius.pill,
    overflow: 'hidden',
    ...shadows.pill,
  },
  saveButton: {
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: {
    fontSize: 14.5,
    fontWeight: '800',
    letterSpacing: 0.2,
    color: colors.textOnAccent,
  },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  deleteConfirm: {
    borderColor: 'rgba(255, 122, 138, 0.4)',
    backgroundColor: 'rgba(255, 122, 138, 0.10)',
  },
  deleteText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.textMuted,
  },
  deleteConfirmText: {
    color: colors.danger,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.75,
  },
});
