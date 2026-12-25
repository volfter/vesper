/**
 * Один ожидаемый платёж `Payment` на конкретную дату.
 * Вхождения выводятся из расписания платежа на диапазон дат.
 */
export interface PaymentOccurrence {
  /** Стабильный идентификатор: `${paymentId}@${dueDate}`. */
  id: string;
  paymentId: string;
  /** ISO-дата (YYYY-MM-DD). */
  dueDate: string;
  /** Подтверждённая сумма, например фактический счёт за коммуналку. Если нет, берётся `Payment.amount`. */
  actualAmount: number | null;
  isPaid: boolean;
  /** ISO-дата и время, когда поставлена отметка; `null`, пока не оплачено. */
  paidAt: string | null;
}
