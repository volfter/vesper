import dayjs from 'dayjs';
import { CalendarDays, ChevronLeft, Clock, Trash2, X } from 'lucide-react-native';
import { useRef, useState } from 'react';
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
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeyboardInset } from '@/hooks/useKeyboardInset';
import { useKeyboardScroll } from '@/hooks/useKeyboardScroll';
import { useMoneyInput } from '@/hooks/useMoneyInput';
import { useSettings } from '@/hooks/useSettings';
import type { Theme } from '@/theme';
import { MIN_TOUCH, glassBackdropFilter, radius, sheetShell, spacing, typography, useResponsive, webInputReset } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment, PaymentFormValues, RepeatMode } from '@/types';
import { CURRENCY_PRESETS, currencySymbol, normalizeCurrency, formatDateInput, formatMoneyInput, parseMoneyInput, validateDateInput } from '@/utils/format';
import { shiftISODate, toISODate } from '@/utils/dateEngine';
import { parseReminderMoment, paymentScheduleValues } from '@/utils/paymentValues';
import { hapticImpactLight, hapticSelection, hapticWarning } from '@/utils/haptics';
import {
  describeReminderMoment,
  previewReminder,
  reminderIsEnabled,
  reminderPillMoment,
  requestNotificationPermission,
  sameDayReminderClock,
  shiftPinnedReminder,
} from '@/utils/reminders';

import { AnimatedSheet } from './AnimatedSheet';
import { AppSwitch } from './AppSwitch';
import { ConfirmDialog } from './ConfirmDialog';
import { DateField } from './DateField';
import { GlassBackdrop } from './GlassSurface';
import { SheetHint } from './HintCard';
import { ReminderDatePicker } from './ReminderDatePicker';
import { ReminderMomentPicker } from './ReminderMomentPicker';
import { RepeatStepFields, type RepeatUnit } from './RepeatStepFields';
import { SlidingChoiceChips, useChoiceChipsAnimation } from './SegmentedControl';
import { SheetTitle } from './SheetTitle';

const AMOUNT_INPUT_MIN_WIDTH = 56;
const AMOUNT_CONTROL_GAP = 6;
/** Largest sum type size; the input drops below it only to stay on one line. */
const AMOUNT_FONT_MAX = 28;

/** Name a receipt gets when the user leaves the field empty. */
export const DEFAULT_INCOME_TITLE = 'Зачисление';

const QUICK_DATES = [
  { label: 'Сегодня', offset: 0 },
  { label: 'Завтра', offset: 1 },
  { label: '+7 дн.', offset: 7 },
] as const;

/** Lead times of a receipt nudge (#41); a pinned day overrides them. */
const REMIND_PRESETS: readonly { days: number; label: string }[] = [
  { days: 0, label: 'В день поступления' },
  { days: 1, label: 'За 1 день' },
];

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
  variance?: string;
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
  const responsive = useResponsive();
  const insets = useSafeAreaInsets();
  const { settings, updateSettings } = useSettings();
  const isEditing = initialIncome !== null;

  /** Help of the «?» plate in the header: the same dense card of the mode. */
  const [isHelpOpen, setHelpOpen] = useState(false);

  const [currency, setCurrency] = useState(() => normalizeCurrency(initialIncome?.currency));
  const [isCurrencyOpen, setCurrencyOpen] = useState(false);
  const currencyAnimation = useChoiceChipsAnimation(isCurrencyOpen);
  const [currencyLayout, setCurrencyLayout] = useState({ row: 0, currency: MIN_TOUCH, approx: MIN_TOUCH });
  const currencyMaxWidth = Math.max(0,
    currencyLayout.row - currencyLayout.currency - currencyLayout.approx -
    AMOUNT_INPUT_MIN_WIDTH - spacing.xs - AMOUNT_CONTROL_GAP * 2,
  );
  const [amountWidth, setAmountWidth] = useState(0);
  const { fontScale } = useWindowDimensions();
  const [title, setTitle] = useState(() => {
    const stored = initialIncome?.title ?? '';
    return stored === DEFAULT_INCOME_TITLE ? '' : stored;
  });
  const amount = useMoneyInput(
    initialIncome?.amount !== null && initialIncome?.amount !== undefined
      ? formatMoneyInput(initialIncome.amount)
      : '',
    { maxIntegerDigits: 9 },
  );
  const variance = useMoneyInput(
    initialIncome?.variance ? formatMoneyInput(initialIncome.variance) : '',
    { maxIntegerDigits: 7 },
  );
  const [isApproximate, setApproximate] = useState(
    initialIncome?.isApproximate === true || Boolean(initialIncome?.variance),
  );
  // The "+" menu and the widget row decide the regularity; the form never
  // re-asks it (#46).
  const repeat = initialRepeat(initialIncome, startingRepeat);
  /** The heading names the schedule, so it matches the record being saved. */
  const sheetTitleText = isEditing
    ? 'Изменить поступление'
    : repeat === 'recurring'
      ? 'Регулярное поступление'
      : 'Разовое поступление';
  const [unit, setUnit] = useState<RepeatUnit>(() => initialUnit(initialIncome));
  const [stepText, setStepText] = useState(() => String(initialStep(initialIncome)));
  const [date, setDate] = useState(initialIncome?.startDate ?? defaultDate);
  const [dateText, setDateText] = useState(() => formatDateInput(date));
  // Receipt reminders: off by default, on the due day unless moved a day early.
  const wasReminding = initialIncome !== null && reminderIsEnabled(initialIncome);
  const [remindEnabled, setRemindEnabled] = useState(wasReminding);
  const [remindLead, setRemindLead] = useState<0 | 1>(
    wasReminding && initialIncome?.remindOnDate === false ? 1 : 0,
  );
  /** Own clock; older records have none and keep the settings time. */
  const [remindTime, setRemindTime] = useState(
    initialIncome?.remindTime ?? settings.reminderTime,
  );
  /** A pinned day overrides the presets and keeps the clock from the time row. */
  const [remindAt, setRemindAt] = useState<string | null>(initialIncome?.remindAt ?? null);
  /** The clock and the pinned day live in their own compact sheets. */
  const [isTimePickerOpen, setTimePickerOpen] = useState(false);
  const [isDatePickerOpen, setDatePickerOpen] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [isConfirmOpen, setConfirmOpen] = useState(false);
  /** The delete button asks first; the discard dialog above keeps the draft. */
  const [isDeleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  /** The whole sum line focuses the digits, not just the rendered text. */
  const amountInputRef = useRef<TextInputInstance>(null);
  const { ref: scrollRef, onInputFocus } = useKeyboardScroll();
  /** Footer rides above the keyboard while the sheet top stays put (#32). */
  const { inset: keyboardInset, topGap, onLayout: onHostLayout } = useKeyboardInset();

  const trimmedTitle = title.trim();
  const amountValue = parseMoneyInput(amount.value);
  const varianceValue = amountValue !== null && isApproximate ? parseMoneyInput(variance.value) : null;
  const amountFontSize = amountWidth > 0
    ? Math.min(AMOUNT_FONT_MAX, Math.max(typography.label.fontSize,
      (amountWidth - spacing.xs) / (Math.max(1, amount.value.length) * 0.7 * fontScale)))
    : AMOUNT_FONT_MAX;
  const step = Number(stepText);
  const remindOnDate = remindLead === 0;
  const remindDaysBefore = remindLead === 1 ? 1 : initialIncome?.remindDaysBefore ?? 1;
  // Preserve a clamped 29–31 anchor only while the original date is unchanged.
  const dayOfMonthText =
    date === initialIncome?.startDate && initialIncome.dayOfMonth != null
      ? String(initialIncome.dayOfMonth)
      : '';

  const draft = { title, currency, amountText: amount.value, varianceText: variance.value, isApproximate, repeat, unit, stepText, dateText, remindEnabled, remindLead, remindTime, remindAt };

  const buildValues = (): PaymentFormValues => {
    return {
      kind: 'income',
      title: trimmedTitle === '' ? DEFAULT_INCOME_TITLE : trimmedTitle,
      category: undefined,
      amount: amountValue,
      currency,
      variance: varianceValue,
      isApproximate: amountValue !== null && isApproximate,
      ...paymentScheduleValues({ repeat, unit, stepText, dayOfMonthText }, date),
      startDate: date,
      endDate: repeat === 'once' ? null : initialIncome?.endDate ?? null,
      isActive: initialIncome?.isActive ?? true,
      remindOnDate,
      remindEnabled,
      remindDaysBefore,
      remindTime,
      remindAt: remindEnabled ? remindAt : null,
    };
  };

  const [baseline] = useState(() => JSON.stringify(draft));
  // Raw input includes incomplete dates and steps, not only saved values.
  const isDirty = JSON.stringify(draft) !== baseline;

  const validate = (): FormErrors => {
    const next: FormErrors = {};
    if (amount.value.trim() !== '' && (amountValue === null || amountValue <= 0)) {
      next.amount = 'Сумма должна быть больше нуля';
    }
    if (amountValue !== null && isApproximate && variance.value.trim() &&
      (varianceValue === null || varianceValue <= 0)) {
      next.variance = 'Вилка должна быть больше нуля';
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

  /** The same inputs the scheduler will read once the form is submitted. */
  const reminderInput = {
    kind: 'income' as const,
    remindOnDate,
    remindEnabled,
    remindDaysBefore,
    remindTime,
    remindAt,
    ...paymentScheduleValues({ repeat, unit, stepText, dayOfMonthText }, date),
    startDate: date,
    endDate: repeat === 'once' ? null : initialIncome?.endDate ?? null,
  };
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
    remindAt !== null ? remindAt.slice(0, 10) : date > today ? date : today;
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

  /** A tapped day pins that exact moment, so the pills and the note share it. */
  const applyRemindDate = (iso: string) => {
    setDatePickerOpen(false);
    setRemindAt(`${iso}T${remindTime}`);
    // Later repeats keep the nearest preset the picked day implies.
    setRemindLead(dueDate !== null && dayjs(dueDate).isAfter(dayjs(iso), 'day') ? 1 : 0);
  };

  /** A lead chip stores the relative day, so later repeats keep the same lead. */
  const applyRemindPreset = (iso: string) => {
    setDatePickerOpen(false);
    setRemindAt(null);
    // A receipt nudge only knows «on the day» and «a day earlier».
    setRemindLead(dueDate !== null && dayjs(dueDate).isAfter(dayjs(iso), 'day') ? 1 : 0);
  };

  /**
   * A moved receipt date drags its reminder along: a pinned day keeps the same
   * distance from the new date, a relative lead is recomputed by the preview.
   */
  const applyDate = (iso: string) => {
    setRemindAt(shiftPinnedReminder(remindAt, remindTime, date, iso));
    setDate(iso);
  };

  const applyRemindTime = (clock: string) => {
    setTimePickerOpen(false);
    setRemindTime(clock);
    // A pinned moment keeps its day and takes the new clock.
    if (remindAt !== null) {
      setRemindAt(`${remindAt.slice(0, 10)}T${clock}`);
    }
  };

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
    // The default 09:00 is already spent on some days: a nudge that lands
    // today moves to the next free hour instead of a red "already passed".
    const moment = previewReminder({ ...reminderInput, remindEnabled: true }, settings.reminderTime);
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
    // The choice stays saved even when delivery is blocked: the notes below
    // explain what the system or the browser still needs.
    setPermissionDenied(!granted);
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
          accessibilityLabel="Закрыть форму поступления"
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
                  accessibilityLabel="Справка по поступлению"
                  accessibilityHint="Коротко о том, как добавить поступление"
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
                    placeholder="Название"
                    /* Muted ink drops to ~2.9:1 on the dark palettes; secondary reads. */
                    placeholderTextColor={theme.colors.textSecondary}
                    maxLength={64}
                    autoCorrect={false}
                    accessibilityLabel="Название поступления"
                    onFocus={onInputFocus}
                    style={styles.heroTitleInput}
                  />
                </View>

                <View
                  onLayout={({ nativeEvent: { layout: { width } } }) =>
                    setCurrencyLayout((current) => ({ ...current, row: width }))}
                  style={[styles.heroField, errors.amount ? styles.heroFieldInvalid : null]}
                >
                  {/* The hit area spans the whole line, so any tap opens the
                      keyboard instead of only the rendered digits. */}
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
                      accessibilityLabel="Сумма поступления"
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
                      accessibilityLabel="Варианты валюты поступления"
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
                      accessibilityLabel="Валюта поступления"
                      onLayout={({ nativeEvent: { layout: { width } } }) =>
                        setCurrencyLayout((current) => ({ ...current, currency: width }))}
                      accessibilityValue={{ text: currency }}
                      accessibilityState={{ expanded: isCurrencyOpen }}
                      style={({ pressed }) => [styles.amountControlTouch, pressed && styles.pressed]}
                    >
                      <View style={styles.currencyPill}>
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
                        setErrors((current) => ({ ...current, variance: undefined }));
                      }}
                      accessibilityRole="switch"
                      accessibilityLabel="Примерная сумма"
                      onLayout={({ nativeEvent: { layout: { width } } }) =>
                        setCurrencyLayout((current) => ({ ...current, approx: width }))}
                      accessibilityHint="Показать или скрыть поле вилки отклонения"
                      accessibilityState={{ checked: isApproximate, expanded: isApproximate }}
                      style={({ pressed }) => [styles.amountControlTouch, pressed && styles.pressed]}
                    >
                      <View style={[styles.currencyPill, styles.approxPill, isApproximate && styles.approxPillActive]}>
                        <Text style={[styles.approxText, isApproximate && styles.approxTextActive]}>≈</Text>
                      </View>
                    </Pressable>
                  </View>
                </View>
                {errors.amount ? <Text style={styles.error}>{errors.amount}</Text> : null}
                {isApproximate ? (
                  <View>
                    <View style={[styles.varianceShell, errors.variance && styles.heroFieldInvalid]}>
                      <Text style={styles.varianceSymbol}>±</Text>
                      <TextInput
                        value={variance.value}
                        selection={variance.selection}
                        onSelectionChange={variance.onSelectionChange}
                        onChangeText={(text) => {
                          variance.onChangeText(text);
                          setErrors((current) => ({ ...current, variance: undefined }));
                        }}
                        placeholder="0"
                        placeholderTextColor={theme.colors.textMuted}
                        keyboardType="decimal-pad"
                        accessibilityLabel={`Вилка отклонения, ${currency}`}
                        onFocus={onInputFocus}
                        style={styles.varianceInput}
                      />
                      <Text style={styles.varianceSymbol}>{currencySymbol(currency)}</Text>
                    </View>
                    {errors.variance ? <Text style={styles.error}>{errors.variance}</Text> : null}
                  </View>
                ) : null}
              </View>

              <DateField
                label={repeat === 'once' ? 'Дата поступления' : 'Первое поступление'}
                value={date}
                onChange={applyDate}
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
                    <Text style={styles.switchTitle}>Напомнить о поступлении</Text>
                  </View>
                  <AppSwitch
                    value={remindEnabled}
                    onValueChange={(value) => void toggleReminders(value)}
                    accessibilityLabel="Напомнить о поступлении"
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
                        style={[styles.remindNote, remindSummary.warn && styles.remindWarn]}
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
                    Keyboard.dismiss();
                    setDeleteConfirmOpen(true);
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
          title="Удалить поступление?"
          message={
            initialIncome === null
              ? undefined
              : `«${initialIncome.title}» исчезнет из ленты. Запись можно вернуть сразу после удаления.`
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

        {isHelpOpen ? (
          <SheetHint
            title="Как добавить поступление"
            text="Поступление — это деньги, которые приходят тебе: зарплата, аванс, возврат. Достаточно названия и даты: сумму можно оставить пустой или включить «≈», если она пока примерная, — Vesper всё равно поставит доход в период. Переключатель «Разово» / «Повторять» делает из него одну запись или регулярный приход, а напоминание в день зачисления приходит в выбранное время, чтобы не пропустить перевод."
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
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.sheetGlassBorder,
      /* Monochrome panes are matte graphite; glass stays transparent. */
      backgroundColor:
        theme.variant === 'mono'
          ? theme.colors.monoSheet
          : theme.variant === 'glass'
            ? 'transparent'
            : theme.colors.sheetGlass,
      /* Brand pane: the moon-white sheen of the main cards over the dusk glass. */
      ...(theme.sheetHighlight ? { borderTopColor: theme.sheetHighlight } : {}),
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
      height: 28,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xxs,
      paddingHorizontal: spacing.xs,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    currencyText: {
      minWidth: spacing.md,
      textAlign: 'center',
      fontSize: typography.body.fontSize,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    approxPill: {
      minWidth: 32,
      paddingHorizontal: 10,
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
    varianceShell: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.sm,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    varianceInput: {
      flex: 1,
      minWidth: 0,
      paddingVertical: spacing.sm,
      ...typography.body,
      color: theme.colors.textPrimary,
      ...webInputReset,
    },
    varianceSymbol: {
      ...typography.body,
      color: theme.colors.textSecondary,
    },
    /** Whole line left of the edge: a tap here focuses the input. */
    amountHit: {
      flex: 1,
      flexShrink: 1,
      minWidth: AMOUNT_INPUT_MIN_WIDTH,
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
    /* ---------- Receipt reminder ---------- */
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
    pressed: {
      opacity: 0.75,
    },
  });
