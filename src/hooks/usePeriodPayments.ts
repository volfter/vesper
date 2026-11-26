import dayjs from 'dayjs';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { DEMO_PAYMENTS, DEMO_USER_ID, DEMO_WORKSPACE_ID } from '@/data/mockData';
import {
  loadOccurrenceAmounts,
  loadPaidRegistry,
  loadPayments,
  loadPeriod,
  saveOccurrenceAmounts,
  savePaidRegistry,
  savePayments,
  savePeriod,
  type AmountRegistry,
  type PaidRegistry,
} from '@/storage/localStore';
import type { Payment, PaymentFormValues } from '@/types';
import {
  daysBetween,
  schedulePayments,
  summarizeOccurrences,
  toISODate,
  todayISO,
  type DateRange,
  type OccurrenceSummary,
  type ScheduledPayment,
} from '@/utils/dateEngine';

/** Default window: today plus two weeks, like the header example. */
export const DEFAULT_PERIOD_DAYS = 14;

export interface DateMark {
  total: number;
  paid: number;
}

export type PeriodBoundary = 'start' | 'end';

export interface SavePaymentOptions {
  /** Existing payment to update; omit to create a new one. */
  id?: string;
  /** Occurrence whose confirmed amount is being recorded. */
  occurrenceId?: string;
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
  /** All occurrences inside the period. */
  rows: ScheduledPayment[];
  /** `rows` narrowed to `selectedDate` when a day is picked. */
  visibleRows: ScheduledPayment[];
  summary: OccurrenceSummary;
  /** Per-day payment marks for the calendar dots. */
  marks: ReadonlyMap<string, DateMark>;
  remainingDays: number;
  isHydrated: boolean;
  selectDate: (iso: string) => void;
  clearSelectedDate: () => void;
  setBoundary: (boundary: PeriodBoundary, iso: string) => void;
  setPeriod: (start: string, end: string) => void;
  resetToToday: () => void;
  togglePaid: (occurrenceId: string) => void;
  savePayment: (values: PaymentFormValues, options?: SavePaymentOptions) => void;
  deletePayment: (paymentId: string) => void;
}

function defaultRangeEnd(today: string): string {
  return toISODate(dayjs(today).add(DEFAULT_PERIOD_DAYS, 'day'));
}

function createPaymentId(): string {
  return `pay_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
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

function clampDayOfMonth(day: number | null): number | null {
  if (day === null) {
    return null;
  }
  return Math.min(31, Math.max(1, Math.trunc(day)));
}

/**
 * Owns the selected period, the day filter, the payment definitions and the
 * per-occurrence overrides (paid flags, confirmed sums).
 * The schedule itself is always recomputed from the pure date engine; only
 * user decisions are persisted.
 */
export function usePeriodPayments(): PeriodState {
  const [today] = useState(todayISO);
  const [payments, setPayments] = useState<Payment[]>(() => [...DEMO_PAYMENTS]);
  const [range, setRangeState] = useState<DateRange>(() => ({
    start: today,
    end: defaultRangeEnd(today),
  }));
  const [paid, setPaid] = useState<PaidRegistry>({});
  const [amounts, setAmounts] = useState<AmountRegistry>({});
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [isHydrated, setHydrated] = useState(false);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const [storedPayments, storedPeriod, storedPaid, storedAmounts] = await Promise.all([
        loadPayments(),
        loadPeriod(),
        loadPaidRegistry(),
        loadOccurrenceAmounts(),
      ]);
      if (cancelled) {
        return;
      }

      if (storedPayments !== null) {
        setPayments(storedPayments);
      } else {
        // First launch: seed the demo workspace once, then it is user data.
        void savePayments(DEMO_PAYMENTS);
      }

      if (storedPeriod?.start && storedPeriod.end && storedPeriod.start <= storedPeriod.end) {
        setRangeState({ start: storedPeriod.start, end: storedPeriod.end });
      } else if (storedPeriod?.end) {
        setRangeState({
          start: today,
          end: storedPeriod.end >= today ? storedPeriod.end : defaultRangeEnd(today),
        });
      }

      setPaid(storedPaid);
      setAmounts(storedAmounts);
      setHydrated(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [today]);

  useEffect(() => {
    if (isHydrated) {
      void savePayments(payments);
    }
  }, [payments, isHydrated]);

  useEffect(() => {
    if (isHydrated) {
      void savePeriod(range);
    }
  }, [range, isHydrated]);

  useEffect(() => {
    if (isHydrated) {
      void savePaidRegistry(paid);
    }
  }, [paid, isHydrated]);

  useEffect(() => {
    if (isHydrated) {
      void saveOccurrenceAmounts(amounts);
    }
  }, [amounts, isHydrated]);

  const selectDate = useCallback((iso: string) => {
    setSelectedDate((current) => (current === iso ? null : iso));
  }, []);

  const clearSelectedDate = useCallback(() => setSelectedDate(null), []);

  const setBoundary = useCallback((boundary: PeriodBoundary, iso: string) => {
    setRangeState((current) => {
      const next: DateRange =
        boundary === 'start'
          ? iso <= current.end
            ? { start: iso, end: current.end }
            : { start: iso, end: iso }
          : iso >= current.start
            ? { start: current.start, end: iso }
            : { start: iso, end: iso };

      if (next.start === current.start && next.end === current.end) {
        return current;
      }
      return next;
    });
  }, []);

  const setPeriod = useCallback((start: string, end: string) => {
    setRangeState((current) => {
      const next: DateRange = start <= end ? { start, end } : { start: end, end: start };
      if (next.start === current.start && next.end === current.end) {
        return current;
      }
      return next;
    });
  }, []);

  const resetToToday = useCallback(() => {
    setRangeState((current) => {
      const end = current.end >= today ? current.end : defaultRangeEnd(today);
      if (current.start === today && current.end === end) {
        return current;
      }
      return { start: today, end };
    });
  }, [today]);

  const togglePaid = useCallback((occurrenceId: string) => {
    setPaid((previous) => {
      const next: PaidRegistry = { ...previous };
      if (next[occurrenceId]?.isPaid) {
        delete next[occurrenceId];
      } else {
        next[occurrenceId] = { isPaid: true, paidAt: new Date().toISOString() };
      }
      return next;
    });
  }, []);

  const savePayment = useCallback((values: PaymentFormValues, options: SavePaymentOptions = {}) => {
    const id = options.id ?? createPaymentId();
    const next: Payment = {
      id,
      workspaceId: DEMO_WORKSPACE_ID,
      userId: DEMO_USER_ID,
      title: values.title.trim(),
      amount: values.amount,
      variance: values.variance,
      isApproximate: values.isApproximate,
      scheduleType: values.scheduleType,
      intervalValue:
        values.scheduleType === 'interval' ? Math.max(1, Math.trunc(values.intervalValue) || 1) : 1,
      intervalUnit: values.scheduleType === 'interval' ? values.intervalUnit : 'month',
      dayOfMonth:
        values.scheduleType === 'monthly_date' ? clampDayOfMonth(values.dayOfMonth) : null,
      startDate: values.startDate,
      isActive: true,
    };

    setPayments((previous) => {
      const index = previous.findIndex((payment) => payment.id === id);
      if (index === -1) {
        return [...previous, next];
      }
      const copy = previous.slice();
      copy[index] = next;
      return copy;
    });

    const occurrenceId = options.occurrenceId;
    if (occurrenceId) {
      setAmounts((previous) => {
        const copy: AmountRegistry = { ...previous };
        if (values.actualAmount === null) {
          delete copy[occurrenceId];
        } else {
          copy[occurrenceId] = values.actualAmount;
        }
        return copy;
      });
    }
  }, []);

  const deletePayment = useCallback((paymentId: string) => {
    setPayments((previous) => previous.filter((payment) => payment.id !== paymentId));
    const prefix = `${paymentId}@`;
    setPaid((previous) => purgeKeys(previous, prefix));
    setAmounts((previous) => purgeKeys(previous, prefix));
  }, []);

  const rows = useMemo(() => {
    return schedulePayments(payments, range).map(({ payment, occurrence }) => {
      const paidOverride = paid[occurrence.id];
      const confirmedAmount = amounts[occurrence.id];
      const nextOccurrence =
        paidOverride || confirmedAmount !== undefined
          ? {
              ...occurrence,
              isPaid: paidOverride?.isPaid ?? occurrence.isPaid,
              paidAt: paidOverride?.paidAt ?? occurrence.paidAt,
              actualAmount: confirmedAmount ?? occurrence.actualAmount,
            }
          : occurrence;
      return { payment, occurrence: nextOccurrence };
    });
  }, [payments, range, paid, amounts]);

  const visibleRows = useMemo(() => {
    if (selectedDate === null) {
      return rows;
    }
    return rows.filter((row) => row.occurrence.dueDate === selectedDate);
  }, [rows, selectedDate]);

  const summary = useMemo(() => summarizeOccurrences(rows), [rows]);

  const marks = useMemo(() => {
    const result = new Map<string, DateMark>();
    for (const { occurrence } of rows) {
      const current = result.get(occurrence.dueDate) ?? { total: 0, paid: 0 };
      result.set(occurrence.dueDate, {
        total: current.total + 1,
        paid: current.paid + (occurrence.isPaid ? 1 : 0),
      });
    }
    return result;
  }, [rows]);

  return {
    today,
    range,
    startDate: range.start,
    endDate: range.end,
    isStartShifted: range.start !== today,
    selectedDate,
    payments,
    rows,
    visibleRows,
    summary,
    marks,
    remainingDays: Math.max(0, daysBetween(range.start, range.end)),
    isHydrated,
    selectDate,
    clearSelectedDate,
    setBoundary,
    setPeriod,
    resetToToday,
    togglePaid,
    savePayment,
    deletePayment,
  };
}
