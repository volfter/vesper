import { router, useLocalSearchParams } from 'expo-router';
import {
  MoreVertical,
  Pause,
  Play,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react-native';
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AddEntryFab, type AddEntryChoice } from '@/components/AddEntryFab';
import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { AppIconButton } from '@/components/AppIconButton';
import { AppTextInput } from '@/components/AppTextInput';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { CurrencyFilterButton } from '@/components/CurrencyFilterButton';
import { GlassBackdrop } from '@/components/GlassSurface';
import { IncomeFormSheet } from '@/components/IncomeFormSheet';
import { PaymentFormSheet } from '@/components/PaymentFormSheet';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SegmentedControl } from '@/components/SegmentedControl';
import { UndoSnackbar } from '@/components/UndoSnackbar';
import { useCategories } from '@/hooks/useCategories';
import { usePeriodPayments, type PaymentDeletionSnapshot } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import { MIN_TOUCH, cardSurface, radius, sheetFrame, spacing, typography, useResponsive } from '@/theme';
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
 * Side air of the record plates on a phone. The share is smaller than the
 * screen gutter on purpose: each card is a standalone plate, so the list may
 * reach closer to the edges and hand the difference to the title.
 */
const LIST_GUTTER = 12;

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

/**
 * One spoken line per record. Both card layouts read the same sentence, so the
 * screen reader never hears a different record from the one on screen.
 */
function paymentLabel(payment: Payment, next: string | null): string {
  return [
    payment.title,
    payment.kind === 'income' ? 'Поступление' : 'Платёж',
    formatPaymentAmount(payment),
    formatScheduleLabel(payment),
    next ? `ближайшая дата ${formatDayMonth(next)}` : 'дат больше нет',
    payment.isActive ? null : 'на паузе',
  ]
    .filter((part): part is string => Boolean(part))
    .join(', ');
}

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

interface RowActionsMenuProps {
  /** Name of the record, spoken by both items. */
  title: string;
  isPaused: boolean;
  onTogglePause: () => void;
  onRequestDelete: () => void;
}

/**
 * Narrow-screen stand-in for the two action circles: a single 32 px «⋮» gives
 * the title and the sum back their width, while both actions stay one tap
 * away in a compact card docked above the home indicator.
 */
function RowActionsMenu({
  title,
  isPaused,
  onTogglePause,
  onRequestDelete,
}: RowActionsMenuProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const insets = useSafeAreaInsets();
  const [isOpen, setIsOpen] = useState(false);

  const closeMenu = () => setIsOpen(false);

  const run = (action: () => void) => {
    hapticSelection();
    closeMenu();
    action();
  };

  return (
    <>
      <Pressable
        onPress={() => {
          hapticSelection();
          setIsOpen(true);
        }}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={`Действия: ${title}`}
        accessibilityState={{ expanded: isOpen }}
        style={({ pressed }) => [styles.compactAction, pressed && styles.pressed]}
      >
        <MoreVertical size={16} color={theme.colors.textSecondary} strokeWidth={2.2} />
      </Pressable>

      {/* Only the open row mounts a modal, so a long feed stays light. */}
      {isOpen ? (
        <Modal
          visible
          transparent
          animationType="fade"
          onRequestClose={closeMenu}
          statusBarTranslucent
        >
          <View style={styles.menuRoot}>
            <Pressable
              style={styles.scrim}
              onPress={closeMenu}
              accessibilityRole="button"
              accessibilityLabel="Закрыть меню записи"
            />
            <View
              style={[styles.menuDock, { paddingBottom: spacing.md + insets.bottom }]}
              pointerEvents="box-none"
            >
              <View style={[sheetFrame(responsive, 420), styles.menu]} accessibilityViewIsModal>
                <Text style={styles.menuTitle} numberOfLines={1}>
                  {title}
                </Text>

                <Pressable
                  onPress={() => run(onTogglePause)}
                  accessibilityRole="button"
                  accessibilityLabel={isPaused ? `Возобновить ${title}` : `Приостановить ${title}`}
                  style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}
                >
                  {isPaused ? (
                    <Play
                      size={15}
                      color={theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.paid}
                      strokeWidth={2.2}
                    />
                  ) : (
                    <Pause size={15} color={theme.colors.textSecondary} strokeWidth={2.2} />
                  )}
                  <Text style={styles.menuItemLabel}>
                    {isPaused ? 'Возобновить' : 'Приостановить'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => run(onRequestDelete)}
                  accessibilityRole="button"
                  accessibilityLabel={`Удалить ${title}`}
                  style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}
                >
                  <Trash2 size={15} color={theme.colors.danger} strokeWidth={2.2} />
                  <Text style={[styles.menuItemLabel, styles.menuItemDanger]}>
                    Удалить
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

interface CompactCardProps {
  payment: Payment;
  /** First upcoming due date, `null` when the schedule is over. */
  next: string | null;
  /** Monthly estimate, `null` when the schedule has no flow to average. */
  monthly: number | null;
  onOpen: () => void;
  onTogglePause: () => void;
  onRequestDelete: () => void;
}

/**
 * Phone card: three stacked lines instead of one crowded row. The title gets a
 * line of its own, the whole sum the next one, and the schedule keeps the full
 * card width — so nothing has to be cut with an ellipsis.
 */
function CompactPaymentCard({
  payment,
  next,
  monthly,
  onOpen,
  onTogglePause,
  onRequestDelete,
}: CompactCardProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isPaused = !payment.isActive;
  const isIncome = payment.kind === 'income';

  return (
    <View style={[styles.cardBase, styles.cardCompact]}>
      <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
      <Pressable
        onPress={onOpen}
        onLongPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={paymentLabel(payment, next)}
        accessibilityHint="Открыть форму"
        style={({ pressed }) => [styles.compactBody, pressed && styles.pressed]}
      >
        <View style={styles.compactHead}>
          <Text
            style={[styles.compactTitle, isPaused ? styles.titlePaused : null]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {payment.title}
          </Text>
        </View>

        <View style={styles.compactAmountRow}>
          <Text
            style={[
              styles.compactAmount,
              isIncome ? styles.amountIncome : null,
              isPaused ? styles.amountPaused : null,
            ]}
          >
            {formatPaymentAmount(payment)}
          </Text>
          {isIncome ? (
            <View style={styles.compactIncomeBadge}>
              <Text style={styles.compactIncomeBadgeText}>Поступление</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.compactMetaRow}>
          {isPaused ? (
            <View style={styles.pauseBadge}>
              <Text style={styles.pauseBadgeText}>На паузе</Text>
            </View>
          ) : null}
          <Text style={styles.compactMeta} numberOfLines={2}>
            {formatScheduleLabel(payment)}
            <Text style={styles.metaMuted}> · </Text>
            {next ? formatDayMonth(next) : 'дат больше нет'}
            {monthly !== null && !isMonthlyRecord(payment) ? (
              <>
                <Text style={styles.metaMuted}> · </Text>
                {`≈ ${formatMoney(Math.round(monthly), payment.currency)}/мес`}
              </>
            ) : null}
          </Text>
        </View>
      </Pressable>

      {/* Beside the tappable plate, never inside it: web renders both roles as
          real <button> elements, and a button may not nest another button. */}
      <RowActionsMenu
        title={payment.title}
        isPaused={isPaused}
        onTogglePause={onTogglePause}
        onRequestDelete={onRequestDelete}
      />
    </View>
  );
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
            /** A phone gives the plates 12 px of air instead of the full gutter. */
            { paddingHorizontal: responsive.isWide ? responsive.gutter : LIST_GUTTER },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        >
          <View style={styles.summary}>
            <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
            <View style={styles.summaryIcon}>
              <Wallet
                size={18}
                color={
                  theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.accent
                }
                strokeWidth={2.2}
              />
            </View>
            <View style={styles.summaryText}>
              {/* One line on every tab, so the card keeps a single height. */}
              <Text
                style={styles.summaryValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                {formatCurrencyTotals(summary.monthly)} в месяц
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
            <AppTextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Поиск"
              placeholderTextColor={theme.colors.textMuted}
              accessibilityLabel="Поиск по названию платежа"
              leftIcon={<Search size={16} color={theme.colors.textMuted} strokeWidth={2.2} />}
              surface="glass"
              shape="pill"
              containerStyle={styles.searchShell}
              style={styles.searchInput}
            />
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
                  ? 'Добавь платёж или поступление кнопкой «+» в правом нижнем углу.'
                  : 'Измени фильтр или название, либо добавь запись кнопкой «+».'}
              </Text>
            </View>
          ) : (
            <View style={styles.list}>
              {visible.map((entry) => {
                const { payment, next, monthly } = entry;
                // A phone stacks the record on three lines; a wide screen keeps
                // the single row, where the side space is not scarce.
                if (!responsive.isWide) {
                  return (
                    <CompactPaymentCard
                      key={payment.id}
                      payment={payment}
                      next={next}
                      monthly={monthly}
                      onOpen={() => {
                        hapticSelection();
                        openEditor(payment);
                      }}
                      onTogglePause={() => togglePause(payment)}
                      onRequestDelete={() => requestDelete(payment)}
                    />
                  );
                }
                const isPaused = !payment.isActive;
                const isIncome = payment.kind === 'income';
                return (
                  <View key={payment.id} style={[styles.cardBase, styles.cardWide]}>
                    <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
                    <Pressable
                      onPress={() => {
                        hapticSelection();
                        openEditor(payment);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={paymentLabel(payment, next)}
                      onLongPress={() => openEditor(payment)}
                      accessibilityHint="Открыть форму"
                      style={({ pressed }) => [styles.cardBody, pressed && styles.pressed]}
                    >
                      <View style={styles.rowText}>
                        {/* The title owns the whole first line: badges live below. */}
                        <Text
                          style={[styles.title, isPaused ? styles.titlePaused : null]}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                        >
                          {payment.title}
                        </Text>
                        <View style={styles.metaRow}>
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
                          <Text style={styles.meta}>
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
                      </View>
                      <View style={styles.amountColumn}>
                        <Text
                          style={[
                            styles.amount,
                            isIncome ? styles.amountIncome : null,
                            isPaused ? styles.amountPaused : null,
                          ]}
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
                      <AppIconButton
                        onPress={() => togglePause(payment)}
                        hitSlop={6}
                        accessibilityLabel={
                          isPaused
                            ? `Возобновить ${payment.title}`
                            : `Приостановить ${payment.title}`
                        }
                        size={34}
                        shape="circle"
                        legacyStyle={styles.iconButton}
                        icon={
                          isPaused ? (
                            <Play
                              size={16}
                              color={
                                theme.id === 'light-minimal'
                                  ? theme.colors.textPrimary
                                  : theme.colors.paid
                              }
                              strokeWidth={2.2}
                            />
                          ) : (
                            <Pause size={16} color={theme.colors.textSecondary} strokeWidth={2.2} />
                          )
                        }
                      />

                      <AppIconButton
                        onPress={() => requestDelete(payment)}
                        hitSlop={6}
                        accessibilityLabel={`Удалить ${payment.title}`}
                        variant="destructive"
                        size={34}
                        shape="circle"
                        legacyStyle={styles.iconButton}
                        icon={<Trash2 size={16} color={theme.colors.danger} strokeWidth={2.2} />}
                      />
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
    /** The phone's «⋮»: compact on purpose, `hitSlop` keeps the target at 44. */
    compactAction: {
      width: 32,
      height: 32,
      flexShrink: 0,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    /** Same dim as the filter dropdown: the feed never glares through the menu. */
    scrim: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: theme.colors.overlay,
    },
    menuRoot: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    /** The card sits under the thumb, clear of the home indicator. */
    menuDock: {
      alignItems: 'center',
      paddingHorizontal: spacing.md,
    },
    menu: {
      padding: spacing.xxs,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorder,
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoSheet : theme.colors.sheetSurface,
      ...theme.shadows.card,
    },
    /** Names the record the menu acts on, so two rows never get mixed up. */
    menuTitle: {
      paddingHorizontal: spacing.xs + 2,
      paddingTop: spacing.xxs,
      paddingBottom: spacing.xxs,
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textMuted,
    },
    menuItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.xs + 2,
      borderRadius: theme.controlRadius - 4,
    },
    menuItemPressed: {
      backgroundColor: theme.colors.surfaceAlt,
    },
    menuItemLabel: {
      flex: 1,
      fontSize: 13.5,
      fontWeight: '500',
      color: theme.colors.textPrimary,
    },
    menuItemDanger: {
      color: theme.colors.danger,
    },
    content: {
      gap: spacing.sm,
      paddingBottom: spacing.xxxl + spacing.xxl,
    },
    /**
     * One fixed height for all three tabs: the receipt tab shows two lines and
     * «Все» three, yet the search row, the switch and the list below must not
     * move a pixel when the tab flips.
     */
    summary: {
      height: 96,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      ...cardSurface(theme),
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
      minWidth: 0,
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
      color: theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.paid,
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
      gap: spacing.xs,
    },
    searchInput: {
      flex: 1,
      minWidth: 0,
      fontSize: 14,
    },
    /** Each record is its own plate: an 8 px breather instead of hairlines. */
    list: {
      gap: spacing.xs,
    },
    /** The plate both layouts share: surface, hairline, rounding and padding. */
    cardBase: {
      ...cardSurface(theme),
      paddingHorizontal: 14,
      paddingVertical: spacing.sm,
    },
    /** Wide screens keep the single row: text, sum and the two circles. */
    cardWide: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    /** Phone: the text plate and the «⋮» are siblings, so neither nests the other. */
    cardCompact: {
      flexDirection: 'row',
      alignItems: 'flex-start',
    },
    /**
     * A phone stacks the record on three lines, so the title, the sum and the
     * schedule each get the whole card width and none of them needs an
     * ellipsis. The right inset keeps the title clear of the «⋮».
     */
    compactBody: {
      flex: 1,
      minWidth: 0,
      paddingRight: spacing.xs,
    },
    /** Line 1 keeps the «⋮» height, so the title stays centred beside it. */
    compactHead: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 32,
    },
    compactTitle: {
      flex: 1,
      minWidth: 0,
      fontSize: 16,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    /** Line 2: the whole sum, with the receipt badge right after it. */
    compactAmountRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      marginTop: spacing.xxs,
    },
    compactAmount: {
      flexShrink: 1,
      fontSize: 17,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    compactIncomeBadge: {
      flexShrink: 0,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: theme.colors.paidBorder,
      backgroundColor: theme.colors.paidSoft,
    },
    compactIncomeBadgeText: {
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 0.3,
      color: theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.paid,
    },
    /** Line 3: the schedule keeps the full width, two lines at most. */
    compactMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xxs,
      marginTop: 6,
    },
    compactMeta: {
      flex: 1,
      minWidth: 0,
      fontSize: 13,
      color: theme.colors.textSecondary,
    },
    /** Everything but the action button: the whole plate opens the form. */
    cardBody: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minWidth: 0,
    },
    /** Two 34 px circles side by side on wide screens. */
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      flexShrink: 0,
    },
    rowText: {
      flex: 1,
      minWidth: 0,
      gap: 3,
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
    /** Badges share the second line with the schedule, never the title's. */
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xxs,
    },
    pauseBadge: {
      flexShrink: 0,
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: radius.xs,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    pauseBadgeText: {
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 0.3,
      color: theme.colors.textMuted,
    },
    incomeBadge: {
      flexShrink: 0,
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: radius.xs,
      borderWidth: 1,
      borderColor: theme.colors.paidBorder,
      backgroundColor: theme.colors.paidSoft,
    },
    incomeBadgeText: {
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 0.3,
      color: theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.paid,
    },
    /** The schedule fills whatever the badges leave on the second line. */
    meta: {
      ...typography.caption,
      flex: 1,
      minWidth: 0,
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    metaMuted: {
      color: theme.colors.textMuted,
    },
    /**
     * The sum keeps its full width: a truncated `± …` tail is worse than a
     * shorter title, so the title yields first and the sum never shrinks.
     */
    amountColumn: {
      alignItems: 'flex-end',
      gap: 2,
      flexShrink: 1,
    },
    amount: {
      fontSize: 13.5,
      fontWeight: '700',
      color: theme.colors.textPrimary,
      textAlign: 'right',
    },
    amountIncome: {
      color: theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.paid,
    },
    /** Paused sums step back with the title instead of shouting the amount. */
    amountPaused: {
      color: theme.colors.textMuted,
    },
    monthly: {
      fontSize: 10.5,
      color: theme.colors.textMuted,
      textAlign: 'right',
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
