import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AccountSheet } from '@/components/AccountSheet';
import { AddPaymentFab } from '@/components/AddPaymentFab';
import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { AppHeader } from '@/components/AppHeader';
import { CalendarSection } from '@/components/CalendarSection';
import { CategoryTabs, type FeedTab } from '@/components/CategoryTabs';
import { OccurrenceAmountModal } from '@/components/OccurrenceAmountModal';
import { OnboardingSheet } from '@/components/OnboardingSheet';
import { PaymentFormSheet } from '@/components/PaymentFormSheet';
import { PaymentsPanel } from '@/components/PaymentsPanel';
import { PeriodSheet } from '@/components/PeriodSheet';
import { PeriodStatsCard } from '@/components/PeriodStatsCard';
import { PeriodSummaryBar } from '@/components/PeriodSummaryBar';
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
import type { Payment, PaymentFormValues, PaymentOccurrence } from '@/types';
import {
  ALL_CATEGORY_TAB,
  categoryChoices,
  collectCategories,
  paymentCategory,
} from '@/utils/categories';
import { nextDueDate } from '@/utils/dateEngine';
import { formatDayMonth } from '@/utils/format';
import { hapticSelection, hapticSuccess } from '@/utils/haptics';
import { rescheduleReminders } from '@/utils/reminders';

type RepeatMode = 'once' | 'recurring';

/** From this width on, the statistics get their own column next to the feed. */
const WIDE_BREAKPOINT = 768;

interface PaymentEditorTarget {
  /** `null` when creating a new payment. */
  payment: Payment | null;
  /** Schedule the create form starts on; the FAB decides it. */
  repeat: RepeatMode;
}

interface AmountTarget {
  payment: Payment;
  occurrence: PaymentOccurrence;
}

type UndoEntry =
  | { kind: 'paid'; occurrenceId: string; previous: PaidOverride | null; wasPaid: boolean }
  | { kind: 'deleted'; snapshot: PaymentDeletionSnapshot }
  | { kind: 'outside'; date: string };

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

  const [editor, setEditor] = useState<PaymentEditorTarget | null>(null);
  const [amountTarget, setAmountTarget] = useState<AmountTarget | null>(null);
  const [isPeriodOpen, setPeriodOpen] = useState(false);
  const [isAccountOpen, setAccountOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<string>(ALL_CATEGORY_TAB);
  const [undo, setUndo] = useState<UndoEntry | null>(null);

  const quote = settings.quotesEnabled ? quoteForDate(today) : null;

  const tabs = useMemo<FeedTab[]>(() => {
    const categories = collectCategories(rows.map((row) => row.payment));
    return [
      { key: ALL_CATEGORY_TAB, label: 'Платежи' },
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
    if (editingId !== undefined || !values.isActive) {
      return;
    }
    const next = nextDueDate(previewPayment(values), today);
    if (next === null || next < range.start || next > range.end) {
      setUndo({ kind: 'outside', date: next ?? values.startDate });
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

  const openCreateForm = (repeat: RepeatMode) => setEditor({ payment: null, repeat });

  const undoMessage =
    undo === null
      ? ''
      : undo.kind === 'paid'
        ? undo.wasPaid
          ? 'Отметка об оплате снята'
          : 'Оплачено'
        : undo.kind === 'deleted'
          ? 'Платёж удалён'
          : `Сохранено, появится ${formatDayMonth(undo.date)}`;

  const undoAction = undo?.kind === 'outside' ? 'Показать' : 'Отменить';

  /** Feed + quote; the wide layout only wraps it into the left column. */
  const feedContent = (
    <>
      <PaymentsPanel
        rows={feedRows}
        today={today}
        selectedDate={selectedDate}
        isDemoData={isDemoData}
        onToggle={handleToggle}
        onEdit={(payment) => setEditor({ payment, repeat: 'once' })}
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
            <View style={styles.skeletonTopRow}>
              <View style={[styles.skeleton, styles.skeletonPeriod]} />
              {isWide ? null : <View style={[styles.skeleton, styles.skeletonSummary]} />}
            </View>
            <View style={[styles.skeleton, styles.skeletonStrip]} />
            {isWide ? (
              <View style={styles.skeletonColumns}>
                <View style={styles.skeletonFeed}>
                  <View style={[styles.skeleton, styles.skeletonCard]} />
                  <View style={[styles.skeleton, styles.skeletonRow]} />
                  <View style={[styles.skeleton, styles.skeletonRow]} />
                </View>
                <View style={[styles.skeleton, styles.skeletonStats]} />
              </View>
            ) : (
              <>
                <View style={[styles.skeleton, styles.skeletonCard]} />
                <View style={[styles.skeleton, styles.skeletonRow]} />
                <View style={[styles.skeleton, styles.skeletonRow]} />
              </>
            )}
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
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <AppHeader
            accountInitial={user ? user.name.charAt(0).toUpperCase() : null}
            onOpenAccount={() => setAccountOpen(true)}
            onOpenSettings={() => router.push('/settings')}
          />

          <CategoryTabs tabs={tabs} value={currentTab} onChange={setActiveTab} />

          <PeriodSummaryBar
            startDate={range.start}
            endDate={range.end}
            days={remainingDays}
            summary={summary}
            showSummary={!isWide}
            onEditPeriod={() => setPeriodOpen(true)}
          />

          <CalendarSection
            today={today}
            range={range}
            marks={marks}
            selectedDate={selectedDate}
            onSelectDate={selectDate}
            onClearSelection={clearSelectedDate}
          />

          {isWide ? (
            <View style={styles.columns}>
              <View style={styles.feedColumn}>{feedContent}</View>
              <PeriodStatsCard summary={summary} />
            </View>
          ) : (
            feedContent
          )}
        </ScrollView>
      </SafeAreaView>

      <AddPaymentFab
        onPress={() => openCreateForm('once')}
        onLongPress={() => openCreateForm('recurring')}
      />

      {editor ? (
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
    /** Wide layout: the feed keeps `flex: 1`, stats stay a fixed column. */
    columns: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.lg,
    },
    feedColumn: {
      flex: 1,
      minWidth: 0,
      gap: spacing.sm,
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
    skeletonTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
    },
    skeletonPeriod: {
      width: 178,
      height: 34,
      borderRadius: radius.pill,
    },
    skeletonSummary: {
      width: 128,
      height: 34,
      borderRadius: radius.pill,
    },
    skeletonStrip: {
      height: 72,
    },
    skeletonCard: {
      height: 56,
    },
    skeletonRow: {
      height: 46,
    },
    skeletonColumns: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.lg,
    },
    skeletonFeed: {
      flex: 1,
      minWidth: 0,
      gap: spacing.md,
    },
    skeletonStats: {
      width: 300,
      height: 232,
    },
  });
