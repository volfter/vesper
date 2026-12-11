import { router, useLocalSearchParams } from 'expo-router';
import {
  Pause,
  Play,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react-native';
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AddEntryFab, type AddEntryChoice } from '@/components/AddEntryFab';
import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { CurrencyFilterButton } from '@/components/CurrencyFilterButton';
import { IncomeFormSheet } from '@/components/IncomeFormSheet';
import { PaymentFormSheet } from '@/components/PaymentFormSheet';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SegmentedControl } from '@/components/SegmentedControl';
import { UndoSnackbar } from '@/components/UndoSnackbar';
import { useCategories } from '@/hooks/useCategories';
import { usePeriodPayments, type PaymentDeletionSnapshot } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography, useResponsive } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Currency, Payment, PaymentFormValues, PaymentKind, RepeatMode } from '@/types';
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
import { toFormValues } from '@/utils/paymentValues';

/** Every supported currency, offered by the filter dropdown. */
const CURRENCY_OPTIONS: readonly Currency[] = CURRENCY_PRESETS.map((preset) => preset.value);

/**
 * A record billed once a month already shows that sum on the right, so the
 * «≈ …/мес» tail would only repeat it. Weekly, yearly and multi-month
 * intervals still need the estimate.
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

/** The kind switch: one record direction, or both at once. */
type KindFilter = PaymentKind | 'all';

/** One direction's monthly flow and its share of the period total. */
interface KindTotals {
  monthly: Partial<Record<Currency, number>>;
  count: number;
  paused: number;
}

/** The noun the summary line borrows for the tab it speaks for. */
const COUNT_FORMS: Record<KindFilter, readonly [string, string, string]> = {
  all: ['запись', 'записи', 'записей'],
  expense: ['платёж', 'платежа', 'платежей'],
  income: ['поступление', 'поступления', 'поступлений'],
};

interface DefinitionEntry {
  payment: Payment;
  /** First upcoming due date, `null` when the schedule is over. */
  next: string | null;
  monthly: number | null;
}

interface EditorTarget {
  /** `null` when creating a new entry. */
  payment: Payment | null;
  /** Money direction chosen in the add menu. */
  kind: PaymentKind;
  /** Schedule the create form starts on. */
  repeat: RepeatMode;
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
  /** The capsule flips in the first frame; the list filters a beat later. */
  const [selectedSegment, setSelectedSegment] = useState<KindFilter>(urlKind);
  const [filteredSegment, setFilteredSegment] = useState<KindFilter>(urlKind);
  /** The value the screen itself wrote to the URL; it must not bounce back. */
  const appliedUrlKind = useRef<KindFilter>(urlKind);

  // A deep link (the income shortcut, for one) lands on both at once.
  useEffect(() => {
    if (urlKind === appliedUrlKind.current) {
      return;
    }
    appliedUrlKind.current = urlKind;
    setSelectedSegment(urlKind);
    setFilteredSegment(urlKind);
  }, [urlKind]);

  const [query, setQuery] = useState('');
  /** `null` keeps every record, whatever its currency. */
  const [currencyFilter, setCurrencyFilter] = useState<Currency | null>(null);
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [deleted, setDeleted] = useState<PaymentDeletionSnapshot | null>(null);
  /** The trash icon waits here for its confirmation (#57). */
  const [deleteTarget, setDeleteTarget] = useState<Payment | null>(null);

  /** Immediate highlight, deferred list: a tap never waits for the cards. */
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

  /** Both directions are summed once, so the switch never triggers a second pass. */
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
   * The card speaks for the tab under it: «Все» keeps both directions, while
   * one direction shows its own flow, so the numbers never fight the list.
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

  /** Trash icon of a row: the confirmation comes before anything leaves. */
  const requestDelete = (payment: Payment) => {
    hapticSelection();
    setDeleteTarget(payment);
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

  /** Editing keeps the direction of the record: a receipt stays a receipt. */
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
            { paddingHorizontal: responsive.gutter },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.summary}>
            <View style={styles.summaryIcon}>
              <Wallet size={18} color={theme.colors.accent} strokeWidth={2.2} />
            </View>
            <View style={styles.summaryText}>
              <Text style={styles.summaryValue}>
                {formatCurrencyTotals(summary.monthly)}
                {filteredSegment === 'income' ? ' в месяц поступлений' : ' в месяц'}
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
            <View style={styles.searchShell}>
              <Search size={16} color={theme.colors.textMuted} strokeWidth={2.2} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Поиск по названию"
                placeholderTextColor={theme.colors.textMuted}
                accessibilityLabel="Поиск по названию платежа"
                style={styles.searchInput}
              />
            </View>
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
              { value: 'income', label: 'Поступления' },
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
                  ? 'Добавьте платёж или поступление кнопкой «+» в правом нижнем углу'
                  : 'Измените фильтр или название, либо добавьте запись кнопкой «+»'}
              </Text>
            </View>
          ) : (
            <View style={styles.listCard}>
              {visible.map((entry, index) => {
                const { payment, next, monthly } = entry;
                const isPaused = !payment.isActive;
                const isIncome = payment.kind === 'income';
                const isLast = index === visible.length - 1;
                return (
                  <View key={payment.id} style={[styles.row, isLast ? null : styles.rowDivider]}>
                    <Pressable
                      onPress={() => {
                        hapticSelection();
                        openEditor(payment);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={[
                        payment.title,
                        isIncome ? 'Поступление' : 'Платёж',
                        formatPaymentAmount(payment),
                        formatScheduleLabel(payment),
                        next ? `ближайшая дата ${formatDayMonth(next)}` : 'дат больше нет',
                        isPaused ? 'на паузе' : null,
                      ]
                        .filter((part): part is string => Boolean(part))
                        .join(', ')}
                      onLongPress={() => openEditor(payment)}
                      accessibilityHint="Открыть форму"
                      style={({ pressed }) => [styles.rowBody, pressed && styles.rowPressed]}
                    >
                      <View style={styles.rowText}>
                        <View style={styles.titleRow}>
                          <Text
                            style={[styles.title, isPaused ? styles.titlePaused : null]}
                            numberOfLines={1}
                          >
                            {payment.title}
                          </Text>
                          {isIncome ? (
                            <View style={styles.incomeBadge}>
                              <Text style={styles.incomeBadgeText}>Поступление</Text>
                            </View>
                          ) : null}
                          {isPaused ? (
                            <View style={styles.pauseBadge}>
                              <Text style={styles.pauseBadgeText}>На паузе</Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={styles.meta} numberOfLines={1}>
                          {formatScheduleLabel(payment)}
                          {next ? (
                            <>
                              <Text style={styles.metaMuted}> · </Text>
                              {formatDayMonth(next)}
                            </>
                          ) : (
                            <>
                              <Text style={styles.metaMuted}> · </Text>дат больше нет
                            </>
                          )}
                        </Text>
                      </View>
                      <View style={styles.amountColumn}>
                        <Text
                          style={[
                            styles.amount,
                            isIncome ? styles.amountIncome : null,
                            isPaused ? styles.amountPaused : null,
                          ]}
                          numberOfLines={1}
                        >
                          {formatPaymentAmount(payment)}
                        </Text>
                        {monthly !== null && !isMonthlyRecord(payment) ? (
                          <Text style={styles.monthly}>
                            ≈ {formatMoney(Math.round(monthly), payment.currency)}/мес
                          </Text>
                        ) : null}
                      </View>
                    </Pressable>

                    <View style={styles.actions}>
                      <Pressable
                        onPress={() => togglePause(payment)}
                        hitSlop={6}
                        accessibilityRole="button"
                        accessibilityLabel={
                          isPaused
                            ? `Возобновить ${payment.title}`
                            : `Приостановить ${payment.title}`
                        }
                        style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                      >
                        {isPaused ? (
                          <Play size={16} color={theme.colors.paid} strokeWidth={2.2} />
                        ) : (
                          <Pause size={16} color={theme.colors.textSecondary} strokeWidth={2.2} />
                        )}
                      </Pressable>

                      <Pressable
                        onPress={() => requestDelete(payment)}
                        hitSlop={6}
                        accessibilityRole="button"
                        accessibilityLabel={`Удалить ${payment.title}`}
                        style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                      >
                        <Trash2 size={16} color={theme.colors.danger} strokeWidth={2.2} />
                      </Pressable>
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
    /** Quiet 34 px circle; `hitSlop` keeps the finger target at 46. */
    iconButton: {
      width: 34,
      height: 34,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    content: {
      gap: spacing.sm,
      paddingBottom: spacing.xxxl + spacing.xxl,
    },
    summary: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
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
      color: theme.colors.paid,
    },
    /** Search and the currency filter share one row; nothing sits below it. */
    filterRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    searchShell: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    searchInput: {
      flex: 1,
      minWidth: 0,
      minHeight: MIN_TOUCH - 2,
      color: theme.colors.textPrimary,
      fontSize: 14,
    },
    /**
     * One plate for the whole list: open rows separated by hairlines instead of
     * seventeen bordered boxes, so the screen reads as a ledger, not a stack of
     * cards.
     */
    listCard: {
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
      overflow: 'hidden',
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    rowDivider: {
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.divider,
    },
    rowBody: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 60,
      paddingVertical: spacing.sm,
      paddingLeft: spacing.md,
      /** The air before the action circles lives on their own side instead. */
      paddingRight: 0,
    },
    rowPressed: {
      backgroundColor: theme.colors.surfaceAlt,
    },
    /** Two 34 px circles with an 8 px breather, 10 px off the amount block. */
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      marginLeft: 10,
      paddingRight: spacing.sm,
    },
    rowText: {
      flex: 1,
      gap: 3,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xxs,
    },
    title: {
      ...typography.headline,
      flexShrink: 1,
      fontSize: 15,
      color: theme.colors.textPrimary,
    },
    /** A paused record keeps its details, the ink drops to a secondary tone. */
    titlePaused: {
      color: theme.colors.textMuted,
    },
    pauseBadge: {
      paddingHorizontal: 5,
      paddingVertical: 1,
      borderRadius: radius.xs,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    pauseBadgeText: {
      fontSize: 9.5,
      fontWeight: '700',
      letterSpacing: 0.3,
      color: theme.colors.textMuted,
    },
    incomeBadge: {
      paddingHorizontal: 5,
      paddingVertical: 1,
      borderRadius: radius.xs,
      borderWidth: 1,
      borderColor: theme.colors.paidBorder,
      backgroundColor: theme.colors.paidSoft,
    },
    incomeBadgeText: {
      fontSize: 9.5,
      fontWeight: '700',
      letterSpacing: 0.3,
      color: theme.colors.paid,
    },
    meta: {
      ...typography.caption,
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    metaMuted: {
      color: theme.colors.textMuted,
    },
    amountColumn: {
      alignItems: 'flex-end',
      gap: 2,
      maxWidth: 118,
    },
    amount: {
      fontSize: 13.5,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    amountIncome: {
      color: theme.colors.paid,
    },
    /** Paused sums step back with the title instead of shouting the amount. */
    amountPaused: {
      color: theme.colors.textMuted,
    },
    monthly: {
      fontSize: 10.5,
      color: theme.colors.textMuted,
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
