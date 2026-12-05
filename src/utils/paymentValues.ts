import type { Payment, PaymentFormValues } from '@/types';

/**
 * Maps a stored definition back to form values so the same form can edit it
 * from the main screen and from "Все платежи" (#16).
 */
export function toFormValues(payment: Payment): PaymentFormValues {
  return {
    kind: payment.kind,
    title: payment.title,
    category: payment.category,
    amount: payment.amount,
    variance: payment.variance,
    isApproximate: payment.isApproximate,
    scheduleType: payment.scheduleType,
    dayOfMonth: payment.dayOfMonth,
    intervalValue: payment.intervalValue,
    intervalUnit: payment.intervalUnit,
    startDate: payment.startDate,
    endDate: payment.endDate,
    isActive: payment.isActive,
    remindOnDate: payment.remindOnDate,
  };
}
