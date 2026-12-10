import { describe, expect, it } from '@jest/globals';

import {
  DEFAULT_CURRENCY,
  formatMoney,
  formatMoneyInput,
  formatNumber,
  formatVariance,
  moneyCaretAfterFormat,
  normalizeMoneyInput,
  parseMoneyInput,
} from '@/utils/format';

const SUM = { maxIntegerDigits: 9 } as const;
const VARIANCE = { maxIntegerDigits: 7 } as const;

describe('normalizeMoneyInput (#51)', () => {
  it('turns a dot into the comma separator', () => {
    expect(normalizeMoneyInput('12.34', SUM)).toBe('12,34');
    expect(normalizeMoneyInput('0.5', SUM)).toBe('0,5');
  });

  it('groups thousands while typing', () => {
    expect(normalizeMoneyInput('3487', SUM)).toBe('3\u00A0487');
    expect(normalizeMoneyInput('1234567,89', SUM)).toBe('1\u00A0234\u00A0567,89');
    expect(normalizeMoneyInput('999999999', SUM)).toBe('999\u00A0999\u00A0999');
  });

  it('collapses any paste to digits and one decimal separator', () => {
    expect(normalizeMoneyInput('1 234,56 ₽', SUM)).toBe('1\u00A0234,56');
    expect(normalizeMoneyInput('  1\u00A0234,56\u00A0₽  ', SUM)).toBe('1\u00A0234,56');
    expect(normalizeMoneyInput('1,234,56', SUM)).toBe('1,23');
  });

  it('limits the whole part by digits, grouping aside', () => {
    expect(normalizeMoneyInput('1234567890', SUM)).toBe('123\u00A0456\u00A0789');
    expect(normalizeMoneyInput('1234567890,56', SUM)).toBe('123\u00A0456\u00A0789,56');
    expect(normalizeMoneyInput('12345678,9', VARIANCE)).toBe('1\u00A0234\u00A0567,9');
  });

  it('keeps a trailing comma grouped and cuts the fraction at two digits', () => {
    expect(normalizeMoneyInput('1200,', SUM)).toBe('1\u00A0200,');
    expect(normalizeMoneyInput('12,345', SUM)).toBe('12,34');
  });

  it('grows a zero before a leading separator and drops spare zeros', () => {
    expect(normalizeMoneyInput(',5', SUM)).toBe('0,5');
    expect(normalizeMoneyInput('.5', SUM)).toBe('0,5');
    expect(normalizeMoneyInput(',', SUM)).toBe('0,');
    expect(normalizeMoneyInput('0005', SUM)).toBe('5');
    expect(normalizeMoneyInput('0,05', SUM)).toBe('0,05');
  });

  it('returns an empty string when nothing numeric was typed', () => {
    expect(normalizeMoneyInput('', SUM)).toBe('');
    expect(normalizeMoneyInput('₽ ₽', SUM)).toBe('');
  });
});

describe('parseMoneyInput (#51)', () => {
  it('parses grouped text, both separators and rounds to kopecks', () => {
    expect(parseMoneyInput('12,34')).toBe(12.34);
    expect(parseMoneyInput('12.34')).toBe(12.34);
    expect(parseMoneyInput('0,05')).toBe(0.05);
    expect(parseMoneyInput('1 234,56')).toBe(1234.56);
    expect(parseMoneyInput('1\u00A0234,56')).toBe(1234.56);
    expect(parseMoneyInput('3 487,50')).toBe(3487.5);
    expect(parseMoneyInput('1\u202F234,56')).toBe(1234.56);
    expect(parseMoneyInput('1200,')).toBe(1200);
  });

  it('rejects empty, lone separator and malformed input', () => {
    expect(parseMoneyInput('')).toBeNull();
    expect(parseMoneyInput(',')).toBeNull();
    expect(parseMoneyInput('12,3,4')).toBeNull();
    expect(parseMoneyInput('abc')).toBeNull();
  });
});

describe('formatNumber and formatMoney (#51)', () => {
  it('groups the whole part and hides zero kopecks', () => {
    expect(formatNumber(1200)).toBe('1\u00A0200');
    expect(formatNumber(999999999)).toBe('999\u00A0999\u00A0999');
  });

  it('prints non-zero kopecks with exactly two digits', () => {
    expect(formatNumber(1200.5)).toBe('1\u00A0200,50');
    expect(formatNumber(0.05)).toBe('0,05');
    expect(formatNumber(12830.5)).toBe('12\u00A0830,50');
  });

  it('rounds away floating-point tails before printing', () => {
    expect(formatNumber(0.1 + 0.2)).toBe('0,30');
    expect(formatNumber(0.1 + 0.2 - 0.3)).toBe('0');
    expect(formatVariance(0.1 + 0.2)).toBe('±\u00A00,30');
  });

  it('keeps the currency sign and the default unit', () => {
    expect(formatMoney(12830.5, 'RUB')).toBe('12\u00A0830,50\u00A0₽');
    expect(formatMoney(0.05, 'USD')).toBe('0,05\u00A0$');
    expect(formatMoney(1200)).toBe('1\u00A0200\u00A0₽');
    expect(DEFAULT_CURRENCY).toBe('RUB');
  });

  it('writes field text with a comma and grouped thousands', () => {
    expect(formatMoneyInput(1200)).toBe('1\u00A0200');
    expect(formatMoneyInput(3487)).toBe('3\u00A0487');
    expect(formatMoneyInput(1200.5)).toBe('1\u00A0200,50');
    expect(formatMoneyInput(3487.5)).toBe('3\u00A0487,50');
    expect(formatMoneyInput(0.05)).toBe('0,05');
  });
});

describe('moneyCaretAfterFormat (#51)', () => {
  it('keeps the caret at the end when a new group opens', () => {
    expect(moneyCaretAfterFormat('348', '3487', '3\u00A0487')).toBe(5);
  });

  it('keeps the caret beside a digit typed mid-number', () => {
    expect(moneyCaretAfterFormat('3\u00A0487', '3\u00A09487', '39\u00A0487')).toBe(2);
  });

  it('keeps the caret at the deletion point', () => {
    expect(moneyCaretAfterFormat('34\u00A0875', '34\u00A075', '3\u00A0475')).toBe(3);
  });

  it('lands at the end of a pasted sum and after a leading comma', () => {
    expect(moneyCaretAfterFormat('', '1\u00A0234,56', '1\u00A0234,56')).toBe(8);
    expect(moneyCaretAfterFormat('', ',5', '0,5')).toBe(2);
    expect(moneyCaretAfterFormat('1\u00A0200', '', '')).toBe(0);
  });
});
