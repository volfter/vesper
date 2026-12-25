import dayjs from 'dayjs';
import { router } from 'expo-router';
import { Trash2 } from 'lucide-react-native';
import { useRef, useState } from 'react';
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
import type { Theme } from '@/theme';
import { MIN_TOUCH, glassBackdropFilter, sheetShell, spacing, typography, useResponsive } from '@/theme';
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
import { AppButton } from './AppButton';
import { AppTextInput } from './AppTextInput';
import { ApproxToggle } from './ApproxToggle';
import { ConfirmDialog } from './ConfirmDialog';
import { DateField } from './DateField';
import { GlassBackdrop } from './GlassSurface';
import { SheetHint } from './HintCard';
import { SwitchRow } from './ListRow';
import { ReminderDatePicker } from './ReminderDatePicker';
import { ReminderMomentPicker } from './ReminderMomentPicker';
import { ReminderScheduleRow } from './ReminderScheduleRow';
import { RepeatStepFields, type RepeatUnit } from './RepeatStepFields';
import { SelectTrigger } from './SelectTrigger';
import { SlidingChoiceChips, useChoiceChipsAnimation } from './SegmentedControl';
import { SheetHeader, SheetHelpButton } from './SheetHeader';

const AMOUNT_INPUT_MIN_WIDTH = 56;
const AMOUNT_CONTROL_GAP = 6;
/** Самый крупный размер шрифта суммы; поле уменьшается только чтобы влезть в одну строку. */
const AMOUNT_FONT_MAX = 28;

/** Имя, которое получает поступление, если пользователь оставил поле пустым. */
export const DEFAULT_INCOME_TITLE = 'Зачисление';

const QUICK_DATES = [
  { label: 'Сегодня', offset: 0 },
  { label: 'Завтра', offset: 1 },
  { label: '+7 дн.', offset: 7 },
] as const;

/** Спокойная подсказка под переключателем плавающей даты. */
const WINDOW_DATE_HINT = 'Сумма не войдёт в итоги периода, пока не указана точная дата';

/** За сколько предупреждать о поступлении (#41); закреплённый день важнее этих пресетов. */
const REMIND_PRESETS: readonly { days: number; label: string }[] = [
  { days: 0, label: 'В день поступления' },
  { days: 1, label: 'За 1 день' },
];

interface IncomeFormSheetProps {
  /** `null` открывает форму в режиме создания. */
  initialIncome: Payment | null;
  /** Дата, заранее выбранная для нового поступления (выбранный день или сегодня). */
  defaultDate: string;
  /** Начальная регулярность нового поступления — её задаёт меню добавления. */
  initialRepeat?: RepeatMode;
  onClose: () => void;
  onSubmit: (values: PaymentFormValues) => void;
  /** Передаётся только при редактировании существующего поступления. */
  onDelete: (() => void) | null;
}

interface FormErrors {
  amount?: string;
  variance?: string;
  step?: string;
  date?: string;
  windowStart?: string;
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
 * Форма поступления: дата — главное поле, название и сумма необязательны —
 * пустое имя становится «Зачислением», а пустая сумма просто отмечает деньги
 * без цифры. `remindOnDate` напоминает в сам день поступления. При
 * редактировании остаётся та же запись, зафиксировано только направление денег.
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

  /** Подсказка у кнопки «?» в шапке: та же плотная карточка, что и в режиме. */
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
  // Регулярность выбирают меню «+» и строка виджета; форма
  // её больше не спрашивает (#46).
  const repeat = initialRepeat(initialIncome, startingRepeat);
  /** Заголовок называет расписание, так что совпадает с сохраняемой записью. */
  const sheetTitleText = isEditing
    ? 'Изменить поступление'
    : repeat === 'recurring'
      ? 'Регулярное поступление'
      : 'Разовое поступление';
  const [unit, setUnit] = useState<RepeatUnit>(() => initialUnit(initialIncome));
  const [stepText, setStepText] = useState(() => String(initialStep(initialIncome)));
  const [date, setDate] = useState(initialIncome?.startDate ?? defaultDate);
  const [dateText, setDateText] = useState(() => formatDateInput(date));
  const initialWindowStart = initialIncome?.windowStartDate ?? null;
  /** Плавающая дата: `startDate` становится концом окна, а `windowStartDate` — его началом. */
  const [hasWindow, setHasWindow] = useState(() => Boolean(initialWindowStart));
  const [windowStart, setWindowStart] = useState(
    () => initialWindowStart ?? initialIncome?.startDate ?? defaultDate,
  );
  const [windowStartText, setWindowStartText] = useState(() => formatDateInput(windowStart));
  // Напоминания о поступлениях: по умолчанию выключены, срабатывают в день платежа, если не сдвинуть на день раньше.
  const wasReminding = initialIncome !== null && reminderIsEnabled(initialIncome);
  const [remindEnabled, setRemindEnabled] = useState(wasReminding);
  const [remindLead, setRemindLead] = useState<0 | 1>(
    wasReminding && initialIncome?.remindOnDate === false ? 1 : 0,
  );
  const [remindDaysBefore, setRemindDaysBefore] = useState<number>(() => {
    const lead = wasReminding && initialIncome?.remindOnDate === false ? 1 : 0;
    return lead === 1 ? 1 : initialIncome?.remindDaysBefore ?? 1;
  });
  /** Своё время; у старых записей его нет — берётся время из настроек. */
  const [remindTime, setRemindTime] = useState(
    initialIncome?.remindTime ?? settings.reminderTime,
  );
  /** Закреплённый день важнее пресетов, а время берётся из строки времени. */
  const [remindAt, setRemindAt] = useState<string | null>(initialIncome?.remindAt ?? null);
  /** Время и закреплённый день выбираются в отдельных компактных шторках. */
  const [isTimePickerOpen, setTimePickerOpen] = useState(false);
  const [isDatePickerOpen, setDatePickerOpen] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [isConfirmOpen, setConfirmOpen] = useState(false);
  /** Кнопка удаления сначала спрашивает; диалог сброса выше сохраняет черновик. */
  const [isDeleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  /** Тап по всей строке суммы переводит фокус на цифры, а не только по нарисованному тексту. */
  const amountInputRef = useRef<TextInputInstance>(null);
  const { ref: scrollRef, onInputFocus } = useKeyboardScroll();
  /** Футер едет над клавиатурой, а верх шторки остаётся на месте (#32). */
  const { inset: keyboardInset, topGap, onLayout: onHostLayout } = useKeyboardInset();

  const formContentRef = useRef<ViewInstance>(null);
  const amountFieldRef = useRef<ViewInstance>(null);
  const varianceFieldRef = useRef<ViewInstance>(null);
  const dateFieldRef = useRef<ViewInstance>(null);
  const windowStartFieldRef = useRef<ViewInstance>(null);
  const stepFieldRef = useRef<ViewInstance>(null);
  const fieldRefs = {
    amount: amountFieldRef,
    variance: varianceFieldRef,
    date: dateFieldRef,
    windowStart: windowStartFieldRef,
    step: stepFieldRef,
  };

  const trimmedTitle = title.trim();
  const amountValue = parseMoneyInput(amount.value);
  const varianceValue = amountValue !== null && isApproximate ? parseMoneyInput(variance.value) : null;
  const amountFontSize = amountWidth > 0
    ? Math.min(AMOUNT_FONT_MAX, Math.max(typography.label.fontSize,
      (amountWidth - spacing.xs) / (Math.max(1, amount.value.length) * 0.7 * fontScale)))
    : AMOUNT_FONT_MAX;
  const step = Number(stepText);
  const remindOnDate = remindLead === 0;
  // Сохраняем ограниченный якорь 29–31, только пока исходная дата не изменилась.
  const dayOfMonthText =
    date === initialIncome?.startDate && initialIncome.dayOfMonth != null
      ? String(initialIncome.dayOfMonth)
      : '';

  const draft = { title, currency, amountText: amount.value, varianceText: variance.value, isApproximate, repeat, unit, stepText, dateText, hasWindow, windowStartText, remindEnabled, remindLead, remindDaysBefore, remindTime, remindAt };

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
      windowStartDate: hasWindow ? windowStart : null,
      endDate: repeat === 'once' ? null : initialIncome?.endDate ?? null,
      isActive: initialIncome?.isActive ?? true,
      remindOnDate: hasWindow ? false : remindOnDate,
      remindEnabled: hasWindow ? false : remindEnabled,
      remindDaysBefore,
      remindTime,
      remindAt: !hasWindow && remindEnabled ? remindAt : null,
    };
  };

  const [baseline] = useState(() => JSON.stringify(draft));
  // Сырой ввод включает неполные даты и шаги, а не только сохранённые значения.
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
    if (hasWindow) {
      const parsedWindowStart = validateDateInput(windowStartText);
      if (!parsedWindowStart.ok) {
        next.windowStart = 'Введи дату в формате ДД.ММ.ГГГГ';
      } else if (parsedDate.ok && parsedWindowStart.iso > parsedDate.iso) {
        next.windowStart = 'Начало вилки не может быть позже конца вилки';
      }
    }
    if (!parsedDate.ok) {
      next.date = 'Введи дату в формате ДД.ММ.ГГГГ';
    } else if (repeat === 'recurring' && initialIncome?.endDate &&
      parsedDate.iso > initialIncome.endDate) {
      next.date = 'Дата начала не может быть позже даты окончания';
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
    const firstError = Object.keys(nextErrors)[0] as keyof FormErrors | undefined;
    if (firstError !== undefined) {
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

  /** Те же данные, которые планировщик прочитает после отправки формы. */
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
   * Один момент питает обе кнопки и подпись под ними: закреплённый день сохраняет
   * время из строки времени, так что выбор даты не оставит подпись со старым
   * относительным сроком.
   */
  const remindMoment = reminderPillMoment(reminderInput, remindTime, remindPreview);
  /** «Напомнит 07.12.2026 в 09:00», красный только когда этот момент уже в прошлом. */
  const remindSummary = remindEnabled && remindMoment !== null
    ? {
        text: `Напомнит ${describeReminderMoment(remindMoment)}`,
        // Флаги превью точно говорят, когда показанный момент уже прошёл:
        // потраченный закреплённый день ставит `customPast`, потраченный срок — `past`.
        warn: remindPreview.past || remindPreview.customPast,
      }
    : null;
  /** Под сводкой не больше одной компактной строки; заблокированное разрешение важнее. */
  const reminderNotice = permissionDenied
    ? Platform.OS === 'web'
      ? 'Браузер не дал разрешение на уведомления'
      : 'Нет разрешения на уведомления'
    : null;
  /** Остаётся только общий переключатель — предлагаем включить его прямо здесь. */
  const remindersOff = !settings.remindersEnabled;
  const today = dayjs().format('YYYY-MM-DD');
  /** Календарь открывается на закреплённом дне или на первом дне впереди. */
  const customDateValue =
    remindAt !== null ? remindAt.slice(0, 10) : date > today ? date : today;
  /** Кнопка дня показывает тот же момент, что и подпись под ней. */
  const remindDay = remindMoment !== null ? toISODate(remindMoment) : customDateValue;
  /** Чипы срока лежат под сеткой календаря и остаются относительными днями. */
  const dueDate = remindPreview.dueDate;
  const reminderQuickPicks = dueDate === null
    ? []
    : REMIND_PRESETS.map((preset) => ({
        label: preset.label,
        date: shiftISODate(dueDate, -preset.days),
      }));

  /** Выбранный день закрепляет этот момент, так что кнопки и подпись совпадают. */
  const applyRemindDate = (iso: string) => {
    setDatePickerOpen(false);
    setRemindAt(`${iso}T${remindTime}`);
    // При следующих повторах остаётся ближайший пресет, который подразумевает выбранный день.
    const lead = dueDate !== null && dayjs(dueDate).isAfter(dayjs(iso), 'day') ? 1 : 0;
    setRemindLead(lead);
    setRemindDaysBefore(lead);
  };

  /** Чип срока хранит относительный день, поэтому следующие повторы сохраняют тот же срок. */
  const applyRemindPreset = (iso: string) => {
    setDatePickerOpen(false);
    setRemindAt(null);
    // Напоминание о поступлении знает только «в день» и «на день раньше».
    const lead = dueDate !== null && dayjs(dueDate).isAfter(dayjs(iso), 'day') ? 1 : 0;
    setRemindLead(lead);
    setRemindDaysBefore(lead);
  };

  /**
   * Сдвиг даты поступления тянет за собой напоминание: закреплённый день сохраняет
   * ту же дистанцию от новой даты, а относительный срок пересчитывает превью.
   */
  const applyDate = (iso: string) => {
    setRemindAt(shiftPinnedReminder(remindAt, remindTime, date, iso));
    setDate(iso);
  };

  /** Новая дата начала вилки сразу снимает прежнюю ошибку диапазона. */
  const applyWindowStart = (iso: string) => {
    setWindowStart(iso);
    if (errors.windowStart) {
      setErrors((current) => ({ ...current, windowStart: undefined }));
    }
  };

  /**
   * Плавающая дата выключает напоминание — без точной даты планировщику нечего
   * запускать, — а начало вилки подтягивается к выбранному концу, если оказалось позже.
   */
  const toggleWindow = (value: boolean) => {
    hapticSelection();
    setHasWindow(value);
    setErrors((current) => ({ ...current, windowStart: undefined }));
    if (!value) {
      return;
    }
    if (windowStart > date) {
      setWindowStart(date);
      setWindowStartText(formatDateInput(date));
    }
    setRemindEnabled(false);
  };

  const applyRemindTime = (clock: string) => {
    setTimePickerOpen(false);
    setRemindTime(clock);
    // Закреплённый момент сохраняет день и берёт новое время.
    if (remindAt !== null) {
      setRemindAt(`${remindAt.slice(0, 10)}T${clock}`);
    }
  };

  /** Включает общий переключатель прямо из формы; провайдер сам пересоздаёт расписание. */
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
    // Время по умолчанию 09:00 уже прошло в некоторые дни: напоминание, которое
    // выпадает на сегодня, сдвигается на следующий свободный час вместо красного «уже прошло».
    const moment = previewReminder({ ...reminderInput, remindEnabled: true }, settings.reminderTime);
    const pinned = parseReminderMoment(remindAt);
    const clock = sameDayReminderClock(pinned ?? moment.at);
    if (clock !== null) {
      setRemindTime(clock);
      if (remindAt !== null) {
        setRemindAt(`${remindAt.slice(0, 10)}T${clock}`);
      }
    }
    // Запрос разрешения относится к этому явному переключателю, а не к запуску (#15).
    const granted = await requestNotificationPermission();
    // Выбор сохраняется даже при заблокированной доставке: заметки ниже
    // объясняют, что ещё нужно системе или браузеру.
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
                  accessibilityLabel="Справка по поступлению"
                  accessibilityHint="Коротко о том, как добавить поступление"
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
              {/* Две открытые строки: название и сумма на одной линии подчёркивания (#45). */}
              <View style={styles.hero}>
                <View style={styles.heroField}>
                  <AppTextInput
                    value={title}
                    onChangeText={(text) => {
                      setTitle(text);
                    }}
                    placeholder="Название"
                    /* Приглушённые чернила дают ~2.9:1 на тёмных палитрах; вторичный текст читается. */
                    placeholderTextColor={theme.colors.textSecondary}
                    maxLength={64}
                    autoCorrect={false}
                    accessibilityLabel="Название поступления"
                    onFocus={onInputFocus}
                    surface="bare"
                    containerStyle={styles.heroTitleShell}
                    style={styles.heroTitleInput}
                  />
                </View>

                <View
                  ref={amountFieldRef}
                  collapsable={false}
                  onLayout={({ nativeEvent: { layout: { width } } }) =>
                    setCurrencyLayout((current) => ({ ...current, row: width }))}
                  style={[styles.heroField, errors.amount ? styles.heroFieldInvalid : null]}
                >
                  {/* Зона нажатия — вся строка, поэтому любой тап открывает
                      клавиатуру, а не только по нарисованным цифрам. */}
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
                      accessibilityLabel="Сумма поступления"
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
                    <SelectTrigger
                      label={currencySymbol(currency)}
                      onPress={() => {
                        hapticSelection();
                        setCurrencyOpen((open) => !open);
                      }}
                      expanded={isCurrencyOpen}
                      accessibilityLabel="Валюта поступления"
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
                        setErrors((current) => ({ ...current, variance: undefined }));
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
                        setErrors((current) => ({ ...current, variance: undefined }));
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
                    {errors.variance ? <Text style={styles.error}>{errors.variance}</Text> : null}
                  </View>
                ) : null}
              </View>

              <View style={styles.section}>
                <SwitchRow
                  title="Плавающая дата"
                  hint={hasWindow ? WINDOW_DATE_HINT : undefined}
                  value={hasWindow}
                  onValueChange={toggleWindow}
                  accessibilityLabel="Плавающая дата"
                />

                {hasWindow ? (
                  <>
                    <View ref={windowStartFieldRef} collapsable={false}>
                      <DateField
                        label="Начало вилки"
                        value={windowStart}
                        onChange={applyWindowStart}
                        draftValue={windowStartText}
                        onDraftChange={setWindowStartText}
                        defaultValue={defaultDate}
                        onInputFocus={onInputFocus}
                        error={errors.windowStart}
                        compact
                      />
                    </View>
                    <View ref={dateFieldRef} collapsable={false}>
                      <DateField
                        label="Конец вилки"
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
                    </View>
                  </>
                ) : (
                  <View ref={dateFieldRef} collapsable={false}>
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
                  </View>
                )}
              </View>

              {repeat === 'recurring' ? (
                <View ref={stepFieldRef} collapsable={false} style={styles.section}>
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
                <SwitchRow
                  title="Напомнить о поступлении"
                  value={hasWindow ? false : remindEnabled}
                  onValueChange={(value) => {
                    if (!hasWindow) {
                      void toggleReminders(value);
                    }
                  }}
                  disabled={hasWindow}
                  accessibilityLabel="Напомнить о поступлении"
                />

                {!hasWindow && remindEnabled ? (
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

                <Pressable
                  onPress={() => {
                    hapticSelection();
                    Keyboard.dismiss();
                    onClose();
                    router.push({ pathname: '/settings', params: { focus: 'reminders' } });
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Настроить напоминания по умолчанию"
                  style={({ pressed }) => [styles.reminderLink, pressed && styles.pressed]}
                >
                  <Text style={styles.reminderLinkText}>Настроить по умолчанию ›</Text>
                </Pressable>
              </View>
              </View>
            </ScrollView>

            <View style={styles.footer}>
              <AppButton
                label={isEditing ? 'Сохранить' : 'Добавить поступление'}
                onPress={handleSave}
                accessibilityLabel={isEditing ? 'Сохранить поступление' : 'Добавить поступление'}
              />

              {onDelete ? (
                <AppButton
                  variant="destructive"
                  label="Удалить поступление"
                  onPress={() => {
                    hapticImpactLight();
                    Keyboard.dismiss();
                    setDeleteConfirmOpen(true);
                  }}
                  accessibilityLabel="Удалить поступление"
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
            title="Возможности карточки поступления"
            text={
              '• **Минимум обязательного:** достаточно указать дату — название можно не писать (подставится «Зачисление»), а сумму оставить пустой или включить вилку «≈».\n' +
              '• **Валюта и регулярность:** значок валюты переключает ₽, $, € и ₸, а разовое или повторяющееся зачисление выбирается в меню «+».\n' +
              '• **Напоминание:** переключатель внизу присылает уведомление в выбранные дату и время для этой записи (общие правила по умолчанию задаются в Настройках).'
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
     * Закреплено между фиксированным верхним отступом и клавиатурой: прокрутка уступает,
     * а шапка и футер стоят на месте.
     */
    sheet: {
      flex: 1,
      justifyContent: 'space-between',
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.sheetGlassBorder,
      /* Монохромные панели — матовый графит; стеклянные остаются прозрачными. */
      backgroundColor:
        theme.variant === 'mono'
          ? theme.colors.monoSheet
          : theme.variant === 'glass'
            ? 'transparent'
            : theme.colors.sheetGlass,
      /* Брендовая панель: лунный блик главных карточек поверх сумеречного стекла. */
      ...(theme.sheetHighlight ? { borderTopColor: theme.sheetHighlight } : {}),
      overflow: 'hidden',
      ...glassBackdropFilter(theme, theme.sheetBackdropBlur),
      ...theme.shadows.card,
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
    /** У суммы настоящая ширина для нажатия, так что курсор не сжимается до «0». */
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
    /** Общая настройка поля «Вилка», как в форме платежа. */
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
    /** Вся строка до края: тап по ней фокусирует поле. */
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
    typeRow: {
      gap: 2,
    },
    typeValue: {
      ...typography.body,
      fontSize: 14,
      color: theme.colors.textPrimary,
    },
    /* ---------- Напоминание о поступлении ---------- */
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
    /** Тихая акцентная строка, которая чинит общий переключатель, не выходя из формы. */
    reminderLink: {
      alignSelf: 'flex-start',
    },
    reminderLinkText: {
      ...typography.caption,
      fontSize: 11.5,
      fontWeight: '600',
      color: theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.accent,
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
    pressed: {
      opacity: 0.75,
    },
  });
