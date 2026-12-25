import dayjs from 'dayjs';
import { Trash2 } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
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
  sheetShell,
  spacing,
  typography,
  useResponsive,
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
import { AppButton } from './AppButton';
import { AppTextInput } from './AppTextInput';
import { ApproxToggle } from './ApproxToggle';
import { CategoryPickerSheet } from './CategoryPickerSheet';
import { ConfirmDialog } from './ConfirmDialog';
import { DateField } from './DateField';
import { GlassBackdrop } from './GlassSurface';
import { SheetHint } from './HintCard';
import { SwitchRow } from './ListRow';
import { RepeatStepFields, type RepeatUnit } from './RepeatStepFields';
import { ReminderDatePicker } from './ReminderDatePicker';
import { ReminderMomentPicker } from './ReminderMomentPicker';
import { ReminderScheduleRow } from './ReminderScheduleRow';
import { SelectTrigger } from './SelectTrigger';
import { SlidingChoiceChips, useChoiceChipsAnimation } from './SegmentedControl';
import { SheetHeader, SheetHelpButton } from './SheetHeader';

const AMOUNT_INPUT_MIN_WIDTH = 56;
const AMOUNT_CONTROL_GAP = 6;
/** Максимальный размер суммы; инпут уменьшается ниже него, только чтобы остаться в одну строку. */
const AMOUNT_FONT_MAX = 28;

const QUICK_DATES = [
  { label: 'Сегодня', offset: 0 },
  { label: 'Завтра', offset: 1 },
  { label: '+7 дн.', offset: 7 },
] as const;

/** Опережения напоминания конкретного платежа (#41); выбранный день их перекрывает. */
const REMIND_PRESETS: readonly { days: number; label: string }[] = [
  { days: 0, label: 'В день платежа' },
  { days: 1, label: 'За 1 день' },
  { days: 3, label: 'За 3 дня' },
];

interface PaymentFormSheetProps {
  /** `null` открывает форму в режиме создания. */
  initialPayment: Payment | null;
  /** Предвыбранная дата для новых платежей (выбранный день или сегодня). */
  defaultDate: string;
  /** Стартовое расписание новых платежей; меню добавления шлёт `recurring`. */
  initialRepeat?: RepeatMode;
  /** Категория, предвыбранная при открытии формы из суженной ленты. */
  initialCategory?: string;
  /** Категории, предложенные в ряду чипов (пресеты плюс уже использованные). */
  categories?: readonly string[];
  /** Хуки менеджера категорий; выбор показывает управление, только когда переданы все три. */
  onAddCategory?: (name: string) => string | null;
  onRenameCategory?: (from: string, to: string) => string | null;
  onRemoveCategory?: (name: string) => void;
  onClose: () => void;
  onSubmit: (values: PaymentFormValues) => void;
  /** Есть только при редактировании существующего платежа. */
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
 * Компактный редактор правила с открытыми полями названия и суммы. Режим
 * расписания задаёт меню добавления; подтверждённые суммы платежей живут в отдельной модалке.
 */
export function PaymentFormSheet({
  initialPayment,
  defaultDate,
  initialRepeat = 'once',
  initialCategory,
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

  /** Подсказка для плашки «?» в шапке: та же плотная карточка режима. */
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
  const [category, setCategory] = useState<string | null>(
    initialPayment?.category ?? initialCategory ?? null,
  );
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
  /** Заголовок называет расписание, чтобы совпадать с сохраняемой записью. */
  const sheetTitleText = isEditing
    ? 'Изменить платёж'
    : repeat === 'recurring'
      ? 'Регулярный платёж'
      : 'Разовый платёж';
  const [unit, setUnit] = useState<RepeatUnit>(() => initialUnit(initialPayment));
  const [stepText, setStepText] = useState(() => String(initialStep(initialPayment)));
  const [startDate, setStartDate] = useState(initialPayment?.startDate ?? defaultDate);
  const [startDateText, setStartDateText] = useState(() => formatDateInput(startDate));
  // Сохраняем привязанную дату 29–31, только пока исходная дата не изменена.
  const dayOfMonthText =
    startDate === initialPayment?.startDate && initialPayment.dayOfMonth != null
      ? String(initialPayment.dayOfMonth)
      : '';
  const [hasEndDate, setHasEndDate] = useState(initialPayment?.endDate != null);
  const [endDate, setEndDate] = useState(initialPayment?.endDate ?? '');
  const [endDateText, setEndDateText] = useState(() => (endDate ? formatDateInput(endDate) : ''));
  const [isActive, setActive] = useState(initialPayment?.isActive ?? true);
  // Напоминания конкретного платежа (#41): выключены по умолчанию, даже когда глобальный переключатель включён.
  const [remindEnabled, setRemindEnabled] = useState(initialPayment?.remindEnabled === true);
  const [remindDaysBefore, setRemindDaysBefore] = useState(() =>
    clampRemindDays(initialPayment?.remindDaysBefore ?? settings.remindDaysBefore),
  );
  /** Свои часы; у старых записей их нет, и они берут время из настроек. */
  const [remindTime, setRemindTime] = useState(
    initialPayment?.remindTime ?? settings.reminderTime,
  );
  /** «Своё» фиксирует абсолютный момент; пресеты его снова сбрасывают. */
  const [remindAt, setRemindAt] = useState<string | null>(initialPayment?.remindAt ?? null);
  /** Часы и выбранный день живут в своих компактных шторках. */
  const [isTimePickerOpen, setTimePickerOpen] = useState(false);
  const [isDatePickerOpen, setDatePickerOpen] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [errors, setErrors] = useState<PaymentFormErrors>({});
  const [isConfirmOpen, setConfirmOpen] = useState(false);
  /** Кнопка удаления сначала спрашивает; диалог сброса выше сохраняет черновик. */
  const [isDeleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [isCategoryPickerOpen, setCategoryPickerOpen] = useState(false);
  /** Тап по всей строке суммы фокусирует цифры, а не только по отрисованному тексту. */
  const amountInputRef = useRef<TextInputInstance>(null);
  const { ref: scrollRef, onInputFocus } = useKeyboardScroll();
  /** Футер едет над клавиатурой, пока верх шторки стоит на месте (#32). */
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
  // Сравниваем сырые поля, включая неполные даты и отключённые необязательные значения.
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

  /** У редактируемой записи или суженной ленты может быть устаревшая категория. */
  const categoryNames = useMemo(() => {
    const own = (initialPayment?.category ?? initialCategory)?.trim();
    return own !== undefined && own !== '' && !categories.includes(own)
      ? [...categories, own]
      : [...categories];
  }, [categories, initialCategory, initialPayment]);

  const canManageCategories =
    onAddCategory !== undefined && onRenameCategory !== undefined && onRemoveCategory !== undefined;

  /** Те же входы, которые прочитает планировщик после отправки формы. */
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
   * Один момент питает обе пилюли и заметку под ними: выбранный день сохраняет
   * часы строки времени, так что выбор даты не оставит заметку на старом
   * относительном опережении.
   */
  const remindMoment = reminderPillMoment(reminderInput, remindTime, remindPreview);
  /** "Напомнит 07.12.2026 в 09:00", красным — только если этот момент уже прошёл. */
  const remindSummary = remindEnabled && remindMoment !== null
    ? {
        text: `Напомнит ${describeReminderMoment(remindMoment)}`,
        // Флаги предпросмотра говорят точно, позади ли показанный момент:
        // просроченный пин поднимает `customPast`, просроченное опережение — `past`.
        warn: remindPreview.past || remindPreview.customPast,
      }
    : null;
  /** Не больше одной компактной строки под сводкой; заблокированное разрешение побеждает. */
  const reminderNotice = permissionDenied
    ? Platform.OS === 'web'
      ? 'Браузер не дал разрешение на уведомления'
      : 'Нет разрешения на уведомления'
    : null;
  /** Осталось починить только глобальный переключатель, поэтому предлагаем его прямо здесь. */
  const remindersOff = !settings.remindersEnabled;
  const today = dayjs().format('YYYY-MM-DD');
  /** Шторка даты открывается на выбранном дне или на первом ещё предстоящем дне. */
  const customDateValue =
    remindAt !== null ? remindAt.slice(0, 10) : startDate > today ? startDate : today;
  /** Пилюля дня читает тот же самый момент, что и заметка под ней. */
  const remindDay = remindMoment !== null ? toISODate(remindMoment) : customDateValue;
  /** Чипы опережения живут под сеткой календаря и остаются относительными днями. */
  const dueDate = remindPreview.dueDate;
  const reminderQuickPicks = dueDate === null
    ? []
    : REMIND_PRESETS.map((preset) => ({
        label: preset.label,
        date: shiftISODate(dueDate, -preset.days),
      }));

  /** Включает глобальный переключатель прямо из формы; провайдер сам перестроит расписание. */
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
    // Трата со сроком сегодня с опережением 1–3 дня уже ушла бы в прошлое, так что
    // напоминание в день платежа — единственное, которое ещё может быть впереди.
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
    // Стандартные 09:00 в некоторые дни уже прошли: напоминание на сегодня
    // переносится на следующий свободный час, а не в красное "уже прошло".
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
    // Запрос разрешения принадлежит этому явному переключателю, а не запуску (#15).
    const granted = await requestNotificationPermission();
    // Выбор сохраняется, даже когда доставка заблокирована: заметка ниже
    // объясняет, что ещё нужно от системы или браузера.
    setPermissionDenied(!granted);
  };

  const applyRemindTime = (value: string) => {
    setTimePickerOpen(false);
    setRemindTime(value);
    // Выбранный момент сохраняет свой день и берёт новые часы.
    if (remindAt !== null) {
      setRemindAt(`${remindAt.slice(0, 10)}T${value}`);
    }
  };

  const applyRemindDate = (iso: string) => {
    setDatePickerOpen(false);
    setRemindAt(`${iso}T${remindTime}`);
    // Следующие повторы сохраняют опережение, которое подразумевает выбранный день.
    const relative = previewReminder({ ...reminderInput, remindAt: null }, settings.reminderTime);
    if (relative.dueDate !== null) {
      const lead = dayjs(relative.dueDate).startOf('day').diff(dayjs(iso).startOf('day'), 'day');
      setRemindDaysBefore(clampRemindDays(lead));
    }
  };

  /** Чип опережения хранит относительный день, поэтому следующие повторы держат то же опережение. */
  const applyRemindPreset = (iso: string) => {
    setDatePickerOpen(false);
    setRemindAt(null);
    if (dueDate !== null) {
      setRemindDaysBefore(clampRemindDays(dayjs(dueDate).diff(dayjs(iso), 'day')));
    }
  };

  /**
   * Перенос даты платежа тянет за собой и напоминание: выбранный день сохраняет
   * расстояние от новой даты, а относительный пресет пересчитывается по своему опережению.
   */
  const applyStartDate = (iso: string) => {
    setRemindAt(shiftPinnedReminder(remindAt, remindTime, startDate, iso));
    setStartDate(iso);
    clearError('startDate');
  };

  /** Добавляет вкладку и при успехе прикрепляет к ней текущий черновик. */
  const createCategory = (raw: string): string | null => {
    if (!onAddCategory) {
      return null;
    }
    const name = normalizeCategoryName(raw);
    if (name === null) {
      return 'Введи название категории';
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
            <SheetHeader
              title={sheetTitleText}
              onClose={requestClose}
              style={styles.header}
              actions={
                <SheetHelpButton
                  onPress={() => {
                    hapticSelection();
                    setHelpOpen(true);
                  }}
                  accessibilityLabel="Справка по платежу"
                  accessibilityHint="Коротко о том, как заполнить платёж"
                />
              }
            />

            <ScrollView
              ref={scrollRef}
              style={styles.scroll}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              showsHorizontalScrollIndicator={false}
            >
              <View ref={formContentRef} collapsable={false} style={styles.scrollContent}>
                {/* Две открытые строки: название и сумма делят одно подчёркивание (#45). */}
                <View style={styles.hero}>
                  <View
                    ref={titleFieldRef}
                    collapsable={false}
                    style={[styles.heroField, errors.title ? styles.heroFieldInvalid : null]}
                  >
                    <AppTextInput
                      value={title}
                      onChangeText={(text) => {
                        setTitle(text);
                        if (errors.title) {
                          setErrors((current) => ({ ...current, title: undefined }));
                        }
                      }}
                      placeholder="Название"
                      /* Приглушённые чернила на тёмных палитрах падают до ~2.9:1; вторичные читаются. */
                      placeholderTextColor={theme.colors.textSecondary}
                      maxLength={64}
                      autoCorrect={false}
                      accessibilityLabel="Название платежа"
                      onFocus={onInputFocus}
                      surface="bare"
                      containerStyle={styles.heroTitleShell}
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
                    {/* Зона нажатия занимает всю строку: тап в любом месте левее
                        переключателя сразу ведёт в цифры. */}
                    <Pressable
                      onPress={() => amountInputRef.current?.focus()}
                      style={styles.amountHit}
                      accessible={false}
                    >
                      <AppTextInput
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
                        surface="bare"
                        containerStyle={styles.heroAmountShell}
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
                      <SelectTrigger
                        label={currencySymbol(currency)}
                        onPress={() => {
                          hapticSelection();
                          setCurrencyOpen((open) => !open);
                        }}
                        expanded={isCurrencyOpen}
                        accessibilityLabel="Валюта платежа"
                        onLayout={({ nativeEvent: { layout: { width } } }) =>
                          setCurrencyLayout((current) => ({ ...current, currency: width }))}
                        accessibilityValue={{ text: currency }}
                      />
                      <ApproxToggle
                        value={isApproximate}
                        onPress={() => {
                          hapticSelection();
                          setApproximate((value) => !value);
                          setCurrencyOpen(false);
                          clearError('variance');
                        }}
                        accessibilityLabel="Примерная сумма"
                        accessibilityHint="Показать или скрыть поле вилки отклонения"
                        onLayout={({ nativeEvent: { layout: { width } } }) =>
                          setCurrencyLayout((current) => ({ ...current, approx: width }))}
                      />
                    </View>
                  </View>
                  {errors.amount ? <Text style={styles.error}>{errors.amount}</Text> : null}

                  {isApproximate ? (
                    <View ref={varianceFieldRef} collapsable={false} style={styles.varianceBlock}>
                      <AppTextInput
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
                        hasError={Boolean(errors.variance)}
                        leftIcon={<Text style={styles.varianceSymbol}>±</Text>}
                        rightSlot={
                          <Text style={styles.varianceSymbol}>{currencySymbol(currency)}</Text>
                        }
                        style={styles.varianceInput}
                      />
                      {errors.variance ? (
                        <Text style={styles.error}>{errors.variance}</Text>
                      ) : null}
                    </View>
                  ) : null}
                  {amountPreview && isApproximate ? (
                    <Text style={styles.preview}>{amountPreview}</Text>
                  ) : null}
                </View>

                <View style={styles.section}>
                  {/* Один тактильный селектор: подпись слева, значение прижато к краю. */}
                  <View style={styles.categoryRow}>
                    <Text style={styles.fieldLabel}>Категория</Text>
                    <SelectTrigger
                      label={category ?? 'Без категории'}
                      onPress={() => {
                        hapticSelection();
                        setCategoryPickerOpen(true);
                      }}
                      expanded={isCategoryPickerOpen}
                      accessibilityLabel={`Категория: ${category ?? 'Без категории'}`}
                      accessibilityHint="Открыть сетку категорий"
                      style={styles.categorySelect}
                    />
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
                      <SwitchRow
                        title="Ограничить датой окончания"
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
                            error={errors.endDate}
                            compact
                          />
                        </View>
                      ) : null}
                    </>
                  ) : null}
                </View>

                <View style={styles.section}>
                  <SwitchRow
                    title="Напомнить о платеже"
                    value={remindEnabled}
                    onValueChange={(value) => void toggleReminders(value)}
                    accessibilityLabel="Напомнить о платеже"
                  />

                  {remindEnabled ? (
                    <>
                      <ReminderScheduleRow
                        leftLabel="Дата"
                        leftValue={formatDateInput(remindDay)}
                        onPressLeft={() => {
                          hapticSelection();
                          setDatePickerOpen(true);
                        }}
                        leftExpanded={isDatePickerOpen}
                        leftAccessibilityLabel={`Дата напоминания ${formatDateInput(remindDay)}. Изменить`}
                        rightLabel="Время"
                        rightValue={remindTime}
                        onPressRight={() => {
                          hapticSelection();
                          setTimePickerOpen(true);
                        }}
                        rightExpanded={isTimePickerOpen}
                        rightAccessibilityLabel={`Время напоминания ${remindTime}. Изменить`}
                        summaryText={remindSummary?.text}
                        isWarning={remindSummary?.warn === true}
                      />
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
                            <AppButton
                              variant="secondary"
                              size="sm"
                              selfStart
                              label="Открыть настройки"
                              onPress={() => void Linking.openSettings()}
                              accessibilityLabel="Открыть настройки системы"
                            />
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
                    <SwitchRow
                      title="Пауза"
                      value={!isActive}
                      onValueChange={(value) => {
                        setActive(!value);
                      }}
                      tone="warning"
                      accessibilityLabel="На паузе"
                    />
                  </View>
                ) : null}
              </View>
            </ScrollView>

            <View style={styles.footer}>
              <AppButton
                label={isEditing ? 'Сохранить' : 'Добавить платёж'}
                onPress={handleSave}
                accessibilityLabel={isEditing ? 'Сохранить платёж' : 'Добавить платёж'}
              />

              {onDelete ? (
                <AppButton
                  variant="destructive"
                  label="Удалить платёж"
                  onPress={() => {
                    hapticImpactLight();
                    Keyboard.dismiss();
                    setDeleteConfirmOpen(true);
                  }}
                  accessibilityLabel="Удалить платёж"
                  icon={(color) => (
                    <Trash2 size={14} color={color} strokeWidth={2.2} />
                  )}
                />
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

        {isCategoryPickerOpen ? (
          <CategoryPickerSheet
            categories={categoryNames}
            value={category}
            onSelect={(next) => {
              setCategory(next);
              setCategoryPickerOpen(false);
            }}
            onClose={() => setCategoryPickerOpen(false)}
            onAdd={canManageCategories ? createCategory : undefined}
            onRename={canManageCategories ? renameCategory : undefined}
            onRemove={canManageCategories ? removeCategory : undefined}
          />
        ) : null}

        {isHelpOpen ? (
          <SheetHint
            title="Возможности карточки платежа"
            text={
              '• **Счёт без суммы:** поле суммы можно оставить пустым — платёж попадёт в список «без суммы» на главном экране, а фактическую цифру легко вписать позже.\n' +
              '• **Валюта и вилка «≈»:** значок валюты переключает ₽, $, € и ₸, а кнопка «≈» добавляет примерный диапазон «±», если точная сумма пока неизвестна.\n' +
              '• **Короткие месяцы:** платёж на 29–31 число не потеряется — в феврале или апреле он автоматически встанет на последний день месяца.\n' +
              '• **Напоминание:** переключатель внизу присылает уведомление за выбранное число дней и в нужное время.'
            }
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
     * Закреплено между фиксированным верхним зазором и клавиатурой: область скролла
     * уступает место, шапка и футер остаются точно на месте.
     */
    sheet: {
      flex: 1,
      justifyContent: 'space-between',
      borderWidth: 1,
      borderColor: theme.colors.sheetGlassBorder,
      backgroundColor: theme.variant === 'glass' ? 'transparent' : theme.colors.sheetGlass,
      /* Панель бренда: лунно-белый блеск основных карточек поверх сумеречного стекла. */
      ...(theme.sheetHighlight ? { borderTopColor: theme.sheetHighlight } : {}),
      overflow: 'hidden',
      ...glassBackdropFilter(theme, theme.sheetBackdropBlur),
      ...theme.shadows.card,
    },
    /** Монохром: матовая графитовая панель с одной чёткой тонкой обводкой. */
    sheetMono: {
      borderColor: theme.colors.monoInputBorder,
      backgroundColor: theme.colors.monoSheet,
    },
    header: {
      paddingHorizontal: 22,
      paddingTop: 20,
      paddingBottom: 0,
      marginBottom: 14,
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
    /* ---------- Герой: название и сумма — две открытые строки с подчёркиванием ---------- */
    hero: {
      gap: 14,
      paddingBottom: 2,
    },
    /** Открытая строка: без рамки, только тонкая линия, закрывающая строку. */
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
    heroTitleShell: {
      flex: 1,
      minWidth: 0,
    },
    heroTitleInput: {
      paddingHorizontal: 0,
      paddingVertical: 10,
      fontSize: 16,
      fontWeight: '500',
    },
    /** Сумма держит реальную ширину нажатия, чтобы курсор никогда не сжался в "0". */
    heroAmountShell: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
    },
    heroAmountInput: {
      flex: 1,
      flexShrink: 1,
      minWidth: AMOUNT_INPUT_MIN_WIDTH,
      paddingHorizontal: 0,
      paddingVertical: 10,
      fontSize: AMOUNT_FONT_MAX,
      fontWeight: '700',
      letterSpacing: -0.4,
    },
    amountControls: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: AMOUNT_CONTROL_GAP,
      minWidth: 0,
      flexShrink: 1,
    },
    /** Вся левая половина строки суммы: тап здесь фокусирует ввод. */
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
    /** Строка категории: подпись слева, селектор значения справа. */
    categoryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    /** Селектор категории: одна строка 36 px со значением у края. */
    categorySelect: {
      flexShrink: 1,
      maxWidth: 200,
    },
    /** Общая конфигурация поля нестандартной суммы, повторяемая в форме поступления. */
    varianceBlock: {
      maxWidth: 180,
      width: '100%',
      gap: spacing.xs,
    },
    varianceInput: {
      flex: 1,
      minWidth: 0,
    },
    varianceSymbol: {
      marginHorizontal: spacing.xxs,
      fontSize: 14,
      fontWeight: '600',
      color: theme.colors.textSecondary,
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
    remindNote: {
      ...typography.caption,
      fontSize: 11.5,
      color: theme.colors.textMuted,
    },
    /** Момент, который не может сработать, — это предупреждение, а не тихая заметка. */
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
    /** Тихая акцентная строка, которая включает глобальный переключатель, не уходя из формы. */
    reminderLink: {
      alignSelf: 'flex-start',
    },
    reminderLinkText: {
      ...typography.caption,
      fontSize: 11.5,
      fontWeight: '600',
      color: theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.accent,
    },
    pressed: {
      opacity: 0.75,
    },
  });
