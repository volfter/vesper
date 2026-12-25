import dayjs, { type Dayjs } from 'dayjs';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Theme } from '@/theme';
import { glassBackdropFilter, sheetShell, spacing, typography, useResponsive } from '@/theme';
import { withAlpha } from '@/theme/colors';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment } from '@/types';
import { buildDateMarks, incomeWindowLabel, monthRange } from '@/utils/calendar';
import {
  overdueDays,
  schedulePayments,
  toISODate,
  type ScheduledPayment,
} from '@/utils/dateEngine';
import { sortFeedRows } from '@/utils/feed';
import {
  MONTHS_PICKER,
  formatDayMonthLong,
  formatDaysShort,
  formatMonthTitle,
  formatMoney,
  pluralRu,
} from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

import { AnimatedSheet } from './AnimatedSheet';
import { AppButton } from './AppButton';
import { AppIconButton } from './AppIconButton';
import { CaptionTrigger } from './CaptionTrigger';
import { GlassBackdrop } from './GlassSurface';
import { SheetHint } from './HintCard';
import { PeriodCalendar, CalendarMarkGlyph, type MarkTone } from './PeriodCalendar';
import { PickerCell } from './PickerCell';
import { SelectTrigger } from './SelectTrigger';
import { SheetHeader, SheetHelpButton } from './SheetHeader';

interface CalendarSheetProps {
  today: string;
  /** Все записи: расписание перегенерируется под открытый месяц. */
  payments: readonly Payment[];
  /** Применяет сохранённые отметки оплаты и подтверждённые суммы к строке расписания. */
  withOverrides: (row: ScheduledPayment) => ScheduledPayment;
  /** День, уже выбранный в ленте; задаёт день, на котором открывается шторка. */
  selectedDate: string | null;
  /** Тап по строке: шторка закрывается, запись открывается на редактирование. */
  onEditRecord: (payment: Payment) => void;
  /** Пустой день: форма создания открывается на выбранном дне. */
  onAddForDate: (iso: string) => void;
  /** «Показать в списке»: закрывает шторку и фильтрует ленту по дню. */
  onFilterDate: (iso: string) => void;
  onClose: () => void;
}

interface DayRowProps {
  row: ScheduledPayment;
  today: string;
  onOpen: (payment: Payment) => void;
}

const LEGEND_ITEMS: readonly { tone: MarkTone; label: string }[] = [
  { tone: 'overdue', label: 'Просрочено' },
  { tone: 'pending', label: 'К оплате' },
  { tone: 'paid', label: 'Оплачено' },
  { tone: 'income', label: 'Поступление' },
];

/** Один платёж открытого дня в виде компактной тактильной строки. */
function DayRow({ row, today, onOpen }: DayRowProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  const isVesper = theme.id === 'vesper';
  const isLightMinimal = theme.id === 'light-minimal';

  const { payment, occurrence } = row;
  const isIncome = payment.kind === 'income';
  /** Неподтверждённое окно поступления показывает диапазон вместо одной даты. */
  const windowLabel = incomeWindowLabel(payment);
  const hasWindow = windowLabel !== null;
  const isPaid = occurrence.isPaid && !hasWindow;
  const isOverdue = !isIncome && !isPaid && occurrence.dueDate < today;
  const amount = occurrence.actualAmount ?? payment.amount;
  const category = payment.category?.trim();
  const meta = isIncome ? windowLabel ?? 'Поступление' : category ? category : 'Без категории';
  const statusLabel = isIncome
    ? hasWindow
      ? 'ожидает дату'
      : isPaid
        ? 'Получено'
        : null
    : isPaid
      ? 'Оплачено'
      : isOverdue
        ? `Просрочено ${formatDaysShort(overdueDays(occurrence.dueDate, today))}`
        : null;
  // Моно-палитры хранят серые в этих токенах, так что ни один оттенок не просочится.
  const indicator = isOverdue
    ? isMono
      ? theme.colors.monoRingArc
      : theme.colors.overdueAccent
    : hasWindow
      ? theme.colors.textSecondary
      : isPaid || isIncome
        ? isMono
          ? theme.colors.monoRowDone
          : theme.colors.emerald
        : isMono || isLightMinimal
          ? theme.colors.textPrimary
          : theme.colors.skyBright;
  /**
   * Полоса бренда открытого дня: то же яркое ядро, что у строк ленты, —
   * золото для поступлений, индиго для предстоящей траты и рубин для долга.
   * Закрытые платежи держат плоский маркер, точно как на главном экране.
   */
  const brandCore =
    isVesper && !isPaid && !hasWindow
      ? isIncome
        ? theme.colors.incomeAccentBright
        : isOverdue
          ? theme.colors.overdueAccentBright
          : theme.colors.rowAccentBright
      : null;
  const brandGlow = !brandCore
    ? null
    : isIncome
      ? styles.indicatorGlowIncome
      : isOverdue
        ? styles.indicatorGlowOverdue
        : styles.indicatorGlowUpcoming;
  /** Закрытое поступление садится на лунно-бирзовый — тот же сигнал, что в ленте. */
  const barColor =
    brandCore ?? (isVesper && isIncome && isPaid && !hasWindow ? theme.colors.paid : indicator);
  const amountInk = hasWindow
    ? theme.colors.textPrimary
    : isIncome || isPaid
      ? isLightMinimal
        ? theme.colors.textPrimary
        : theme.colors.paid
      : isOverdue
        ? theme.colors.overdueText
        : theme.colors.textPrimary;
  const statusInk = isOverdue
    ? theme.colors.overdueText
    : hasWindow || isLightMinimal
      ? theme.colors.textSecondary
      : theme.colors.paid;

  const open = () => {
    hapticSelection();
    onOpen(payment);
  };

  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={[
        payment.title,
        meta,
        amount === null ? 'без суммы' : formatMoney(amount, payment.currency),
        statusLabel,
      ]
        .filter((part): part is string => Boolean(part))
        .join(', ')}
      accessibilityHint={isIncome ? 'Открыть форму поступления' : 'Открыть форму платежа'}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <View
        style={[
          styles.indicator,
          { backgroundColor: barColor },
          isLightMinimal && (isPaid || isIncome) ? styles.indicatorOutline : null,
          brandGlow,
        ]}
      />
      <View style={styles.rowText}>
        <Text
          style={[styles.rowTitle, isPaid ? styles.rowTitleDone : null]}
          numberOfLines={1}
          ellipsizeMode="tail"
        >
          {payment.title}
        </Text>
        <Text style={styles.rowMeta} numberOfLines={1}>
          {meta}
        </Text>
      </View>
      <View style={styles.rowTrailing}>
        <Text style={[styles.rowAmount, { color: amountInk }]} numberOfLines={1}>
          {amount === null ? '—' : `${isIncome ? '+' : ''}${formatMoney(amount, payment.currency)}`}
        </Text>
        {statusLabel !== null ? (
          <Text style={[styles.rowStatus, { color: statusInk }]} numberOfLines={1}>
            {statusLabel}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/**
 * Месяц за кнопкой календаря в строке периода: нагрузка трат, маркеры
 * поступлений и живой органайзер дня. Тап по дню переносит только открытый
 * день — шторка остаётся открытой, так что можно подряд посмотреть несколько
 * дней — и только «Показать в списке» сужает ленту.
 */
export function CalendarSheet({
  today,
  payments,
  withOverrides,
  selectedDate,
  onEditRecord,
  onAddForDate,
  onFilterDate,
  onClose,
}: CalendarSheetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const insets = useSafeAreaInsets();
  const isBw = theme.id === 'dark-mono';

  /** Подсказка для плашки «?» в шапке: та же плотная карточка режима. */
  const [isHelpOpen, setHelpOpen] = useState(false);

  const [day, setDay] = useState(() => selectedDate ?? today);
  const [visibleMonth, setVisibleMonth] = useState<Dayjs>(() =>
    dayjs(selectedDate ?? today).startOf('month'),
  );
  const monthIso = useMemo(() => toISODate(visibleMonth), [visibleMonth]);
  const todayMonth = useMemo(() => dayjs(today).startOf('month'), [today]);

  /**
   * У месяца своё расписание: платежи перегенерируются на весь видимый месяц
   * по всем записям, поэтому дни вне домашнего периода — прошлые или будущие —
   * остаются доступными для просмотра.
   */
  const monthRows = useMemo(
    () => schedulePayments(payments, monthRange(visibleMonth)).map(withOverrides),
    [payments, visibleMonth, withOverrides],
  );
  const marks = useMemo(() => buildDateMarks(monthRows, today), [monthRows, today]);

  const dayRows = useMemo(
    () => sortFeedRows(monthRows.filter((row) => row.occurrence.dueDate === day)),
    [monthRows, day],
  );

  /** Компактное колесо месяца/года: область сетки меняется на него по тапу в заголовок. */
  const [isPicking, setPicking] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => dayjs(selectedDate ?? today).year());

  /** Переносит открытый день в `month`, сохраняя число, если оно помещается. */
  const moveDayToMonth = (month: Dayjs) => {
    setDay(toISODate(month.date(Math.min(dayjs(day).date(), month.daysInMonth()))));
  };

  /** Держит открытый день внутри месяца: 9 дек → 9 янв. */
  const changeMonth = (delta: number) => {
    hapticSelection();
    const next = visibleMonth.add(delta, 'month');
    setVisibleMonth(next);
    moveDayToMonth(next);
  };

  const openPicker = () => {
    hapticSelection();
    setPickerYear(visibleMonth.year());
    setPicking(true);
  };

  const shiftPickerYear = (delta: number) => {
    hapticSelection();
    setPickerYear((current) => current + delta);
  };

  /** Тап по месяцу в колесе: сразу назад к сетке дней этого месяца. */
  const pickMonth = (index: number) => {
    hapticSelection();
    const next = visibleMonth.year(pickerYear).month(index).startOf('month');
    setVisibleMonth(next);
    moveDayToMonth(next);
    setPicking(false);
  };

  /** Возврат к текущему месяцу с открытым списком сегодняшнего дня. */
  const goToday = () => {
    hapticSelection();
    setVisibleMonth(todayMonth);
    setDay(today);
    setPicking(false);
  };

  /** Пилюле «Сегодня» нечего делать, когда сегодня уже владеет шторкой. */
  const isOnToday =
    !isPicking &&
    day === today &&
    visibleMonth.format('YYYY-MM') === todayMonth.format('YYYY-MM');

  const selectDay = (iso: string) => setDay(iso);

  const countLabel =
    dayRows.length === 0
      ? 'Нет записей'
      : `${dayRows.length} ${pluralRu(dayRows.length, ['запись', 'записи', 'записей'])}`;

  return (
    <Modal
      visible
      transparent
      animationType={responsive.isWide ? 'fade' : 'slide'}
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть календарь"
        />

        <AnimatedSheet
          layout={responsive}
          style={[
            sheetShell(theme, responsive),
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, spacing.sm) },
          ]}
        >
          <GlassBackdrop
            tone="sheet"
            radius={theme.sheetRadius}
            corners={responsive.isWide ? 'all' : 'top'}
          />
          <SheetHeader
            title="Календарь"
            onClose={onClose}
            actions={
              <>
                <SelectTrigger
                  label="Сегодня"
                  onPress={goToday}
                  disabled={isOnToday}
                  showChevron={false}
                  accessibilityLabel="Сегодня"
                  accessibilityHint="Открыть текущий месяц и сегодняшний день"
                  accessibilityState={{ disabled: isOnToday }}
                />
                <SheetHelpButton
                  onPress={() => {
                    hapticSelection();
                    setHelpOpen(true);
                  }}
                  accessibilityLabel="Справка по календарю"
                  accessibilityHint="Коротко о том, как читать календарь"
                />
              </>
            }
          />

          {/* Сначала календарь, под ним список дня: на низком альбомном экране вся
              колонка скроллится, а не сжимает сетку. */}
          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            showsVerticalScrollIndicator={false}
            showsHorizontalScrollIndicator={false}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
          >
          <View style={styles.monthRow}>
            {isPicking ? (
              <>
                <AppIconButton
                  onPress={() => shiftPickerYear(-1)}
                  accessibilityLabel="Предыдущий год"
                  size="md"
                  shape="circle"
                  icon={<ChevronLeft size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />}
                />
                <Text style={styles.yearTitle}>{pickerYear}</Text>
                <AppIconButton
                  onPress={() => shiftPickerYear(1)}
                  accessibilityLabel="Следующий год"
                  size="md"
                  shape="circle"
                  icon={<ChevronRight size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />}
                />
              </>
            ) : (
              <>
                <AppIconButton
                  onPress={() => changeMonth(-1)}
                  accessibilityLabel="Предыдущий месяц"
                  size="md"
                  shape="circle"
                  icon={<ChevronLeft size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />}
                />
                <CaptionTrigger
                  label={formatMonthTitle(monthIso)}
                  onPress={openPicker}
                  accessibilityLabel={`${formatMonthTitle(monthIso)}, выбрать месяц и год`}
                  accessibilityHint="Открыть выбор месяца и года"
                  labelStyle={styles.monthTitle}
                />
                <AppIconButton
                  onPress={() => changeMonth(1)}
                  accessibilityLabel="Следующий месяц"
                  size="md"
                  shape="circle"
                  icon={<ChevronRight size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />}
                />
              </>
            )}
          </View>

          {isPicking ? (
            <View style={styles.picker}>
              {[0, 1, 2, 3].map((row) => (
                <View key={`month-row-${row}`} style={styles.pickerRow}>
                  {MONTHS_PICKER.slice(row * 3, row * 3 + 3).map((label, column) => {
                    const index = row * 3 + column;
                    const isSelected =
                      pickerYear === visibleMonth.year() && index === visibleMonth.month();
                    const isCurrent =
                      pickerYear === todayMonth.year() && index === todayMonth.month();
                    return (
                      <PickerCell
                        key={label}
                        label={label}
                        onPress={() => pickMonth(index)}
                        accessibilityLabel={`${label}, ${pickerYear}`}
                        current={isCurrent}
                        selected={isSelected}
                      />
                    );
                  })}
                </View>
              ))}
            </View>
          ) : (
            <>
              <PeriodCalendar
                anchor={monthIso}
                today={today}
                marks={marks}
                selectedDate={day}
                onSelectDate={selectDay}
              />

              <View style={styles.legend}>
                {LEGEND_ITEMS.map(({ tone, label }) => (
                  <View key={tone} style={styles.legendItem}>
                    {isBw ? (
                      <CalendarMarkGlyph tone={tone} theme={theme} />
                    ) : (
                      <View
                        style={[
                          styles.legendDot,
                          tone === 'overdue' ? styles.legendOverdue : null,
                          tone === 'pending' ? styles.legendCharge : null,
                          tone === 'paid' ? styles.legendPaid : null,
                          tone === 'income' ? styles.legendIncome : null,
                        ]}
                      />
                    )}
                    <Text style={styles.legendText}>{label}</Text>
                  </View>
                ))}
              </View>
            </>
          )}

          <View style={styles.divider} />

          <View style={styles.selectedDaySection}>
            <View style={styles.dayHeader}>
              <Text style={styles.dayTitle} numberOfLines={1}>
                {formatDayMonthLong(day)} · <Text style={styles.dayCount}>{countLabel}</Text>
              </Text>
              {dayRows.length > 0 ? (
                <AppButton
                  variant="link"
                  label="Показать в списке"
                  onPress={() => {
                    hapticSelection();
                    onFilterDate(day);
                  }}
                  accessibilityLabel={`Показать ${formatDayMonthLong(day)} в списке`}
                  iconRight={(color) => (
                    <ChevronRight size={13} color={color} strokeWidth={2.4} />
                  )}
                />
              ) : null}
            </View>

            {dayRows.length === 0 ? (
              <View style={styles.dayEmpty}>
                <Text style={styles.dayEmptyText}>
                  На этот день платежей и поступлений нет
                </Text>
                <AppButton
                  variant="primary"
                  size="sm"
                  label="Добавить на этот день"
                  icon={(color) => <Plus size={14} color={color} strokeWidth={2.8} />}
                  onPress={() => {
                    hapticSelection();
                    onAddForDate(day);
                  }}
                  accessibilityLabel={`Добавить запись на ${formatDayMonthLong(day)}`}
                />
              </View>
            ) : (
              <ScrollView
                style={styles.dayScroll}
                contentContainerStyle={styles.dayList}
                showsVerticalScrollIndicator={false}
                showsHorizontalScrollIndicator={false}
                nestedScrollEnabled
              >
                {dayRows.map((row) => (
                  <DayRow
                    key={row.occurrence.id}
                    row={row}
                    today={today}
                    onOpen={onEditRecord}
                  />
                ))}
              </ScrollView>
            )}
          </View>
          </ScrollView>
        </AnimatedSheet>

        {isHelpOpen ? (
          <SheetHint
            title="Полезные фишки календаря"
            text={
              '• **Быстрый переход:** нажми на название месяца сверху, чтобы сразу выбрать любой другой месяц или год.\n' +
              '• **Записи по дням:** тап по дате показывает счета на этот день под сеткой — можно листать даты, не закрывая календарь, или нажать «Добавить на этот день», если дата пустая.\n' +
              '• **Фильтр главного экрана:** ссылка «Показать в списке ›» отфильтрует главный экран под выбранный день.'
            }
            onClose={() => setHelpOpen(false)}
          />
        ) : null}
      </View>
    </Modal>
  );
}

const createStyles = (theme: Theme) => {
  const isLightMinimal = theme.id === 'light-minimal';

  return StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: theme.colors.overlay,
    },
    sheet: {
      gap: spacing.sm,
      paddingTop: spacing.md,
      paddingHorizontal: spacing.lg,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.sheetGlassBorder,
      backgroundColor:
        theme.variant === 'mono'
          ? theme.colors.monoSheet
          : theme.variant === 'glass'
            ? 'transparent'
            : theme.colors.sheetGlass,
      /* Панель бренда: лунно-белый блеск основных карточек поверх сумеречного стекла. */
      ...(theme.sheetHighlight ? { borderTopColor: theme.sheetHighlight } : {}),
      overflow: 'hidden',
      ...glassBackdropFilter(theme, theme.sheetBackdropBlur),
      ...theme.shadows.card,
    },
    /** Низкие альбомные экраны прокручивают сетку и список дня вместе. */
    body: {
      flexShrink: 1,
    },
    bodyContent: {
      gap: spacing.sm,
    },
    /** Навигация по месяцам выровнена одной группой, подальше от кнопки закрытия. */
    monthRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.md,
    },
    /**
     * Фиксированное место заголовка месяца, общее с триггером подписи статистики:
     * стрелки стоят на одном x при любом названии месяца, будь то «май 2027»
     * или «сентябрь 2027». Место уступает только на 320 px, где фиксированная
     * ширина плюс две стрелки вылезли бы за края шторки.
     */
    monthTitle: {
      ...typography.headline,
      fontSize: 16,
      color: theme.colors.textPrimary,
    },
    /** Год компактного выбора; то же место 170px, что у заголовка месяца. */
    yearTitle: {
      ...typography.headline,
      fontSize: 16,
      width: 170,
      flexShrink: 1,
      minWidth: 0,
      textAlign: 'center',
      color: theme.colors.textPrimary,
    },
    /** Колесо месяцев 3×4, занимающее область сетки. */
    picker: {
      gap: spacing.xs,
      paddingTop: spacing.xxs,
    },
    pickerRow: {
      flexDirection: 'row',
      gap: spacing.xs,
    },
    legend: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      columnGap: 14,
      rowGap: 6,
      paddingTop: spacing.xxs,
    },
    legendItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    /** Те же точки, что под числами дня: одна строка, одна горизонтальная ось. */
    legendDot: {
      width: 5,
      height: 5,
      borderRadius: 999,
    },
    legendOverdue: {
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.overdueAccent : theme.colors.danger,
    },
    /** Предстоящая трата остаётся чернилами открытой строки, никогда не красным долга. */
    legendCharge: {
      backgroundColor:
        theme.variant === 'mono'
          ? theme.colors.rowAccent
          : isLightMinimal
            ? theme.colors.textPrimary
            : theme.colors.accent,
    },
    /** Оплаченная трата: та же тихая нейтральная точка, что под числом дня. */
    legendPaid: {
      backgroundColor: theme.colors.textMuted,
    },
    /** Поступление: mono рисует полое кольцо, цветные темы — точку оплаты. */
    legendIncome:
      theme.variant === 'mono'
        ? {
            borderWidth: 1.5,
            borderColor: theme.colors.textPrimary,
            backgroundColor: 'transparent',
          }
        : isLightMinimal
          ? {
              backgroundColor: theme.colors.paid,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }
          : { backgroundColor: theme.colors.paid },
    legendText: {
      ...typography.caption,
      fontSize: 11,
      color: theme.colors.textSecondary,
    },
    /** Тонкая линия, отделяющая месяц от открытого дня. */
    divider: {
      height: 1,
      backgroundColor: theme.colors.border,
    },
    /**
     * Фиксированная высота открытого дня: список записей, пустой день или
     * короткий день в одну строку занимают одни и те же 156px, поэтому край
     * шторки не дёргается при смене дня.
     */
    selectedDaySection: {
      height: 156,
      gap: spacing.xs,
    },
    dayHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: 28,
    },
    dayTitle: {
      flex: 1,
      fontSize: 14,
      fontWeight: '700',
      letterSpacing: -0.1,
      color: theme.colors.textPrimary,
    },
    dayCount: {
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    /** Список занимает всё оставшееся от фиксированной секции и скроллится. */
    dayScroll: {
      flex: 1,
    },
    dayList: {
      gap: 6,
      paddingBottom: 2,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      /** Воздух между строкой состояния и текстовым блоком, как в PaymentRow. */
      gap: spacing.sm,
      minHeight: 48,
      paddingLeft: spacing.sm,
      paddingRight: 14,
      paddingVertical: 6,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surfaceAlt,
    },
    rowPressed: {
      opacity: 0.7,
    },
    indicator: {
      width: 3,
      height: 22,
      borderRadius: 2,
    },
    /** Крафт: пастельная полоса получает тёмную тонкую обводку, чтобы читаться на кремовой карточке. */
    indicatorOutline: {
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    /**
     * Полоса бренда в списке дня: линия 3 px всё равно читается на ночной плашке,
     * потому что маркер светится сам — одна тень в нативе, два ореола на вебе,
     * точно как рисуют свои строки ленты.
     */
    indicatorGlowUpcoming: {
      ...(Platform.OS === 'web'
        ? {
            boxShadow:
              `0 0 5px ${withAlpha(theme.colors.rowAccentBright, 0.9)}, ` +
              `0 0 14px ${withAlpha(theme.colors.rowAccentDeep, 0.75)}`,
          }
        : {
            shadowColor: theme.colors.rowAccentDeep,
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 0.95,
            shadowRadius: 8,
          }),
    },
    indicatorGlowOverdue: {
      ...(Platform.OS === 'web'
        ? {
            boxShadow:
              `0 0 5px ${withAlpha(theme.colors.overdueAccentBright, 0.9)}, ` +
              `0 0 14px ${withAlpha(theme.colors.overdueAccent, 0.75)}`,
          }
        : {
            shadowColor: theme.colors.overdueAccent,
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 0.95,
            shadowRadius: 8,
          }),
    },
    indicatorGlowIncome: {
      ...(Platform.OS === 'web'
        ? {
            boxShadow:
              `0 0 5px ${withAlpha(theme.colors.incomeAccentBright, 0.9)}, ` +
              `0 0 14px ${withAlpha(theme.colors.incomeAccentDeep, 0.75)}`,
          }
        : {
            shadowColor: theme.colors.incomeAccentDeep,
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 0.95,
            shadowRadius: 8,
          }),
    },
    rowText: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    rowTitle: {
      fontSize: 13,
      fontWeight: '700',
      letterSpacing: -0.1,
      color: theme.colors.textPrimary,
    },
    rowTitleDone: {
      color: theme.colors.textSecondary,
    },
    rowMeta: {
      fontSize: 11,
      fontWeight: '500',
      color: theme.colors.textMuted,
    },
    rowTrailing: {
      alignItems: 'flex-end',
      gap: 1,
    },
    rowAmount: {
      fontSize: 14,
      fontWeight: '700',
      letterSpacing: -0.2,
    },
    rowStatus: {
      fontSize: 10.5,
      fontWeight: '600',
      letterSpacing: 0.1,
    },
    /** Пустой день: подсказка и кнопка стоят по центру в той же секции 156px. */
    dayEmpty: {
      flex: 1,
      justifyContent: 'center',
      gap: spacing.sm,
    },
    dayEmptyText: {
      ...typography.caption,
      fontSize: 12,
      color: theme.colors.textMuted,
    },
  });
};
