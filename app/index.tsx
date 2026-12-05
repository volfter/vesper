import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AccountSheet } from '@/components/AccountSheet';
import { AddEntryFab, type AddEntryChoice } from '@/components/AddEntryFab';
import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { AppHeader } from '@/components/AppHeader';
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
import {
  usePeriodPayments,
  type PaymentDeletionSnapshot,
} from '@/hooks/usePeriodPayments';
import { useSettings } from '@/hooks/useSettings';
import type { PaidOverride } from '@/storage/localStore';
import type { Theme } from '@/theme';
import { radius, spacing } from '@/theme';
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
  categoryChoices,
  collectCategories,
  paymentCategory,
} from '@/utils/categories';
import {
  nextDueDate,
  scheduleDueDates,
  shiftISODate,
  TAIL_HORIZON_DAYS,
  toISODate,
  type DateRange,
} from '@/utils/dateEngine';
import { formatDayMonth } from '@/utils/format';
import { hapticSelection, hapticSuccess } from '@/utils/haptics';
import { rescheduleReminders } from '@/utils/reminders';

/** From this width on the feed stays a readable column instead of stretching. */
const WIDE_BREAKPOINT = 768;
const WIDE_CONTENT_MAX = 760;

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
  | { kind: 'deleted'; snapshot: PaymentDeletionSnapshot }
  /** Saved, but too far ahead (or too old) to be in the feed: keep the way out. */
  | { kind: 'outside'; date: string }
  /** Saved outside the feed: the message names what happened, the exit stays. */
  | { kind: 'saved'; message: string };

function previewPayment(values: PaymentFormValues): Payment {
  return {
    id: 'preview',
    workspaceId: 'preview',
    userId: 'preview',
    updatedAt: new Date().toISOString(),
    ...values,
  };
}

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
  const { settings } = useSettings();
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  const isWide = width >= WIDE_BREAKPOINT;

  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [isCalendarOpen, setCalendarOpen] = useState(false);
  const [amountTarget, setAmountTarget] = useState<AmountTarget | null>(null);
  const [isPeriodOpen, setPeriodOpen] = useState(false);
  const [isAccountOpen, setAccountOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<string>(ALL_CATEGORY_TAB);
  const [undo, setUndo] = useState<UndoEntry | null>(null);

  const quote = settings.quotesEnabled ? quoteForDate(today) : null;

  const tabs = useMemo<FeedTab[]>(() => {
    const categories = collectCategories(rows.map((row) => row.payment));
    return [
      { key: ALL_CATEGORY_TAB, label: 'Все' },
      ...categories.map((category) => ({ key: category, label: category })),
    ];
  }, [rows]);

  // A deleted category must not leave the feed on a tab that no longer exists.
  const currentTab = tabs.some((tab) => tab.key === activeTab) ? activeTab : ALL_CATEGORY_TAB;

  const feedRows = useMemo(() => {
    if (currentTab === ALL_CATEGORY_TAB) {
      return visibleRows;
    }
    return visibleRows.filter((row) => paymentCategory(row.payment) === currentTab);
  }, [currentTab, visibleRows]);

  const editorCategories = useMemo(() => categoryChoices(payments), [payments]);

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
    if (undo.kind === 'deleted') {
      restorePayment(undo.snapshot);
      return;
    }
    router.push('/payments');
  }, [undo, restorePayment, setPaidOverride]);

  const submitEditor = (values: PaymentFormValues) => {
    const editingId = editor?.payment?.id;
    savePayment(values, editingId ? { id: editingId } : undefined);
    setEditor(null);

    // Receipts never enter the feed, so no date is promised for them: the stats
    // card already shows the new nearest receipt.
    if (values.kind === 'income') {
      hapticSuccess();
      setUndo({ kind: 'saved', message: 'Поступление сохранено' });
      return;
    }

    if (editingId !== undefined || !values.isActive) {
      return;
    }

    // A saved charge is either visible right away (inside the period, or as an
    // overdue tail — #21) or it is not, and then the snackbar must say the
    // truth: a date in the past is never a promise (#21, #23).
    const preview = previewPayment(values);
    const around: DateRange = {
      start: shiftISODate(today, -TAIL_HORIZON_DAYS),
      end: shiftISODate(today, TAIL_HORIZON_DAYS),
    };
    const visibleNow = scheduleDueDates(preview, around).some((due) => {
      const iso = toISODate(due);
      return (iso >= range.start && iso <= range.end) || iso < today;
    });
    if (visibleNow) {
      hapticSuccess();
      return;
    }

    const next = nextDueDate(preview, today);
    if (next !== null && next > range.end) {
      setUndo({ kind: 'outside', date: next });
    } else {
      setUndo({ kind: 'saved', message: 'Сохранено' });
    }
  };

  const handleDeleteEditor = () => {
    const payment = editor?.payment;
    if (!payment) {
      return;
    }
    const snapshot = deletePayment(payment.id);
    setEditor(null);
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
        : undo.kind === 'deleted'
          ? undo.snapshot.payment.kind === 'income'
            ? 'Поступление удалено'
            : 'Платёж удалён'
          : undo.kind === 'outside'
            ? `Сохранено, появится ${formatDayMonth(undo.date)}`
            : undo.message;

  const undoAction =
    undo !== null && (undo.kind === 'outside' || undo.kind === 'saved')
      ? undo.kind === 'outside'
        ? 'Показать'
        : 'Все записи'
      : 'Отменить';

  // The "will appear later" snackbar explains a payment the feed cannot show,
  // so it stays twice as long as an undo (#23).
  const undoDuration = undo?.kind === 'outside' ? 10_000 : 5000;

  /** Feed + quote, rendered once for every width. */
  const feedContent = (
    <>
      <PaymentsPanel
        rows={feedRows}
        today={today}
        selectedDate={selectedDate}
        isDemoData={isDemoData}
        onToggle={handleToggle}
        onEdit={(payment) => openEditor(payment)}
        onEditAmount={(payment, occurrence) => setAmountTarget({ payment, occurrence })}
        onClearSelection={clearSelectedDate}
        onOpenAllPayments={() => router.push('/payments')}
        onClearDemo={clearDemo}
      />

      {quote ? (
        <Text style={styles.quote}>
          «{quote.text}» — {quote.author}
        </Text>
      ) : null}
    </>
  );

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
          contentContainerStyle={[styles.content, isWide && styles.contentWide]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <AppHeader
            accountInitial={user ? user.name.charAt(0).toUpperCase() : null}
            onOpenAccount={() => setAccountOpen(true)}
            onOpenSettings={() => router.push('/settings')}
          />

          <CategoryTabs tabs={tabs} value={currentTab} onChange={setActiveTab} />

          <PeriodWidget
            startDate={range.start}
            endDate={range.end}
            days={remainingDays}
            summary={summary}
            nextIncome={nextIncome}
            onEditPeriod={() => setPeriodOpen(true)}
            onOpenCalendar={() => setCalendarOpen(true)}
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
          categories={editorCategories}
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

      {isAccountOpen ? <AccountSheet onClose={() => setAccountOpen(false)} /> : null}

      {undo ? (
        <UndoSnackbar
          message={undoMessage}
          actionLabel={undoAction}
          durationMs={undoDuration}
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
      paddingBottom: spacing.xxxl + spacing.xxl,
      gap: spacing.sm,
    },
    /** Tablets and desktop keep the feed a column instead of a wide canvas. */
    contentWide: {
      width: '100%',
      maxWidth: WIDE_CONTENT_MAX,
      alignSelf: 'center',
    },
    quote: {
      paddingHorizontal: spacing.xxs,
      fontSize: 11.5,
      lineHeight: 16,
      fontWeight: '500',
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
      height: 238,
      borderRadius: radius.xl,
    },
    skeletonRow: {
      height: 46,
    },
  });
