import { router } from 'expo-router';
import {
  ChevronLeft,
  Pause,
  Play,
  Plus,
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

import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { PaymentFormSheet } from '@/components/PaymentFormSheet';
import { UndoSnackbar } from '@/components/UndoSnackbar';
import { usePeriodPayments, type PaymentDeletionSnapshot } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment } from '@/types';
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
import { toFormValues } from '@/utils/paymentValues';

interface DefinitionEntry {
  payment: Payment;
  /** First upcoming due date, `null` when the schedule is over. */
  next: string | null;
  monthly: number | null;
}

export default function AllPaymentsScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { payments, today, savePayment, deletePayment, restorePayment } =
    usePeriodPayments();

  const [query, setQuery] = useState('');
  const [editor, setEditor] = useState<Payment | null>(null);
  const [isCreating, setCreating] = useState(false);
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
    let monthly = 0;
    let paused = 0;
    for (const entry of entries) {
      if (!entry.payment.isActive) {
        paused += 1;
      }
      monthly += entry.monthly ?? 0;
    }
    return { monthly, paused };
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

  return (
    <View style={styles.root}>
      <AmbientBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Назад"
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <ChevronLeft size={20} color={theme.colors.textSecondary} strokeWidth={2.4} />
          </Pressable>
          <Text style={styles.headerTitle}>Все платежи</Text>
          <Pressable
            onPress={() => {
              hapticImpactLight();
              setCreating(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Добавить платёж"
            style={({ pressed }) => [styles.iconButton, styles.addButton, pressed && styles.pressed]}
          >
            <Plus size={20} color={theme.colors.accent} strokeWidth={2.8} />
          </Pressable>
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
                {formatMoney(Math.round(totals.monthly))} в месяц
              </Text>
              <Text style={styles.summaryHint}>
                {entries.length}{' '}
                {pluralRu(entries.length, ['определение', 'определения', 'определений'])}
                {totals.paused > 0 ? ` · ${totals.paused} на паузе` : ''}
              </Text>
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
                {entries.length === 0 ? 'Пока нет платежей' : 'Ничего не нашлось'}
              </Text>
              <Text style={styles.emptyText}>
                {entries.length === 0
                  ? 'Добавьте первый платёж кнопкой «+» в шапке'
                  : 'Попробуйте другое название'}
              </Text>
            </View>
          ) : (
            visible.map((entry) => {
              const { payment, next, monthly } = entry;
              const isPaused = !payment.isActive;
              return (
                <View key={payment.id} style={styles.row}>
                  <Pressable
                    onPress={() => {
                      hapticSelection();
                      setEditor(payment);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={[
                      payment.title,
                      formatScheduleLabel(payment),
                      next ? `ближайшая дата ${formatDayMonth(next)}` : 'дат больше нет',
                      isPaused ? 'на паузе' : null,
                    ]
                      .filter((part): part is string => Boolean(part))
                      .join(', ')}
                    accessibilityHint="Открыть форму платежа"
                    style={({ pressed }) => [styles.rowBody, pressed && styles.rowPressed]}
                  >
                    <View style={styles.rowText}>
                      <View style={styles.titleRow}>
                        <Text style={styles.title} numberOfLines={1}>
                          {payment.title}
                        </Text>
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
                      <Text style={styles.amount} numberOfLines={1}>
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

      {editor || isCreating ? (
        <PaymentFormSheet
          initialPayment={editor}
          categories={editorCategories}
          defaultDate={today}
          onClose={() => {
            setEditor(null);
            setCreating(false);
          }}
          onSubmit={(values) => {
            savePayment(values, editor ? { id: editor.id } : undefined);
            setEditor(null);
            setCreating(false);
          }}
          onDelete={
            editor
              ? () => {
                  handleDelete(editor);
                  setEditor(null);
                }
              : null
          }
        />
      ) : null}

      {deleted ? (
        <UndoSnackbar
          message="Платёж удалён"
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
    addButton: {
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    content: {
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.xxl,
    },
    summary: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radius.lg,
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
