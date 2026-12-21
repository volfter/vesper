import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { DEMO_PAYMENTS, DEMO_USER_ID, DEMO_WORKSPACE_ID } from '@/data/mockData';
import { useAuth } from '@/hooks/useAuth';
import { usePaymentSync, type PaymentSync, type SyncSnapshot } from '@/hooks/usePaymentSync';
import { useSettings } from '@/hooks/useSettings';
import { rekeyPaymentIds } from '@/lib/ids';
import { assertWorkspaceBinding } from '@/lib/cloudMerge';
import {
  loadDemoFlag,
  loadOccurrenceAmounts,
  loadOnboardingFlags,
  loadPaidRegistry,
  loadPayments,
  loadPeriod,
  saveDemoFlag,
  saveOccurrenceAmounts,
  saveOnboardingFlags,
  savePaidRegistry,
  savePayments,
  savePeriod,
  type AmountRegistry,
  type ExportBundle,
  type OnboardingFlags,
  type PaidOverride,
  type PaidRegistry,
  type StoredPeriod,
} from '@/storage/localStore';
import { normalizeReminderTime } from '@/storage/settingsStore';
import {
  markAllPaymentsDirty,
  markPaymentDeleted,
  markPaymentDirty,
  markPaymentsReplaced,
  markOccurrenceDirty,
  markOccurrencesDirty,
  rekeySyncEntries,
} from '@/storage/syncStore';
import type { Currency, Payment, PaymentFormValues } from '@/types';
import { normalizeCurrency, roundMoney } from '@/utils/format';
import { normalizeReminderMoment } from '@/utils/paymentValues';
import { rescheduleReminders } from '@/utils/reminders';
import { isUUID, randomUUID } from '@/utils/uuid';
import {
  DEFAULT_PERIOD_DAYS,
  daysBetween,
  inclusiveDays,
  periodEnd,
  scheduleIncomeAroundToday,
  scheduleIncomeSequence,
  scheduleOverdue,
  schedulePayments,
  shiftISODate,
  summarizeOccurrences,
  todayISO,
  type DateRange,
  type OccurrenceSummary,
  type ScheduledPayment,
} from '@/utils/dateEngine';

/** Scheduled receipt with its resolved amount, shown by the stats card. */
export interface NextIncome {
  payment: Payment;
  currency: Currency;
  dueDate: string;
  /** Declared sum; `null` when the receipt is an amountless "Зачисление". */
  amount: number | null;
}

/** Receipts landing inside the active period, summed per currency. */
export interface PeriodIncome {
  /** Priced receipts of the window, grouped by currency. */
  totals: Partial<Record<Currency, number>>;
}

export interface SavePaymentOptions {
  /** Existing payment to update; omit to create a new one. */
  id?: string;
}

/** Everything needed to bring a deleted payment back (#19). */
export interface PaymentDeletionSnapshot {
  payment: Payment;
  paid: PaidRegistry;
  amounts: AmountRegistry;
}

export interface PeriodState {
  today: string;
  range: DateRange;
  startDate: string;
  endDate: string;
  /** True once the user moved the start away from today. */
  isStartShifted: boolean;
  /** Date picked in view mode, `null` shows the whole period. */
  selectedDate: string | null;
  payments: readonly Payment[];
  /** All occurrences inside the period, charges and receipts alike. */
  rows: ScheduledPayment[];
  /** `rows` narrowed to `selectedDate` when a day is picked. */
  visibleRows: ScheduledPayment[];
  /** Nearest income from today on, kept out of the expense totals. */
  nextIncome: NextIncome | null;
  /** Most recent income strictly before today. */
  lastIncome: NextIncome | null;
  /** Nearest receipts from today on, soonest first: window presets read it. */
  upcomingIncomes: NextIncome[];
  /** Money in over the period, kept out of the expense summary. */
  periodIncome: PeriodIncome;
  /** Window charges only: the carried-over tail has its own `overdueSummary`. */
  summary: OccurrenceSummary;
  /** Unpaid charges dated before the window, paused debts included. */
  overdueSummary: OccurrenceSummary;
  /** Inclusive day count of the period (#11). */
  remainingDays: number;
  isHydrated: boolean;
  /** Stored list is still the seeded demo workspace (#13). */
  isDemoData: boolean;
  hints: OnboardingFlags;
  selectDate: (iso: string) => void;
  clearSelectedDate: () => void;
  setPeriod: (start: string, end: string) => void;
  resetToToday: () => void;
  togglePaid: (occurrenceId: string) => void;
  /** Applies stored paid flags and confirmed sums to a scheduled row. */
  withOverrides: (row: ScheduledPayment) => ScheduledPayment;
  /** Direct override write, used by undo (#19). */
  setPaidOverride: (occurrenceId: string, override: PaidOverride | null) => void;
  /** Confirmed sum of one occurrence, edited outside the payment form (#10). */
  setOccurrenceAmount: (occurrenceId: string, amount: number | null) => void;
  savePayment: (values: PaymentFormValues, options?: SavePaymentOptions) => void;
  /** Renames the tab and every payment filed under it. */
  renameCategory: (from: string, to: string) => void;
  /** Drops the tab; its payments fall back to "Без категории". */
  clearCategory: (name: string) => void;
  deletePayment: (paymentId: string) => PaymentDeletionSnapshot | null;
  restorePayment: (snapshot: PaymentDeletionSnapshot) => void;
  clearDemo: () => void;
  markHintShown: (hint: keyof OnboardingFlags) => void;
  /** Replace everything from an import/sync bundle and mark it for push. */
  applyBundle: (bundle: ExportBundle) => Promise<void>;
  /** Re-read storage after an external write (sync pull). */
  reloadFromStorage: () => Promise<void>;
  /** Cloud status, workspace and manual sync actions (#7). */
  sync: PaymentSync;
  /** Upload local/demo records into the personal cloud workspace (#7). */
  migrateLocalToCloud: () => void;
}

interface DataState {
  payments: Payment[];
  range: DateRange;
  paid: PaidRegistry;
  amounts: AmountRegistry;
  isDemoData: boolean;
}

function defaultRangeEnd(today: string): string {
  // Same inclusive rule as the period presets: 14 days, not 14 days ahead.
  return periodEnd(today, DEFAULT_PERIOD_DAYS);
}

function createPaymentId(): string {
  // Supabase stores ids as uuid, so every new record is born cloud-ready.
  return randomUUID();
}

/** Drops every registry entry that belongs to a deleted payment. */
function purgeKeys<T>(registry: Record<string, T>, prefix: string): Record<string, T> {
  let changed = false;
  const next: Record<string, T> = {};
  for (const [key, value] of Object.entries(registry)) {
    if (key.startsWith(prefix)) {
      changed = true;
      continue;
    }
    next[key] = value;
  }
  return changed ? next : registry;
}

/**
 * Supabase stores ids as uuid. Demo fixtures and older JSON exports carry
 * readable ids, so they are re-keyed before they can reach the cloud, with
 * every occurrence override following its payment.
 */
function clampDayOfMonth(day: number | null): number | null {
  if (day === null) {
    return null;
  }
  return Math.min(31, Math.max(1, Math.trunc(day)));
}

const DEMO_IDS = new Set(DEMO_PAYMENTS.map((payment) => payment.id));

const PeriodContext = createContext<PeriodState | null>(null);

/**
 * Single source of truth for payments, period and per-occurrence overrides,
 * shared by every screen. The schedule is always recomputed from the pure
 * date engine; only user decisions are persisted.
 */
export function PaymentsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { settings, isLoaded: settingsLoaded } = useSettings();
  const { remindersEnabled, reminderTime } = settings;
  const [today, setToday] = useState(todayISO);
  const [data, setData] = useState<DataState>(() => ({
    payments: [],
    range: { start: todayISO(), end: defaultRangeEnd(todayISO()) },
    paid: {},
    amounts: {},
    isDemoData: false,
  }));
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  /**
   * Visible window of the home screen: a day picked outside the stored period
   * widens it only for as long as the day filter stays on, so the feed never
   * opens on an empty window and clearing the chip returns the original period.
   */
  const range = useMemo<DateRange>(() => {
    if (selectedDate === null) {
      return data.range;
    }
    if (selectedDate < data.range.start) {
      return { start: selectedDate, end: data.range.end };
    }
    if (selectedDate > data.range.end) {
      return { start: data.range.start, end: selectedDate };
    }
    return data.range;
  }, [data.range, selectedDate]);
  const [isHydrated, setHydrated] = useState(false);
  const [hints, setHints] = useState<OnboardingFlags>({
    rangeHintShown: false,
    rowEditHintShown: false,
  });

  const dataRef = useRef(data);
  const todayRef = useRef(today);

  // Callbacks read the latest state through refs; mirroring happens in an
  // effect because writing refs during render is not allowed.
  useEffect(() => {
    dataRef.current = data;
    todayRef.current = today;
  }, [data, today]);

  const loadSnapshot = useCallback(async () => {
    const [payments, period, paid, amounts, demoFlag, hints] = await Promise.all([
      loadPayments(),
      loadPeriod(),
      loadPaidRegistry(),
      loadOccurrenceAmounts(),
      loadDemoFlag(),
      loadOnboardingFlags(),
    ]);
    return { payments, period, paid, amounts, demoFlag, hints };
  }, []);

  const applySnapshot = useCallback(
    (snapshot: {
      payments: Payment[] | null;
      period: StoredPeriod | null;
      paid: PaidRegistry;
      amounts: AmountRegistry;
      demoFlag: boolean;
      hints: OnboardingFlags;
    }) => {
      const start = todayISO();
      let range: DateRange = { start, end: defaultRangeEnd(start) };
      if (
        snapshot.period?.start &&
        snapshot.period.end &&
        snapshot.period.start <= snapshot.period.end
      ) {
        range = { start: snapshot.period.start, end: snapshot.period.end };
      } else if (snapshot.period?.end) {
        range = {
          start,
          end: snapshot.period.end >= start ? snapshot.period.end : defaultRangeEnd(start),
        };
      }

      // One batched write: no intermediate frame with default or demo data (#17).
      // Stored legacy ids are re-keyed here so the very first push is valid.
      const storedPayments = snapshot.payments ?? [];
      let normalized: { payments: Payment[]; paid: PaidRegistry; amounts: AmountRegistry };
      if (snapshot.demoFlag) {
        // Demo fixtures keep their readable ids: they are never uploaded.
        normalized = { payments: storedPayments, paid: snapshot.paid, amounts: snapshot.amounts };
      } else {
        const rekeyed = rekeyPaymentIds(storedPayments, snapshot.paid, snapshot.amounts);
        normalized = { payments: rekeyed.payments, paid: rekeyed.paid, amounts: rekeyed.amounts };
        if (rekeyed.changed) {
          // One-time migration at load: the queue may still address the slugs.
          void rekeySyncEntries(rekeyed.remap);
        }
      }
      setData({
        payments: normalized.payments,
        range,
        paid: normalized.paid,
        amounts: normalized.amounts,
        isDemoData: snapshot.demoFlag,
      });
      setHints(snapshot.hints);
      setToday(start);
      todayRef.current = start;
      setHydrated(true);
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    loadSnapshot().then((snapshot) => {
      if (!cancelled) {
        applySnapshot(snapshot);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [applySnapshot, loadSnapshot]);

  /**
   * Re-stamps local records with the cloud workspace id and re-keys legacy
   * ids to uuid. Returns the stamped data so the sync engine can merge against
   * it without waiting for a React commit.
   */
  const bindWorkspace = useCallback(
    (workspaceId: string, userId: string, explicitTransfer = false): SyncSnapshot | null => {
      const current = dataRef.current;
      if (!explicitTransfer) assertWorkspaceBinding(current.payments, workspaceId);
      const rekeyed = rekeyPaymentIds(current.payments, current.paid, current.amounts);
      let changed = rekeyed.changed;

      const adopted = new Set<string>();
      const payments = rekeyed.payments.map((payment) => {
        if (payment.workspaceId === workspaceId) {
          return payment;
        }
        changed = true;
        adopted.add(payment.id);
        return { ...payment, workspaceId, userId };
      });

      if (!changed) {
        return null;
      }

      if (rekeyed.changed) {
        void rekeySyncEntries(rekeyed.remap);
      }
      void markAllPaymentsDirty(rekeyed.changed ? payments.map((payment) => payment.id) : [...adopted]);
      const adoptedOccurrence = (id: string) => adopted.has(id.slice(0, id.lastIndexOf('@')));
      void markOccurrencesDirty(
        Object.keys(rekeyed.paid).filter(adoptedOccurrence),
        Object.keys(rekeyed.amounts).filter(adoptedOccurrence),
      );

      const stamped: SyncSnapshot = {
        payments,
        paid: rekeyed.paid,
        amounts: rekeyed.amounts,
      };
      dataRef.current = { ...current, ...stamped };
      setData((state) => ({ ...state, ...stamped }));
      return stamped;
    },
    [],
  );

  /** The cloud snapshot is already merged; adopt it without re-marking dirty. */
  const applyRemote = useCallback((next: SyncSnapshot) => {
    // Mirror into the ref right away: a pass launched right after a conflict
    // resolution must not bind the cleared guest snapshot.
    dataRef.current = {
      ...dataRef.current,
      payments: next.payments,
      paid: next.paid,
      amounts: next.amounts,
      isDemoData: false,
    };
    setData((state) => ({
      ...state,
      payments: next.payments,
      paid: next.paid,
      amounts: next.amounts,
      isDemoData: false,
    }));
  }, []);

  const sync = usePaymentSync({
    userId: user?.id ?? null,
    syncEnabled: settings.syncEnabled,
    isHydrated,
    isDemoData: data.isDemoData,
    data: { payments: data.payments, paid: data.paid, amounts: data.amounts },
    applyRemote,
    bindWorkspace,
  });

  /**
   * Re-reads the calendar day and keeps an untouched window anchored to it,
   * so the header and the schedule never keep yesterday (#2, #17).
   */
  const refreshToday = useCallback(() => {
    const previous = todayRef.current;
    const next = todayISO();
    if (next === previous) {
      return;
    }
    const delta = daysBetween(previous, next);
    todayRef.current = next;
    setToday(next);
    setData((current) =>
      current.range.start === previous
        ? { ...current, range: { start: next, end: shiftISODate(current.range.end, delta) } }
        : current,
    );
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshToday();
      }
    });
    // A timer covers the app being left open across midnight.
    const timer = setInterval(refreshToday, 60_000);
    return () => {
      subscription.remove();
      clearInterval(timer);
    };
  }, [refreshToday]);

  useEffect(() => {
    if (isHydrated) {
      void savePayments(data.payments);
    }
  }, [data.payments, isHydrated]);

  useEffect(() => {
    if (isHydrated) {
      void savePeriod(data.range);
    }
  }, [data.range, isHydrated]);

  useEffect(() => {
    if (isHydrated) {
      void savePaidRegistry(data.paid);
    }
  }, [data.paid, isHydrated]);

  useEffect(() => {
    if (isHydrated && settingsLoaded) {
      // Use live facts immediately, including offline toggles and undo, without
      // waiting for storage writes or requiring the home screen to be mounted.
      void rescheduleReminders(data.payments, { remindersEnabled, reminderTime }, data.paid);
    }
  }, [data.payments, data.paid, isHydrated, settingsLoaded, remindersEnabled, reminderTime]);

  useEffect(() => {
    if (isHydrated) {
      void saveOccurrenceAmounts(data.amounts);
    }
  }, [data.amounts, isHydrated]);

  const selectDate = useCallback((iso: string) => {
    setSelectedDate((current) => (current === iso ? null : iso));
  }, []);

  const clearSelectedDate = useCallback(() => setSelectedDate(null), []);

  const setPeriod = useCallback((start: string, end: string) => {
    setData((current) => {
      const next: DateRange = start <= end ? { start, end } : { start: end, end: start };
      if (next.start === current.range.start && next.end === current.range.end) {
        return current;
      }
      return { ...current, range: next };
    });
  }, []);

  const resetToToday = useCallback(() => {
    setData((current) => {
      const start = todayISO();
      const end =
        current.range.end >= start ? current.range.end : defaultRangeEnd(start);
      if (current.range.start === start && current.range.end === end) {
        return current;
      }
      return { ...current, range: { start, end } };
    });
  }, []);

  const setPaidOverride = useCallback((occurrenceId: string, override: PaidOverride | null) => {
    void markOccurrenceDirty(occurrenceId, 'paid');
    setData((current) => {
      const paid: PaidRegistry = { ...current.paid };
      if (override === null) {
        delete paid[occurrenceId];
      } else {
        paid[occurrenceId] = override;
      }
      return { ...current, paid };
    });
  }, []);

  const togglePaid = useCallback((occurrenceId: string) => {
    void markOccurrenceDirty(occurrenceId, 'paid');
    setData((current) => {
      const paid: PaidRegistry = { ...current.paid };
      if (paid[occurrenceId]?.isPaid) {
        delete paid[occurrenceId];
      } else {
        paid[occurrenceId] = { isPaid: true, paidAt: new Date().toISOString() };
      }
      return { ...current, paid };
    });
  }, []);

  const setOccurrenceAmount = useCallback((occurrenceId: string, amount: number | null) => {
    void markOccurrenceDirty(occurrenceId, 'amount');
    setData((current) => {
      const amounts: AmountRegistry = { ...current.amounts };
      if (amount === null) {
        delete amounts[occurrenceId];
      } else {
        amounts[occurrenceId] = amount;
      }
      return { ...current, amounts };
    });
  }, []);

  const savePayment = useCallback(
    (values: PaymentFormValues, options: SavePaymentOptions = {}) => {
      const id = options.id ?? createPaymentId();
      const existing = dataRef.current.payments.find((payment) => payment.id === id);
      const next: Payment = {
        id,
        workspaceId:
          existing?.workspaceId ?? sync.workspaceId ?? (user ? `ws_${user.id}` : DEMO_WORKSPACE_ID),
        userId: existing?.userId ?? user?.id ?? DEMO_USER_ID,
        kind: values.kind,
        title: values.title.trim(),
        category: values.category?.trim() || undefined,
        amount: values.amount,
        currency: normalizeCurrency(values.currency),
        variance: values.variance,
        isApproximate: values.isApproximate,
        scheduleType: values.scheduleType,
        intervalValue:
          values.scheduleType === 'interval'
            ? Math.max(1, Math.trunc(values.intervalValue) || 1)
            : 1,
        intervalUnit: values.scheduleType === 'interval' ? values.intervalUnit : 'month',
        dayOfMonth:
          values.scheduleType === 'monthly_date' ? clampDayOfMonth(values.dayOfMonth) : null,
        startDate: values.startDate,
        endDate: values.scheduleType === 'once' ? null : values.endDate,
        // Pause survives editing (#12): the form owns the switch.
        isActive: values.isActive,
        remindOnDate: values.remindOnDate,
        // Per-payment reminders (#41): off unless the form says otherwise.
        remindEnabled: values.remindEnabled ?? existing?.remindEnabled ?? false,
        remindDaysBefore: Math.min(
          30,
          Math.max(1, Math.trunc(values.remindDaysBefore ?? existing?.remindDaysBefore ?? 3) || 3),
        ),
        // Per-record clock: a malformed value falls back to the settings time.
        remindTime:
          typeof values.remindTime === 'string'
            ? normalizeReminderTime(values.remindTime) ?? existing?.remindTime
            : existing?.remindTime,
        // «Своё» stores an absolute moment; presets clear it.
        remindAt: normalizeReminderMoment(values.remindAt) ?? undefined,
        updatedAt: new Date().toISOString(),
      };

      void markPaymentDirty(id);
      setData((current) => {
        const index = current.payments.findIndex((payment) => payment.id === id);
        if (index === -1) {
          return { ...current, payments: [...current.payments, next] };
        }
        const copy = current.payments.slice();
        copy[index] = next;
        return { ...current, payments: copy };
      });
    },
    [user, sync.workspaceId],
  );

  /** Renames a tab: every payment filed under the old name moves with it. */
  const renameCategory = useCallback((from: string, to: string) => {
    const source = from.trim();
    const target = to.trim();
    if (source === '' || target === '' || source === target) {
      return;
    }
    const affected = dataRef.current.payments.filter(
      (payment) => payment.category?.trim() === source,
    );
    if (affected.length === 0) {
      return;
    }
    const updatedAt = new Date().toISOString();
    for (const payment of affected) {
      void markPaymentDirty(payment.id);
    }
    setData((current) => ({
      ...current,
      payments: current.payments.map((payment) =>
        payment.category?.trim() === source ? { ...payment, category: target, updatedAt } : payment,
      ),
    }));
  }, []);

  /** Deletes a tab: affected payments return to "Без категории". */
  const clearCategory = useCallback((name: string) => {
    const source = name.trim();
    if (source === '') {
      return;
    }
    const affected = dataRef.current.payments.filter(
      (payment) => payment.category?.trim() === source,
    );
    if (affected.length === 0) {
      return;
    }
    const updatedAt = new Date().toISOString();
    for (const payment of affected) {
      void markPaymentDirty(payment.id);
    }
    setData((current) => ({
      ...current,
      payments: current.payments.map((payment) =>
        payment.category?.trim() === source
          ? { ...payment, category: undefined, updatedAt }
          : payment,
      ),
    }));
  }, []);

  const deletePayment = useCallback((paymentId: string): PaymentDeletionSnapshot | null => {
    const current = dataRef.current;
    const payment = current.payments.find((item) => item.id === paymentId);
    if (!payment) {
      return null;
    }
    const prefix = `${paymentId}@`;
    const snapshot: PaymentDeletionSnapshot = {
      payment,
      paid: Object.fromEntries(
        Object.entries(current.paid).filter(([key]) => key.startsWith(prefix)),
      ),
      amounts: Object.fromEntries(
        Object.entries(current.amounts).filter(([key]) => key.startsWith(prefix)),
      ),
    };

    void markPaymentDeleted(paymentId);
    setData((state) => ({
      ...state,
      payments: state.payments.filter((item) => item.id !== paymentId),
      paid: purgeKeys(state.paid, prefix),
      amounts: purgeKeys(state.amounts, prefix),
    }));
    return snapshot;
  }, []);

  const restorePayment = useCallback((snapshot: PaymentDeletionSnapshot) => {
    void markPaymentDirty(snapshot.payment.id);
    void markOccurrencesDirty(Object.keys(snapshot.paid), Object.keys(snapshot.amounts));
    setData((current) => ({
      ...current,
      payments: current.payments.some((item) => item.id === snapshot.payment.id)
        ? current.payments
        : [...current.payments, snapshot.payment],
      paid: { ...current.paid, ...snapshot.paid },
      amounts: { ...current.amounts, ...snapshot.amounts },
    }));
  }, []);

  const clearDemo = useCallback(() => {
    void saveDemoFlag(false);
    for (const id of DEMO_IDS) {
      // Legacy fixture ids were never in the cloud: nothing to tombstone.
      if (isUUID(id)) {
        void markPaymentDeleted(id);
      }
    }
    setData((current) => {
      let paid = current.paid;
      let amounts = current.amounts;
      for (const id of DEMO_IDS) {
        paid = purgeKeys(paid, `${id}@`);
        amounts = purgeKeys(amounts, `${id}@`);
      }
      return {
        ...current,
        payments: current.payments.filter((payment) => !DEMO_IDS.has(payment.id)),
        paid,
        amounts,
        isDemoData: false,
      };
    });
  }, []);

  const markHintShown = useCallback((hint: keyof OnboardingFlags) => {
    setHints((current) => {
      if (current[hint]) {
        return current;
      }
      const next = { ...current, [hint]: true };
      void saveOnboardingFlags(next);
      return next;
    });
  }, []);

  const applyBundle = useCallback(async (bundle: ExportBundle) => {
    const current = dataRef.current;
    const rekeyed = rekeyPaymentIds(bundle.payments, bundle.paid, bundle.amounts);
    if (rekeyed.changed) {
      // An old export still carries slug ids: migrate the queue with them.
      void rekeySyncEntries(rekeyed.remap);
    }
    const replacement = markPaymentsReplaced(
      current.isDemoData ? [] : current.payments.map((payment) => rekeyed.remap.get(payment.id) ?? payment.id),
      rekeyed.payments.map((payment) => payment.id),
    );
    // Only explicitly imported records and known local clears become edits.
    const importedIds = new Set(rekeyed.payments.map((payment) => payment.id));
    const importedOccurrence = (id: string) => importedIds.has(id.slice(0, id.lastIndexOf('@')));
    const occurrences = markOccurrencesDirty(
      [...new Set([...Object.keys(current.paid), ...Object.keys(rekeyed.paid)])].filter(importedOccurrence),
      [...new Set([...Object.keys(current.amounts), ...Object.keys(rekeyed.amounts)])].filter(importedOccurrence),
    );
    const next = {
      ...current,
      payments: rekeyed.payments,
      paid: rekeyed.paid,
      amounts: rekeyed.amounts,
      range: bundle.period ?? current.range,
      isDemoData: false,
    };
    dataRef.current = next;
    setData(next);
    await Promise.all([replacement, occurrences, saveDemoFlag(false)]);
  }, []);

  const reloadFromStorage = useCallback(async () => {
    applySnapshot(await loadSnapshot());
  }, [applySnapshot, loadSnapshot]);

  const migrateLocalToCloud = useCallback(() => {
    const workspaceId = sync.workspaceId;
    if (!user || !workspaceId) {
      return;
    }
    void saveDemoFlag(false);
    setData((state) => ({ ...state, isDemoData: false }));
    // Binds (and re-keys) every local record and queues it for upload.
    bindWorkspace(workspaceId, user.id);
    void sync.markAllDirty();
    sync.syncNow();
  }, [bindWorkspace, sync, user]);

  /** True for occurrences the user already settled, used by the tail queries. */
  const isPaidOccurrence = useCallback(
    (occurrenceId: string) => data.paid[occurrenceId]?.isPaid === true,
    [data.paid],
  );

  /** Applies the local paid/amount overrides to a scheduled row. */
  const withOverrides = useCallback(
    ({ payment, occurrence }: ScheduledPayment): ScheduledPayment => {
      const paidOverride = data.paid[occurrence.id];
      const confirmedAmount = data.amounts[occurrence.id];
      if (!paidOverride && confirmedAmount === undefined) {
        return { payment, occurrence };
      }
      return {
        payment,
        occurrence: {
          ...occurrence,
          isPaid: paidOverride?.isPaid ?? occurrence.isPaid,
          paidAt: paidOverride?.paidAt ?? occurrence.paidAt,
          actualAmount: confirmedAmount ?? occurrence.actualAmount,
        },
      };
    },
    [data.paid, data.amounts],
  );

  /** Every occurrence of the visible window, receipts included: the calendar shows both. */
  const periodRows = useMemo(
    () => schedulePayments(data.payments, range).map(withOverrides),
    [data.payments, range, withOverrides],
  );

  /**
   * Charges only: income is money in, so it never becomes a debt and never
   * joins the "осталось оплатить" tail queries or the period totals.
   */
  const expensePayments = useMemo(
    () => data.payments.filter((payment) => payment.kind !== 'income'),
    [data.payments],
  );

  /**
   * Unpaid charges behind the period start (#21). The window itself is not
   * widened: these rows are an extra selection appended to the feed, so the
   * header, the summary window and `refreshToday` keep their behaviour while a
   * debt can no longer drop out of sight when "today" advances.
   */
  const overdueRows = useMemo(
    () => scheduleOverdue(expensePayments, range, today, isPaidOccurrence).map(withOverrides),
    [expensePayments, range, today, isPaidOccurrence, withOverrides],
  );

  /** Charges of the window itself: receipts never join the debt totals. */
  const periodExpenseRows = useMemo(
    () => periodRows.filter(({ payment }) => payment.kind !== 'income'),
    [periodRows],
  );

  /** The feed is charges only: receipts live in the stats card and the calendar. */
  const rows = useMemo(
    () => [...overdueRows, ...periodExpenseRows],
    [overdueRows, periodExpenseRows],
  );

  const visibleRows = useMemo(() => {
    if (selectedDate === null) {
      return rows;
    }
    return rows.filter((row) => row.occurrence.dueDate === selectedDate);
  }, [rows, selectedDate]);

  /** Window totals only: the tail before `range.start` is reported separately. */
  const summary = useMemo(
    () => summarizeOccurrences(periodExpenseRows, today),
    [periodExpenseRows, today],
  );

  /** Carried-over debts before the window; paused records still owe history. */
  const overdueSummary = useMemo(
    () => summarizeOccurrences(overdueRows, today, { includeInactive: true }),
    [overdueRows, today],
  );

  /** Scheduled row with its confirmed sum and currency, ready for the UI. */
  const resolveIncome = useCallback(
    (row: ScheduledPayment | null): NextIncome | null => {
      if (!row) return null;
      const { payment, occurrence } = withOverrides(row);
      return {
        payment,
        currency: normalizeCurrency(payment.currency),
        dueDate: occurrence.dueDate,
        amount: occurrence.actualAmount ?? payment.amount,
      };
    },
    [withOverrides],
  );

  /**
   * Nearest receipt still ahead of the user, starting today. It is resolved
   * apart from `rows` on purpose: the stats card must never mix money in with
   * the remaining expense total.
   */
  const { nextIncome, lastIncome } = useMemo(() => {
    const neighbors = scheduleIncomeAroundToday(data.payments, today);
    return {
      nextIncome: resolveIncome(neighbors.nextIncome),
      lastIncome: resolveIncome(neighbors.lastIncome),
    };
  }, [data.payments, resolveIncome, today]);

  /**
   * The receipts right after today, soonest first. Two of them are enough for
   * the "до/между поступлениями" presets and for the plate under the stats.
   */
  const upcomingIncomes = useMemo(
    () =>
      scheduleIncomeSequence(data.payments, today)
        .map((row) => resolveIncome(row))
        .filter((income): income is NextIncome => income !== null),
    [data.payments, resolveIncome, today],
  );

  /**
   * Receipts of the selected window. They stay apart from `summary`, so money
   * in is never read as a remaining debt or a paid share.
   */
  const periodIncome = useMemo<PeriodIncome>(() => {
    const totals: Partial<Record<Currency, number>> = {};
    for (const { payment, occurrence } of periodRows) {
      if (payment.kind !== 'income') continue;
      const amount = occurrence.actualAmount ?? payment.amount;
      if (amount === null) continue;
      const currency = normalizeCurrency(payment.currency);
      totals[currency] = roundMoney((totals[currency] ?? 0) + amount);
    }
    return { totals };
  }, [periodRows]);

  const value = useMemo<PeriodState>(
    () => ({
      today,
      range,
      startDate: range.start,
      endDate: range.end,
      isStartShifted: range.start !== today,
      selectedDate,
      payments: data.payments,
      rows,
      visibleRows,
      nextIncome,
      lastIncome,
      upcomingIncomes,
      periodIncome,
      summary,
      overdueSummary,
      remainingDays: inclusiveDays(range.start, range.end),
      isHydrated,
      isDemoData: data.isDemoData,
      hints,
      selectDate,
      clearSelectedDate,
      setPeriod,
      resetToToday,
      togglePaid,
      withOverrides,
      setPaidOverride,
      setOccurrenceAmount,
      savePayment,
      renameCategory,
      clearCategory,
      deletePayment,
      restorePayment,
      clearDemo,
      markHintShown,
      applyBundle,
      reloadFromStorage,
      sync,
      migrateLocalToCloud,
    }),
    [
      today,
      data,
      range,
      selectedDate,
      rows,
      visibleRows,
      nextIncome,
      lastIncome,
      upcomingIncomes,
      periodIncome,
      summary,
      overdueSummary,
      isHydrated,
      hints,
      selectDate,
      clearSelectedDate,
      setPeriod,
      resetToToday,
      togglePaid,
      withOverrides,
      setPaidOverride,
      setOccurrenceAmount,
      savePayment,
      renameCategory,
      clearCategory,
      deletePayment,
      restorePayment,
      clearDemo,
      markHintShown,
      applyBundle,
      reloadFromStorage,
      sync,
      migrateLocalToCloud,
    ],
  );

  return <PeriodContext.Provider value={value}>{children}</PeriodContext.Provider>;
}

export function usePeriodPayments(): PeriodState {
  const context = useContext(PeriodContext);
  if (!context) {
    throw new Error('usePeriodPayments must be used inside PaymentsProvider');
  }
  return context;
}
