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
import { PeriodWidget } from '@/components/PeriodWidget';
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
import { radius, spacing } from '@/theme';
import { useThemedStyles, useTheme } from '@/theme/ThemeProvider';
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
import { rescheduleReminders } from '@/utils/reminders';

/** From this width on the feed stays a readable column instead of stretching. */
const WIDE_BREAKPOINT = 768;
const WIDE_CONTENT_MAX = 760;
/**
 * Air under the feed, wide enough for the floating add button. On the horizon
 * themes it becomes the panel's own bottom inset instead, so the plate still
 * reaches the screen edge when the list is short and the content is not scrolled.
 */
const FEED_BOTTOM_PAD = spacing.xxxl + spacing.xxl;
/** Horizon panel bottom inset: clears the FAB from the last row checkbox. */
const HORIZON_BOTTOM_PAD = 96;

interface EditorTarget {
  /** `null` when creating a new entry. */
  payment: Payment | null;
  /** Money direction; the add menu decides it, editing follows the record. */
  kind: PaymentKind;
  /** Schedule the create form starts on; the add menu decides it. */
  repeat: RepeatMode;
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
    marks,
    rows,
    payments,
    visibleRows,
    nextIncome,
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
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  const isWide = width >= WIDE_BREAKPOINT;
  /** The atmospheric themes hold the whole feed in one evening panel. */
  const isHorizon = theme.variant === 'horizon';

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
    let total = 0;
    let paidTotal = 0;
    let paidCount = 0;
    for (const row of categoryRows) {
      const amount = row.occurrence.actualAmount ?? row.payment.amount;
      if (amount !== null) {
        total += amount;
        if (row.occurrence.isPaid) {
          paidTotal += amount;
        }
      }
      if (row.occurrence.isPaid) {
        paidCount += 1;
      }
    }
    return {
      category: currentTab,
      remaining: Math.max(0, total - paidTotal),
      total,
      paidCount,
      count: categoryRows.length,
    };
  }, [currentTab, rows]);

  const dismissUndo = useCallback(() => setUndo(null), []);

  // The reminder queue follows the definitions: edits, pauses and deletions
  // rebuild it, and paid occurrences never remind (#15).
  useEffect(() => {
    if (isHydrated) {
      void rescheduleReminders(payments, settings);
    }
  }, [isHydrated, payments, settings]);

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

  /** Feed + quote, rendered once for every width. */
  const feedBody = (
    <>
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
      />

      {quote ? (
        <Text style={styles.quote}>
          «{quote.text}» — {quote.author}
        </Text>
      ) : null}
    </>
  );

  /**
   * Horizon themes sink the list into one continuous evening panel: the quote
   * still closes the screen, but it rests on that panel instead of the sky.
   */
  const feedContent = isHorizon ? <View style={styles.feedPanel}>{feedBody}</View> : feedBody;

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
            isHorizon && styles.contentHorizon,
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

          <PeriodWidget
            startDate={range.start}
            endDate={range.end}
            days={remainingDays}
            summary={summary}
            nextIncome={nextIncome}
            onEditPeriod={() => setPeriodOpen(true)}
            onOpenCalendar={() => setCalendarOpen(true)}
            onOpenCalculator={() => setCalculatorOpen(true)}
            onAddIncome={startCreatingIncome}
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
          marks={marks}
          selectedDate={selectedDate}
          onSelectDate={selectDate}
          onClearSelection={clearSelectedDate}
          onClose={() => setCalendarOpen(false)}
        />
      ) : null}

      {editor?.kind === 'income' ? (
        <IncomeFormSheet
          initialIncome={editor.payment}
          initialRepeat={editor.repeat}
          defaultDate={selectedDate ?? today}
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
          defaultDate={selectedDate ?? today}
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
      maxWidth: WIDE_CONTENT_MAX,
      alignSelf: 'center',
    },
    /**
     * Horizon: the limit on the content's own height lets the feed panel take
     * the rest of the screen. The bottom pad moves onto the panel, because the
     * plate itself must own the last pixel of the feed.
     */
    contentHorizon: {
      flexGrow: 1,
      paddingBottom: 0,
    },
    /**
     * Horizon: one continuous evening panel from the list header down to the
     * bottom edge — full-bleed, rounded top corners, a 20 px gutter inside.
     * The basis stays `auto`: the panel grows on a short list but never
     * collapses below its own content, so a long list keeps scrolling.
     */
    feedPanel: {
      flexGrow: 1,
      flexShrink: 0,
      flexBasis: 'auto',
      gap: spacing.md,
      marginHorizontal: -spacing.lg,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.lg,
      paddingBottom: HORIZON_BOTTOM_PAD,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      backgroundColor: theme.colors.panelSurface,
    },
    quote: {
      paddingHorizontal: spacing.xxs,
      fontSize: 11.5,
      lineHeight: 16,
      fontWeight: '500',
      /* Under the horizon feed the quote rests on the dark base of the scene. */
      color: theme.variant === 'horizon' ? theme.colors.listTextMuted : theme.colors.textMuted,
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
      height: 238,
      borderRadius: radius.xl,
    },
    skeletonRow: {
      height: 46,
    },
  });
