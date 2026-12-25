import dayjs from 'dayjs';

import type { Currency, Payment } from '@/types';

export const DEFAULT_CURRENCY: Currency = 'RUB';
export const CURRENCY_PRESETS = [
  { value: 'RUB', symbol: '₽', label: 'RUB ₽' },
  { value: 'USD', symbol: '$', label: 'USD $' },
  { value: 'EUR', symbol: '€', label: 'EUR €' },
  { value: 'KZT', symbol: '₸', label: 'KZT ₸' },
] as const;

export function normalizeCurrency(value: unknown): Currency {
  return CURRENCY_PRESETS.find((preset) => preset.value === value)?.value ?? DEFAULT_CURRENCY;
}

export function currencySymbol(currency: Currency = DEFAULT_CURRENCY): string {
  return CURRENCY_PRESETS.find((preset) => preset.value === normalizeCurrency(currency))!.symbol;
}

/** Итоги сохраняют свои валюты; курс и неявная конвертация не применяются. */
export function formatCurrencyTotals(
  totals: Partial<Record<Currency, number>>,
  separator = ' · ',
): string {
  const labels = CURRENCY_PRESETS.flatMap(({ value }) =>
    totals[value] === undefined ? [] : [formatMoney(totals[value], value)],
  );
  return labels.length > 0 ? labels.join(separator) : formatMoney(0);
}

/**
 * «+488 ₽» для пришедших денег, по одной подписи на валюту; «0 ₽», пока за
 * период не пришло ничего с суммой.
 */
export function formatIncomeTotals(
  totals: Partial<Record<Currency, number>>,
  separator = ' · ',
): string {
  const labels = CURRENCY_PRESETS.flatMap(({ value }) =>
    totals[value] === undefined ? [] : [`+${formatMoney(totals[value], value)}`],
  );
  return labels.length > 0 ? labels.join(separator) : formatMoney(0);
}

const THIN_SPACE = '\u00A0';

/** «1 234 567» — цифры разбиты на группы по три справа налево (#51). */
function groupIntegerDigits(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, THIN_SPACE);
}

/** Короткие месяцы диапазона дней: «9–15 дек». */
export const MONTHS_SHORT = [
  'янв',
  'фев',
  'мар',
  'апр',
  'май',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
] as const;

const MONTHS_FULL = [
  'январь',
  'февраль',
  'март',
  'апрель',
  'май',
  'июнь',
  'июль',
  'август',
  'сентябрь',
  'октябрь',
  'ноябрь',
  'декабрь',
] as const;

/** Подписи дней недели с понедельника. */
export const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

/** Короткие месяцы с заглавной для компактного выбора месяца. */
export const MONTHS_PICKER = [
  'Янв',
  'Фев',
  'Мар',
  'Апр',
  'Май',
  'Июн',
  'Июл',
  'Авг',
  'Сен',
  'Окт',
  'Ноя',
  'Дек',
] as const;

/** Округление денег до двух знаков: 0.1 + 0.2 → 0.3, никогда не 0.30000000000004 (#51). */
export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * «14 500» — сгруппированные цифры без знака валюты (#51). Сумма сначала
 * округляется до копеек; нулевые копейки скрываются («1 200»), ненулевые
 * всегда держат два знака («1 200,50», «0,05»).
 */
export function formatNumber(value: number): string {
  const rounded = roundMoney(value);
  const cents = Math.round(Math.abs(rounded) * 100);
  const whole = Math.floor(cents / 100);
  const fraction = cents % 100;
  const sign = rounded < 0 ? '−' : '';
  const grouped = groupIntegerDigits(whole.toString());
  return fraction === 0 ? `${sign}${grouped}` : `${sign}${grouped},${String(fraction).padStart(2, '0')}`;
}

/** «14 500 ₽» */
export function formatMoney(value: number, currency: Currency = DEFAULT_CURRENCY): string {
  return `${formatNumber(value)}\u00A0${currencySymbol(currency)}`;
}

/** «2 300 ₽ — 2 700 ₽» */
export function formatMoneyRange(min: number, max: number, currency: Currency = DEFAULT_CURRENCY): string {
  return `${formatMoney(min, currency)} — ${formatMoney(max, currency)}`;
}

/** «± 500» */
export function formatVariance(variance: number): string {
  return `±\u00A0${formatNumber(variance)}`;
}

/**
 * Денежная подпись для любой суммы:
 * «42 000 ₽», «≈ 8 000 ₽ ± 500», «без суммы».
 */
export function formatAmountLabel(
  amount: number | null,
  options: { variance?: number | null; isApproximate?: boolean; currency?: Currency } = {},
): string {
  if (amount === null) {
    return 'без суммы';
  }
  const approx = options.isApproximate ? '≈\u00A0' : '';
  const varianceValue = options.variance ?? null;
  const variance =
    varianceValue !== null && varianceValue !== 0 ? `\u00A0${formatVariance(varianceValue)}` : '';
  return `${approx}${formatMoney(amount, options.currency)}${variance}`;
}

/** Денежная подпись для всего определения платежа; поступление помечается «+». */
export function formatPaymentAmount(payment: Payment): string {
  const label = formatAmountLabel(payment.amount, {
    currency: payment.currency,
    variance: payment.variance,
    isApproximate: payment.isApproximate,
  });
  return payment.kind === 'income' && payment.amount !== null ? `+${label}` : label;
}

/** "12 дек" */
export function formatDayMonth(iso: string): string {
  const date = dayjs(iso);
  return `${date.date()}\u00A0${MONTHS_SHORT[date.month()] ?? ''}`;
}

/** Родительные месяцы дня словами: «14 декабря». */
export const MONTHS_GENITIVE = [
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
] as const;

/** "декабрь 2026" */
export function formatMonthTitle(iso: string): string {
  const date = dayjs(iso);
  return `${MONTHS_FULL[date.month()] ?? ''} ${date.year()}`;
}

/** Предложные месяцы для месяца словами: «в октябре 2026». */
const MONTHS_PREPOSITIONAL = [
  'январе',
  'феврале',
  'марте',
  'апреле',
  'мае',
  'июне',
  'июле',
  'августе',
  'сентябре',
  'октябре',
  'ноябре',
  'декабре',
] as const;

/** «в октябре 2026» — основа строки сравнения. */
export function formatMonthPhrase(iso: string): string {
  const date = dayjs(iso);
  return `в ${MONTHS_PREPOSITIONAL[date.month()] ?? ''} ${date.year()}`;
}

/** «14 декабря» — день словами в шапке календарного блока. */
export function formatDayMonthLong(iso: string): string {
  const date = dayjs(iso);
  return `${date.date()}\u00A0${MONTHS_GENITIVE[date.month()] ?? ''}`;
}

/** Русская плюрализация: plural(3, ['день', 'дня', 'дней']) → «дня». */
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

/** "14 дней", "1 день", "22 дня" */
export function formatDays(count: number): string {
  return `${count} ${pluralRu(count, ['день', 'дня', 'дней'])}`;
}

/** «21 дн.» — компактная длительность для капсулы периода. */
export function formatDaysShort(count: number): string {
  return `${count}\u00A0дн.`;
}

/** «26.11.2026» — формат ручного ввода даты. */
export function formatDateInput(iso: string): string {
  return dayjs(iso).format('DD.MM.YYYY');
}

export type DateInputError = 'format' | 'calendar';
export type DateInputResult = { ok: true; iso: string } | { ok: false; reason: DateInputError };

/**
 * Группирует введённые цифры как ДД.ММ.ГГГГ (#48). Точки, которые ввёл
 * пользователь, сохраняются, пока помещается каждый сегмент, так что
 * «1.1.2026» остаётся читаемым; переполненный сегмент (третья цифра дня или
 * месяца) перегруппировывается, а не принимается.
 */
export function maskDateInput(text: string): string {
  const build = (day: string, month: string, year: string, withMonth: boolean, withYear: boolean) => {
    let out = day;
    if (withMonth) {
      out += `.${month}`;
    }
    if (withYear) {
      out += `.${year}`;
    }
    return out;
  };

  if (!/[^0-9]/.test(text)) {
    const digits = text.slice(0, 8);
    return build(digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8), digits.length > 2, digits.length > 4);
  }

  const parts = text.split(/[^0-9]+/);
  const raw = [parts[0] ?? '', parts[1] ?? '', parts[2] ?? ''];
  const limits = [2, 2, 4];
  const overflow = raw.findIndex((part, index) => part.length > (limits[index] ?? 0));
  if (overflow === -1) {
    return build(
      raw[0] ?? '',
      raw[1] ?? '',
      raw[2] ?? '',
      parts.length > 1,
      parts.length > 2,
    );
  }
  const lastFilled = raw.reduce((last, part, index) => (part.length > 0 ? index : last), 0);
  if (overflow < lastFilled) {
    // Вставленное «123.05.2026»: прижимаем сегмент вместо сдвига цифр.
    return build(
      (raw[0] ?? '').slice(0, 2),
      (raw[1] ?? '').slice(0, 2),
      (raw[2] ?? '').slice(0, 4),
      parts.length > 1,
      parts.length > 2,
    );
  }
  // Переполнение в сегменте, который сейчас печатают (автоточки): перегруппировываем, чтобы цифры продолжали идти.
  return maskDateInput(text.replace(/[^0-9]/g, ''));
}

/**
 * Различает «не похоже на дату» и «такого календарного дня нет» (#49), чтобы
 * поле могло объяснить настоящую проблему, а не всегда винить формат.
 */
export function validateDateInput(text: string): DateInputResult {
  const match = /^(\d{1,2})[.\-/,\s](\d{1,2})[.\-/,\s](\d{4})$/.exec(text.trim());
  if (!match) {
    return { ok: false, reason: 'format' };
  }
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = dayjs(new Date(year, month - 1, day));
  if (date.year() !== year || date.month() !== month - 1 || date.date() !== day) {
    return { ok: false, reason: 'calendar' };
  }
  return { ok: true, iso: date.format('YYYY-MM-DD') };
}

/**
 * Разбирает ручной ввод даты («26.11.2026», «26/11/2026», «26 11 2026»).
 * Возвращает ISO-дату только для реального календарного дня, иначе `null`.
 */
export function parseDateInput(text: string): string | null {
  const result = validateDateInput(text);
  return result.ok ? result.iso : null;
}

export interface MoneyInputOptions {
  /** Цифры целой части; дробь ограничена отдельно. */
  maxIntegerDigits: number;
  /** Сколько цифр дроби оставить, по умолчанию две (копейки). */
  maxDecimals?: number;
}

/**
 * Держит денежное поле читаемым прямо при вводе (#51): любая вставка
 * («1 234,56 ₽», «12.34») схлопывается в цифры и один десятичный разделитель,
 * точка становится запятой, ведущий разделитель получает ноль («0,5»),
 * ведущие нули целой части отбрасываются, а каждая сторона ограничена
 * отдельно. Целая часть группируется по мере ввода («3 487»), а запятая в
 * конце переживает, так что «1200,» читается как «1 200,». Лимит цифр
 * считает только цифры — пробелы, запятая и дробь отдельно.
 */
export function normalizeMoneyInput(text: string, options: MoneyInputOptions): string {
  const { maxIntegerDigits, maxDecimals = 2 } = options;
  const cleaned = text.replace(/[^\d.,]/g, '').replace(/\./g, ',');
  if (cleaned === '') {
    return '';
  }
  const separator = cleaned.indexOf(',');
  const rawInteger = separator === -1 ? cleaned : cleaned.slice(0, separator);
  const rawFraction = separator === -1
    ? null
    : cleaned.slice(separator + 1).replace(/,/g, '');
  // Одинокий разделитель держит ноль впереди, так что «,5» читается как «0,5».
  const integer =
    rawInteger.replace(/^0+(?=\d)/, '').slice(0, Math.max(0, maxIntegerDigits)) || '0';
  const grouped = groupIntegerDigits(integer);
  if (rawFraction === null) {
    return grouped;
  }
  const fraction = rawFraction.slice(0, Math.max(0, maxDecimals));
  return fraction === '' ? `${grouped},` : `${grouped},${fraction}`;
}

/**
 * Округляет разобранную сумму до копеек и отклоняет пустой или кривой ввод (#51).
 * Любого вида пробелы — группирующие, неразрывные — отбрасываются.
 */
export function parseMoneyInput(text: string): number | null {
  const cleaned = text.replace(/[\s\u00A0\u202F]/g, '').replace(/,/g, '.');
  if (cleaned === '' || cleaned === '.') {
    return null;
  }
  const value = Number(cleaned);
  return Number.isFinite(value) ? roundMoney(value) : null;
}

/**
 * Текст поля для сохранённой суммы: десятичная запятая и сгруппированные
 * тысячи («1 200,50»), так что редактируемая запись открывается ровно так,
 * как её и набрали бы (#51).
 */
export function formatMoneyInput(value: number): string {
  const cents = Math.round(Math.abs(value) * 100);
  const whole = groupIntegerDigits(String(Math.floor(cents / 100)));
  const fraction = cents % 100;
  const sign = value < 0 ? '-' : '';
  return fraction === 0 ? `${sign}${whole}` : `${sign}${whole},${String(fraction).padStart(2, '0')}`;
}

/** Символы денег, рядом с которыми может стоять курсор: цифры, запятая и сырая точка. */
function isRawMoneyChar(char: string): boolean {
  return (char >= '0' && char <= '9') || char === ',' || char === '.';
}

/**
 * Позиция курсора денежного поля после перезаписи текста пробелами
 * группировки (#51). `previous` — последнее отформатированное значение,
 * `rawNext` — нативное изменение, `formattedNext` — нормализованный результат.
 * Правка находится по общему префиксу и суффиксу, затем то же число значащих
 * символов — цифр, разделителей, но не пробелов группировки — выбирает место
 * в новой строке, чтобы цифра, введённая в середину числа, оставляла курсор
 * рядом с собой, а не в конце.
 */
export function moneyCaretAfterFormat(
  previous: string,
  rawNext: string,
  formattedNext: string,
): number {
  let prefix = 0;
  const shortest = Math.min(previous.length, rawNext.length);
  while (prefix < shortest && previous[prefix] === rawNext[prefix]) {
    prefix += 1;
  }
  // Суффикс никогда не пересекается с префиксом, так что повторная цифра не считается дважды.
  let suffix = 0;
  const tail = shortest - prefix;
  while (suffix < tail && previous[previous.length - 1 - suffix] === rawNext[rawNext.length - 1 - suffix]) {
    suffix += 1;
  }
  const caret = rawNext.length - suffix;
  let significant = 0;
  for (let index = 0; index < caret; index += 1) {
    if (isRawMoneyChar(rawNext[index] ?? '')) {
      significant += 1;
    }
  }
  if (significant === 0) {
    return 0;
  }
  let seen = 0;
  for (let index = 0; index < formattedNext.length; index += 1) {
    const char = formattedNext[index] ?? '';
    if ((char >= '0' && char <= '9') || char === ',') {
      seen += 1;
      if (seen === significant) {
        return index + 1;
      }
    }
  }
  return formattedNext.length;
}

/** Цифры из денежного ввода, `null`, когда ничего не введено. */
export function parseAmountInput(text: string): number | null {
  return parseMoneyInput(text);
}

/** Человеческая сводка расписания для списка «Все платежи» (#16). */
export function formatScheduleLabel(payment: Payment): string {
  const day = payment.dayOfMonth ?? dayjs(payment.startDate).date();
  switch (payment.scheduleType) {
    case 'once':
      return `разовый · ${formatDayMonth(payment.startDate)}`;
    case 'monthly_date':
      return `${day} числа`;
    case 'interval': {
      const step = Math.max(1, payment.intervalValue);
      if (step === 1) {
        return payment.intervalUnit === 'day'
          ? 'каждый день'
          : payment.intervalUnit === 'week'
            ? 'каждую неделю'
            : payment.intervalUnit === 'month'
              ? 'каждый месяц'
              : 'каждый год';
      }
      const unit =
        payment.intervalUnit === 'day'
          ? pluralRu(step, ['день', 'дня', 'дней'])
          : payment.intervalUnit === 'week'
            ? pluralRu(step, ['неделя', 'недели', 'недель'])
            : payment.intervalUnit === 'month'
              ? pluralRu(step, ['месяц', 'месяца', 'месяцев'])
              : pluralRu(step, ['год', 'года', 'лет']);
      return `каждые ${step} ${unit}`;
    }
    default:
      return '';
  }
}
