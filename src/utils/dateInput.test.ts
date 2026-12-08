import { describe, expect, it } from '@jest/globals';

import { maskDateInput, parseDateInput, validateDateInput } from '@/utils/format';

describe('maskDateInput', () => {
  it('groups continuous digits and keeps auto-dots flowing', () => {
    expect(maskDateInput('311')).toBe('31.1');
    expect(maskDateInput('3112')).toBe('31.12');
    expect(maskDateInput('31122')).toBe('31.12.2');
    expect(maskDateInput('31122026')).toBe('31.12.2026');
  });

  it('normalizes pasted separators', () => {
    expect(maskDateInput('31/12/2026')).toBe('31.12.2026');
    expect(maskDateInput('31 12 2026')).toBe('31.12.2026');
    expect(maskDateInput('1.1.2026')).toBe('1.1.2026');
  });

  it('never lets a day or month keep a third digit', () => {
    expect(maskDateInput('123.05.2026')).toBe('12.05.2026');
    expect(maskDateInput('31.123.2026')).toBe('31.12.2026');
  });

  it('keeps partial input and the separator just typed', () => {
    expect(maskDateInput('3')).toBe('3');
    expect(maskDateInput('31')).toBe('31');
    expect(maskDateInput('31.')).toBe('31.');
    expect(maskDateInput('31.1')).toBe('31.1');
    expect(maskDateInput('31.12.')).toBe('31.12.');
  });

  it('strips junk and caps the year at four digits', () => {
    expect(maskDateInput('31.12.2026_')).toBe('31.12.2026');
    expect(maskDateInput('31122026999')).toBe('31.12.2026');
  });
});

describe('validateDateInput', () => {
  it('accepts a real calendar day', () => {
    expect(validateDateInput('31.12.2026')).toEqual({ ok: true, iso: '2026-12-31' });
    expect(parseDateInput('1.1.2026')).toBe('2026-01-01');
  });

  it('separates a broken shape from a nonexistent day', () => {
    expect(validateDateInput('31.1')).toEqual({ ok: false, reason: 'format' });
    expect(validateDateInput('')).toEqual({ ok: false, reason: 'format' });
    expect(validateDateInput('31.02.2026')).toEqual({ ok: false, reason: 'calendar' });
    expect(validateDateInput('31.13.2026')).toEqual({ ok: false, reason: 'calendar' });
    expect(parseDateInput('31.02.2026')).toBeNull();
  });
});
