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

/** Запланированное поступление с итоговой суммой, его показывает карточка статистики. */
export interface NextIncome {
  payment: Payment;
  currency: Currency;
  dueDate: string;
  /** Заявленная сумма; `null`, когда у поступления нет суммы («Зачисление»). */
  amount: number | null;
}

/** Поступления внутри активного периода, суммы по валютам. */
export interface PeriodIncome {
  /** Поступления окна с суммой, сгруппированные по валютам. */
  totals: Partial<Record<Currency, number>>;
}

export interface SavePaymentOptions {
  /** Существующий платёж для правки; не передавай, чтобы создать новый. */
  id?: string;
}

/** Всё нужное, чтобы вернуть удалённый платёж (#19). */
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
  /** `true`, если пользователь сдвинул начало периода не с сегодня. */
  isStartShifted: boolean;
  /** День, выбранный в обычном режиме; `null` показывает весь период. */
  selectedDate: string | null;
  payments: readonly Payment[];
  /** Все вхождения периода, и траты, и поступления. */
  rows: ScheduledPayment[];
  /** `rows`, суженные до `selectedDate`, когда выбран день. */
  visibleRows: ScheduledPayment[];
  /** Ближайшее поступление начиная с сегодня; в итоги расходов не входит. */
  nextIncome: NextIncome | null;
  /** Последнее поступление строго до сегодня. */
  lastIncome: NextIncome | null;
  /** Ближайшие поступления начиная с сегодня, сначала самые ранние: их читают пресеты окна. */
  upcomingIncomes: NextIncome[];
  /** Деньги пришли за период; в сводку расходов не входят. */
  periodIncome: PeriodIncome;
  /** Только траты окна: у перенесённого хвоста свой `overdueSummary`. */
  summary: OccurrenceSummary;
  /** Неоплаченные траты раньше окна, включая приостановленные долги. */
  overdueSummary: OccurrenceSummary;
  /** Число дней периода включительно (#11). */
  remainingDays: number;
  isHydrated: boolean;
  /** В хранилище всё ещё засеянное демо-пространство (#13). */
  isDemoData: boolean;
  hints: OnboardingFlags;
  selectDate: (iso: string) => void;
  clearSelectedDate: () => void;
  setPeriod: (start: string, end: string) => void;
  resetToToday: () => void;
  togglePaid: (occurrenceId: string) => void;
  /** Накладывает сохранённые отметки оплаты и подтверждённые суммы на строку расписания. */
  withOverrides: (row: ScheduledPayment) => ScheduledPayment;
  /** Прямая запись переопределения, нужна для undo (#19). */
  setPaidOverride: (occurrenceId: string, override: PaidOverride | null) => void;
  /** Подтверждённая сумма одного вхождения, правленная вне формы платежа (#10). */
  setOccurrenceAmount: (occurrenceId: string, amount: number | null) => void;
  savePayment: (values: PaymentFormValues, options?: SavePaymentOptions) => void;
  /** Переименовывает вкладку и все платежи под ней. */
  renameCategory: (from: string, to: string) => void;
  /** Удаляет вкладку; её платежи возвращаются в «Без категории». */
  clearCategory: (name: string) => void;
  deletePayment: (paymentId: string) => PaymentDeletionSnapshot | null;
  restorePayment: (snapshot: PaymentDeletionSnapshot) => void;
  clearDemo: () => void;
  markHintShown: (hint: keyof OnboardingFlags) => void;
  /** Заменяет всё из пакета импорта/синка и помечает для отправки. */
  applyBundle: (bundle: ExportBundle) => Promise<void>;
  /** Перечитывает хранилище после внешней записи (pull синхронизации). */
  reloadFromStorage: () => Promise<void>;
  /** Статус облака, воркспейс и ручные действия синхронизации (#7). */
  sync: PaymentSync;
  /** Загружает локальные/демо-записи в личный облачный воркспейс (#7). */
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
  // То же правило включительно, что у пресетов периода: 14 дней, а не «на 14 дней вперёд».
  return periodEnd(today, DEFAULT_PERIOD_DAYS);
}

function createPaymentId(): string {
  // Supabase хранит id как uuid, так что каждая новая запись сразу готова к облаку.
  return randomUUID();
}

/** Удаляет все записи реестра, относящиеся к удалённому платежу. */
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
 * Supabase хранит id как uuid. У демо-фикстур и старых JSON-экспортов id
 * читаемые, поэтому перед отправкой в облако их перевыпускают — вместе с
 * переопределениями каждого вхождения, следующими за своим платежом.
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
 * Единственный источник правды для платежей, периода и переопределений
 * вхождений, общий для всех экранов. Расписание всегда пересчитывается чистым
 * движком дат; сохраняются только решения пользователя.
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
   * Видимое окно главного экрана: день, выбранный вне сохранённого периода,
   * расширяет его только пока включён фильтр дня, так что лента никогда не
   * открывается на пустом окне, а снятие чипа возвращает исходный период.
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

  // Колбэки читают актуальное состояние через рефы; синхронизация идёт в
  // эффекте, потому что писать в рефы во время рендера нельзя.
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

      // Одна пакетная запись: нет промежуточного кадра с дефолтными или демо-данными (#17).
      // Сохранённые легаси-id перевыпускаются здесь, чтобы самая первая отправка была валидной.
      const storedPayments = snapshot.payments ?? [];
      let normalized: { payments: Payment[]; paid: PaidRegistry; amounts: AmountRegistry };
      if (snapshot.demoFlag) {
        // Демо-фикстуры сохраняют читаемые id: их никогда не загружают.
        normalized = { payments: storedPayments, paid: snapshot.paid, amounts: snapshot.amounts };
      } else {
        const rekeyed = rekeyPaymentIds(storedPayments, snapshot.paid, snapshot.amounts);
        normalized = { payments: rekeyed.payments, paid: rekeyed.paid, amounts: rekeyed.amounts };
        if (rekeyed.changed) {
          // Разовая миграция при загрузке: очередь может всё ещё ссылаться на слаги.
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
   * Перештамповывает локальные записи id воркспейса из облака и перевыпускает
   * легаси-id в uuid. Возвращает размеченные данные, чтобы движок синхронизации
   * мог слить их, не дожидаясь коммита React.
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

  /** Облачный снапшот уже слит; принимаем его, не помечая заново как грязный. */
  const applyRemote = useCallback((next: SyncSnapshot) => {
    // Сразу зеркалим в реф: проход, запущенный сразу после разрешения конфликта,
    // не должен привязаться к очищенному гостевому снапшоту.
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
   * Перечитывает календарный день и держит нетронутое окно привязанным к нему,
   * чтобы шапка и расписание никогда не оставались на вчера (#2, #17).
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
    // Таймер на случай, когда приложение оставили открытым через полночь.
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
      // Сразу используем живые факты, включая офлайн-переключатели и undo, без
      // ожидания записи в хранилище и без требования смонтированного главного экрана.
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
      const requestedWindow =
        values.windowStartDate === undefined ? existing?.windowStartDate : values.windowStartDate;
      // Пауза и правка из списка не передают окно — оно сохраняется; явный `null` подтверждает дату.
      const windowStartDate =
        values.kind === 'income' &&
        typeof requestedWindow === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(requestedWindow)
          ? requestedWindow
          : null;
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
        windowStartDate,
        endDate: values.scheduleType === 'once' ? null : values.endDate,
        // Пауза переживает редактирование (#12): переключателем владеет форма.
        isActive: values.isActive,
        remindOnDate: values.remindOnDate,
        // Напоминания по платежам (#41): выключены, если форма не говорит обратного.
        remindEnabled: values.remindEnabled ?? existing?.remindEnabled ?? false,
        remindDaysBefore: Math.min(
          30,
          Math.max(1, Math.trunc(values.remindDaysBefore ?? existing?.remindDaysBefore ?? 3) || 3),
        ),
        // Своё время для записи: кривое значение падает обратно на время из настроек.
        remindTime:
          typeof values.remindTime === 'string'
            ? normalizeReminderTime(values.remindTime) ?? existing?.remindTime
            : existing?.remindTime,
        // «Своё» хранит абсолютный момент; пресеты его сбрасывают.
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

  /** Переименовывает вкладку: все платежи под старым именем переезжают вместе с ней. */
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

  /** Удаляет вкладку: затронутые платежи возвращаются в «Без категории». */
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
      // Легаси-id фикстур никогда не были в облаке: надгробить нечего.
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
      // Старый экспорт всё ещё несёт slug-id: мигрируем очередь вместе с ними.
      void rekeySyncEntries(rekeyed.remap);
    }
    const replacement = markPaymentsReplaced(
      current.isDemoData ? [] : current.payments.map((payment) => rekeyed.remap.get(payment.id) ?? payment.id),
      rekeyed.payments.map((payment) => payment.id),
    );
    // Правками становятся только явно импортированные записи и известные локальные очистки.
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
    // Привязывает (и перевыпускает) каждую локальную запись и ставит её в очередь на загрузку.
    bindWorkspace(workspaceId, user.id);
    void sync.markAllDirty();
    sync.syncNow();
  }, [bindWorkspace, sync, user]);

  /** `true` для вхождений, которые пользователь уже закрыл; нужно запросам хвоста. */
  const isPaidOccurrence = useCallback(
    (occurrenceId: string) => data.paid[occurrenceId]?.isPaid === true,
    [data.paid],
  );

  /** Накладывает локальные переопределения оплаты/суммы на строку расписания. */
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

  /** Все вхождения видимого окна, включая поступления: календарь показывает и те и другие. */
  const periodRows = useMemo(
    () => schedulePayments(data.payments, range).map(withOverrides),
    [data.payments, range, withOverrides],
  );

  /**
   * Только траты: поступление — это деньги пришли, оно никогда не становится
   * долгом и не попадает в хвост «осталось оплатить» или в итоги периода.
   */
  const expensePayments = useMemo(
    () => data.payments.filter((payment) => payment.kind !== 'income'),
    [data.payments],
  );

  /**
   * Неоплаченные траты за началом периода (#21). Само окно не расширяется:
   * эти строки — отдельная выборка, дописанная в ленту, так что шапка, сводка
   * окна и `refreshToday` работают как прежде, а долг больше не может выпасть
   * из вида, когда «сегодня» шагает вперёд.
   */
  const overdueRows = useMemo(
    () => scheduleOverdue(expensePayments, range, today, isPaidOccurrence).map(withOverrides),
    [expensePayments, range, today, isPaidOccurrence, withOverrides],
  );

  /** Траты самого окна: поступления в итоги долгов не входят. */
  const periodExpenseRows = useMemo(
    () => periodRows.filter(({ payment }) => payment.kind !== 'income'),
    [periodRows],
  );

  /** Лента только из трат: поступления живут в карточке статистики и календаре. */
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

  /** Только итоги окна: хвост до `range.start` считается отдельно. */
  const summary = useMemo(
    () => summarizeOccurrences(periodExpenseRows, today),
    [periodExpenseRows, today],
  );

  /** Перенесённые долги до окна; приостановленные записи всё равно должны историю. */
  const overdueSummary = useMemo(
    () => summarizeOccurrences(overdueRows, today, { includeInactive: true }),
    [overdueRows, today],
  );

  /** Строка расписания с подтверждённой суммой и валютой, готова для UI. */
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
   * Ближайшее поступление впереди пользователя, начиная с сегодня. Считается
   * отдельно от `rows` намеренно: карточка статистики не должна смешивать
   * пришедшие деньги с оставшейся суммой расходов.
   */
  const { nextIncome, lastIncome } = useMemo(() => {
    const neighbors = scheduleIncomeAroundToday(data.payments, today);
    return {
      nextIncome: resolveIncome(neighbors.nextIncome),
      lastIncome: resolveIncome(neighbors.lastIncome),
    };
  }, [data.payments, resolveIncome, today]);

  /**
   * Поступления сразу после сегодня, сначала ближайшие. Двух хватает для
   * пресетов «до/между поступлениями» и для плашки под статистикой.
   */
  const upcomingIncomes = useMemo(
    () =>
      scheduleIncomeSequence(data.payments, today)
        .map((row) => resolveIncome(row))
        .filter((income): income is NextIncome => income !== null),
    [data.payments, resolveIncome, today],
  );

  /**
   * Поступления выбранного окна. Держатся отдельно от `summary`, чтобы
   * пришедшие деньги не читались как оставшийся долг или доля оплаченного.
   */
  const periodIncome = useMemo<PeriodIncome>(() => {
    const totals: Partial<Record<Currency, number>> = {};
    for (const { payment, occurrence } of periodRows) {
      if (payment.kind !== 'income') continue;
      // Поступление с неподтверждённым окном даты не входит в итоги, пока дата не уточнена.
      if (Boolean(payment.windowStartDate)) continue;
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
