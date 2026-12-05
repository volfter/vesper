import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { AppHeader } from '@/components/AppHeader';
import { GlassTargetProvider } from '@/components/GlassTarget';
import { OccurrenceAmountModal } from '@/components/OccurrenceAmountModal';
import { OnboardingSheet } from '@/components/OnboardingSheet';
import { PaymentFormSheet } from '@/components/PaymentFormSheet';
import { PaymentsPanel } from '@/components/PaymentsPanel';
import { PeriodCalendar } from '@/components/PeriodCalendar';
import { PeriodSheet } from '@/components/PeriodSheet';
import { SummaryCard } from '@/components/SummaryCard';
import { UndoSnackbar } from '@/components/UndoSnackbar';
import { DEMO_PAYDAY_RULES } from '@/data/mockData';
import { quoteForDate } from '@/data/quotes';
import { useAuth } from '@/hooks/useAuth';
import {
  usePeriodPayments,
  type PaymentDeletionSnapshot,
} from '@/hooks/usePeriodPayments';
import { useSettings } from '@/hooks/useSettings';
import type { Theme } from '@/theme';
import { radius, spacing } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment, PaymentFormValues, PaymentOccurrence } from '@/types';
import type { PaidOverride } from '@/storage/localStore';
import { nextDueDate, nextPayday } from '@/utils/dateEngine';
import { formatDayMonth, formatTodayLine } from '@/utils/format';
import { hapticSelection, hapticSuccess } from '@/utils/haptics';
import { rescheduleReminders } from '@/utils/reminders';

interface PaymentEditorTarget {
  /** `null` when creating a new payment. */
  payment: Payment | null;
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

  const [editor, setEditor] = useState<PaymentEditorTarget | null>(null);
  const [amountTarget, setAmountTarget] = useState<AmountTarget | null>(null);
  const [isPeriodOpen, setPeriodOpen] = useState(false);
  const [undo, setUndo] = useState<UndoEntry | null>(null);

  const payday = useMemo(
    () => (isDemoData ? nextPayday(DEMO_PAYDAY_RULES, today) : null),
    [isDemoData, today],
  );
  const quote = settings.quotesEnabled ? quoteForDate(today) : null;
  const greeting = user ? `Привет, ${user.name}` : 'Привет';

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

  if (!isHydrated) {
    return (
      <GlassTargetProvider>
        <View style={styles.root}>
          <AmbientBackdrop />
          <SafeAreaView style={styles.safeArea} edges={['top']} accessibilityLabel="Загрузка">
            <View style={styles.skeletonContent}>
              <View style={[styles.skeleton, styles.skeletonHeader]} />
              <View style={[styles.skeleton, styles.skeletonCard]} />
              <View style={[styles.skeleton, styles.skeletonCalendar]} />
              <View style={[styles.skeleton, styles.skeletonRow]} />
              <View style={[styles.skeleton, styles.skeletonRow]} />
            </View>
          </SafeAreaView>
        </View>
      </GlassTargetProvider>
    );
  }

  return (
    <GlassTargetProvider>
      <View style={styles.root}>
        <AmbientBackdrop />
        <SafeAreaView style={styles.safeArea} edges={['top']}>
          <ScrollView
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <AppHeader
              todayLabel={formatTodayLine(today)}
              greeting={greeting}
              quote={quote}
              onOpenSettings={() => router.push('/settings')}
            />

            <SummaryCard
              summary={summary}
              startDate={range.start}
              endDate={range.end}
              nextPayday={payday}
              onChangePeriod={() => setPeriodOpen(true)}
              onOpenAllPayments={() => router.push('/payments')}
            />

            <PeriodCalendar
              today={today}
              range={range}
              marks={marks}
              selectedDate={selectedDate}
              onSelectDate={selectDate}
            />

            <PaymentsPanel
              rows={visibleRows}
              today={today}
              selectedDate={selectedDate}
              isDemoData={isDemoData}
              onToggle={handleToggle}
              onEdit={(payment) => setEditor({ payment })}
              onEditAmount={(payment, occurrence) => setAmountTarget({ payment, occurrence })}
              onAdd={() => setEditor({ payment: null })}
              onClearSelection={clearSelectedDate}
              onOpenAllPayments={() => router.push('/payments')}
              onClearDemo={clearDemo}
            />
          </ScrollView>
        </SafeAreaView>

        {editor ? (
          <PaymentFormSheet
            initialPayment={editor.payment}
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
    </GlassTargetProvider>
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
      paddingBottom: spacing.xxxl + spacing.md,
      gap: spacing.lg,
    },
    skeletonContent: {
      gap: spacing.lg,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
    },
    skeleton: {
      borderRadius: radius.lg,
      backgroundColor: theme.colors.glass,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
    },
    skeletonHeader: {
      height: 56,
    },
    skeletonCard: {
      height: 208,
      borderRadius: radius.xl,
    },
    skeletonCalendar: {
      height: 300,
    },
    skeletonRow: {
      height: 64,
    },
  });
