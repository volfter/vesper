import { ChevronLeft, Pencil, Settings, Trash2, X } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import {
  Animated,
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeyboardScroll } from '@/hooks/useKeyboardScroll';
import { useSettings } from '@/hooks/useSettings';
import { normalizeCategoryName } from '@/storage/categoriesStore';
import { MAX_REMIND_DAYS, MIN_REMIND_DAYS, clampRemindDays } from '@/storage/settingsStore';
import type { Theme } from '@/theme';
import {
  MIN_TOUCH,
  glassBackdropFilter,
  radius,
  spacing,
  typography,
  webInputReset,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment, PaymentFormValues, RepeatMode } from '@/types';
import { CATEGORY_PRESETS } from '@/utils/categories';
import { CURRENCY_PRESETS, currencySymbol, normalizeCurrency, digitsOnly, formatAmountLabel, formatDateInput, parseAmountInput } from '@/utils/format';
import {
  paymentScheduleValues,
  validatePaymentDraft,
  type PaymentFormErrors,
} from '@/utils/paymentValues';
import { hapticImpactLight, hapticSelection, hapticWarning } from '@/utils/haptics';

import { AppSwitch } from './AppSwitch';
import { CategoryManagerSheet } from './CategoryManagerSheet';
import { ConfirmDialog } from './ConfirmDialog';
import { DateField } from './DateField';
import { GlassBackdrop } from './GlassSurface';
import { KeyboardAwareView } from './KeyboardAwareView';
import { RepeatStepFields, type RepeatUnit } from './RepeatStepFields';
import { SlidingChoiceChips, useChoiceChipsAnimation, type SegmentOption } from './SegmentedControl';

const AMOUNT_INPUT_MIN_WIDTH = 56;
const AMOUNT_CONTROL_GAP = 6;

const QUICK_DATES = [
  { label: 'Сегодня', offset: 0 },
  { label: 'Завтра', offset: 1 },
  { label: '+7 дн.', offset: 7 },
] as const;

/** Lead times of the per-payment reminder (#41); anything else is custom. */
const REMIND_PRESETS: readonly { days: number; label: string }[] = [
  { days: 3, label: 'За 3 дня' },
  { days: 7, label: 'За 7 дней' },
];

interface PaymentFormSheetProps {
  /** `null` opens the form in create mode. */
  initialPayment: Payment | null;
  /** Pre-selected date for new payments (picked day or today). */
  defaultDate: string;
  /** Starting schedule for new payments; the add menu sends `recurring`. */
  initialRepeat?: RepeatMode;
  /** Categories offered in the chip row (presets plus already used ones). */
  categories?: readonly string[];
  /** Category editor hooks; the gear appears only when all three are given. */
  onAddCategory?: (name: string) => string | null;
  onRenameCategory?: (from: string, to: string) => string | null;
  onRemoveCategory?: (name: string) => void;
  onClose: () => void;
  onSubmit: (values: PaymentFormValues) => void;
  /** Only present when an existing payment is being edited. */
  onDelete: (() => void) | null;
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
 * Compact rule editor with open name and amount fields. The add menu supplies
 * the schedule mode; confirmed occurrence amounts stay in their own modal.
 */
export function PaymentFormSheet({
  initialPayment,
  defaultDate,
  initialRepeat = 'once',
  categories = CATEGORY_PRESETS,
  onAddCategory,
  onRenameCategory,
  onRemoveCategory,
  onClose,
  onSubmit,
  onDelete,
}: PaymentFormSheetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const isMono = theme.variant === 'mono';
  const { settings } = useSettings();
  const isEditing = initialPayment !== null;

  const [currency, setCurrency] = useState(() => normalizeCurrency(initialPayment?.currency));
  const [isCurrencyOpen, setCurrencyOpen] = useState(false);
  const currencyAnimation = useChoiceChipsAnimation(isCurrencyOpen);
  const [currencyLayout, setCurrencyLayout] = useState({ row: 0, currency: MIN_TOUCH, approx: MIN_TOUCH });
  const currencyMaxWidth = Math.max(0,
    currencyLayout.row - currencyLayout.currency - currencyLayout.approx -
    AMOUNT_INPUT_MIN_WIDTH - spacing.xs - AMOUNT_CONTROL_GAP * 2,
  );
  const [amountWidth, setAmountWidth] = useState(0);
  const { fontScale } = useWindowDimensions();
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
  const [isApproximate, setApproximate] = useState(
    initialPayment?.isApproximate === true || Boolean(initialPayment?.variance),
  );
  const repeat: RepeatMode =
    initialPayment === null
      ? initialRepeat
      : initialPayment.scheduleType === 'once'
        ? 'once'
        : 'recurring';
  const [unit, setUnit] = useState<RepeatUnit>(() => initialUnit(initialPayment));
  const [stepText, setStepText] = useState(() => String(initialStep(initialPayment)));
  const [startDate, setStartDate] = useState(initialPayment?.startDate ?? defaultDate);
  const [startDateText, setStartDateText] = useState(() => formatDateInput(startDate));
  // Preserve a clamped 29–31 anchor only while the original date is unchanged.
  const dayOfMonthText =
    startDate === initialPayment?.startDate && initialPayment.dayOfMonth != null
      ? String(initialPayment.dayOfMonth)
      : '';
  const [hasEndDate, setHasEndDate] = useState(initialPayment?.endDate != null);
  const [endDate, setEndDate] = useState(initialPayment?.endDate ?? '');
  const [endDateText, setEndDateText] = useState(() => (endDate ? formatDateInput(endDate) : ''));
  const [isActive, setActive] = useState(initialPayment?.isActive ?? true);
  // Per-payment reminders (#41): off by default, even when the global switch is on.
  const [remindEnabled, setRemindEnabled] = useState(initialPayment?.remindEnabled === true);
  const [remindDaysBefore, setRemindDaysBefore] = useState(() =>
    clampRemindDays(initialPayment?.remindDaysBefore ?? settings.remindDaysBefore),
  );
  const [isRemindPromptOpen, setRemindPromptOpen] = useState(false);
  const [remindDaysText, setRemindDaysText] = useState('');
  const [remindDaysError, setRemindDaysError] = useState<string | null>(null);
  const [errors, setErrors] = useState<PaymentFormErrors>({});
  const [isConfirmOpen, setConfirmOpen] = useState(false);
  const [isCategoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const categoryScrollRef = useRef<ScrollViewInstance>(null);
  /** The whole sum line focuses the digits, not just the rendered text. */
  const amountInputRef = useRef<TextInputInstance>(null);
  const { ref: scrollRef, onInputFocus } = useKeyboardScroll();

  const formContentRef = useRef<ViewInstance>(null);
  const titleFieldRef = useRef<ViewInstance>(null);
  const amountFieldRef = useRef<ViewInstance>(null);
  const varianceFieldRef = useRef<ViewInstance>(null);
  const stepFieldRef = useRef<ViewInstance>(null);
  const startFieldRef = useRef<ViewInstance>(null);
  const endFieldRef = useRef<ViewInstance>(null);
  const fieldRefs = {
    title: titleFieldRef,
    amount: amountFieldRef,
    variance: varianceFieldRef,
    step: stepFieldRef,
    dayOfMonth: stepFieldRef,
    startDate: startFieldRef,
    endDate: endFieldRef,
  };
  const draft = {
    currency,
    title,
    category,
    amountText,
    varianceText,
    isApproximate,
    repeat,
    unit,
    stepText,
    dayOfMonthText,
    startDateText,
    hasEndDate,
    endDateText,
    isActive,
    remindEnabled,
    remindDaysBefore,
  };
  const trimmedTitle = title.trim();
  const amountValue = parseAmountInput(amountText);
  const varianceValue =
    amountValue !== null && isApproximate ? parseAmountInput(varianceText) : null;
  const amountFontSize = amountWidth > 0
    ? Math.min(typography.title.fontSize, Math.max(typography.label.fontSize,
      (amountWidth - spacing.xs) / (Math.max(1, amountText.length) * 0.7 * fontScale)))
    : typography.title.fontSize;

  const amountPreview =
    amountValue === null
      ? null
      : formatAmountLabel(amountValue, {
          currency,
          variance: varianceValue,
          isApproximate,
        });

  const buildValues = (): PaymentFormValues => {
    return {
      kind: initialPayment?.kind ?? 'expense',
      title: trimmedTitle,
      category: category ?? undefined,
      amount: amountValue,
      currency,
      variance: varianceValue,
      isApproximate: amountValue !== null && isApproximate,
      ...paymentScheduleValues(draft, startDate),
      startDate,
      endDate: repeat === 'once' || !hasEndDate || endDate === '' ? null : endDate,
      isActive,
      remindOnDate: initialPayment?.remindOnDate ?? false,
      remindEnabled,
      remindDaysBefore,
    };
  };

  const [baseline] = useState(() => JSON.stringify(draft));
  // Compare raw fields, including incomplete dates and disabled optional values.
  const isDirty = JSON.stringify(draft) !== baseline;

  const clearError = (field: keyof PaymentFormErrors) =>
    setErrors((current) => ({ ...current, [field]: undefined }));

  const requestClose = () => {
    if (!isDirty) {
      onClose();
      return;
    }
    Keyboard.dismiss();
    setConfirmOpen(true);
  };

  const handleSave = () => {
    const nextErrors = validatePaymentDraft(draft);
    setErrors(nextErrors);
    const firstError = Object.keys(nextErrors)[0] as keyof PaymentFormErrors | undefined;
    if (firstError) {
      hapticWarning();
      Keyboard.dismiss();
      requestAnimationFrame(() => {
        const content = formContentRef.current;
        if (content) {
          fieldRefs[firstError].current?.measureLayout(
            content,
            (_x, y) => {
              scrollRef.current?.scrollTo({ y: Math.max(0, y - spacing.sm), animated: true });
            },
            () => {},
          );
        }
      });
      return;
    }
    hapticImpactLight();
    onSubmit(buildValues());
  };

  /** The edited record may carry a legacy category the store does not know. */
  const categoryNames = useMemo(() => {
    const own = initialPayment?.category?.trim();
    return own !== undefined && own !== '' && !categories.includes(own)
      ? [...categories, own]
      : [...categories];
  }, [categories, initialPayment]);

  const categoryOptions: readonly SegmentOption<string>[] = [
    { value: '', label: 'Без категории' },
    ...categoryNames.map((item) => ({ value: item, label: item })),
  ];

  const canManageCategories =
    onAddCategory !== undefined && onRenameCategory !== undefined && onRemoveCategory !== undefined;

  /** Custom lead time: anything that is not one of the presets. */
  const isCustomRemindDays = !REMIND_PRESETS.some((preset) => preset.days === remindDaysBefore);

  const openRemindPrompt = () => {
    hapticSelection();
    setRemindDaysText(String(remindDaysBefore));
    setRemindDaysError(null);
    setRemindPromptOpen(true);
  };

  const submitRemindDays = () => {
    const days = Number(remindDaysText.trim());
    if (!Number.isInteger(days) || days < MIN_REMIND_DAYS || days > MAX_REMIND_DAYS) {
      setRemindDaysError(`Введите число от ${MIN_REMIND_DAYS} до ${MAX_REMIND_DAYS}`);
      return;
    }
    hapticSelection();
    setRemindDaysBefore(days);
    setRemindPromptOpen(false);
  };

  /** Adds a tab and, on success, files the current draft under it. */
  const createCategory = (raw: string): string | null => {
    if (!onAddCategory) {
      return null;
    }
    const name = normalizeCategoryName(raw);
    if (name === null) {
      return 'Введите название категории';
    }
    const failure = onAddCategory(name);
    if (failure === null) {
      setCategory(name);
      // The new chip lands at the end of the strip; bring it into view.
      requestAnimationFrame(() => {
        categoryScrollRef.current?.scrollToEnd({ animated: true });
      });
    }
    return failure;
  };

  const renameCategory = (from: string, to: string): string | null => {
    const failure = onRenameCategory?.(from, to) ?? null;
    if (failure === null) {
      const name = normalizeCategoryName(to);
      if (name !== null) {
        setCategory((current) => (current === from ? name : current));
      }
    }
    return failure;
  };

  const removeCategory = (name: string) => {
    onRemoveCategory?.(name);
    setCategory((current) => (current === name ? null : current));
  };

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={requestClose}
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={requestClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть форму платежа"
        />

        <KeyboardAwareView style={styles.keyboard} pointerEvents="box-none">
          <View
            style={[
              styles.sheet,
              isMono ? styles.sheetMono : null,
              { paddingBottom: Math.max(insets.bottom, spacing.xl) },
            ]}
          >
            <GlassBackdrop tone="sheet" radius={theme.sheetRadius} />
            <View style={styles.header}>
              <View style={styles.headerText}>
                <Text style={styles.overline}>{isEditing ? 'РЕДАКТИРОВАНИЕ' : 'НОВЫЙ ПЛАТЁЖ'}</Text>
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
              ref={scrollRef}
              style={styles.scroll}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <View ref={formContentRef} collapsable={false} style={styles.scrollContent}>
                {/* Two open lines: the name and the sum share one underline (#45). */}
                <View style={styles.hero}>
                  <View
                    ref={titleFieldRef}
                    collapsable={false}
                    style={[styles.heroField, errors.title ? styles.heroFieldInvalid : null]}
                  >
                    <TextInput
                      value={title}
                      onChangeText={(text) => {
                        setTitle(text);
                        if (errors.title) {
                          setErrors((current) => ({ ...current, title: undefined }));
                        }
                      }}
                      placeholder="Название платежа, например Аренда"
                      placeholderTextColor={theme.colors.textMuted}
                      maxLength={64}
                      autoCorrect={false}
                      accessibilityLabel="Название платежа"
                      onFocus={onInputFocus}
                      style={styles.heroTitleInput}
                    />
                  </View>
                  {errors.title ? <Text style={styles.error}>{errors.title}</Text> : null}

                  <View
                    ref={amountFieldRef}
                    collapsable={false}
                    onLayout={({ nativeEvent: { layout: { width } } }) =>
                      setCurrencyLayout((current) => ({ ...current, row: width }))}
                    style={[styles.heroField, errors.amount ? styles.heroFieldInvalid : null]}
                  >
                    {/* The hit area spans the whole line: a tap anywhere left of
                      the toggle jumps straight into the digits. */}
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
                        accessibilityLabel="Сумма платежа"
                        onFocus={(event) => {
                          setCurrencyOpen(false);
                          onInputFocus(event);
                        }}
                        onLayout={(event) => setAmountWidth(event.nativeEvent.layout.width)}
                        style={[styles.heroAmountInput, { fontSize: amountFontSize }]}
                      />
                    </Pressable>
                    <View style={styles.amountControls}>
                      <SlidingChoiceChips
                        open={isCurrencyOpen}
                        progress={currencyAnimation}
                        maxWidth={currencyMaxWidth}
                        accessibilityLabel="Варианты валюты платежа"
                        options={CURRENCY_PRESETS.map((preset) => ({
                          value: preset.value, label: preset.value, accessibilityLabel: preset.label,
                        }))}
                        value={currency}
                        onChange={(value) => {
                          setCurrency(value);
                          setCurrencyOpen(false);
                        }}
                      />
                      <Pressable
                        onPress={() => {
                          hapticSelection();
                          setCurrencyOpen((open) => !open);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel="Валюта платежа"
                        onLayout={({ nativeEvent: { layout: { width } } }) =>
                          setCurrencyLayout((current) => ({ ...current, currency: width }))}
                        accessibilityValue={{ text: currency }}
                        accessibilityState={{ expanded: isCurrencyOpen }}
                        style={({ pressed }) => [styles.amountControlTouch, pressed && styles.pressed]}
                      >
                        <View style={[styles.approxPill, styles.currencyPill]}>
                          <Text style={styles.currencyText}>{currencySymbol(currency)}</Text>
                          <Animated.View style={{ transform: [{ rotate: currencyAnimation.interpolate({
                            inputRange: [0, 1], outputRange: ['0deg', '180deg'],
                          }) }] }}>
                            <ChevronLeft size={12} color={theme.colors.textSecondary} strokeWidth={2.2} />
                          </Animated.View>
                        </View>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          hapticSelection();
                          setApproximate((value) => !value);
                          setCurrencyOpen(false);
                          clearError('variance');
                        }}
                        accessibilityRole="switch"
                        accessibilityState={{ checked: isApproximate, expanded: isApproximate }}
                        accessibilityLabel="Примерная сумма"
                        onLayout={({ nativeEvent: { layout: { width } } }) =>
                          setCurrencyLayout((current) => ({ ...current, approx: width }))}
                        accessibilityHint="Показать или скрыть поле вилки отклонения"
                        style={({ pressed }) => [styles.amountControlTouch, pressed && styles.pressed]}
                      >
                        <View style={[styles.approxPill, isApproximate && styles.approxPillActive]}>
                          <Text style={[styles.approxText, isApproximate && styles.approxTextActive]}>
                            ≈
                          </Text>
                        </View>
                      </Pressable>
                    </View>
                  </View>
                  {errors.amount ? <Text style={styles.error}>{errors.amount}</Text> : null}

                  {isApproximate ? (
                    <View>
                      <View ref={varianceFieldRef} collapsable={false} style={styles.varianceBlock}>
                        <View
                          style={[styles.varianceShell, errors.variance ? styles.inputError : null]}
                        >
                          <Text style={styles.inputPrefix}>±</Text>
                          <TextInput
                            value={varianceText}
                            onChangeText={(text) => {
                              setVarianceText(digitsOnly(text, 7));
                              if (errors.variance) {
                                setErrors((current) => ({ ...current, variance: undefined }));
                              }
                            }}
                            placeholder="0"
                            placeholderTextColor={theme.colors.textMuted}
                            keyboardType="number-pad"
                            accessibilityLabel={`Вилка отклонения, ${currency}`}
                            onFocus={onInputFocus}
                            style={[styles.input, styles.inputBare]}
                          />
                          <Text style={styles.inputSuffix}>{currencySymbol(currency)}</Text>
                        </View>
                        {errors.variance ? (
                          <Text style={styles.error}>{errors.variance}</Text>
                        ) : null}
                      </View>
                    </View>
                  ) : null}
                  {amountPreview && isApproximate ? (
                    <Text style={styles.preview}>{amountPreview}</Text>
                  ) : null}
                </View>

                <View style={styles.section}>
                  <Text style={styles.fieldLabel}>Категория</Text>
                  <View style={styles.categoryRow}>
                    <ScrollView
                      ref={categoryScrollRef}
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      keyboardShouldPersistTaps="handled"
                      style={styles.categoryScroll}
                      contentContainerStyle={styles.categoryChips}
                    >
                      {categoryOptions.map((option) => {
                        const isActive = option.value === (category ?? '');
                        return (
                          <Pressable
                            key={option.value === '' ? '__none__' : option.value}
                            onPress={() => {
                              hapticSelection();
                              setCategory(option.value === '' ? null : option.value);
                            }}
                            accessibilityRole="button"
                            accessibilityState={{ selected: isActive }}
                            style={({ pressed }) => [
                              styles.categoryChip,
                              isActive && styles.categoryChipActive,
                              pressed && styles.pressed,
                            ]}
                          >
                            <Text
                              style={[
                                styles.categoryChipLabel,
                                isActive && styles.categoryChipLabelActive,
                              ]}
                              numberOfLines={1}
                            >
                              {option.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>

                    {canManageCategories ? (
                      <Pressable
                        onPress={() => {
                          hapticSelection();
                          setCategoryManagerOpen(true);
                        }}
                        hitSlop={4}
                        accessibilityRole="button"
                        accessibilityLabel="Управление категориями"
                        style={({ pressed }) => [styles.gearButton, pressed && styles.pressed]}
                      >
                        <Settings size={15} color={theme.colors.chipText} strokeWidth={2.2} />
                      </Pressable>
                    ) : null}
                  </View>
                </View>

                <View style={styles.section}>
                  {repeat === 'recurring' ? (
                    <Text style={styles.fieldLabel}>Регулярность</Text>
                  ) : null}

                  {repeat === 'recurring' ? (
                    <View ref={stepFieldRef} collapsable={false}>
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
                        onUnitChange={setUnit}
                      />
                    </View>
                  ) : null}

                  <View ref={startFieldRef} collapsable={false}>
                    <DateField
                      label={repeat === 'once' ? 'Дата платежа' : 'Дата первого списания'}
                      value={startDate}
                      onChange={(iso) => {
                        setStartDate(iso);
                        clearError('startDate');
                      }}
                      draftValue={startDateText}
                      onDraftChange={setStartDateText}
                      quickPicks={QUICK_DATES}
                      defaultValue={defaultDate}
                      onInputFocus={onInputFocus}
                      error={errors.startDate}
                      compact
                    />
                  </View>

                  {repeat === 'recurring' ? (
                    <>
                      <View style={styles.switchRow}>
                        <View style={styles.switchText}>
                          <Text style={styles.switchTitle}>Ограничить датой окончания</Text>
                        </View>
                        <AppSwitch
                          value={hasEndDate}
                          onValueChange={(value) => {
                            setHasEndDate(value);
                            if (value && !endDate) {
                              setEndDate(startDate);
                              setEndDateText(formatDateInput(startDate));
                            }
                            clearError('endDate');
                          }}
                          accessibilityLabel="Ограничить датой окончания"
                        />
                      </View>

                      {hasEndDate ? (
                        <View ref={endFieldRef} collapsable={false}>
                          <DateField
                            label="Дата окончания"
                            value={endDate}
                            onChange={(iso) => {
                              setEndDate(iso);
                              clearError('endDate');
                            }}
                            draftValue={endDateText}
                            onDraftChange={setEndDateText}
                            minimumDate={startDate}
                            onInputFocus={onInputFocus}
                            canReset
                            resetIcon="clear"
                            resetLabel="Убрать дату окончания"
                            onReset={() => {
                              setEndDate('');
                              setHasEndDate(false);
                              setEndDateText('');
                              if (errors.endDate) {
                                setErrors((current) => ({ ...current, endDate: undefined }));
                              }
                            }}
                            error={errors.endDate}
                            compact
                          />
                        </View>
                      ) : null}
                    </>
                  ) : null}
                </View>

                <View style={styles.section}>
                  <View style={styles.switchRow}>
                    <View style={styles.switchText}>
                      <Text style={styles.switchTitle}>Напомнить о платеже</Text>
                    </View>
                    <AppSwitch
                      value={remindEnabled}
                      onValueChange={(value) => {
                        hapticSelection();
                        setRemindEnabled(value);
                      }}
                      accessibilityLabel="Напомнить о платеже"
                    />
                  </View>

                  {remindEnabled ? (
                    <>
                      <View style={styles.remindChips}>
                        {REMIND_PRESETS.map((preset) => {
                          const isActive = remindDaysBefore === preset.days;
                          return (
                            <Pressable
                              key={preset.days}
                              onPress={() => {
                                hapticSelection();
                                setRemindDaysBefore(preset.days);
                              }}
                              accessibilityRole="button"
                              accessibilityState={{ selected: isActive }}
                              style={({ pressed }) => [
                                styles.categoryChip,
                                isActive && styles.categoryChipActive,
                                pressed && styles.pressed,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.categoryChipLabel,
                                  isActive && styles.categoryChipLabelActive,
                                ]}
                              >
                                {preset.label}
                              </Text>
                            </Pressable>
                          );
                        })}
                        <Pressable
                          onPress={openRemindPrompt}
                          accessibilityRole="button"
                          accessibilityLabel="Своё количество дней"
                          accessibilityState={{ selected: isCustomRemindDays }}
                          style={({ pressed }) => [
                            styles.categoryChip,
                            isCustomRemindDays && styles.categoryChipActive,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Text
                            style={[
                              styles.categoryChipLabel,
                              isCustomRemindDays && styles.categoryChipLabelActive,
                            ]}
                          >
                            {isCustomRemindDays ? `За ${remindDaysBefore} дн.` : 'Своё'}
                          </Text>
                          <Pencil
                            size={11}
                            color={
                              isCustomRemindDays
                                ? theme.variant === 'mono'
                                  ? theme.colors.textOnAccent
                                  : theme.colors.chipActiveText
                                : theme.colors.textMuted
                            }
                            strokeWidth={2.4}
                          />
                        </Pressable>
                      </View>
                      <Text style={styles.remindNote}>
                        В {settings.reminderTime} · время меняется в Настройках
                      </Text>
                    </>
                  ) : null}
                </View>

                {isEditing ? (
                  <View style={styles.section}>
                    <View style={styles.switchRow}>
                      <View style={styles.switchText}>
                        <Text style={styles.switchTitle}>Пауза</Text>
                      </View>
                      <AppSwitch
                        value={!isActive}
                        onValueChange={(value) => {
                          setActive(!value);
                        }}
                        tone="warning"
                        accessibilityLabel="На паузе"
                      />
                    </View>
                  </View>
                ) : null}
              </View>
            </ScrollView>

            <View style={styles.footer}>
              <Pressable
                onPress={handleSave}
                accessibilityRole="button"
                accessibilityLabel={isEditing ? 'Сохранить платёж' : 'Создать платёж'}
                style={({ pressed }) => [styles.saveButton, pressed && styles.pressed]}
              >
                <Text style={styles.saveText}>{isEditing ? 'Сохранить' : 'Создать платёж'}</Text>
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
        </KeyboardAwareView>

        <ConfirmDialog
          visible={isConfirmOpen}
          title="Отменить изменения?"
          message="Введённые данные не сохранятся."
          cancelLabel="Продолжить"
          confirmLabel="Отменить изменения"
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => {
            setConfirmOpen(false);
            onClose();
          }}
        />

        <Modal
          visible={isRemindPromptOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setRemindPromptOpen(false)}
        >
          <KeyboardAwareView style={styles.promptOverlay}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setRemindPromptOpen(false)}
              accessibilityRole="button"
              accessibilityLabel="Закрыть"
            />
            <View style={styles.promptCard}>
              <Text style={styles.promptTitle}>За сколько дней?</Text>
              <TextInput
                value={remindDaysText}
                onChangeText={(text) => {
                  setRemindDaysText(text);
                  setRemindDaysError(null);
                }}
                autoFocus
                placeholder={`${MIN_REMIND_DAYS}–${MAX_REMIND_DAYS}`}
                placeholderTextColor={theme.colors.textMuted}
                keyboardType="number-pad"
                maxLength={2}
                accessibilityLabel="Количество дней"
                onSubmitEditing={submitRemindDays}
                style={styles.promptInput}
              />
              {remindDaysError ? <Text style={styles.error}>{remindDaysError}</Text> : null}
              <View style={styles.promptActions}>
                <Pressable
                  onPress={() => setRemindPromptOpen(false)}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.ghostButton, pressed && styles.pressed]}
                >
                  <Text style={styles.ghostText}>Отмена</Text>
                </Pressable>
                <Pressable
                  onPress={submitRemindDays}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.applyButton, pressed && styles.pressed]}
                >
                  <Text style={styles.applyButtonText}>Сохранить</Text>
                </Pressable>
              </View>
            </View>
          </KeyboardAwareView>
        </Modal>

        {isCategoryManagerOpen && canManageCategories ? (
          <CategoryManagerSheet
            categories={categoryNames}
            onAdd={createCategory}
            onRename={renameCategory}
            onRemove={removeCategory}
            onClose={() => setCategoryManagerOpen(false)}
          />
        ) : null}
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
      borderColor: theme.colors.glassBorderStrong,
      backgroundColor: theme.variant === 'glass' ? 'transparent' : theme.colors.sheetSurface,
      overflow: 'hidden',
      ...glassBackdropFilter(theme, theme.sheetBackdropBlur),
      ...theme.shadows.card,
    },
    /** Monochrome: matte graphite pane with one crisp hairline. */
    sheetMono: {
      borderColor: theme.colors.monoInputBorder,
      backgroundColor: theme.colors.monoSheet,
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
      width: 36,
      height: 36,
      borderRadius: theme.controlRadius,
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
      flex: 1,
      flexShrink: 1,
      minWidth: AMOUNT_INPUT_MIN_WIDTH,
      paddingHorizontal: 0,
      paddingVertical: 4,
      fontSize: 26,
      fontWeight: '700',
      letterSpacing: -0.4,
      color: theme.colors.textPrimary,
      ...webInputReset,
    },
    amountControls: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: AMOUNT_CONTROL_GAP,
      minWidth: 0,
      flexShrink: 1,
    },
    amountControlTouch: {
      minWidth: MIN_TOUCH,
      minHeight: MIN_TOUCH,
      flexShrink: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    currencyPill: {
      flexDirection: 'row',
      gap: spacing.xxs,
      paddingHorizontal: spacing.xs,
    },
    currencyText: {
      minWidth: spacing.md,
      textAlign: 'center',
      fontSize: typography.body.fontSize,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },

    /** Whole left half of the sum line: a tap here focuses the input. */
    amountHit: {
      flex: 1,
      flexShrink: 1,
      minWidth: AMOUNT_INPUT_MIN_WIDTH,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    approxPill: {
      height: 28,
      minWidth: 32,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 10,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.controlEdge,
      backgroundColor: theme.colors.controlFill,
    },
    approxPillActive: {
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    approxText: {
      fontSize: 18,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    approxTextActive: {
      color: theme.colors.accent,
      fontWeight: '700',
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
    /** Category chips scroll sideways so the gear never leaves the screen. */
    categoryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    categoryScroll: {
      flexShrink: 1,
    },
    categoryChips: {
      gap: 8,
      paddingRight: 2,
    },
    categoryChip: {
      height: 36,
      maxWidth: 180,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      justifyContent: 'center',
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.chipBorder,
      backgroundColor: theme.colors.chipSurface,
    },
    categoryChipActive: {
      /* Monochrome themes invert the chip instead of tinting it. */
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.chipActiveBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.chipActiveSurface,
    },
    categoryChipLabel: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.chipText,
    },
    categoryChipLabelActive: {
      color: theme.variant === 'mono' ? theme.colors.monoTabActiveInk : theme.colors.chipActiveText,
      fontWeight: '600',
    },
    /** Gear at the end of the chip strip: same 36px box as the chips. */
    gearButton: {
      width: 36,
      height: 36,
      borderRadius: theme.controlRadius,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.controlEdge,
      backgroundColor: theme.colors.controlFill,
    },
    input: {
      minHeight: 44,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
      color: theme.colors.textPrimary,
      fontSize: 15,
      fontWeight: '600',
      ...webInputReset,
    },
    inputError: {
      borderColor: theme.colors.danger,
    },
    varianceBlock: {
      maxWidth: 180,
      width: '100%',
      gap: spacing.xs,
    },
    varianceShell: {
      minHeight: 40,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.sm,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.controlEdge,
      backgroundColor: theme.colors.controlFill,
    },
    inputBare: {
      flex: 1,
      // Without `minWidth: 0` the input's intrinsic width pushes the ₽ suffix
      // past the shell border on web.
      minWidth: 0,
      minHeight: 42,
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
    preview: {
      ...typography.caption,
      fontSize: 12,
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
      borderTopColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.divider,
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
    remindChips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    remindNote: {
      ...typography.caption,
      fontSize: 11.5,
      color: theme.colors.textMuted,
    },
    /* ---------- Custom lead-time prompt ---------- */
    promptOverlay: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.lg,
      backgroundColor: theme.colors.overlay,
    },
    promptCard: {
      width: '100%',
      maxWidth: 360,
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: theme.cardRadius,
      borderWidth: 1,
      borderColor: theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.border,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoSheet : theme.colors.sheetSurface,
      ...theme.shadows.card,
    },
    promptTitle: {
      ...typography.headline,
      fontSize: 16,
      color: theme.colors.textPrimary,
    },
    promptInput: {
      height: 48,
      paddingHorizontal: spacing.sm,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.border,
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoInput : theme.colors.inputFill,
      color: theme.colors.textPrimary,
      fontSize: 16,
      fontWeight: '600',
      ...webInputReset,
    },
    promptActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    ghostButton: {
      flex: 1,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.border,
    },
    ghostText: {
      ...typography.label,
      fontSize: 13,
      color: theme.colors.textSecondary,
    },
    applyButton: {
      flex: 1,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: theme.controlRadius,
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accent,
    },
    applyButtonText: {
      fontSize: 13.5,
      fontWeight: '700',
      color: theme.variant === 'mono' ? theme.colors.monoPrimaryInk : theme.colors.textOnAccent,
    },
    pressed: {
      opacity: 0.75,
    },
  });
