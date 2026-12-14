import dayjs from 'dayjs';
import { CalendarDays, ChevronDown, ChevronLeft, Clock, Settings, Trash2, X } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import {
  Animated,
  Keyboard,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeyboardInset } from '@/hooks/useKeyboardInset';
import { useKeyboardScroll } from '@/hooks/useKeyboardScroll';
import { useMoneyInput } from '@/hooks/useMoneyInput';
import { useSettings } from '@/hooks/useSettings';
import { normalizeCategoryName } from '@/storage/categoriesStore';
import { clampRemindDays } from '@/storage/settingsStore';
import type { Theme } from '@/theme';
import {
  MIN_TOUCH,
  glassBackdropFilter,
  radius,
  sheetShell,
  spacing,
  typography,
  useResponsive,
  webInputReset,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment, PaymentFormValues, RepeatMode } from '@/types';
import { CATEGORY_PRESETS } from '@/utils/categories';
import { shiftISODate, toISODate } from '@/utils/dateEngine';
import { CURRENCY_PRESETS, currencySymbol, normalizeCurrency, formatAmountLabel, formatDateInput, formatMoneyInput, parseMoneyInput } from '@/utils/format';
import {
  parseReminderMoment,
  paymentScheduleValues,
  validatePaymentDraft,
  type PaymentFormErrors,
} from '@/utils/paymentValues';
import { hapticImpactLight, hapticSelection, hapticWarning } from '@/utils/haptics';
import {
  describeReminderMoment,
  previewReminder,
  reminderPillMoment,
  requestNotificationPermission,
  sameDayReminderClock,
  shiftPinnedReminder,
  type ReminderPreviewInput,
} from '@/utils/reminders';

import { AnimatedSheet } from './AnimatedSheet';
import { AppSwitch } from './AppSwitch';
import { CategoryManagerSheet } from './CategoryManagerSheet';
import { CategoryPickerSheet } from './CategoryPickerSheet';
import { ConfirmDialog } from './ConfirmDialog';
import { DateField } from './DateField';
import { GlassBackdrop } from './GlassSurface';
import { SheetHint } from './HintCard';
import { RepeatStepFields, type RepeatUnit } from './RepeatStepFields';
import { ReminderDatePicker } from './ReminderDatePicker';
import { ReminderMomentPicker } from './ReminderMomentPicker';
import { SlidingChoiceChips, useChoiceChipsAnimation } from './SegmentedControl';
import { SheetTitle } from './SheetTitle';

const AMOUNT_INPUT_MIN_WIDTH = 56;
const AMOUNT_CONTROL_GAP = 6;
/** Largest sum type size; the input drops below it only to stay on one line. */
const AMOUNT_FONT_MAX = 28;

const QUICK_DATES = [
  { label: 'Сегодня', offset: 0 },
  { label: 'Завтра', offset: 1 },
  { label: '+7 дн.', offset: 7 },
] as const;

/** Lead times of the per-payment reminder (#41); a pinned day overrides them. */
const REMIND_PRESETS: readonly { days: number; label: string }[] = [
  { days: 0, label: 'В день платежа' },
  { days: 1, label: 'За 1 день' },
  { days: 3, label: 'За 3 дня' },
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
  const responsive = useResponsive();
  const insets = useSafeAreaInsets();
  const isMono = theme.variant === 'mono';
  const { settings, updateSettings } = useSettings();
  const isEditing = initialPayment !== null;

  /** Help of the «?» plate in the header: the same dense card of the mode. */
  const [isHelpOpen, setHelpOpen] = useState(false);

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
  const amount = useMoneyInput(
    initialPayment?.amount !== null && initialPayment?.amount !== undefined
      ? formatMoneyInput(initialPayment.amount)
      : '',
    { maxIntegerDigits: 9 },
  );
  const variance = useMoneyInput(
    initialPayment?.variance ? formatMoneyInput(initialPayment.variance) : '',
    { maxIntegerDigits: 7 },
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
  /** The heading names the schedule, so it matches the record being saved. */
  const sheetTitleText = isEditing
    ? 'Изменить платёж'
    : repeat === 'recurring'
      ? 'Регулярный платёж'
      : 'Разовый платёж';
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
  /** Own clock; older records have none and keep the settings time. */
  const [remindTime, setRemindTime] = useState(
    initialPayment?.remindTime ?? settings.reminderTime,
  );
  /** «Своё» pins an absolute moment; the presets clear it again. */
  const [remindAt, setRemindAt] = useState<string | null>(initialPayment?.remindAt ?? null);
  /** The clock and the pinned day live in their own compact sheets. */
  const [isTimePickerOpen, setTimePickerOpen] = useState(false);
  const [isDatePickerOpen, setDatePickerOpen] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [errors, setErrors] = useState<PaymentFormErrors>({});
  const [isConfirmOpen, setConfirmOpen] = useState(false);
  /** The delete button asks first; the discard dialog above keeps the draft. */
  const [isDeleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [isCategoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [isCategoryPickerOpen, setCategoryPickerOpen] = useState(false);
  /** The whole sum line focuses the digits, not just the rendered text. */
  const amountInputRef = useRef<TextInputInstance>(null);
  const { ref: scrollRef, onInputFocus } = useKeyboardScroll();
  /** Footer rides above the keyboard while the sheet top stays put (#32). */
  const { inset: keyboardInset, topGap, onLayout: onHostLayout } = useKeyboardInset();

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
    amountText: amount.value,
    varianceText: variance.value,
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
    remindTime,
    remindAt,
  };
  const trimmedTitle = title.trim();
  const amountValue = parseMoneyInput(amount.value);
  const varianceValue =
    amountValue !== null && isApproximate ? parseMoneyInput(variance.value) : null;
  const amountFontSize = amountWidth > 0
    ? Math.min(AMOUNT_FONT_MAX, Math.max(typography.label.fontSize,
      (amountWidth - spacing.xs) / (Math.max(1, amount.value.length) * 0.7 * fontScale)))
    : AMOUNT_FONT_MAX;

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
      remindTime,
      remindAt: remindEnabled ? remindAt : null,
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

  const canManageCategories =
    onAddCategory !== undefined && onRenameCategory !== undefined && onRemoveCategory !== undefined;

  /** The same inputs the scheduler will read once the form is submitted. */
  const reminderInput = {
    kind: initialPayment?.kind ?? 'expense',
    remindOnDate: initialPayment?.remindOnDate ?? false,
    remindEnabled,
    remindDaysBefore,
    remindTime,
    remindAt,
    ...paymentScheduleValues(draft, startDate),
    startDate,
    endDate: repeat === 'once' || !hasEndDate || endDate === '' ? null : endDate,
  } satisfies ReminderPreviewInput;
  const remindPreview = previewReminder(reminderInput, settings.reminderTime);
  /**
   * One moment feeds both pills and the note under them: a pinned day keeps
   * the clock of the time row, so picking a date can never leave the note on
   * the old relative lead.
   */
  const remindMoment = reminderPillMoment(reminderInput, remindTime, remindPreview);
  /** "Напомнит 07.12.2026 в 09:00", red only when that moment is already down. */
  const remindSummary = remindEnabled && remindMoment !== null
    ? {
        text: `Напомнит ${describeReminderMoment(remindMoment)}`,
        // The preview flags say exactly whether the shown moment is behind:
        // a spent pin raises `customPast`, a spent lead raises `past`.
        warn: remindPreview.past || remindPreview.customPast,
      }
    : null;
  /** At most one compact line below the summary; a blocked permission wins. */
  const reminderNotice = permissionDenied
    ? Platform.OS === 'web'
      ? 'Браузер не дал разрешение на уведомления'
      : 'Нет разрешения на уведомления'
    : null;
  /** The global switch is the only thing left to fix, so offer it right here. */
  const remindersOff = !settings.remindersEnabled;
  const today = dayjs().format('YYYY-MM-DD');
  /** The date sheet opens on the pinned day, or on the first day still ahead. */
  const customDateValue =
    remindAt !== null ? remindAt.slice(0, 10) : startDate > today ? startDate : today;
  /** The day pill reads the very same moment as the note beneath it. */
  const remindDay = remindMoment !== null ? toISODate(remindMoment) : customDateValue;
  /** Lead chips live under the calendar grid and stay relative days. */
  const dueDate = remindPreview.dueDate;
  const reminderQuickPicks = dueDate === null
    ? []
    : REMIND_PRESETS.map((preset) => ({
        label: preset.label,
        date: shiftISODate(dueDate, -preset.days),
      }));

  /** Turns the global switch on from the form; the provider reschedules itself. */
  const enableGlobalReminders = async () => {
    hapticSelection();
    setPermissionDenied(false);
    updateSettings({ remindersEnabled: true });
    const granted = await requestNotificationPermission();
    setPermissionDenied(!granted);
  };

  const toggleReminders = async (value: boolean) => {
    hapticSelection();
    setPermissionDenied(false);
    setRemindEnabled(value);
    if (!value) {
      return;
    }
    // A charge due today would land in the past with a 1–3 day lead, so the
    // day-of-charge nudge is the only one that can still be ahead.
    const leadPreview = previewReminder(
      { ...reminderInput, remindEnabled: true },
      settings.reminderTime,
    );
    const lead =
      remindAt === null && (leadPreview.at === null || leadPreview.past)
        ? 0
        : remindDaysBefore;
    if (lead !== remindDaysBefore) {
      setRemindDaysBefore(lead);
    }
    // The default 09:00 is already spent on some days: a nudge that lands
    // today moves to the next free hour instead of a red "already passed".
    const moment = previewReminder(
      { ...reminderInput, remindEnabled: true, remindDaysBefore: lead },
      settings.reminderTime,
    );
    const pinned = parseReminderMoment(remindAt);
    const clock = sameDayReminderClock(pinned ?? moment.at);
    if (clock !== null) {
      setRemindTime(clock);
      if (remindAt !== null) {
        setRemindAt(`${remindAt.slice(0, 10)}T${clock}`);
      }
    }
    // The permission prompt belongs to this explicit switch, not to launch (#15).
    const granted = await requestNotificationPermission();
    // The choice stays saved even when delivery is blocked: the note below
    // explains what the system or the browser still needs.
    setPermissionDenied(!granted);
  };

  const applyRemindTime = (value: string) => {
    setTimePickerOpen(false);
    setRemindTime(value);
    // A pinned moment keeps its day and takes the new clock.
    if (remindAt !== null) {
      setRemindAt(`${remindAt.slice(0, 10)}T${value}`);
    }
  };

  const applyRemindDate = (iso: string) => {
    setDatePickerOpen(false);
    setRemindAt(`${iso}T${remindTime}`);
    // Later repeats keep the lead time the picked day implies.
    const relative = previewReminder({ ...reminderInput, remindAt: null }, settings.reminderTime);
    if (relative.dueDate !== null) {
      const lead = dayjs(relative.dueDate).startOf('day').diff(dayjs(iso).startOf('day'), 'day');
      setRemindDaysBefore(clampRemindDays(lead));
    }
  };

  /** A lead chip stores the relative day, so later repeats keep the same lead. */
  const applyRemindPreset = (iso: string) => {
    setDatePickerOpen(false);
    setRemindAt(null);
    if (dueDate !== null) {
      setRemindDaysBefore(clampRemindDays(dayjs(dueDate).diff(dayjs(iso), 'day')));
    }
  };

  /**
   * A moved payment date drags its reminder along: a pinned day keeps the same
   * distance from the new date, a relative preset is recomputed by its lead.
   */
  const applyStartDate = (iso: string) => {
    setRemindAt(shiftPinnedReminder(remindAt, remindTime, startDate, iso));
    setStartDate(iso);
    clearError('startDate');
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
      animationType={responsive.isWide ? 'fade' : 'slide'}
      statusBarTranslucent
      onRequestClose={requestClose}
    >
      <View style={styles.overlay} onLayout={onHostLayout}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={requestClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть форму платежа"
        />

        <View
          style={[styles.keyboard, { paddingBottom: keyboardInset }]}
          pointerEvents="box-none"
        >
          <AnimatedSheet
            layout={responsive}
            style={[
              sheetShell(theme, responsive),
              styles.sheet,
              isMono ? styles.sheetMono : null,
              { marginTop: topGap, paddingBottom: Math.max(insets.bottom, spacing.md) },
            ]}
          >
            <GlassBackdrop
              tone="sheet"
              radius={theme.sheetRadius}
              corners={responsive.isWide ? 'all' : 'top'}
            />
            <View style={styles.header}>
              <SheetTitle text={sheetTitleText} />
              <View style={styles.headerActions}>
                <Pressable
                  onPress={() => {
                    hapticSelection();
                    setHelpOpen(true);
                  }}
                  hitSlop={4}
                  accessibilityRole="button"
                  accessibilityLabel="Справка по платежу"
                  accessibilityHint="Коротко о том, как заполнить платёж"
                  style={({ pressed }) => [styles.helpButton, pressed && styles.pressed]}
                >
                  <Text style={styles.helpButtonText}>?</Text>
                </Pressable>
                <Pressable
                  onPress={requestClose}
                  hitSlop={4}
                  accessibilityRole="button"
                  accessibilityLabel="Закрыть"
                  style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
                >
                  <X size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />
                </Pressable>
              </View>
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
                      placeholder="Название"
                      /* Muted ink drops to ~2.9:1 on the dark palettes; secondary reads. */
                      placeholderTextColor={theme.colors.textSecondary}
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
                        value={amount.value}
                        selection={amount.selection}
                        onSelectionChange={amount.onSelectionChange}
                        onChangeText={(text) => {
                          amount.onChangeText(text);
                          if (errors.amount) {
                            setErrors((current) => ({ ...current, amount: undefined }));
                          }
                        }}
                        placeholder="0"
                        placeholderTextColor={theme.colors.textMuted}
                        keyboardType="decimal-pad"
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
                            value={variance.value}
                            selection={variance.selection}
                            onSelectionChange={variance.onSelectionChange}
                            onChangeText={(text) => {
                              variance.onChangeText(text);
                              if (errors.variance) {
                                setErrors((current) => ({ ...current, variance: undefined }));
                              }
                            }}
                            placeholder="0"
                            placeholderTextColor={theme.colors.textMuted}
                            keyboardType="decimal-pad"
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
                  {/* One tactile selector instead of a horizontally scrolling strip:
                      the label stays on the left, the value and gear hug the edge. */}
                  <View style={styles.categoryRow}>
                    <Text style={styles.fieldLabel}>Категория</Text>
                    <View style={styles.categoryControls}>
                      <Pressable
                        onPress={() => {
                          hapticSelection();
                          setCategoryPickerOpen(true);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Категория: ${category ?? 'Без категории'}`}
                        accessibilityHint="Открыть сетку категорий"
                        accessibilityState={{ expanded: isCategoryPickerOpen }}
                        style={({ pressed }) => [styles.categorySelect, pressed && styles.pressed]}
                      >
                        <Text style={styles.categorySelectLabel} numberOfLines={1}>
                          {category ?? 'Без категории'}
                        </Text>
                        <ChevronDown
                          size={14}
                          color={theme.colors.textSecondary}
                          strokeWidth={2.4}
                        />
                      </Pressable>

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
                      onChange={applyStartDate}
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
                      onValueChange={(value) => void toggleReminders(value)}
                      accessibilityLabel="Напомнить о платеже"
                    />
                  </View>

                  {remindEnabled ? (
                    <>
                      {/* One row, two equal fields: the day and the clock. */}
                      <View style={styles.remindPickers}>
                        <View style={styles.remindField}>
                          <Text style={styles.remindFieldLabel}>Дата</Text>
                          <Pressable
                            onPress={() => {
                              hapticSelection();
                              setDatePickerOpen(true);
                            }}
                            accessibilityRole="button"
                            accessibilityLabel={`Дата напоминания ${formatDateInput(remindDay)}. Изменить`}
                            style={({ pressed }) => [styles.remindPill, pressed && styles.pressed]}
                          >
                            <CalendarDays
                              size={14}
                              color={theme.colors.textSecondary}
                              strokeWidth={2.2}
                            />
                            <Text style={styles.remindPillText} numberOfLines={1}>
                              {formatDateInput(remindDay)}
                            </Text>
                          </Pressable>
                        </View>
                        <View style={styles.remindField}>
                          <Text style={styles.remindFieldLabel}>Время</Text>
                          <Pressable
                            onPress={() => {
                              hapticSelection();
                              setTimePickerOpen(true);
                            }}
                            accessibilityRole="button"
                            accessibilityLabel={`Время напоминания ${remindTime}. Изменить`}
                            style={({ pressed }) => [styles.remindPill, pressed && styles.pressed]}
                          >
                            <Clock size={14} color={theme.colors.textSecondary} strokeWidth={2.2} />
                            <Text style={styles.remindPillText} numberOfLines={1}>
                              {remindTime}
                            </Text>
                          </Pressable>
                        </View>
                      </View>

                      {remindSummary ? (
                        <Text
                          style={[
                            styles.remindNote,
                            remindSummary.warn && styles.remindWarn,
                          ]}
                        >
                          {remindSummary.text}
                        </Text>
                      ) : null}
                      {reminderNotice ? (
                        <View style={styles.permissionRow}>
                          <Text
                            style={[
                              styles.remindNote,
                              permissionDenied && styles.remindWarn,
                              styles.permissionText,
                            ]}
                          >
                            {reminderNotice}
                          </Text>
                          {permissionDenied && Platform.OS !== 'web' ? (
                            <Pressable
                              onPress={() => void Linking.openSettings()}
                              accessibilityRole="button"
                              accessibilityLabel="Открыть настройки системы"
                              style={({ pressed }) => [
                                styles.permissionButton,
                                pressed && styles.pressed,
                              ]}
                            >
                              <Text style={styles.permissionButtonText}>Открыть настройки</Text>
                            </Pressable>
                          ) : null}
                        </View>
                      ) : remindersOff ? (
                        <Pressable
                          onPress={() => void enableGlobalReminders()}
                          accessibilityRole="button"
                          accessibilityLabel="Уведомления выключены в Настройках. Включить"
                          style={({ pressed }) => [styles.reminderLink, pressed && styles.pressed]}
                        >
                          <Text style={styles.reminderLinkText}>
                            Уведомления выключены в Настройках · Включить ›
                          </Text>
                        </Pressable>
                      ) : null}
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
                    Keyboard.dismiss();
                    setDeleteConfirmOpen(true);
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
          </AnimatedSheet>
        </View>

        <ConfirmDialog
          visible={isConfirmOpen}
          title="Отменить изменения?"
          message="Введённые данные не сохранятся."
          cancelLabel="Вернуться к редактированию"
          confirmLabel="Выйти без сохранения"
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => {
            setConfirmOpen(false);
            onClose();
          }}
        />

        <ConfirmDialog
          visible={isDeleteConfirmOpen}
          title="Удалить платёж?"
          message={
            initialPayment === null
              ? undefined
              : `«${initialPayment.title}» исчезнет из ленты. Запись можно вернуть сразу после удаления.`
          }
          cancelLabel="Оставить"
          confirmLabel="Удалить"
          onCancel={() => setDeleteConfirmOpen(false)}
          onConfirm={() => {
            setDeleteConfirmOpen(false);
            hapticImpactLight();
            onDelete?.();
          }}
        />

        <ReminderMomentPicker
          visible={isTimePickerOpen}
          value={remindTime}
          onCancel={() => setTimePickerOpen(false)}
          onConfirm={applyRemindTime}
        />

        <ReminderDatePicker
          visible={isDatePickerOpen}
          value={remindDay}
          minimumDate={today}
          quickPicks={reminderQuickPicks}
          onQuickPick={applyRemindPreset}
          activeQuickPick={remindAt === null ? remindDay : null}
          onClose={() => setDatePickerOpen(false)}
          onConfirm={applyRemindDate}
        />

        {isCategoryManagerOpen && canManageCategories ? (
          <CategoryManagerSheet
            categories={categoryNames}
            onAdd={createCategory}
            onRename={renameCategory}
            onRemove={removeCategory}
            onClose={() => setCategoryManagerOpen(false)}
          />
        ) : null}

        {isCategoryPickerOpen ? (
          <CategoryPickerSheet
            categories={categoryNames}
            value={category}
            onSelect={(next) => {
              setCategory(next);
              setCategoryPickerOpen(false);
            }}
            onClose={() => setCategoryPickerOpen(false)}
          />
        ) : null}

        {isHelpOpen ? (
          <SheetHint
            title="Как заполнить платёж"
            text="Сумму можно оставить пустой — счёт без цены Vesper напомнит вовремя и соберёт в отдельный список «без суммы». Значок валюты рядом с суммой переключает ₽, $, € и ₸, а кнопка «≈» включает вилку «±»: укажи примерный коридор, если точной цифры пока нет. Быстрые кнопки дат («Сегодня», «Завтра», «+7 дн.») ставят число одним нажатием. Платёж 29–31 числа не потеряется: в коротком месяце он сам ляжет на последний день. Внизу включается напоминание — там же выбирается, за сколько дней и в какое время его присылать."
            onClose={() => setHelpOpen(false)}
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
    /**
     * Pinned between the fixed top gap and the keyboard: the scroll area gives
     * way, the header and the footer stay exactly where they are.
     */
    sheet: {
      flex: 1,
      justifyContent: 'space-between',
      borderWidth: 1,
      borderColor: theme.colors.sheetGlassBorder,
      backgroundColor: theme.variant === 'glass' ? 'transparent' : theme.colors.sheetGlass,
      /* Brand pane: the moon-white sheen of the main cards over the dusk glass. */
      ...(theme.sheetHighlight ? { borderTopColor: theme.sheetHighlight } : {}),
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
      marginBottom: 14,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    closeButton: {
      width: 36,
      height: 36,
      borderRadius: theme.controlRadius,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** Round «?» next to the close plate: same 32×32, quiet chrome. */
    helpButton: {
      width: 32,
      height: 32,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    helpButtonText: {
      fontSize: 13.5,
      fontWeight: '800',
      lineHeight: 16,
      color: theme.colors.textSecondary,
    },
    scroll: {
      flex: 1,
    },
    scrollContent: {
      gap: 16,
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
      paddingVertical: 4,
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
      paddingVertical: 10,
      fontSize: 16,
      fontWeight: '500',
      color: theme.colors.textPrimary,
      ...webInputReset,
    },
    /** The sum keeps a real hit width, so the caret is never squeezed to "0". */
    heroAmountInput: {
      flex: 1,
      flexShrink: 1,
      minWidth: AMOUNT_INPUT_MIN_WIDTH,
      paddingHorizontal: 0,
      paddingVertical: 10,
      fontSize: AMOUNT_FONT_MAX,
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
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    approxPillActive: {
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
      /* Amber halo of the chosen variant. */
      ...(theme.controlGlow ? { boxShadow: `0 4px 16px ${theme.controlGlow}` } : {}),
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
    /** Category row: label left, the value selector and gear right. */
    categoryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    categoryControls: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      flexShrink: 1,
    },
    /** Category selector: one 36 px line with the gear beside it. */
    categorySelect: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexShrink: 1,
      maxWidth: 200,
      height: 36,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    categorySelectLabel: {
      flexShrink: 1,
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.chipText,
    },
    /** Gear at the end of the chip strip: same 36px box as the chips. */
    gearButton: {
      width: 36,
      height: 36,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    input: {
      minHeight: 44,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.fieldEdge,
      backgroundColor: theme.colors.fieldFill,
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
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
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
      height: 46,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accent,
      /* Amber halo of the primary action. */
      ...(theme.controlGlow ? { boxShadow: `0 4px 16px ${theme.controlGlow}` } : {}),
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
    /** Two equal columns: the day and the clock share one pill style. */
    remindPickers: {
      flexDirection: 'row',
      gap: 12,
    },
    remindField: {
      flex: 1,
    },
    remindFieldLabel: {
      marginBottom: 6,
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    remindPill: {
      height: 40,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surfaceAlt,
    },
    remindPillText: {
      flexShrink: 1,
      fontSize: 13.5,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    remindNote: {
      ...typography.caption,
      fontSize: 11.5,
      color: theme.colors.textMuted,
    },
    /** A moment that cannot fire is a warning, not a quiet note. */
    remindWarn: {
      ...typography.caption,
      fontSize: 11.5,
      fontWeight: '600',
      color: theme.colors.danger,
    },
    permissionRow: {
      gap: spacing.xs,
    },
    permissionText: {
      flexShrink: 1,
    },
    permissionButton: {
      alignSelf: 'flex-start',
      minHeight: 34,
      justifyContent: 'center',
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    permissionButtonText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.colors.accent,
    },
    /** A quiet accent line that fixes the global switch without leaving the form. */
    reminderLink: {
      alignSelf: 'flex-start',
    },
    reminderLinkText: {
      ...typography.caption,
      fontSize: 11.5,
      fontWeight: '600',
      color: theme.colors.accent,
    },
    pressed: {
      opacity: 0.75,
    },
  });
