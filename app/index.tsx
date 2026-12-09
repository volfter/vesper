import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AddEntryFab, type AddEntryChoice } from '@/components/AddEntryFab';
import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { AppHeader } from '@/components/AppHeader';
import { CalculatorSheet } from '@/components/CalculatorSheet';
import { CalendarSheet } from '@/components/CalendarSheet';
import { CategoryTabs, type FeedTab } from '@/components/CategoryTabs';
import { IncomeFormSheet } from '@/components/IncomeFormSheet';
import { OccurrenceAmountModal } from '@/components/OccurrenceAmountModal';
import { OnboardingSheet } from '@/components/OnboardingSheet';
import { PaymentFormSheet } from '@/components/PaymentFormSheet';
import { PaymentsPanel } from '@/components/PaymentsPanel';
import { PeriodSheet } from '@/components/PeriodSheet';
import { PeriodStatsCard } from '@/components/PeriodStatsCard';
import { UndoSnackbar } from '@/components/UndoSnackbar';
import { quoteForDate } from '@/data/quotes';
import { useAuth } from '@/hooks/useAuth';
import { useCategories } from '@/hooks/useCategories';
import {
  usePeriodPayments,
  type PaymentDeletionSnapshot,
} from '@/hooks/usePeriodPayments';
import { useSettings } from '@/hooks/useSettings';
import type { PaidOverride } from '@/storage/localStore';
import type { Theme } from '@/theme';
import { radius, spacing, SCREEN_MAX_WIDTH } from '@/theme';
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

/** From this width on the feed stays a readable column instead of stretching. */
const WIDE_BREAKPOINT = 768;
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
    periodIncome,
    isHydrated,
    awaitingChoice,
    isDemoData,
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
  const { width } = useWindowDimensions();
  const isWide = width >= WIDE_BREAKPOINT;

  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [isCalendarOpen, setCalendarOpen] = useState(false);
  const [amountTarget, setAmountTarget] = useState<AmountTarget | null>(null);
  const [isPeriodOpen, setPeriodOpen] = useState(false);
  const [isCalculatorOpen, setCalculatorOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<string>(ALL_CATEGORY_TAB);
  const [undo, setUndo] = useState<UndoEntry | null>(null);

  const quote = settings.quotesEnabled ? quoteForDate(today) : null;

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

  const feedRows = useMemo(() => {
    if (currentTab === ALL_CATEGORY_TAB) {
      return visibleRows;
    }
    return visibleRows.filter((row) => paymentCategory(row.payment) === currentTab);
  }, [currentTab, visibleRows]);

  /** Local totals of the selected tab, so the panel answers "what is left here". */
  const categorySummary = useMemo(() => {
    if (currentTab === ALL_CATEGORY_TAB) {
      return null;
    }
    const categoryRows = rows.filter(
      (row) => row.payment.kind !== 'income' && paymentCategory(row.payment) === currentTab,
    );
    return {
      category: currentTab,
      summary: summarizeOccurrences(categoryRows, today),
    };
  }, [currentTab, rows, today]);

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
      currentTab !== ALL_CATEGORY_TAB &&
      paymentCategory(editing) === currentTab &&
      (values.category ?? null) !== currentTab &&
      rows.filter(
        (row) =>
          row.payment.id !== editing.id && paymentCategory(row.payment) === currentTab,
      ).length === 0
    ) {
      setActiveTab(ALL_CATEGORY_TAB);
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
      currentTab !== ALL_CATEGORY_TAB &&
      paymentCategory(payment) === currentTab &&
      rows.filter(
        (row) =>
          row.payment.id !== payment.id && paymentCategory(row.payment) === currentTab,
      ).length === 0
    ) {
      setActiveTab(ALL_CATEGORY_TAB);
    }
    if (snapshot) {
      setUndo({ kind: 'deleted', snapshot });
    }
  };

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
          <View style={styles.skeletonContent}>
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
    <View style={styles.root}>
      <AmbientBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView
          contentContainerStyle={[
            styles.content,
            isWide && styles.contentWide,
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <AppHeader
            accountInitial={user ? user.name.charAt(0).toUpperCase() : null}
            onOpenAccount={() => router.push('/account')}
            onOpenSettings={() => router.push('/settings')}
          />

          {/* One tab means nothing to switch: the row hides until a second
              category appears in the period (#47). */}
          {tabs.length > 1 ? (
            <CategoryTabs tabs={tabs} value={currentTab} onChange={setActiveTab} />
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
            onAddIncome={startCreatingIncome}
            onViewIncomes={() => router.push({ pathname: '/payments', params: { kind: 'income' } })}
            isDayFiltered={selectedDate !== null}
          />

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
          onApply={(start, end) => {
            setPeriod(start, end);
            setPeriodOpen(false);
          }}
          onClose={() => setPeriodOpen(false)}
        />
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
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.xs,
      paddingBottom: FEED_BOTTOM_PAD,
      gap: spacing.sm,
    },
    /** Tablets and desktop keep the feed a column instead of a wide canvas. */
    contentWide: {
      width: '100%',
      maxWidth: SCREEN_MAX_WIDTH,
      alignSelf: 'center',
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
      paddingHorizontal: spacing.lg,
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
