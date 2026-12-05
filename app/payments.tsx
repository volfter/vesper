import {
  ChevronLeft,
  Pause,
  Play,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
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
import { IncomeFormSheet } from '@/components/IncomeFormSheet';
import { PaymentFormSheet } from '@/components/PaymentFormSheet';
import { UndoSnackbar } from '@/components/UndoSnackbar';
import { usePeriodPayments, type PaymentDeletionSnapshot } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment, PaymentFormValues, PaymentKind, RepeatMode } from '@/types';
import { categoryChoices } from '@/utils/categories';
import {
  monthlyEquivalent,
  nextDueDate,
} from '@/utils/dateEngine';
import {
  formatDayMonth,
  formatMoney,
  formatPaymentAmount,
  formatScheduleLabel,
  pluralRu,
} from '@/utils/format';
import { hapticImpactLight, hapticSelection } from '@/utils/haptics';
import { goBackOrHome } from '@/utils/navigation';
import { toFormValues } from '@/utils/paymentValues';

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
  const { payments, today, savePayment, deletePayment, restorePayment } =
    usePeriodPayments();

  const [query, setQuery] = useState('');
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [deleted, setDeleted] = useState<PaymentDeletionSnapshot | null>(null);

  const editorCategories = useMemo(() => categoryChoices(payments), [payments]);

  const entries = useMemo<DefinitionEntry[]>(
    () =>
      payments.map((payment) => ({
        payment,
        next: nextDueDate(payment, today),
        monthly: monthlyEquivalent(payment),
      })),
    [payments, today],
  );

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return entries
      .filter((entry) => needle === '' || entry.payment.title.toLowerCase().includes(needle))
      .sort((left, right) =>
        (left.next ?? '9999-12-31').localeCompare(right.next ?? '9999-12-31'),
      );
  }, [entries, query]);

  const totals = useMemo(() => {
    let expenseMonthly = 0;
    let incomeMonthly = 0;
    let paused = 0;
    for (const entry of entries) {
      if (!entry.payment.isActive) {
        paused += 1;
      }
      if (entry.payment.kind === 'income') {
        incomeMonthly += entry.monthly ?? 0;
      } else {
        expenseMonthly += entry.monthly ?? 0;
      }
    }
    return { expenseMonthly, incomeMonthly, paused };
  }, [entries]);

  const dismissUndo = useCallback(() => setDeleted(null), []);

  const togglePause = (payment: Payment) => {
    hapticSelection();
    savePayment(
      { ...toFormValues(payment), isActive: !payment.isActive },
      { id: payment.id },
    );
  };

  const handleDelete = (payment: Payment) => {
    hapticImpactLight();
    const snapshot = deletePayment(payment.id);
    if (snapshot) {
      setDeleted(snapshot);
    }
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
        <View style={styles.header}>
          <Pressable
            onPress={goBackOrHome}
            accessibilityRole="button"
            accessibilityLabel="Назад"
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <ChevronLeft size={20} color={theme.colors.textSecondary} strokeWidth={2.4} />
          </Pressable>
          <Text style={styles.headerTitle}>Все записи</Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.summary}>
            <View style={styles.summaryIcon}>
              <Wallet size={18} color={theme.colors.accent} strokeWidth={2.2} />
            </View>
            <View style={styles.summaryText}>
              <Text style={styles.summaryValue}>
                {formatMoney(Math.round(totals.expenseMonthly))} в месяц
              </Text>
              <Text style={styles.summaryHint}>
                {entries.length}{' '}
                {pluralRu(entries.length, ['определение', 'определения', 'определений'])}
                {totals.paused > 0 ? ` · ${totals.paused} на паузе` : ''}
              </Text>
              {totals.incomeMonthly > 0 ? (
                <Text style={styles.summaryIncome}>
                  + {formatMoney(Math.round(totals.incomeMonthly))} в месяц поступлений
                </Text>
              ) : null}
            </View>
          </View>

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

          {visible.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>
                {entries.length === 0 ? 'Пока нет записей' : 'Ничего не нашлось'}
              </Text>
              <Text style={styles.emptyText}>
                {entries.length === 0
                  ? 'Добавьте платёж или поступление кнопкой «+» в правом нижнем углу'
                  : 'Попробуйте другое название'}
              </Text>
            </View>
          ) : (
            visible.map((entry) => {
              const { payment, next, monthly } = entry;
              const isPaused = !payment.isActive;
              const isIncome = payment.kind === 'income';
              return (
                <View key={payment.id} style={styles.row}>
                  <Pressable
                    onPress={() => {
                      hapticSelection();
                      openEditor(payment);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={[
                      payment.title,
                      isIncome ? 'поступление' : 'платёж',
                      formatScheduleLabel(payment),
                      next ? `ближайшая дата ${formatDayMonth(next)}` : 'дат больше нет',
                      isPaused ? 'на паузе' : null,
                    ]
                      .filter((part): part is string => Boolean(part))
                      .join(', ')}
                    accessibilityHint="Открыть форму"
                    style={({ pressed }) => [styles.rowBody, pressed && styles.rowPressed]}
                  >
                    <View style={styles.rowText}>
                      <View style={styles.titleRow}>
                        <Text style={styles.title} numberOfLines={1}>
                          {payment.title}
                        </Text>
                        {isIncome ? (
                          <View style={styles.incomeBadge}>
                            <Text style={styles.incomeBadgeText}>поступление</Text>
                          </View>
                        ) : null}
                        {isPaused ? (
                          <View style={styles.pauseBadge}>
                            <Text style={styles.pauseBadgeText}>пауза</Text>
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
                        style={[styles.amount, isIncome ? styles.amountIncome : null]}
                        numberOfLines={1}
                      >
                        {formatPaymentAmount(payment)}
                      </Text>
                      {monthly !== null ? (
                        <Text style={styles.monthly}>
                          ≈ {formatMoney(Math.round(monthly))}/мес
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>

                  <Pressable
                    onPress={() => togglePause(payment)}
                    accessibilityRole="button"
                    accessibilityLabel={
                      isPaused ? `Возобновить ${payment.title}` : `Приостановить ${payment.title}`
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
                    onPress={() => handleDelete(payment)}
                    accessibilityRole="button"
                    accessibilityLabel={`Удалить ${payment.title}`}
                    style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                  >
                    <Trash2 size={16} color={theme.colors.danger} strokeWidth={2.2} />
                  </Pressable>
                </View>
              );
            })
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
          categories={editorCategories}
          defaultDate={today}
          onClose={() => setEditor(null)}
          onSubmit={submitEditor}
          onDelete={editor.payment ? deleteFromEditor : null}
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
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    headerTitle: {
      ...typography.headline,
      flex: 1,
      textAlign: 'center',
      fontSize: 18,
      color: theme.colors.textPrimary,
    },
    iconButton: {
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    /** Balances the back button so the title stays centred. */
    headerSpacer: {
      width: MIN_TOUCH,
      height: MIN_TOUCH,
    },
    content: {
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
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
    searchShell: {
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
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      paddingRight: spacing.xxs,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
    },
    rowBody: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.sm,
      paddingLeft: spacing.sm,
      paddingRight: spacing.xxs,
      borderRadius: radius.md,
    },
    rowPressed: {
      backgroundColor: theme.colors.inputFill,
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
