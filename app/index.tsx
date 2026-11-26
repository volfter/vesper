import { useCallback, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { AppHeader } from '@/components/AppHeader';
import { GlassTargetProvider } from '@/components/GlassTarget';
import { PaymentFormSheet } from '@/components/PaymentFormSheet';
import { PaymentsPanel } from '@/components/PaymentsPanel';
import { PeriodCalendar, type CalendarMode } from '@/components/PeriodCalendar';
import { PeriodDatesModal } from '@/components/PeriodDatesModal';
import { SummaryCard } from '@/components/SummaryCard';
import { DEMO_PAYDAY_RULES } from '@/data/mockData';
import { usePeriodPayments } from '@/hooks/usePeriodPayments';
import { colors, spacing } from '@/theme';
import type { Payment, PaymentFormValues, PaymentOccurrence } from '@/types';
import { nextPayday } from '@/utils/dateEngine';
import { formatPeriodLabel } from '@/utils/format';

interface PaymentEditorTarget {
  /** `null` when creating a new payment. */
  payment: Payment | null;
  /** Occurrence the editor was opened from, enables the confirmed sum field. */
  occurrence: PaymentOccurrence | null;
}

export default function HomeScreen() {
  const {
    today,
    range,
    selectedDate,
    summary,
    marks,
    visibleRows,
    isStartShifted,
    selectDate,
    clearSelectedDate,
    setBoundary,
    setPeriod,
    resetToToday,
    togglePaid,
    savePayment,
    deletePayment,
  } = usePeriodPayments();

  const [mode, setMode] = useState<CalendarMode>('view');
  const [editor, setEditor] = useState<PaymentEditorTarget | null>(null);
  const [isDatesOpen, setDatesOpen] = useState(false);

  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const calendarOffset = useRef(0);

  const payday = useMemo(() => nextPayday(DEMO_PAYDAY_RULES, today), [today]);
  const periodLabel = useMemo(
    () => formatPeriodLabel(range.start, range.end, today),
    [range.start, range.end, today],
  );

  const scrollToCalendar = useCallback(() => {
    scrollRef.current?.scrollTo({
      y: Math.max(calendarOffset.current - spacing.md, 0),
      animated: true,
    });
  }, []);

  const handleEditPeriod = useCallback(() => {
    setMode('edit');
    clearSelectedDate();
    scrollToCalendar();
  }, [clearSelectedDate, scrollToCalendar]);

  const handleDoneEditing = useCallback(() => setMode('view'), []);

  const handleAddPayment = useCallback(() => {
    setEditor({ payment: null, occurrence: null });
  }, []);

  const handleEditPayment = useCallback((payment: Payment, occurrence: PaymentOccurrence) => {
    setEditor({ payment, occurrence });
  }, []);

  const handleCloseEditor = useCallback(() => setEditor(null), []);

  const editingPayment = editor?.payment ?? null;

  const submitEditor = (values: PaymentFormValues) => {
    if (!editor) {
      return;
    }
    savePayment(values, { id: editor.payment?.id, occurrenceId: editor.occurrence?.id });
    setEditor(null);
  };

  const handleDeleteEditor = () => {
    if (!editingPayment) {
      return;
    }
    deletePayment(editingPayment.id);
    setEditor(null);
  };

  return (
    <GlassTargetProvider>
      <View style={styles.root}>
        <AmbientBackdrop />
        <SafeAreaView style={styles.safeArea} edges={['top']}>
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <AppHeader
              periodLabel={periodLabel}
              isEditing={mode === 'edit'}
              isShifted={isStartShifted}
              onPressPeriod={handleEditPeriod}
              onResetToday={resetToToday}
            />

            <SummaryCard
              summary={summary}
              endDate={range.end}
              nextPayday={payday}
              onChangePeriod={handleEditPeriod}
            />

            <View
              onLayout={(event) => {
                calendarOffset.current = event.nativeEvent.layout.y;
              }}
            >
              <PeriodCalendar
                key={mode}
                today={today}
                range={range}
                marks={marks}
                mode={mode}
                selectedDate={selectedDate}
                isStartShifted={isStartShifted}
                onSelectDate={selectDate}
                onSelectBoundary={setBoundary}
                onResetToToday={resetToToday}
                onOpenManualDates={() => setDatesOpen(true)}
                onDone={handleDoneEditing}
              />
            </View>

            <PaymentsPanel
              rows={visibleRows}
              selectedDate={selectedDate}
              onToggle={togglePaid}
              onEdit={handleEditPayment}
              onAdd={handleAddPayment}
              onClearSelection={clearSelectedDate}
            />
          </ScrollView>
        </SafeAreaView>

        {editor ? (
          <PaymentFormSheet
            initialPayment={editor.payment}
            occurrence={editor.occurrence}
            defaultDate={selectedDate ?? today}
            onClose={handleCloseEditor}
            onSubmit={submitEditor}
            onDelete={editingPayment ? handleDeleteEditor : null}
          />
        ) : null}

        {isDatesOpen ? (
          <PeriodDatesModal
            startDate={range.start}
            endDate={range.end}
            onApply={(start, end) => {
              setPeriod(start, end);
              setDatesOpen(false);
            }}
            onClose={() => setDatesOpen(false)}
          />
        ) : null}
      </View>
    </GlassTargetProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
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
});
