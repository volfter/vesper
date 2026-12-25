import { describe, expect, it } from '@jest/globals';

import {
  planReminders,
  type ChannelSettings,
  type ReminderPayment,
} from '../../supabase/functions/_shared/schedule';
import {
  formatAmount,
  formatDayMonth,
  formatMoney,
  formatReminderMessage,
  pluralRu,
} from '../../supabase/functions/_shared/messages';

/**
 * Диспетчер сам решает, какие записи заслуживают сообщения в Telegram.
 * Эти тесты фиксируют правила, которые он делит с `src/utils/reminders.ts`:
 * какие записи напоминают, когда открывается окно и что говорит сообщение.
 */

const MINUTE = 60_000;
const HOUR = 3_600_000;
const GRACE = 2 * HOUR;

/** 12 декабря 2026, 09:00 по Москве: момент, когда срабатывает напоминание на «09:00». */
const NOW = Date.UTC(2026, 11, 12, 6, 0);

const CHANNEL: ChannelSettings = {
  timezone: 'Europe/Moscow',
  globalRemindersEnabled: true,
  globalReminderTime: '09:00',
  globalDaysBefore: 3,
};

function reminder(
  overrides: Partial<ReminderPayment> & Pick<ReminderPayment, 'id'>,
): ReminderPayment {
  return {
    kind: 'expense',
    scheduleType: 'once',
    intervalValue: 1,
    intervalUnit: 'month',
    dayOfMonth: null,
    startDate: '2026-12-15',
    endDate: null,
    remindEnabled: true,
    remindOnDate: false,
    remindDaysBefore: 3,
    remindTime: null,
    remindAt: null,
    ...overrides,
  };
}

type PlanOptions = Parameters<typeof planReminders>[1];

function plan(payments: readonly ReminderPayment[], overrides: Partial<PlanOptions> = {}) {
  return planReminders(payments, {
    now: NOW,
    graceMs: GRACE,
    channel: CHANNEL,
    isPaid: () => false,
    wasSent: () => false,
    ...overrides,
  });
}

describe('planReminders', () => {
  it('fires on the lead day at the global clock', () => {
    expect(plan([reminder({ id: 'rent' })])).toEqual([
      { paymentId: 'rent', dueDate: '2026-12-15', triggerKey: 'relative', fireAt: NOW },
    ]);
  });

  it('waits for the clock of the record instead of the settings one', () => {
    const evening = reminder({ id: 'rent', remindTime: '21:15' });

    // 21:15 по Москве — это 18:15 UTC, всё ещё впереди прогона на 09:00.
    expect(plan([evening])).toEqual([]);
    expect(plan([evening], { now: NOW + 12 * HOUR + 20 * MINUTE })).toEqual([
      {
        paymentId: 'rent',
        dueDate: '2026-12-15',
        triggerKey: 'relative',
        fireAt: NOW + 12 * HOUR + 15 * MINUTE,
      },
    ]);
  });

  it('delivers a missed nudge inside the grace window only', () => {
    expect(plan([reminder({ id: 'rent' })], { now: NOW + GRACE })).toHaveLength(1);
    expect(plan([reminder({ id: 'rent' })], { now: NOW + GRACE + MINUTE })).toEqual([]);
  });

  it('skips a paid occurrence and an already delivered nudge', () => {
    expect(
      plan([reminder({ id: 'rent' })], { isPaid: (id, due) => id === 'rent' && due === '2026-12-15' }),
    ).toEqual([]);
    expect(plan([reminder({ id: 'rent' })], { wasSent: () => true })).toEqual([]);
  });

  it('stays silent when the global switch is off', () => {
    expect(plan([reminder({ id: 'rent' })], {
      channel: { ...CHANNEL, globalRemindersEnabled: false },
    })).toEqual([]);
  });

  it('needs the record switch: off for a charge, either flag for a receipt', () => {
    expect(plan([reminder({ id: 'rent', remindEnabled: false })])).toEqual([]);
    expect(
      plan([
        reminder({
          id: 'salary',
          kind: 'income',
          remindEnabled: false,
          remindOnDate: true,
          startDate: '2026-12-12',
        }),
      ]),
    ).toEqual([
      { paymentId: 'salary', dueDate: '2026-12-12', triggerKey: 'relative', fireAt: NOW },
    ]);
  });

  it('takes the global lead time only for a record without its own', () => {
    const fallback = reminder({ id: 'rent', remindDaysBefore: null });
    expect(plan([fallback])).toHaveLength(1);

    // Поступление без своего флага по умолчанию напоминает за день.
    expect(
      plan([
        reminder({
          id: 'salary',
          kind: 'income',
          remindOnDate: false,
          remindDaysBefore: null,
          startDate: '2026-12-13',
        }),
      ]),
    ).toEqual([
      { paymentId: 'salary', dueDate: '2026-12-13', triggerKey: 'relative', fireAt: NOW },
    ]);
  });

  it('pins «Своё» to one absolute moment instead of the lead window', () => {
    const custom = reminder({ id: 'rent', remindAt: '2026-12-12T09:00' });

    expect(plan([custom])).toEqual([
      { paymentId: 'rent', dueDate: '2026-12-15', triggerKey: 'custom', fireAt: NOW },
    ]);
  });

  it('ignores a custom moment that is already spent', () => {
    const spent = reminder({ id: 'rent', remindAt: '2026-12-10T09:00' });

    expect(plan([spent])).toEqual([
      { paymentId: 'rent', dueDate: '2026-12-15', triggerKey: 'relative', fireAt: NOW },
    ]);
  });

  it('resolves the clock in the zone of the user, not of the server', () => {
    const payments = [reminder({ id: 'rent' })];

    // 09:00 в Нью-Йорке — это 14:00 UTC, на пять часов позже этого прогона.
    expect(plan(payments, { channel: { ...CHANNEL, timezone: 'America/New_York' } })).toEqual([]);
    expect(
      plan(payments, {
        now: NOW + 8 * HOUR,
        channel: { ...CHANNEL, timezone: 'America/New_York' },
      }),
    ).toHaveLength(1);
  });

  it('orders several nudges by the moment they were due', () => {
    const candidates = plan(
      [
        reminder({ id: 'first', remindTime: '08:30' }),
        reminder({ id: 'second', remindTime: '09:00' }),
      ],
      { now: NOW + 10 * MINUTE },
    );

    expect(candidates.map((candidate) => candidate.paymentId)).toEqual(['first', 'second']);
  });
});

describe('Telegram message', () => {
  const NBSP = '\u00A0';

  it('tells what happens, how much and when in three lines', () => {
    expect(
      formatReminderMessage({
        kind: 'expense',
        title: 'Аренда',
        amount: 42000,
        currency: 'RUB',
        variance: null,
        isApproximate: false,
        dueDate: '2026-12-15',
        today: '2026-12-12',
      }),
    ).toBe(
      `💸 Платёж через 3${NBSP}дня: Аренда\n42${NBSP}000${NBSP}₽\nСрок: 15${NBSP}декабря`,
    );
  });

  it('names the day instead of counting it', () => {
    const message = (kind: 'expense' | 'income', dueDate: string) =>
      formatReminderMessage({
        kind,
        title: 'Зарплата',
        amount: null,
        currency: 'RUB',
        variance: null,
        isApproximate: false,
        dueDate,
        today: '2026-12-12',
      }).split('\n')[0];

    expect(message('income', '2026-12-13')).toBe('💰 Поступление завтра: Зарплата');
    expect(message('income', '2026-12-12')).toBe('💰 Поступление сегодня: Зарплата');
    expect(message('expense', '2026-12-12')).toBe('💸 Платёж сегодня: Зарплата');
  });

  it('flags an overdue record differently for a charge and a receipt', () => {
    const message = (kind: 'expense' | 'income') =>
      formatReminderMessage({
        kind,
        title: 'Аренда',
        amount: null,
        currency: 'RUB',
        variance: null,
        isApproximate: false,
        dueDate: '2026-12-10',
        today: '2026-12-12',
      }).split('\n')[0];

    expect(message('expense')).toBe('💸 Просроченный платёж: Аренда');
    expect(message('income')).toBe('💰 Ожидаемое поступление: Аренда');
  });

  it('declines the lead time correctly', () => {
    expect(pluralRu(1, ['день', 'дня', 'дней'])).toBe('день');
    expect(pluralRu(2, ['день', 'дня', 'дней'])).toBe('дня');
    expect(pluralRu(5, ['день', 'дня', 'дней'])).toBe('дней');
    expect(pluralRu(11, ['день', 'дня', 'дней'])).toBe('дней');
    expect(pluralRu(21, ['день', 'дня', 'дней'])).toBe('день');
    expect(pluralRu(22, ['день', 'дня', 'дней'])).toBe('дня');
  });

  it('writes the amount with its currency, its spread or as unknown', () => {
    const base = { currency: 'RUB', variance: null, isApproximate: false };

    expect(formatAmount({ ...base, amount: null })).toBe('без суммы');
    expect(formatAmount({ ...base, amount: 42000 })).toBe(`42${NBSP}000${NBSP}₽`);
    expect(formatAmount({ ...base, amount: 8000, variance: 500, isApproximate: true })).toBe(
      `≈${NBSP}8${NBSP}000${NBSP}₽${NBSP}±${NBSP}500`,
    );
    expect(formatMoney(1000000, 'USD')).toBe(`1${NBSP}000${NBSP}000${NBSP}$`);
    expect(formatMoney(100, 'KZT')).toBe(`100${NBSP}₸`);
    expect(formatMoney(100, 'CHF')).toBe(`100${NBSP}CHF`);
  });

  it('keeps an unparseable date as it came', () => {
    expect(formatDayMonth('2026-12-15')).toBe(`15${NBSP}декабря`);
    expect(formatDayMonth('завтра')).toBe('завтра');
  });
});
