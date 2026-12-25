import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  type ViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AddEntryFab, type AddEntryChoice } from '@/components/AddEntryFab';
import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { AppHeader } from '@/components/AppHeader';
import { CalculatorSheet } from '@/components/CalculatorSheet';
import { CalendarSheet } from '@/components/CalendarSheet';
import { CategoryTabs, type FeedTab } from '@/components/CategoryTabs';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { IncomeFormSheet } from '@/components/IncomeFormSheet';
import { NewPeriodBanner } from '@/components/NewPeriodBanner';
import { OccurrenceAmountModal } from '@/components/OccurrenceAmountModal';
import {
  HintOverlay,
  OnboardingWelcome,
  type HintTargets,
} from '@/components/OnboardingTour';
import { PaymentFormSheet } from '@/components/PaymentFormSheet';
import { PaymentsPanel } from '@/components/PaymentsPanel';
import { PeriodSheet } from '@/components/PeriodSheet';
import { PeriodStatsCard } from '@/components/PeriodStatsCard';
import { UndoSnackbar } from '@/components/UndoSnackbar';
import { UnpricedSheet } from '@/components/UnpricedSheet';
import { buildHintDemo } from '@/data/hintDemo';
import { quoteForDate } from '@/data/quotes';
import { useAuth } from '@/hooks/useAuth';
import { useCategories } from '@/hooks/useCategories';
import { useOnboarding } from '@/hooks/useOnboarding';
import {
  usePeriodPayments,
  type PaymentDeletionSnapshot,
} from '@/hooks/usePeriodPayments';
import { useSettings } from '@/hooks/useSettings';
import { useSwipeRowOutsideClose } from '@/hooks/useSwipeRowOutsideClose';
import { closeOpenSwipeRow } from '@/lib/swipeRows';
import type { PaidOverride } from '@/storage/localStore';
import type { Theme } from '@/theme';
import { radius, spacing, useResponsive } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';
import type {
  Payment,
  PaymentFormValues,
  PaymentKind,
  PaymentOccurrence,
  RepeatMode,
} from '@/types';
import {
  ALL_CATEGORY_TAB,
  collectCategories,
  paymentCategory,
} from '@/utils/categories';
import { hapticSelection, hapticSuccess } from '@/utils/haptics';
import { summarizeOccurrences } from '@/utils/dateEngine';
import { confirmedIncomeDateValues, toFormValues } from '@/utils/paymentValues';
import { resolveNewPeriodPlan, type NewPeriodPlan } from '@/utils/periodTransition';

/** Запас снизу под лентой, чтобы помещалась плавающая кнопка добавления. */
const FEED_BOTTOM_PAD = 96;

/**
 * Один такт после первого кадра свежей установки, чтобы лента уже встала
 * на место за приглашением режима подсказок.
 */
const WELCOME_DELAY = 450;

interface EditorTarget {
  /** `null`, когда создаём новую запись. */
  payment: Payment | null;
  /** Направление денег; его выбирает меню добавления, а при редактировании оно берётся из записи. */
  kind: PaymentKind;
  /** Расписание, с которого стартует форма создания; его выбирает меню добавления. */
  repeat: RepeatMode;
  /** День, на котором открывается форма создания; `undefined` оставляет фильтр ленты или сегодня. */
  date?: string;
  /** Категория, переданная из пустого состояния суженной ленты. */
  category?: string;
}

interface AmountTarget {
  payment: Payment;
  occurrence: PaymentOccurrence;
}

type UndoEntry =
  | {
      kind: 'paid';
      occurrenceId: string;
      paymentKind: PaymentKind;
      previous: PaidOverride | null;
      wasPaid: boolean;
    }
  | { kind: 'deleted'; snapshot: PaymentDeletionSnapshot };

export default function HomeScreen() {
  const {
    today,
    range,
    selectedDate,
    summary,
    overdueSummary,
    payments,
    rows,
    withOverrides,
    visibleRows,
    nextIncome,
    lastIncome,
    upcomingIncomes,
    periodIncome,
    isHydrated,
    isDemoData,
    hints,
    remainingDays,
    selectDate,
    clearSelectedDate,
    setPeriod,
    togglePaid,
    setPaidOverride,
    setOccurrenceAmount,
    savePayment,
    deletePayment,
    restorePayment,
    clearDemo,
    markHintShown,
    sync,
  } = usePeriodPayments();
  const { user } = useAuth();
  const {
    categories,
    addCategory,
    renameCategory,
    removeCategory,
  } = useCategories();
  const { settings } = useSettings();
  const {
    isReady: areHintsReady,
    hasSeenTour,
    phase: hintPhase,
    requestWelcome,
    startHints,
    dismissWelcome,
  } = useOnboarding();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();

  /** Сама лента: бейджи следуют за ней при прокрутке списка. */
  const feedScrollRef = useRef<ScrollViewInstance>(null);
  /** Живое смещение этой ленты — нужно для расчёта положения бейджей. */
  const feedOffsetRef = useRef(0);
  /** Места подсказок: каждая плашка, на которую садится бейдж «?». */
  const periodTargetRef = useRef<ViewInstance>(null);
  const summaryTargetRef = useRef<ViewInstance>(null);
  const statsTargetRef = useRef<ViewInstance>(null);
  const calculatorTargetRef = useRef<ViewInstance>(null);
  const calendarTargetRef = useRef<ViewInstance>(null);
  const categoriesTargetRef = useRef<ViewInstance>(null);
  const allPaymentsTargetRef = useRef<ViewInstance>(null);
  const rowTargetRef = useRef<ViewInstance>(null);
  const addTargetRef = useRef<ViewInstance>(null);
  const accountTargetRef = useRef<ViewInstance>(null);
  const settingsTargetRef = useRef<ViewInstance>(null);
  const hintTargets = useMemo<HintTargets>(
    () => ({
      period: periodTargetRef,
      summary: summaryTargetRef,
      stats: statsTargetRef,
      calculator: calculatorTargetRef,
      calendar: calendarTargetRef,
      categories: categoriesTargetRef,
      allPayments: allPaymentsTargetRef,
      row: rowTargetRef,
      add: addTargetRef,
      account: accountTargetRef,
      settings: settingsTargetRef,
    }),
    [],
  );

  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [isCalendarOpen, setCalendarOpen] = useState(false);
  const [amountTarget, setAmountTarget] = useState<AmountTarget | null>(null);
  const [isPeriodOpen, setPeriodOpen] = useState(false);
  const [isCalculatorOpen, setCalculatorOpen] = useState(false);
  /** Триггер «Ещё N» в карточке статистики разворачивает список платежей без суммы по датам (#52). */
  const [isUnpricedOpen, setUnpricedOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<string>(ALL_CATEGORY_TAB);
  /**
   * Вкладка, по которой лента реально отфильтрована. Она отстаёт от `activeTab`
   * на один переход: пилюля и точка реагируют на тап сразу, а тяжёлый
   * ререндер списка не стопорит палец на телефоне.
   */
  const [filteredCategory, setFilteredCategory] = useState<string>(ALL_CATEGORY_TAB);
  const [undo, setUndo] = useState<UndoEntry | null>(null);
  /** Свайп строки влево: запись ждёт здесь подтверждения (#31). */
  const [deleteTarget, setDeleteTarget] = useState<Payment | null>(null);

  const quote = settings.quotesEnabled ? quoteForDate(today) : null;

  /** Даты поступлений для пресетов шторки и для плашки под статистикой. */
  const upcomingIncomeDates = useMemo(
    () => upcomingIncomes.map((income) => income.dueDate),
    [upcomingIncomes],
  );

  /** Только траты окна: у перенесённого хвоста своя статистика по всей карточке. */
  const periodExpenseRows = useMemo(
    () => rows.filter(
      (row) => row.payment.kind !== 'income' && row.occurrence.dueDate >= range.start,
    ),
    [range.start, rows],
  );

  /** Все строки трат в ленте: план решает, какие из них попадают в окно. */
  const charges = useMemo(
    () =>
      rows.map((row) => ({
        dueDate: row.occurrence.dueDate,
        isPaid: row.occurrence.isPaid,
      })),
    [rows],
  );

  /** Ближайшее поступление после текущего: одним тапом может закрыть следующее окно. */
  const followingIncomeDate = useMemo(() => {
    const anchor = nextIncome?.dueDate ?? null;
    if (anchor === null) {
      return null;
    }
    return upcomingIncomes.find((income) => income.dueDate > anchor)?.dueDate ?? null;
  }, [nextIncome, upcomingIncomes]);

  /**
   * Плашка под блоком статистики: окно уже отработало своё.
   * Пришло поступление — открыть окно от него или продлить до следующего;
   * все траты окна оплачены или само окно закончилось — начать заново с сегодня.
   * Просроченные долги её никогда не задерживают.
   */
  const newPeriod = useMemo<NewPeriodPlan | null>(
    () =>
      resolveNewPeriodPlan({
        today,
        range,
        nextIncomeDate: nextIncome?.dueDate ?? null,
        followingIncomeDate,
        charges,
      }),
    [charges, followingIncomeDate, nextIncome, range, today],
  );

  /** Любое нажатие вне открытой панели свайпа возвращает строку на место (#31). */
  const onRootTouchStart = useSwipeRowOutsideClose();

  /**
   * Режим бейджей на пустом аккаунте: подсказкам нужно за что-то зацепиться,
   * поэтому пока режим включён, экран одет в демо-период только для чтения.
   * Ни одна его запись не попадает в хранилище пользователя — по последнему тапу
   * «Готово» лента возвращается к реальному (пустому) состоянию.
   */
  const hintDemo = useMemo(
    () =>
      hintPhase !== 'hints' || (payments.length > 0 && rows.length > 0)
        ? null
        : buildHintDemo(range, today),
    [hintPhase, payments.length, range, rows.length, today],
  );

  /** Что рисует экран: демо-период режима или настоящие записи. */
  const displayRows = hintDemo === null ? rows : hintDemo.rows;
  const displayVisibleRows = hintDemo === null ? visibleRows : hintDemo.rows;
  const displaySummary = hintDemo === null ? summary : hintDemo.summary;
  /** `true`, пока режим включён поверх пустого аккаунта: строки здесь — образец. */
  const isSample = hintDemo !== null;

  /** Платежи окна и просроченный хвост без суммы, от старых к новым. */
  const displayUnpricedItems = useMemo(() => {
    if (hintDemo !== null) {
      return hintDemo.summary.unpriced;
    }
    return [...summary.unpriced, ...overdueSummary.unpriced].sort(
      (a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title),
    );
  }, [hintDemo, overdueSummary.unpriced, summary.unpriced]);

  /** Только категории, в которых за активный период есть хотя бы одна трата (#47). */
  const periodCategories = useMemo(
    () => collectCategories(displayRows.map((row) => row.payment)),
    [displayRows],
  );

  const tabs = useMemo<FeedTab[]>(
    () => [
      { key: ALL_CATEGORY_TAB, label: 'Все' },
      ...periodCategories.map((category) => ({
        key: category,
        label: category,
      })),
    ],
    [periodCategories],
  );

  // Вкладка, чей последний платёж ушёл из периода, читается как «Все» (#47). Сам
  // ключ сохраняем, чтобы при возврате в период, где категория ещё есть,
  // вернулась привычная вкладка, а не сброшенный фильтр.
  const currentTab = tabs.some((tab) => tab.key === activeTab) ? activeTab : ALL_CATEGORY_TAB;
  /** Та же защита для отложенного ключа ленты: пропавшая категория тоже откатывается. */
  const filteredTab = tabs.some((tab) => tab.key === filteredCategory)
    ? filteredCategory
    : ALL_CATEGORY_TAB;

  /** Подсвечиваем вкладку сразу, а перефильтровываем ленту на один переход позже. */
  const selectTab = useCallback((key: string) => {
    setActiveTab(key);
    startTransition(() => setFilteredCategory(key));
  }, []);

  const feedRows = useMemo(() => {
    if (filteredTab === ALL_CATEGORY_TAB) {
      return displayVisibleRows;
    }
    return displayVisibleRows.filter((row) => paymentCategory(row.payment) === filteredTab);
  }, [filteredTab, displayVisibleRows]);

  /** Локальные итоги выбранной вкладки, чтобы панель отвечала «что здесь осталось». */
  const categorySummary = useMemo(() => {
    if (filteredTab === ALL_CATEGORY_TAB) {
      return null;
    }
    const categoryRows = displayRows.filter(
      (row) => row.payment.kind !== 'income' && paymentCategory(row.payment) === filteredTab,
    );
    return {
      category: filteredTab,
      summary: summarizeOccurrences(categoryRows, today, { includeInactive: true }),
    };
  }, [filteredTab, displayRows, today]);

  const dismissUndo = useCallback(() => setUndo(null), []);

  /** Свой обработчик прокрутки ленты: бейджи подсказок читают из него живое смещение. */
  const handleFeedScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    feedOffsetRef.current = event.nativeEvent.contentOffset.y;
    closeOpenSwipeRow();
  }, []);

  // Приглашение после свежей установки показывается один раз. Сам режим подсказок
  // одевает пустую ленту в примерные строки, поэтому экран выбора перед ним не нужен.
  useEffect(() => {
    if (!areHintsReady || hasSeenTour || hintPhase !== 'idle') {
      return;
    }
    const timer = setTimeout(requestWelcome, WELCOME_DELAY);
    return () => clearTimeout(timer);
  }, [areHintsReady, hasSeenTour, hintPhase, requestWelcome]);

  // Тап по напоминанию открывает приложение на дне этой траты (#15).
  useEffect(() => {
    if (Platform.OS === 'web') {
      return;
    }
    const openDueDate = (response: Notifications.NotificationResponse | null) => {
      const dueDate = response?.notification.request.content.data?.dueDate;
      if (typeof dueDate === 'string') {
        selectDate(dueDate);
      }
    };
    void Notifications.getLastNotificationResponseAsync().then(openDueDate);
    const subscription = Notifications.addNotificationResponseReceivedListener(openDueDate);
    return () => subscription.remove();
  }, [selectDate]);

  const handleToggle = useCallback(
    (occurrenceId: string) => {
      const row = rows.find((item) => item.occurrence.id === occurrenceId);
      const wasPaid = row?.occurrence.isPaid ?? false;
      togglePaid(occurrenceId);
      setUndo({
        kind: 'paid',
        occurrenceId,
        paymentKind: row?.payment.kind ?? 'expense',
        previous: wasPaid
          ? { isPaid: true, paidAt: row?.occurrence.paidAt ?? null }
          : null,
        wasPaid,
      });
      if (wasPaid) {
        hapticSelection();
      } else {
        hapticSuccess();
      }
    },
    [rows, togglePaid],
  );

  const handleUndo = useCallback(() => {
    if (undo === null) {
      return;
    }
    if (undo.kind === 'paid') {
      setPaidOverride(undo.occurrenceId, undo.previous);
      return;
    }
    restorePayment(undo.snapshot);
  }, [undo, restorePayment, setPaidOverride]);

  const submitEditor = (values: PaymentFormValues) => {
    const editing = editor?.payment;
    savePayment(values, editing ? { id: editing.id } : undefined);
    setEditor(null);
    // Если перенести последнюю трату открытой вкладки в другое место, она опустеет (#47).
    if (
      editing &&
      filteredTab !== ALL_CATEGORY_TAB &&
      paymentCategory(editing) === filteredTab &&
      (values.category ?? null) !== filteredTab &&
      rows.filter(
        (row) =>
          row.payment.id !== editing.id && paymentCategory(row.payment) === filteredTab,
      ).length === 0
    ) {
      selectTab(ALL_CATEGORY_TAB);
    }
    // Сохранение молчит (#30): лента и карточка статистики уже показывают
    // результат.
    hapticSuccess();
  };

  const handleDeleteEditor = () => {
    const payment = editor?.payment;
    if (!payment) {
      return;
    }
    const snapshot = deletePayment(payment.id);
    setEditor(null);
    if (
      filteredTab !== ALL_CATEGORY_TAB &&
      paymentCategory(payment) === filteredTab &&
      rows.filter(
        (row) =>
          row.payment.id !== payment.id && paymentCategory(row.payment) === filteredTab,
      ).length === 0
    ) {
      selectTab(ALL_CATEGORY_TAB);
    }
    if (snapshot) {
      setUndo({ kind: 'deleted', snapshot });
    }
  };

  /** Свайп строки влево «Пауза» / «Возобновить» (#31): лента перерисовывается сразу. */
  const handleTogglePause = useCallback(
    (payment: Payment) => {
      savePayment({ ...toFormValues(payment), isActive: !payment.isActive }, { id: payment.id });
    },
    [savePayment],
  );

  /** Точная дата из компактного пикера окна на плашке поступлений. */
  const confirmIncomeDate = useCallback(
    (payment: Payment, iso: string) => {
      savePayment(confirmedIncomeDateValues(payment, iso), { id: payment.id });
    },
    [savePayment],
  );

  /** Свайп строки влево «Удалить» (#31): запись ждёт подтверждения. */
  const requestDelete = useCallback((payment: Payment) => setDeleteTarget(payment), []);

  const confirmRowDelete = useCallback(() => {
    const payment = deleteTarget;
    setDeleteTarget(null);
    if (!payment) {
      return;
    }
    const snapshot = deletePayment(payment.id);
    // Если удалить последнюю запись открытой вкладки, она откатывается на «Все» (#47).
    if (
      filteredTab !== ALL_CATEGORY_TAB &&
      paymentCategory(payment) === filteredTab &&
      rows.filter(
        (row) => row.payment.id !== payment.id && paymentCategory(row.payment) === filteredTab,
      ).length === 0
    ) {
      selectTab(ALL_CATEGORY_TAB);
    }
    if (snapshot) {
      setUndo({ kind: 'deleted', snapshot });
    }
  }, [filteredTab, selectTab, deletePayment, deleteTarget, rows]);

  /** Заглядывание выполняется один раз на хранилище, а не на каждый монтаж ленты (#31). */
  const markRowEditHintShown = useCallback(
    () => markHintShown('rowEditHintShown'),
    [markHintShown],
  );

  /** При редактировании сохраняется направление записи: поступление остаётся поступлением. */
  const openEditor = (payment: Payment) =>
    setEditor({
      payment,
      kind: payment.kind,
      repeat: payment.scheduleType === 'once' ? 'once' : 'recurring',
    });

  const startCreating = (choice: AddEntryChoice, category?: string) =>
    setEditor({ payment: null, ...choice, category });

  /** Тап по строке календаря: шторка сворачивается, запись открывается на редактирование. */
  const editFromCalendar = (payment: Payment) => {
    setCalendarOpen(false);
    openEditor(payment);
  };

  /** Пустой день календаря: новая трата на эту дату. */
  const createOnDay = (iso: string) => {
    setCalendarOpen(false);
    setEditor({ payment: null, kind: 'expense', repeat: 'once', date: iso });
  };

  /**
   * «Показать в списке»: лента сужается до дня, шторка сворачивается. День
   * вне сохранённого периода расширяет видимое окно через `selectedDate`.
   */
  const filterByDay = (iso: string) => {
    if (selectedDate !== iso) {
      selectDate(iso);
    }
    setCalendarOpen(false);
  };

  /** Пустая строка поступления в карточке статистики открывает новое поступление. */
  const startCreatingIncome = () =>
    setEditor({ payment: null, kind: 'income', repeat: 'once' });

  /**
   * Плашка запускает следующее окно: план уже знает обе границы и знает,
   * неизвестен ли ещё день закрытия и нужна ли шторка.
   */
  const startNewPeriod = () => {
    hapticSelection();
    if (newPeriod === null) {
      return;
    }
    setPeriod(newPeriod.targetStart, newPeriod.targetEnd);
    if (newPeriod.opensSheet) {
      setPeriodOpen(true);
    }
  };

  const undoMessage =
    undo === null
      ? ''
      : undo.kind === 'paid'
        ? undo.paymentKind === 'income'
          ? undo.wasPaid
            ? 'Отметка о получении снята'
            : 'Отмечено как полученное'
          : undo.wasPaid
            ? 'Отметка об оплате снята'
            : 'Отмечено как оплаченное'
        : undo.snapshot.payment.kind === 'income'
          ? 'Поступление удалено'
          : 'Платёж удалён';

  /** Фраза дня закрывает ленту: одна тихая строка под последней тратой. */
  const quoteBlock = quote ? (
    <Text style={styles.quote} numberOfLines={2}>
      «{quote.text}»{quote.author ? ` — ${quote.author}` : ''}
    </Text>
  ) : null;

  /** Тело ленты: список, где цитата — завершающая строка. */
  const feedBody = (
    <PaymentsPanel
      rows={feedRows}
      periodStart={range.start}
      today={today}
      /* Примерка режима подсказок — это целый период, никогда не отфильтрованный день. */
      selectedDate={isSample ? null : selectedDate}
      categorySummary={categorySummary}
      isDemoData={isDemoData}
      onToggle={handleToggle}
      onEdit={(payment) => openEditor(payment)}
      onEditAmount={(payment, occurrence) => setAmountTarget({ payment, occurrence })}
      onTogglePause={handleTogglePause}
      onDelete={requestDelete}
      peekEditHint={!hints.rowEditHintShown}
      onPeekEditHintShown={markRowEditHintShown}
      onClearSelection={clearSelectedDate}
      onOpenAllPayments={() => router.push('/payments')}
      onAddPayment={(category) =>
        startCreating({ kind: 'expense', repeat: 'once' }, category)
      }
      onAddIncome={startCreatingIncome}
      onClearDemo={clearDemo}
      footer={quoteBlock}
      firstRowRef={rowTargetRef}
      allPaymentsRef={allPaymentsTargetRef}
    />
  );

  /**
   * Цитата принадлежит ленте, поэтому она лишь оборачивает список своей
   * завершающей строкой.
   */
  const feedContent = feedBody;

  if (!isHydrated) {
    return (
      <View style={styles.root}>
        <AmbientBackdrop />
        <SafeAreaView style={styles.safeArea} edges={['top']} accessibilityLabel="Загрузка">
          <View
            style={[
              styles.skeletonContent,
              responsive.screen,
              { paddingHorizontal: responsive.gutter },
            ]}
          >
            <View style={[styles.skeleton, styles.skeletonHeader]} />
            <View style={[styles.skeleton, styles.skeletonTabs]} />
            <View style={[styles.skeleton, styles.skeletonWidget]} />
            <View style={[styles.skeleton, styles.skeletonRow]} />
            <View style={[styles.skeleton, styles.skeletonRow]} />
            <View style={[styles.skeleton, styles.skeletonRow]} />
          </View>
        </SafeAreaView>
      </View>
    );
  }

  return (
    <View style={styles.root} onTouchStart={onRootTouchStart}>
      <AmbientBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView
          ref={feedScrollRef}
          contentContainerStyle={[
            styles.content,
            responsive.screen,
            { paddingHorizontal: responsive.gutter },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          /* При прокрутке ленты открытая панель свайпа сворачивается (#31). */
          onScrollBeginDrag={closeOpenSwipeRow}
          onScroll={handleFeedScroll}
        >
          <AppHeader
            isSignedIn={user !== null}
            syncStatus={sync.status}
            onOpenAccount={() => router.push('/account')}
            onOpenSettings={() => router.push('/settings')}
            accountRef={accountTargetRef}
            settingsRef={settingsTargetRef}
          />

          {/* Одна вкладка — переключать нечего: строка прячется, пока в периоде
              не появится вторая категория (#47). */}
          {tabs.length > 1 ? (
            <CategoryTabs
              tabs={tabs}
              value={currentTab}
              onChange={selectTab}
              tabsRef={categoriesTargetRef}
            />
          ) : null}

          <PeriodStatsCard
            startDate={range.start}
            endDate={range.end}
            days={remainingDays}
            summary={displaySummary}
            overdueSummary={hintDemo === null ? overdueSummary : undefined}
            unpricedItems={displayUnpricedItems}
            periodIncome={hintDemo === null ? periodIncome : hintDemo.periodIncome}
            nextIncome={hintDemo === null ? nextIncome : hintDemo.nextIncome}
            lastIncome={hintDemo === null ? lastIncome : null}
            onEditPeriod={() => setPeriodOpen(true)}
            onOpenCalendar={() => setCalendarOpen(true)}
            onOpenCalculator={() => setCalculatorOpen(true)}
            onOpenStats={() => router.push('/stats')}
            onAddIncome={startCreatingIncome}
            onViewIncomes={() => router.push({ pathname: '/payments', params: { kind: 'income' } })}
            onConfirmIncomeDate={confirmIncomeDate}
            onOpenUnpriced={() => setUnpricedOpen(true)}
            isDayFiltered={!isSample && selectedDate !== null}
            periodRef={periodTargetRef}
            statsRef={statsTargetRef}
            calculatorRef={calculatorTargetRef}
            calendarRef={calendarTargetRef}
            summaryRef={summaryTargetRef}
          />

          {newPeriod ? (
            <NewPeriodBanner plan={newPeriod} onPress={startNewPeriod} />
          ) : null}

          {feedContent}
        </ScrollView>
      </SafeAreaView>

      <AddEntryFab onSelect={startCreating} fabRef={addTargetRef} />

      {isCalendarOpen ? (
        <CalendarSheet
          today={today}
          payments={payments}
          withOverrides={withOverrides}
          selectedDate={selectedDate}
          onEditRecord={editFromCalendar}
          onAddForDate={createOnDay}
          onFilterDate={filterByDay}
          onClose={() => setCalendarOpen(false)}
        />
      ) : null}

      {editor?.kind === 'income' ? (
        <IncomeFormSheet
          initialIncome={editor.payment}
          initialRepeat={editor.repeat}
          defaultDate={editor.date ?? selectedDate ?? today}
          onClose={() => setEditor(null)}
          onSubmit={submitEditor}
          onDelete={editor.payment ? handleDeleteEditor : null}
        />
      ) : null}

      {editor?.kind === 'expense' ? (
        <PaymentFormSheet
          initialPayment={editor.payment}
          initialRepeat={editor.repeat}
          initialCategory={editor.category}
          categories={categories}
          onAddCategory={addCategory}
          onRenameCategory={renameCategory}
          onRemoveCategory={removeCategory}
          defaultDate={editor.date ?? selectedDate ?? today}
          onClose={() => setEditor(null)}
          onSubmit={submitEditor}
          onDelete={editor.payment ? handleDeleteEditor : null}
        />
      ) : null}

      {amountTarget ? (
        <OccurrenceAmountModal
          payment={amountTarget.payment}
          occurrence={amountTarget.occurrence}
          actualAmount={amountTarget.occurrence.actualAmount}
          onSave={(amount) => {
            setOccurrenceAmount(amountTarget.occurrence.id, amount);
            setAmountTarget(null);
          }}
          onClose={() => setAmountTarget(null)}
        />
      ) : null}

      {isPeriodOpen ? (
        <PeriodSheet
          startDate={range.start}
          endDate={range.end}
          today={today}
          upcomingIncomeDates={upcomingIncomeDates}
          onApply={(start, end) => {
            setPeriod(start, end);
            setPeriodOpen(false);
          }}
          onClose={() => setPeriodOpen(false)}
        />
      ) : null}

      {isUnpricedOpen ? (
        <UnpricedSheet items={displayUnpricedItems} onClose={() => setUnpricedOpen(false)} />
      ) : null}

      {isCalculatorOpen ? (
        <CalculatorSheet
          summary={summary}
          nextIncome={nextIncome}
          /* Период, а не отфильтрованная по дню лента: калькулятор работает со
             всем окном, по одной строке на платёж. */
          rows={periodExpenseRows}
          onClose={() => setCalculatorOpen(false)}
        />
      ) : null}

      {deleteTarget ? (
        <ConfirmDialog
          visible
          title={`Удалить ${deleteTarget.kind === 'income' ? 'поступление' : 'платёж'}?`}
          message={`«${deleteTarget.title}» исчезнет из ленты. Запись можно вернуть сразу после удаления.`}
          confirmLabel="Удалить"
          cancelLabel="Оставить"
          onConfirm={confirmRowDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      ) : null}

      {undo ? (
        <UndoSnackbar
          message={undoMessage}
          actionLabel="Отменить"
          onAction={handleUndo}
          onDismiss={dismissUndo}
        />
      ) : null}

      {hintPhase === 'welcome' ? (
        <OnboardingWelcome onStart={startHints} onDismiss={dismissWelcome} />
      ) : null}

      {hintPhase === 'hints' ? (
        <HintOverlay targets={hintTargets} scrollOffsetRef={feedOffsetRef} />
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
    content: {
      paddingTop: spacing.xs,
      paddingBottom: FEED_BOTTOM_PAD,
      gap: spacing.sm,
    },
    quote: {
      marginTop: 18,
      fontSize: 11.5,
      lineHeight: 16,
      fontWeight: '500',
      /* Спокойная бумажная линия: вторичные чернила, без плашки и тени. */
      color: theme.colors.textMuted,
    },
    skeletonContent: {
      gap: spacing.md,
      paddingTop: spacing.sm,
    },
    skeleton: {
      borderRadius: radius.lg,
      backgroundColor: theme.colors.glass,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
    },
    skeletonHeader: {
      height: 44,
      borderRadius: radius.pill,
    },
    skeletonTabs: {
      height: 26,
      borderRadius: radius.pill,
    },
    skeletonWidget: {
      height: 280,
      borderRadius: radius.xl,
    },
    skeletonRow: {
      height: 46,
    },
  });
