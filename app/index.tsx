import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { startTransition, useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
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
import { OnboardingSheet } from '@/components/OnboardingSheet';
import { PaymentFormSheet } from '@/components/PaymentFormSheet';
import { PaymentsPanel } from '@/components/PaymentsPanel';
import { PeriodSheet } from '@/components/PeriodSheet';
import { PeriodStatsCard } from '@/components/PeriodStatsCard';
import { UndoSnackbar } from '@/components/UndoSnackbar';
import { UnpricedSheet } from '@/components/UnpricedSheet';
import { quoteForDate } from '@/data/quotes';
import { useAuth } from '@/hooks/useAuth';
import { useCategories } from '@/hooks/useCategories';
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

interface EditorTarget {
  /** `null` when creating a new entry. */
  payment: Payment | null;
  /** Money direction; the add menu decides it, editing follows the record. */
  kind: PaymentKind;
  /** Schedule the create form starts on; the add menu decides it. */
  repeat: RepeatMode;
  /** Day the create form opens on; `undefined` keeps the feed filter or today. */
  date?: string;
}

interface AmountTarget {
  payment: Payment;
  occurrence: PaymentOccurrence;
}

type UndoEntry =
  | {
      kind: 'paid';
      occurrenceId: string;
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
    payments,
    rows,
    withOverrides,
    visibleRows,
    nextIncome,
    lastIncome,
    upcomingIncomes,
    periodIncome,
    isHydrated,
    awaitingChoice,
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
    seedDemo,
    startEmpty,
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
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();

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

  /** Only categories with at least one charge in the active period (#47). */
  const periodCategories = useMemo(
    () => collectCategories(rows.map((row) => row.payment)),
    [rows],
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
      return visibleRows;
    }
    return visibleRows.filter((row) => paymentCategory(row.payment) === filteredTab);
  }, [filteredTab, visibleRows]);

  /** Local totals of the selected tab, so the panel answers "what is left here". */
  const categorySummary = useMemo(() => {
    if (filteredTab === ALL_CATEGORY_TAB) {
      return null;
    }
    const categoryRows = rows.filter(
      (row) => row.payment.kind !== 'income' && paymentCategory(row.payment) === filteredTab,
    );
    return {
      category: filteredTab,
      summary: summarizeOccurrences(categoryRows, today),
    };
  }, [filteredTab, rows, today]);

  const dismissUndo = useCallback(() => setUndo(null), []);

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

  const startCreating = (choice: AddEntryChoice) =>
    setEditor({ payment: null, ...choice });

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

  /** «Показать в списке»: the feed narrows to the day, the sheet folds. */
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
        ? undo.wasPaid
          ? 'Отметка об оплате снята'
          : 'Оплачено'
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
      selectedDate={selectedDate}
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
      onAddPayment={() => startCreating({ kind: 'expense', repeat: 'once' })}
      onAddIncome={startCreatingIncome}
      onClearDemo={clearDemo}
      footer={quoteBlock}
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
          contentContainerStyle={[
            styles.content,
            responsive.screen,
            { paddingHorizontal: responsive.gutter },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          /* A scrolled feed folds the open swipe strip (#31). */
          onScrollBeginDrag={closeOpenSwipeRow}
          onScroll={closeOpenSwipeRow}
        >
          <AppHeader
            isSignedIn={user !== null}
            syncStatus={sync.status}
            onOpenAccount={() => router.push('/account')}
            onOpenSettings={() => router.push('/settings')}
          />

          {/* One tab means nothing to switch: the row hides until a second
              category appears in the period (#47). */}
          {tabs.length > 1 ? (
            <CategoryTabs tabs={tabs} value={currentTab} onChange={selectTab} />
          ) : null}

          <PeriodStatsCard
            startDate={range.start}
            endDate={range.end}
            days={remainingDays}
            summary={summary}
            periodIncome={periodIncome}
            nextIncome={nextIncome}
            lastIncome={lastIncome}
            onEditPeriod={() => setPeriodOpen(true)}
            onOpenCalendar={() => setCalendarOpen(true)}
            onOpenCalculator={() => setCalculatorOpen(true)}
            onOpenStats={() => router.push('/stats')}
            onAddIncome={startCreatingIncome}
            onViewIncomes={() => router.push({ pathname: '/payments', params: { kind: 'income' } })}
            onOpenUnpriced={() => setUnpricedOpen(true)}
            isDayFiltered={selectedDate !== null}
          />

          {newPeriod ? (
            <NewPeriodBanner plan={newPeriod} onPress={startNewPeriod} />
          ) : null}

          {feedContent}
        </ScrollView>
      </SafeAreaView>

      <AddEntryFab onSelect={startCreating} />

      {isCalendarOpen ? (
        <CalendarSheet
          today={today}
          range={range}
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
        <UnpricedSheet items={summary.unpriced} onClose={() => setUnpricedOpen(false)} />
      ) : null}

      {isCalculatorOpen ? (
        <CalculatorSheet
          summary={summary}
          nextIncome={nextIncome}
          /* The period, not the day-filtered feed: the calculator works on the
             whole window, one row per occurrence. */
          rows={rows.filter((row) => row.payment.kind !== 'income')}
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

      {awaitingChoice ? (
        <OnboardingSheet onChooseDemo={seedDemo} onChooseEmpty={startEmpty} />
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
