/**
 * Текст сообщения Telegram для напоминания. Отделён от диспетчера, чтобы
 * формулировку можно было проверить юнит-тестом без сетевого вызова и строки базы.
 */

import { parseISODate } from './schedule.ts';

const MONTHS_GENITIVE = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

const CURRENCY_SYMBOLS: Record<string, string> = {
  RUB: '₽',
  USD: '$',
  EUR: '€',
  KZT: '₸',
};

const NBSP = '\u00A0';

export interface ReminderMessageInput {
  kind: 'expense' | 'income';
  title: string;
  amount: number | null;
  currency: string;
  variance: number | null;
  isApproximate: boolean;
  /** Срок вхождения, `YYYY-MM-DD`. */
  dueDate: string;
  /** Календарный день пользователя на момент отправки, `YYYY-MM-DD`. */
  today: string;
}

/** Russian pluralisation: pluralRu(3, ['день', 'дня', 'дней']) → "дня". */
export function pluralRu(count: number, forms: readonly [string, string, string]): string {
  const abs = Math.abs(count) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) {
    return forms[2];
  }
  if (last > 1 && last < 5) {
    return forms[1];
  }
  if (last === 1) {
    return forms[0];
  }
  return forms[2];
}

export function formatDayMonth(iso: string): string {
  const parts = parseISODate(iso);
  if (parts === null) {
    return iso;
  }
  return `${parts.day}${NBSP}${MONTHS_GENITIVE[parts.month - 1] ?? ''}`;
}

function groupDigits(value: number): string {
  const whole = Math.floor(Math.abs(value));
  return String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
}

export function formatMoney(amount: number, currency: string): string {
  const symbol = CURRENCY_SYMBOLS[currency] ?? currency;
  return `${groupDigits(amount)}${NBSP}${symbol}`;
}

/** «42 000 ₽», «≈ 8 000 ₽ ± 500» или «без суммы». */
export function formatAmount(input: Pick<ReminderMessageInput, 'amount' | 'currency' | 'variance' | 'isApproximate'>): string {
  if (input.amount === null) {
    return 'без суммы';
  }
  const approximate = input.isApproximate ? `≈${NBSP}` : '';
  const variance = input.variance !== null && input.variance !== 0
    ? `${NBSP}±${NBSP}${groupDigits(input.variance)}`
    : '';
  return `${approximate}${formatMoney(input.amount, input.currency)}${variance}`;
}

function daysBetween(today: string, dueDate: string): number | null {
  const from = parseISODate(today);
  const to = parseISODate(dueDate);
  if (from === null || to === null) {
    return null;
  }
  const fromMs = Date.UTC(from.year, from.month - 1, from.day);
  const toMs = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toMs - fromMs) / 86_400_000);
}

function headline(input: ReminderMessageInput): string {
  const icon = input.kind === 'income' ? '💰' : '💸';
  const noun = input.kind === 'income' ? 'Поступление' : 'Платёж';
  const days = daysBetween(input.today, input.dueDate);
  if (days === null) {
    return `${icon} ${noun}: ${input.title}`;
  }
  if (days < 0) {
    const late = input.kind === 'income' ? 'Ожидаемое поступление' : 'Просроченный платёж';
    return `${icon} ${late}: ${input.title}`;
  }
  if (days === 0) {
    return `${icon} ${noun} сегодня: ${input.title}`;
  }
  if (days === 1) {
    return `${icon} ${noun} завтра: ${input.title}`;
  }
  const unit = pluralRu(days, ['день', 'дня', 'дней']);
  return `${icon} ${noun} через ${days}${NBSP}${unit}: ${input.title}`;
}

/** Три короткие строки: что происходит, сколько, когда. */
export function formatReminderMessage(input: ReminderMessageInput): string {
  return [
    headline(input),
    formatAmount(input),
    `Срок: ${formatDayMonth(input.dueDate)}`,
  ].join('\n');
}
