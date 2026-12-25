import { describe, expect, it } from '@jest/globals';

import type { Payment } from '@/types';
import {
  confirmedIncomeDateValues,
  paymentAmountValues,
  paymentScheduleValues,
  toFormValues,
  validatePaymentDraft,
  type PaymentDraft,
} from '@/utils/paymentValues';

const draft: PaymentDraft = {
  title: 'Аренда',
  amountText: '',
  varianceText: '',
  isApproximate: false,
  repeat: 'recurring',
  unit: 'month',
  stepText: '1',
  dayOfMonthText: '',
  startDateText: '09.12.2026',
  hasEndDate: false,
  endDateText: '',
};

const payment: Payment = {
  id: 'payment',
  workspaceId: 'workspace',
  userId: 'user',
  kind: 'expense',
  title: 'Аренда',
  amount: 1000,
  currency: 'EUR',
  variance: null,
  isApproximate: false,
  scheduleType: 'monthly_date',
  intervalValue: 1,
  intervalUnit: 'month',
  dayOfMonth: 31,
  startDate: '2026-02-28',
  endDate: '2027-12-31',
  isActive: false,
  remindOnDate: false,
  remindEnabled: true,
  remindDaysBefore: 7,
  updatedAt: '2026-12-01T00:00:00.000Z',
};

describe('payment amount input', () => {
  it('saves empty amounts without hidden approximation or variance', () => {
    expect(paymentAmountValues({ ...draft, isApproximate: true, varianceText: '500' })).toEqual({
      amount: null,
      isApproximate: false,
      variance: null,
    });
    expect(validatePaymentDraft({ ...draft, isApproximate: true, varianceText: '500' })).toEqual(
      {},
    );
  });

  it('saves digits as exact unless approximation is explicitly enabled', () => {
    expect(paymentAmountValues({ ...draft, amountText: '1000', varianceText: '500' })).toEqual({
      amount: 1000,
      isApproximate: false,
      variance: null,
    });
  });

  it('allows an estimate with or without a spread', () => {
    expect(paymentAmountValues({ ...draft, amountText: '1000', isApproximate: true })).toEqual({
      amount: 1000,
      isApproximate: true,
      variance: null,
    });
    expect(
      paymentAmountValues({
        ...draft,
        amountText: '1000',
        isApproximate: true,
        varianceText: '100',
      }),
    ).toEqual({
      amount: 1000,
      isApproximate: true,
      variance: 100,
    });
  });
});

describe('payment validation on submit', () => {
  it('accepts an amountless recurring payment', () => {
    expect(validatePaymentDraft(draft)).toEqual({});
  });

  it('reports required title and zero amount in visual order', () => {
    const errors = validatePaymentDraft({ ...draft, title: '  ', amountText: '0' });
    expect(Object.keys(errors)).toEqual(['title', 'amount']);
  });

  it.each(['', '0', '-1', '1.5'])('rejects invalid interval %s', (stepText) => {
    expect(validatePaymentDraft({ ...draft, stepText }).step).toBeDefined();
  });

  it('ignores hidden schedule fields for a one-off payment', () => {
    expect(
      validatePaymentDraft({
        ...draft,
        repeat: 'once',
        stepText: '',
        dayOfMonthText: '99',
        hasEndDate: true,
      }),
    ).toEqual({});
  });

  it('rejects an earlier end date but accepts an equal date', () => {
    expect(
      validatePaymentDraft({ ...draft, hasEndDate: true, endDateText: '08.12.2026' }).endDate,
    ).toBeDefined();
    expect(
      validatePaymentDraft({ ...draft, hasEndDate: true, endDateText: draft.startDateText }),
    ).toEqual({});
  });

  it('checks raw incomplete and impossible dates instead of the last valid ISO date', () => {
    expect(validatePaymentDraft({ ...draft, startDateText: '09.12.' }).startDate).toBeDefined();
    expect(validatePaymentDraft({ ...draft, startDateText: '31.02.2026' }).startDate).toBeDefined();
    expect(validatePaymentDraft({ ...draft, hasEndDate: true }).endDate).toBeDefined();
  });

  it('validates spread only while the estimate has an amount', () => {
    const values = { ...draft, amountText: '1000', isApproximate: true, varianceText: '0' };
    expect(validatePaymentDraft(values).variance).toBeDefined();
    expect(validatePaymentDraft({ ...values, isApproximate: false }).variance).toBeUndefined();
    expect(validatePaymentDraft({ ...values, amountText: '' }).variance).toBeUndefined();
  });

  it('validates a monthly anchor in the 1–31 range', () => {
    expect(validatePaymentDraft({ ...draft, dayOfMonthText: '32' }).dayOfMonth).toBeDefined();
    expect(validatePaymentDraft({ ...draft, dayOfMonthText: '31' })).toEqual({});
  });
});

describe('payment schedule values', () => {
  it('defaults to monthly recurrence anchored to the first date', () => {
    expect(paymentScheduleValues(draft, '2026-12-09')).toEqual({
      scheduleType: 'monthly_date',
      dayOfMonth: 9,
      intervalValue: 1,
      intervalUnit: 'month',
    });
  });

  it('preserves an explicit 31st anchor even when the start was clamped in February', () => {
    expect(paymentScheduleValues({ ...draft, dayOfMonthText: '31' }, '2026-02-28').dayOfMonth).toBe(
      31,
    );
  });

  it.each(['day', 'week', 'month', 'year'] as const)('supports every-two-%s intervals', (unit) => {
    expect(paymentScheduleValues({ ...draft, unit, stepText: '2' }, '2026-12-09')).toEqual({
      scheduleType: 'interval',
      dayOfMonth: null,
      intervalValue: 2,
      intervalUnit: unit,
    });
  });

  it('clears recurrence fields when switching to once', () => {
    expect(
      paymentScheduleValues(
        { ...draft, repeat: 'once', unit: 'week', stepText: '3' },
        '2026-12-09',
      ),
    ).toEqual({
      scheduleType: 'once',
      dayOfMonth: null,
      intervalValue: 1,
      intervalUnit: 'month',
    });
  });
});

describe('editing and quick pause actions', () => {
  it('preserves pause, end date, anchor, and reminder settings', () => {
    const {
      id: _id,
      userId: _user,
      workspaceId: _workspace,
      updatedAt: _updated,
      ...values
    } = payment;
    expect(toFormValues(payment)).toEqual(values);
  });

  it('changes only activity when resuming from all entries', () => {
    const values = { ...toFormValues(payment), isActive: true };
    expect(values.remindEnabled).toBe(true);
    expect(values.remindDaysBefore).toBe(7);
    expect(values.endDate).toBe(payment.endDate);
    expect(values.currency).toBe('EUR');
    expect(payment.isActive).toBe(false);
  });
});

describe('compact income date confirmation', () => {
  const windowed: Payment = {
    ...payment,
    kind: 'income',
    scheduleType: 'monthly_date',
    dayOfMonth: 30,
    startDate: '2026-12-30',
    windowStartDate: '2026-12-25',
    isActive: true,
  };

  it('updates the occurrence date while keeping the recurring floating-date template', () => {
    expect(confirmedIncomeDateValues(windowed, '2026-12-27')).toMatchObject({
      kind: 'income',
      startDate: '2026-12-27',
      dayOfMonth: 27,
      windowStartDate: '2026-12-25',
    });
  });

  it('clears the window on a one-off income after confirming the exact date', () => {
    expect(
      confirmedIncomeDateValues({ ...windowed, scheduleType: 'once', dayOfMonth: null }, '2026-12-28'),
    ).toMatchObject({
      startDate: '2026-12-28',
      dayOfMonth: null,
      windowStartDate: null,
    });
  });
});
