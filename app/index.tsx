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
import { toFormValues } from '@/utils/paymentValues';
import { resolveNewPeriodPlan, type NewPeriodPlan } from '@/utils/periodTransition';

/** Air under the feed, wide enough for the floating add button. */
const FEED_BOTTOM_PAD = 96;

/**
 * One beat after the first frame of a fresh install, so the feed is already in
 * place behind the invitation of the hint mode.
 */
const WELCOME_DELAY = 450;

interface EditorTarget {
  /** `null` when creating a new entry. */
  payment: Payment | null;
  /** Money direction; the add menu decides it, editing follows the record. */
  kind: PaymentKind;
  /** Schedule the create form starts on; the add menu decides it. */
  repeat: RepeatMode;
  /** Day the create form opens on; `undefined` keeps the feed filter or today. */
  date?: string;
  /** Category handed over by a narrowed feed's empty state. */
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

  /** The feed itself: the badges follow it when the list scrolls. */
  const feedScrollRef = useRef<ScrollViewInstance>(null);
  /** Live offset of that feed, kept for the badge measurements. */
  const feedOffsetRef = useRef(0);
  /** Spots of the hints: every plate a «?» badge lands on. */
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
  /** The «Ещё N» trigger of the stats card unfolds the dated unpriced list (#52). */
  const [isUnpricedOpen, setUnpricedOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<string>(ALL_CATEGORY_TAB);
  /**
   * The tab the feed is actually filtered by. It trails `activeTab` by one
   * transition, so the pill and its dot answer a tap on the spot and the heavy
   * list re-render never blocks the finger on a phone.
   */
  const [filteredCategory, setFilteredCategory] = useState<string>(ALL_CATEGORY_TAB);
  const [undo, setUndo] = useState<UndoEntry | null>(null);
  /** Row left swipe: the record waits here for its confirmation (#31). */
  const [deleteTarget, setDeleteTarget] = useState<Payment | null>(null);

  const quote = settings.quotesEnabled ? quoteForDate(today) : null;

  /** Receipt dates for the sheet presets and for the plate under the stats. */
  const upcomingIncomeDates = useMemo(
    () => upcomingIncomes.map((income) => income.dueDate),
    [upcomingIncomes],
  );

  /** Window charges only: the carried-over tail has its own stat across the card. */
  const periodExpenseRows = useMemo(
    () => rows.filter(
      (row) => row.payment.kind !== 'income' && row.occurrence.dueDate >= range.start,
    ),
    [range.start, rows],
  );

  /** Every charge row of the feed: the plan decides which of them sit in the window. */
  const charges = useMemo(
    () =>
      rows.map((row) => ({
        dueDate: row.occurrence.dueDate,
        isPaid: row.occurrence.isPaid,
      })),
    [rows],
  );

  /** Receipt after the nearest one: it can close the next window in one tap. */
  const followingIncomeDate = useMemo(() => {
    const anchor = nextIncome?.dueDate ?? null;
    if (anchor === null) {
      return null;
    }
    return upcomingIncomes.find((income) => income.dueDate > anchor)?.dueDate ?? null;
  }, [nextIncome, upcomingIncomes]);

  /**
   * The plate under the stats block: the window has served its purpose.
   * A receipt landed — open the window from it or stretch it to the next one;
   * every charge of the window is settled or the window itself is over —
   * restart from today. Overdue debts never hold it back.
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

  /** Any press outside an opened swipe panel folds the row back (#31). */
  const onRootTouchStart = useSwipeRowOutsideClose();

  /**
   * Badge mode on an empty account: the hints need plates to point at, so the
   * screen is dressed with a read-only period for as long as the mode is on.
   * Not a single record of it reaches the storage of the user — the feed goes
   * back to its real (empty) state with the last tap of «Готово».
   */
  const hintDemo = useMemo(
    () =>
      hintPhase !== 'hints' || (payments.length > 0 && rows.length > 0)
        ? null
        : buildHintDemo(range, today),
    [hintPhase, payments.length, range, rows.length, today],
  );

  /** What the screen draws: the demo period of the mode, or the real records. */
  const displayRows = hintDemo === null ? rows : hintDemo.rows;
  const displayVisibleRows = hintDemo === null ? visibleRows : hintDemo.rows;
  const displaySummary = hintDemo === null ? summary : hintDemo.summary;
  /** True while the mode is on over an empty account: the rows are a sample. */
  const isSample = hintDemo !== null;

  /** Unpriced occurrences of the window and the overdue tail, oldest first. */
  const displayUnpricedItems = useMemo(() => {
    if (hintDemo !== null) {
      return hintDemo.summary.unpriced;
    }
    return [...summary.unpriced, ...overdueSummary.unpriced].sort(
      (a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title),
    );
  }, [hintDemo, overdueSummary.unpriced, summary.unpriced]);

  /** Only categories with at least one charge in the active period (#47). */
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

  // A tab whose last payment left the period reads as «Все» (#47). The picked
  // key is kept, so stepping back to a period that still has the category
  // restores the familiar tab instead of dropping the filter on the floor.
  const currentTab = tabs.some((tab) => tab.key === activeTab) ? activeTab : ALL_CATEGORY_TAB;
  /** The same guard for the deferred feed key: a vanished category falls back too. */
  const filteredTab = tabs.some((tab) => tab.key === filteredCategory)
    ? filteredCategory
    : ALL_CATEGORY_TAB;

  /** Light the tab now, re-filter the feed one transition later. */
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

  /** Local totals of the selected tab, so the panel answers "what is left here". */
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

  /** The feed's own scroll listener: the hint badges read the live offset from it. */
  const handleFeedScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    feedOffsetRef.current = event.nativeEvent.contentOffset.y;
    closeOpenSwipeRow();
  }, []);

  // A fresh install meets the invitation once. The hint mode itself dresses
  // the empty feed with sample rows, so no choice screen stands in front of it.
  useEffect(() => {
    if (!areHintsReady || hasSeenTour || hintPhase !== 'idle') {
      return;
    }
    const timer = setTimeout(requestWelcome, WELCOME_DELAY);
    return () => clearTimeout(timer);
  }, [areHintsReady, hasSeenTour, hintPhase, requestWelcome]);

  // Tapping a reminder opens the app on that charge's day (#15).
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
    // Moving the last charge of the open tab elsewhere empties it (#47).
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
    // Saving stays silent (#30): the feed and the stats card already show the
    // result.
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

  /** Row left swipe «Пауза» / «Возобновить» (#31): the feed redraws at once. */
  const handleTogglePause = useCallback(
    (payment: Payment) => {
      savePayment({ ...toFormValues(payment), isActive: !payment.isActive }, { id: payment.id });
    },
    [savePayment],
  );

  /** Row left swipe «Удалить» (#31): the record waits for its confirmation. */
  const requestDelete = useCallback((payment: Payment) => setDeleteTarget(payment), []);

  const confirmRowDelete = useCallback(() => {
    const payment = deleteTarget;
    setDeleteTarget(null);
    if (!payment) {
      return;
    }
    const snapshot = deletePayment(payment.id);
    // Removing the last record of the open tab falls back to «Все» (#47).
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

  /** The peek runs once per store, not once per feed mount (#31). */
  const markRowEditHintShown = useCallback(
    () => markHintShown('rowEditHintShown'),
    [markHintShown],
  );

  /** Editing keeps the direction of the record: a receipt stays a receipt. */
  const openEditor = (payment: Payment) =>
    setEditor({
      payment,
      kind: payment.kind,
      repeat: payment.scheduleType === 'once' ? 'once' : 'recurring',
    });

  const startCreating = (choice: AddEntryChoice, category?: string) =>
    setEditor({ payment: null, ...choice, category });

  /** Calendar row tap: the sheet folds and the record opens for editing. */
  const editFromCalendar = (payment: Payment) => {
    setCalendarOpen(false);
    openEditor(payment);
  };

  /** Empty day of the calendar: a fresh charge dated on that day. */
  const createOnDay = (iso: string) => {
    setCalendarOpen(false);
    setEditor({ payment: null, kind: 'expense', repeat: 'once', date: iso });
  };

  /**
   * «Показать в списке»: the feed narrows to the day, the sheet folds. A day
   * outside the stored period widens the visible window via `selectedDate`.
   */
  const filterByDay = (iso: string) => {
    if (selectedDate !== iso) {
      selectDate(iso);
    }
    setCalendarOpen(false);
  };

  /** The empty receipt line of the stats card opens a fresh receipt. */
  const startCreatingIncome = () =>
    setEditor({ payment: null, kind: 'income', repeat: 'once' });

  /**
   * The plate starts the next window: the plan already knows both bounds and
   * whether the closing day is still unknown and needs the sheet.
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

  /** Phrase of the day closes the feed: one quiet line under the last charge. */
  const quoteBlock = quote ? (
    <Text style={styles.quote} numberOfLines={2}>
      «{quote.text}»{quote.author ? ` — ${quote.author}` : ''}
    </Text>
  ) : null;

  /** Feed body: the list with the quote as its closing line. */
  const feedBody = (
    <PaymentsPanel
      rows={feedRows}
      periodStart={range.start}
      today={today}
      /* The sample of the hint mode is a whole period, never a filtered day. */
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
   * The quote belongs to the feed, so it only wraps the list with its closing
   * line.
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
          /* A scrolled feed folds the open swipe strip (#31). */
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

          {/* One tab means nothing to switch: the row hides until a second
              category appears in the period (#47). */}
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
          /* The period, not the day-filtered feed: the calculator works on the
             whole window, one row per occurrence. */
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
      /* A calm paper line: secondary ink, no plate, no shadow. */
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
