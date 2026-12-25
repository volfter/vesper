import { router, useLocalSearchParams } from 'expo-router';
import {
  MoreVertical,
  Pause,
  Play,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react-native';
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AddEntryFab, type AddEntryChoice } from '@/components/AddEntryFab';
import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { AppBadge } from '@/components/AppBadge';
import { AppIconButton } from '@/components/AppIconButton';
import { AppTextInput } from '@/components/AppTextInput';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { CurrencyFilterButton } from '@/components/CurrencyFilterButton';
import { GlassBackdrop } from '@/components/GlassSurface';
import { IncomeDatePickerSheet } from '@/components/IncomeDatePickerSheet';
import { IncomeFormSheet } from '@/components/IncomeFormSheet';
import { PaymentFormSheet } from '@/components/PaymentFormSheet';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SegmentedControl } from '@/components/SegmentedControl';
import { UndoSnackbar } from '@/components/UndoSnackbar';
import { useCategories } from '@/hooks/useCategories';
import { usePeriodPayments, type PaymentDeletionSnapshot } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import { MIN_TOUCH, cardSurface, radius, sheetFrame, spacing, typography, useResponsive } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Currency, Payment, PaymentFormValues, PaymentKind, RepeatMode } from '@/types';
import { incomeWindowLabel } from '@/utils/calendar';
import {
  monthlyEquivalent,
  nextDueDate,
} from '@/utils/dateEngine';
import {
  CURRENCY_PRESETS,
  formatDayMonth,
  formatCurrencyTotals,
  normalizeCurrency,
  formatMoney,
  formatPaymentAmount,
  formatScheduleLabel,
  pluralRu,
  roundMoney,
} from '@/utils/format';
import { hapticImpactLight, hapticSelection } from '@/utils/haptics';
import { goBackOrHome } from '@/utils/navigation';
import { confirmedIncomeDateValues, toFormValues } from '@/utils/paymentValues';

/** Все поддерживаемые валюты, которые предлагает фильтр. */
const CURRENCY_OPTIONS: readonly Currency[] = CURRENCY_PRESETS.map((preset) => preset.value);

/**
 * Боковые отступы плашек записей на телефоне. Доля намеренно меньше
 * экранного отступа: каждая карточка — отдельная плашка, поэтому список может
 * подойти ближе к краям, отдав разницу заголовку.
 */
const LIST_GUTTER = 12;

/**
 * Запись раз в месяц уже показывает сумму справа, так что хвост
 * «≈ …/мес» только повторил бы её. Недельным, годовым и многомесячным
 * интервалам оценка всё ещё нужна.
 */
function isMonthlyRecord(payment: Payment): boolean {
  if (payment.scheduleType === 'monthly_date') {
    return true;
  }
  return (
    payment.scheduleType === 'interval' &&
    payment.intervalUnit === 'month' &&
    payment.intervalValue <= 1
  );
}

/** Переключатель вида: одно направление записей или оба сразу. */
type KindFilter = PaymentKind | 'all';

/**
 * Мета-строка плашки: слово расписания, дата отдельным куском и произносимый
 * хвост. Открытое окно поступления показывает диапазон и ждёт точной даты
 * через действие «Указать дату ›», а разовая запись не повторяет дату из
 * «разовый · <дата>».
 */
function scheduleMeta(
  payment: Payment,
  next: string | null,
): { schedule: string; date: string | null; awaitingDate: boolean; spoken: string | null } {
  const windowLabel = incomeWindowLabel(payment);
  if (windowLabel !== null) {
    return {
      schedule: payment.scheduleType === 'once' ? 'разовый' : formatScheduleLabel(payment),
      date: windowLabel,
      awaitingDate: true,
      spoken: `${windowLabel}, укажите дату`,
    };
  }
  const schedule = formatScheduleLabel(payment);
  if (payment.scheduleType === 'once') {
    const tail = next === null ? 'дат больше нет' : null;
    return { schedule, date: tail, awaitingDate: false, spoken: tail };
  }
  const date = next ? formatDayMonth(next) : 'дат больше нет';
  return {
    schedule,
    date,
    awaitingDate: false,
    spoken: next ? `ближайшая дата ${date}` : date,
  };
}

/**
 * Одна произносимая строка на запись. Оба варианта карточки читают одно и то же
 * предложение, так что скринридер никогда не озвучит не ту запись, что на экране.
 */
function paymentLabel(payment: Payment, next: string | null): string {
  const meta = scheduleMeta(payment, next);
  return [
    payment.title,
    payment.kind === 'income' ? 'Поступление' : 'Платёж',
    formatPaymentAmount(payment),
    meta.schedule,
    meta.spoken,
    payment.isActive ? null : 'на паузе',
  ]
    .filter((part): part is string => Boolean(part))
    .join(', ');
}

/** Месячный поток одного направления и его доля в итоге периода. */
interface KindTotals {
  monthly: Partial<Record<Currency, number>>;
  count: number;
  paused: number;
}

/** Существительное, которое строка сводки берёт для своей вкладки. */
const COUNT_FORMS: Record<KindFilter, readonly [string, string, string]> = {
  all: ['запись', 'записи', 'записей'],
  expense: ['платёж', 'платежа', 'платежей'],
  income: ['доход', 'дохода', 'доходов'],
};

interface DefinitionEntry {
  payment: Payment;
  /** Ближайшая будущая дата платежа, `null` — если расписание закончилось. */
  next: string | null;
  monthly: number | null;
}

interface EditorTarget {
  /** `null`, когда создаём новую запись. */
  payment: Payment | null;
  /** Направление денег, выбранное в меню добавления. */
  kind: PaymentKind;
  /** Расписание, с которого стартует форма создания. */
  repeat: RepeatMode;
}

interface RowActionsMenuProps {
  /** Название записи, которое озвучивают оба варианта. */
  title: string;
  isPaused: boolean;
  onTogglePause: () => void;
  onRequestDelete: () => void;
}

/**
 * Замена двум круглым кнопкам на узком экране: одна компактная «⋮» на 32 px
 * возвращает заголовку и сумме ширину, а оба действия остаются в одном тапе
 * в компактной карточке над индикатором «домой».
 */
function RowActionsMenu({
  title,
  isPaused,
  onTogglePause,
  onRequestDelete,
}: RowActionsMenuProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const insets = useSafeAreaInsets();
  const [isOpen, setIsOpen] = useState(false);

  const closeMenu = () => setIsOpen(false);

  const run = (action: () => void) => {
    hapticSelection();
    closeMenu();
    action();
  };

  return (
    <>
      <Pressable
        onPress={() => {
          hapticSelection();
          setIsOpen(true);
        }}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={`Действия: ${title}`}
        accessibilityState={{ expanded: isOpen }}
        style={({ pressed }) => [styles.compactAction, pressed && styles.pressed]}
      >
        <MoreVertical size={16} color={theme.colors.textSecondary} strokeWidth={2.2} />
      </Pressable>

      {/* Модалку монтирует только открытая строка, поэтому длинная лента остаётся лёгкой. */}
      {isOpen ? (
        <Modal
          visible
          transparent
          animationType="fade"
          onRequestClose={closeMenu}
          statusBarTranslucent
        >
          <View style={styles.menuRoot}>
            <Pressable
              style={styles.scrim}
              onPress={closeMenu}
              accessibilityRole="button"
              accessibilityLabel="Закрыть меню записи"
            />
            <View
              style={[styles.menuDock, { paddingBottom: spacing.md + insets.bottom }]}
              pointerEvents="box-none"
            >
              <View style={[sheetFrame(responsive, 420), styles.menu]} accessibilityViewIsModal>
                <Text style={styles.menuTitle} numberOfLines={1}>
                  {title}
                </Text>

                <Pressable
                  onPress={() => run(onTogglePause)}
                  accessibilityRole="button"
                  accessibilityLabel={isPaused ? `Возобновить ${title}` : `Приостановить ${title}`}
                  style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}
                >
                  {isPaused ? (
                    <Play
                      size={15}
                      color={theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.paid}
                      strokeWidth={2.2}
                    />
                  ) : (
                    <Pause size={15} color={theme.colors.textSecondary} strokeWidth={2.2} />
                  )}
                  <Text style={styles.menuItemLabel}>
                    {isPaused ? 'Возобновить' : 'Приостановить'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => run(onRequestDelete)}
                  accessibilityRole="button"
                  accessibilityLabel={`Удалить ${title}`}
                  style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}
                >
                  <Trash2 size={15} color={theme.colors.danger} strokeWidth={2.2} />
                  <Text style={[styles.menuItemLabel, styles.menuItemDanger]}>
                    Удалить
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

interface CompactCardProps {
  payment: Payment;
  /** Ближайшая будущая дата платежа, `null` — если расписание закончилось. */
  next: string | null;
  /** Оценка в месяц, `null` — если у расписания нет потока для усреднения. */
  monthly: number | null;
  onOpen: () => void;
  onTogglePause: () => void;
  onRequestDelete: () => void;
  /** Открывает компактный пикер точной даты окна поступления. */
  onRequestDate: () => void;
}

/**
 * Карточка на телефоне: три строки одна под другой вместо одной тесной строки.
 * Заголовок получает свою строку, сумма — следующую, а расписание занимает всю
 * ширину карточки, так что ничего не приходится обрезать многоточием.
 */
function CompactPaymentCard({
  payment,
  next,
  monthly,
  onOpen,
  onTogglePause,
  onRequestDelete,
  onRequestDate,
}: CompactCardProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isPaused = !payment.isActive;
  const isIncome = payment.kind === 'income';
  const meta = scheduleMeta(payment, next);

  return (
    <View style={[styles.cardBase, styles.cardCompact]}>
      <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
      <View style={styles.compactMain}>
        <Pressable
          onPress={onOpen}
          onLongPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={paymentLabel(payment, next)}
          accessibilityHint="Открыть форму"
          style={({ pressed }) => [styles.compactBody, pressed && styles.pressed]}
        >
          <View style={styles.compactHead}>
            <Text
              style={[styles.compactTitle, isPaused ? styles.titlePaused : null]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {payment.title}
            </Text>
          </View>

          <View style={styles.compactAmountRow}>
            <Text
              style={[
                styles.compactAmount,
                isIncome ? styles.amountIncome : null,
                isPaused ? styles.amountPaused : null,
              ]}
            >
              {formatPaymentAmount(payment)}
            </Text>
            {isIncome ? (
              <AppBadge label="Поступление" tone="paid" variant="tag" />
            ) : null}
          </View>
        </Pressable>

        <View style={styles.compactMetaRow}>
          {isPaused ? (
            <AppBadge label="На паузе" tone="neutral" variant="tag" />
          ) : null}
          <Text style={styles.compactMeta} numberOfLines={2}>
            {meta.schedule}
            {meta.date !== null ? (
              <>
                <Text style={styles.metaMuted}> · </Text>
                {meta.date}
              </>
            ) : null}
            {meta.awaitingDate ? (
              <>
                <Text style={styles.metaMuted}> · </Text>
                <Text
                  onPress={onRequestDate}
                  accessibilityRole="button"
                  accessibilityLabel="Указать дату"
                  style={styles.inlineDateAction}
                >
                  {'Указать\u00A0дату\u00A0›'} ›
                </Text>
              </>
            ) : null}
            {monthly !== null && !isMonthlyRecord(payment) ? (
              <>
                <Text style={styles.metaMuted}> · </Text>
                {`≈ ${formatMoney(Math.round(monthly), payment.currency)}/мес`}
              </>
            ) : null}
          </Text>
        </View>
      </View>

      {/* Рядом с кликабельной плашкой, а не внутри неё: веб рендерит обе роли как
          настоящие <button>, а кнопка не может быть вложена в кнопку. */}
      <RowActionsMenu
        title={payment.title}
        isPaused={isPaused}
        onTogglePause={onTogglePause}
        onRequestDelete={onRequestDelete}
      />
    </View>
  );
}

export default function AllPaymentsScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const { payments, today, savePayment, deletePayment, restorePayment } =
    usePeriodPayments();
  const {
    categories,
    addCategory,
    renameCategory,
    removeCategory,
  } = useCategories();

  const { kind } = useLocalSearchParams<{ kind?: string }>();
  const urlKind: KindFilter = kind === 'income' || kind === 'expense' ? kind : 'all';
  /** Капсула переключается ещё в первом кадре; список фильтруется чуть позже. */
  const [selectedSegment, setSelectedSegment] = useState<KindFilter>(urlKind);
  const [filteredSegment, setFilteredSegment] = useState<KindFilter>(urlKind);
  /** Значение, которое сам экран записал в URL; обратно оно прилетать не должно. */
  const appliedUrlKind = useRef<KindFilter>(urlKind);

  // Диплинк (например, ярлык дохода) приходит сразу в оба места.
  useEffect(() => {
    if (urlKind === appliedUrlKind.current) {
      return;
    }
    appliedUrlKind.current = urlKind;
    setSelectedSegment(urlKind);
    setFilteredSegment(urlKind);
  }, [urlKind]);

  const [query, setQuery] = useState('');
  /** `null` оставляет все записи, независимо от валюты. */
  const [currencyFilter, setCurrencyFilter] = useState<Currency | null>(null);
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [deleted, setDeleted] = useState<PaymentDeletionSnapshot | null>(null);
  /** Иконка корзины ждёт здесь подтверждения (#57). */
  const [deleteTarget, setDeleteTarget] = useState<Payment | null>(null);
  /** Поступление с открытым окном даты ждёт компактного пикера. */
  const [dateTarget, setDateTarget] = useState<Payment | null>(null);

  /** Подсветка сразу, список — отложенно: тап никогда не ждёт карточки. */
  const selectSegment = useCallback((value: KindFilter) => {
    appliedUrlKind.current = value;
    setSelectedSegment(value);
    startTransition(() => setFilteredSegment(value));
    router.setParams({ kind: value });
  }, []);

  const entries = useMemo<DefinitionEntry[]>(
    () =>
      payments.map((payment) => ({
        payment,
        next: nextDueDate(payment, today),
        monthly: monthlyEquivalent(payment, today),
      })),
    [payments, today],
  );

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return entries
      .filter((entry) => filteredSegment === 'all' || entry.payment.kind === filteredSegment)
      .filter(
        (entry) =>
          currencyFilter === null ||
          normalizeCurrency(entry.payment.currency) === currencyFilter,
      )
      .filter((entry) => needle === '' || entry.payment.title.toLowerCase().includes(needle))
      .sort((left, right) =>
        (left.next ?? '9999-12-31').localeCompare(right.next ?? '9999-12-31'),
      );
  }, [entries, query, filteredSegment, currencyFilter]);

  /** Оба направления суммируются один раз, так что переключатель не запускает второй проход. */
  const totals = useMemo(() => {
    const blank = (): KindTotals => ({ monthly: {}, count: 0, paused: 0 });
    const byKind: Record<PaymentKind, KindTotals> = { expense: blank(), income: blank() };
    for (const entry of entries) {
      const bucket = byKind[entry.payment.kind];
      bucket.count += 1;
      if (!entry.payment.isActive) {
        bucket.paused += 1;
        continue;
      }
      if (entry.monthly === null) {
        continue;
      }
      const currency = normalizeCurrency(entry.payment.currency);
      bucket.monthly[currency] = roundMoney((bucket.monthly[currency] ?? 0) + entry.monthly);
    }
    return byKind;
  }, [entries]);

  /**
   * Карточка говорит за вкладку под собой: «Все» держит оба направления,
   * а одно направление показывает свой поток, чтобы цифры не спорили со списком.
   */
  const summary = useMemo(() => {
    const both = filteredSegment === 'all';
    const shown = filteredSegment === 'income' ? totals.income : totals.expense;
    return {
      monthly: shown.monthly,
      count: both ? totals.expense.count + totals.income.count : shown.count,
      paused: both ? totals.expense.paused + totals.income.paused : shown.paused,
      incomeMonthly: both ? totals.income.monthly : null,
    };
  }, [filteredSegment, totals]);

  const dismissUndo = useCallback(() => setDeleted(null), []);

  const togglePause = (payment: Payment) => {
    hapticSelection();
    savePayment(
      { ...toFormValues(payment), isActive: !payment.isActive },
      { id: payment.id },
    );
  };

  const handleDelete = (payment: Payment) => {
    const snapshot = deletePayment(payment.id);
    if (snapshot) {
      setDeleted(snapshot);
    }
  };

  /** Иконка корзины у строки: перед удалением обязательно подтверждение. */
  const requestDelete = (payment: Payment) => {
    hapticSelection();
    setDeleteTarget(payment);
  };

  /** «Указать дату ›» открывает компактный пикер, не полную форму поступления. */
  const requestDate = (payment: Payment) => {
    hapticSelection();
    setDateTarget(payment);
  };

  const confirmRowDate = (payment: Payment, iso: string) => {
    setDateTarget(null);
    savePayment(confirmedIncomeDateValues(payment, iso), { id: payment.id });
  };

  const confirmRowDelete = () => {
    const payment = deleteTarget;
    setDeleteTarget(null);
    if (!payment) {
      return;
    }
    hapticImpactLight();
    handleDelete(payment);
  };

  /** При редактировании сохраняется направление записи: поступление остаётся поступлением. */
  const openEditor = (payment: Payment) =>
    setEditor({
      payment,
      kind: payment.kind,
      repeat: payment.scheduleType === 'once' ? 'once' : 'recurring',
    });

  const startCreating = (choice: AddEntryChoice) => setEditor({ payment: null, ...choice });

  const submitEditor = (values: PaymentFormValues) => {
    const editingId = editor?.payment?.id;
    savePayment(values, editingId === undefined ? undefined : { id: editingId });
    setEditor(null);
  };

  const deleteFromEditor = () => {
    const payment = editor?.payment;
    if (!payment) {
      return;
    }
    handleDelete(payment);
    setEditor(null);
  };

  return (
    <View style={styles.root}>
      <AmbientBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScreenHeader title="Все записи" onBack={goBackOrHome} />

        <ScrollView
          contentContainerStyle={[
            styles.content,
            responsive.screen,
            /** На телефоне плашки получают 12 px воздуха вместо полного отступа. */
            { paddingHorizontal: responsive.isWide ? responsive.gutter : LIST_GUTTER },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        >
          <View style={styles.summary}>
            <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
            <View style={styles.summaryIcon}>
              <Wallet
                size={18}
                color={
                  theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.accent
                }
                strokeWidth={2.2}
              />
            </View>
            <View style={styles.summaryText}>
              {/* Одна строка на всех вкладках, поэтому карточка держит единую высоту. */}
              <Text
                style={styles.summaryValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                {formatCurrencyTotals(summary.monthly)} в месяц
              </Text>
              <Text style={styles.summaryHint}>
                {summary.count} {pluralRu(summary.count, COUNT_FORMS[filteredSegment])}
                {summary.paused > 0 ? ` · ${summary.paused} на паузе` : ''}
              </Text>
              {summary.incomeMonthly !== null && Object.keys(summary.incomeMonthly).length > 0 ? (
                <Text style={styles.summaryIncome}>
                  + {formatCurrencyTotals(summary.incomeMonthly)} в месяц поступлений
                </Text>
              ) : null}
            </View>
          </View>

          <View style={styles.filterRow}>
            <AppTextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Поиск"
              placeholderTextColor={theme.colors.textMuted}
              accessibilityLabel="Поиск по названию платежа"
              leftIcon={<Search size={16} color={theme.colors.textMuted} strokeWidth={2.2} />}
              surface="glass"
              variant="inline"
              containerStyle={styles.searchShell}
              style={styles.searchInput}
            />
            <CurrencyFilterButton
              value={currencyFilter}
              options={CURRENCY_OPTIONS}
              onChange={setCurrencyFilter}
            />
          </View>

          <SegmentedControl
            accessibilityLabel="Тип записей"
            options={[
              { value: 'all', label: 'Все' },
              { value: 'expense', label: 'Платежи' },
              { value: 'income', label: 'Доходы' },
            ]}
            value={selectedSegment}
            onChange={selectSegment}
          />

          {visible.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>
                {filteredSegment === 'income' && currencyFilter === null && query.trim() === ''
                  ? 'Пока нет поступлений'
                  : entries.length === 0 ? 'Пока нет записей' : 'Ничего не нашлось'}
              </Text>
              <Text style={styles.emptyText}>
                {entries.length === 0
                  ? 'Добавь платёж или поступление кнопкой «+» в правом нижнем углу.'
                  : 'Измени фильтр или название, либо добавь запись кнопкой «+».'}
              </Text>
            </View>
          ) : (
            <View style={styles.list}>
              {visible.map((entry) => {
                const { payment, next, monthly } = entry;
                // На телефоне запись раскладывается на три строки; на широком экране остаётся
                // одна строка, где бокового места хватает.
                if (!responsive.isWide) {
                  return (
                    <CompactPaymentCard
                      key={payment.id}
                      payment={payment}
                      next={next}
                      monthly={monthly}
                      onOpen={() => {
                        hapticSelection();
                        openEditor(payment);
                      }}
                      onTogglePause={() => togglePause(payment)}
                      onRequestDelete={() => requestDelete(payment)}
                      onRequestDate={() => requestDate(payment)}
                    />
                  );
                }
                const isPaused = !payment.isActive;
                const isIncome = payment.kind === 'income';
                const meta = scheduleMeta(payment, next);
                const openEditorFromRow = () => {
                  hapticSelection();
                  openEditor(payment);
                };
                const rowTitle = (
                  <Text
                    style={[styles.title, isPaused ? styles.titlePaused : null]}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {payment.title}
                  </Text>
                );
                const rowBadges = (
                  <>
                    {isIncome ? (
                      <AppBadge label="Поступление" tone="paid" variant="tag" />
                    ) : null}
                    {isPaused ? (
                      <AppBadge label="На паузе" tone="neutral" variant="tag" />
                    ) : null}
                  </>
                );
                const rowSchedule = (
                  <Text style={styles.meta}>
                    {meta.schedule}
                    {meta.date !== null ? (
                      <>
                        <Text style={styles.metaMuted}> · </Text>
                        {meta.date}
                      </>
                    ) : null}
                    {meta.awaitingDate ? (
                      <>
                        <Text style={styles.metaMuted}> · </Text>
                        <Text
                          onPress={() => requestDate(payment)}
                          accessibilityRole="button"
                          accessibilityLabel="Указать дату"
                          style={styles.inlineDateAction}
                        >
                          {'Указать\u00A0дату\u00A0›'} ›
                        </Text>
                      </>
                    ) : null}
                  </Text>
                );
                const rowAmount = (
                  <Pressable
                    onPress={openEditorFromRow}
                    onLongPress={() => openEditor(payment)}
                    accessible={false}
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    style={({ pressed }) => [styles.amountColumn, pressed && styles.pressed]}
                  >
                    <Text
                      style={[
                        styles.amount,
                        isIncome ? styles.amountIncome : null,
                        isPaused ? styles.amountPaused : null,
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {formatPaymentAmount(payment)}
                    </Text>
                    {monthly !== null && !isMonthlyRecord(payment) ? (
                      <Text style={styles.monthly}>
                        ≈ {formatMoney(Math.round(monthly), payment.currency)}/мес
                      </Text>
                    ) : null}
                  </Pressable>
                );
                return (
                  <View key={payment.id} style={[styles.cardBase, styles.cardWide]}>
                    <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
                    <View style={styles.wideMain}>
                      <View style={styles.rowText}>
                        {meta.awaitingDate ? (
                          <>
                            {/* Окно даты: мета-строка с действием вынесена из
                                кликабельной шапки, чтобы «Указать дату ›» не стала
                                кнопкой внутри кнопки. */}
                            <Pressable
                              onPress={openEditorFromRow}
                              accessibilityRole="button"
                              accessibilityLabel={paymentLabel(payment, next)}
                              onLongPress={() => openEditor(payment)}
                              accessibilityHint="Открыть форму"
                              style={({ pressed }) => [styles.cardBody, pressed && styles.pressed]}
                            >
                              {rowTitle}
                            </Pressable>
                            <View style={[styles.metaRow, styles.metaRowInline]}>
                              {rowBadges}
                              {rowSchedule}
                            </View>
                          </>
                        ) : (
                          <Pressable
                            onPress={openEditorFromRow}
                            accessibilityRole="button"
                            accessibilityLabel={paymentLabel(payment, next)}
                            onLongPress={() => openEditor(payment)}
                            accessibilityHint="Открыть форму"
                            style={({ pressed }) => [styles.cardBody, pressed && styles.pressed]}
                          >
                            {/* Заголовок занимает всю первую строку: бейджи живут ниже. */}
                            {rowTitle}
                            <View style={styles.metaRow}>
                              {rowBadges}
                              {rowSchedule}
                            </View>
                          </Pressable>
                        )}
                      </View>
                      {rowAmount}
                    </View>

                    <View style={styles.actions}>
                      <AppIconButton
                        onPress={() => togglePause(payment)}
                        hitSlop={6}
                        accessibilityLabel={
                          isPaused
                            ? `Возобновить ${payment.title}`
                            : `Приостановить ${payment.title}`
                        }
                        size={34}
                        shape="circle"
                        icon={
                          isPaused ? (
                            <Play
                              size={16}
                              color={
                                theme.id === 'light-minimal'
                                  ? theme.colors.textPrimary
                                  : theme.colors.paid
                              }
                              strokeWidth={2.2}
                            />
                          ) : (
                            <Pause size={16} color={theme.colors.textSecondary} strokeWidth={2.2} />
                          )
                        }
                      />

                      <AppIconButton
                        onPress={() => requestDelete(payment)}
                        hitSlop={6}
                        accessibilityLabel={`Удалить ${payment.title}`}
                        variant="destructive"
                        size={34}
                        shape="circle"
                        icon={<Trash2 size={16} color={theme.colors.danger} strokeWidth={2.2} />}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>

      <AddEntryFab onSelect={startCreating} />

      {editor?.kind === 'income' ? (
        <IncomeFormSheet
          initialIncome={editor.payment}
          initialRepeat={editor.repeat}
          defaultDate={today}
          onClose={() => setEditor(null)}
          onSubmit={submitEditor}
          onDelete={editor.payment ? deleteFromEditor : null}
        />
      ) : null}

      {editor?.kind === 'expense' ? (
        <PaymentFormSheet
          initialPayment={editor.payment}
          initialRepeat={editor.repeat}
          categories={categories}
          onAddCategory={addCategory}
          onRenameCategory={renameCategory}
          onRemoveCategory={removeCategory}
          defaultDate={today}
          onClose={() => setEditor(null)}
          onSubmit={submitEditor}
          onDelete={editor.payment ? deleteFromEditor : null}
        />
      ) : null}

      {dateTarget ? (
        <IncomeDatePickerSheet
          visible
          payment={dateTarget}
          onClose={() => setDateTarget(null)}
          onConfirm={(iso) => {
            const payment = dateTarget;
            if (payment) {
              confirmRowDate(payment, iso);
            }
          }}
        />
      ) : null}

      {deleteTarget ? (
        <ConfirmDialog
          visible
          title={`Удалить ${deleteTarget.kind === 'income' ? 'поступление' : 'платёж'}?`}
          message={`«${deleteTarget.title}» исчезнет из «Всех записей». Запись можно вернуть сразу после удаления.`}
          cancelLabel="Оставить"
          confirmLabel="Удалить"
          onCancel={() => setDeleteTarget(null)}
          onConfirm={confirmRowDelete}
        />
      ) : null}

      {deleted ? (
        <UndoSnackbar
          message={deleted.payment.kind === 'income' ? 'Поступление удалено' : 'Платёж удалён'}
          actionLabel="Отменить"
          onAction={() => restorePayment(deleted)}
          onDismiss={dismissUndo}
        />
      ) : null}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    safeArea: {
      flex: 1,
    },
    /** «⋮» для телефона намеренно компактная, `hitSlop` добивает цель до 44. */
    compactAction: {
      width: 32,
      height: 32,
      flexShrink: 0,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    /** Затемнение как у фильтра: лента не должна проглядывать сквозь меню. */
    scrim: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: theme.colors.overlay,
    },
    menuRoot: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    /** Карточка под большим пальцем, с запасом от индикатора «домой». */
    menuDock: {
      alignItems: 'center',
      paddingHorizontal: spacing.md,
    },
    menu: {
      padding: spacing.xxs,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorder,
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoSheet : theme.colors.sheetSurface,
      ...theme.shadows.card,
    },
    /** Называет запись, с которой работает меню, чтобы две строки не перепутались. */
    menuTitle: {
      paddingHorizontal: spacing.xs + 2,
      paddingTop: spacing.xxs,
      paddingBottom: spacing.xxs,
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textMuted,
    },
    menuItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.xs + 2,
      borderRadius: theme.controlRadius - 4,
    },
    menuItemPressed: {
      backgroundColor: theme.colors.surfaceAlt,
    },
    menuItemLabel: {
      flex: 1,
      fontSize: 13.5,
      fontWeight: '500',
      color: theme.colors.textPrimary,
    },
    menuItemDanger: {
      color: theme.colors.danger,
    },
    content: {
      gap: spacing.sm,
      paddingBottom: spacing.xxxl + spacing.xxl,
    },
    /**
     * Одна фиксированная высота на все три вкладки: на вкладке поступлений две
     * строки, на «Все» — три, но строка поиска, переключатель и список ниже не
     * должны сдвинуться ни на пиксель при смене вкладки.
     */
    summary: {
      height: 96,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      ...cardSurface(theme),
    },
    summaryIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.accentSoft,
    },
    summaryText: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    summaryValue: {
      ...typography.headline,
      fontSize: 17,
      color: theme.colors.textPrimary,
    },
    summaryHint: {
      ...typography.caption,
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    summaryIncome: {
      ...typography.caption,
      fontSize: 12,
      fontWeight: '700',
      color: theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.paid,
    },
    /** Поиск и фильтр валют делят одну строку; ниже ничего нет. */
    filterRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    searchShell: {
      flex: 1,
      minWidth: 0,
    },
    searchInput: {
      flex: 1,
      minWidth: 0,
      fontWeight: '400',
    },
    /** Каждая запись — своя плашка: дышит отступом 8 px вместо разделителей. */
    list: {
      gap: spacing.xs,
    },
    /** Общая плашка обоих вариантов: поверхность, тонкая обводка, скругление и отступы. */
    cardBase: {
      ...cardSurface(theme),
      paddingHorizontal: 14,
      paddingVertical: spacing.sm,
    },
    /** На широких экранах остаётся одна строка: текст, сумма и два круга. */
    cardWide: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    /** Широкий текст и сумма центрируются по общей высоте блока рядом с кругами. */
    wideMain: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    /** Телефон: текстовая колонка и «⋮» — соседи, а не вложены друг в друга. */
    cardCompact: {
      flexDirection: 'row',
      alignItems: 'flex-start',
    },
    /** Текст и действие даты делят колонку; правый отступ не даёт наехать на «⋮». */
    compactMain: {
      flex: 1,
      minWidth: 0,
      paddingRight: spacing.xs,
    },
    /**
     * На телефоне запись раскладывается на три строки, поэтому заголовок, сумма и
     * расписание получают всю ширину карточки и ничего не нужно обрезать
     * многоточием.
     */
    compactBody: {
      minWidth: 0,
    },
    /** Первая строка держит высоту «⋮», чтобы заголовок оставался по центру рядом с ней. */
    compactHead: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 32,
    },
    compactTitle: {
      flex: 1,
      minWidth: 0,
      fontSize: 16,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    /** Вторая строка: вся сумма, а сразу за ней бейдж поступления. */
    compactAmountRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      marginTop: spacing.xxs,
    },
    compactAmount: {
      flexShrink: 1,
      fontSize: 17,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    /** Третья строка: расписание на всю ширину, максимум две строки. */
    compactMetaRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      flexWrap: 'wrap',
      gap: spacing.xxs,
      marginTop: 6,
    },
    compactMeta: {
      flexShrink: 1,
      minWidth: 0,
      fontSize: 13,
      lineHeight: 16,
      includeFontPadding: false,
      color: theme.colors.textSecondary,
    },
    /** Кликабельный текстовый блок широкой строки: заголовок и мета. */
    cardBody: {
      minWidth: 0,
      gap: 3,
    },
    /** Два круга по 34 px рядом на широких экранах. */
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      flexShrink: 0,
    },
    rowText: {
      flex: 1,
      minWidth: 0,
      gap: 3,
    },
    title: {
      ...typography.headline,
      flexShrink: 1,
      fontSize: 15,
      color: theme.colors.textPrimary,
    },
    /** У приостановленной записи детали остаются, а чернила уходят во вторичный тон. */
    titlePaused: {
      color: theme.colors.textMuted,
    },
    /** Бейджи делят вторую строку с расписанием, но не строку заголовка. */
    metaRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: spacing.xxs,
    },
    /** Открытое окно даты: мета-строка с действием переносится только на узком экране. */
    metaRowInline: {
      flexWrap: 'wrap',
    },
    /** Расписание занимает всё место, что бейджи оставили на второй строке. */
    meta: {
      ...typography.caption,
      flexShrink: 1,
      minWidth: 0,
      fontSize: 12,
      includeFontPadding: false,
      color: theme.colors.textSecondary,
    },
    /** Инлайн-ссылка в мета-строке наследует метрики родителя и сидит на его базовой линии. */
    inlineDateAction: {
      fontWeight: '700',
      color:
        theme.variant === 'mono'
          ? theme.colors.monoRingArc
          : theme.id === 'light-minimal'
            ? theme.colors.textPrimary
            : theme.colors.accent,
    },
    metaMuted: {
      color: theme.colors.textMuted,
    },
    /**
     * Сумма держит всю ширину: обрезанный хвост «± …» хуже более короткого
     * заголовка, поэтому первым сдаёт заголовок, а сумма не сжимается.
     */
    amountColumn: {
      alignItems: 'flex-end',
      gap: 2,
      flexShrink: 0,
    },
    amount: {
      fontSize: 13.5,
      fontWeight: '700',
      color: theme.colors.textPrimary,
      textAlign: 'right',
    },
    amountIncome: {
      color: theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.paid,
    },
    /** Суммы на паузе отходят назад вместе с заголовком и не кричат о себе. */
    amountPaused: {
      color: theme.colors.textMuted,
    },
    monthly: {
      fontSize: 10.5,
      color: theme.colors.textMuted,
      textAlign: 'right',
    },
    empty: {
      alignItems: 'center',
      gap: spacing.xxs,
      paddingVertical: spacing.xxl,
    },
    emptyTitle: {
      ...typography.headline,
      fontSize: 15,
      color: theme.colors.textSecondary,
    },
    emptyText: {
      ...typography.caption,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
    pressed: {
      opacity: 0.7,
    },
  });
