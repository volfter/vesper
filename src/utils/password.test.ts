import { describe, expect, it } from '@jest/globals';

import { assessPassword, isCommonPassword } from '@/utils/password';

describe('isCommonPassword', () => {
  it('matches breached passwords as-is', () => {
    expect(isCommonPassword('password')).toBe(true);
    expect(isCommonPassword('12345678')).toBe(true);
    expect(isCommonPassword('йцукен')).toBe(true);
  });

  it('sees through case, leet spelling and padding', () => {
    expect(isCommonPassword('P@ssw0rd')).toBe(true);
    expect(isCommonPassword('letmein!')).toBe(true);
    expect(isCommonPassword('qwerty2026')).toBe(true);
    expect(isCommonPassword('dragon-2019')).toBe(true);
  });

  it('rejects one repeated character', () => {
    expect(isCommonPassword('aaaaaaaa')).toBe(true);
    expect(isCommonPassword('1'.repeat(10))).toBe(true);
  });

  it('passes a long random-looking passphrase', () => {
    expect(isCommonPassword('korrekt-horse-battery')).toBe(false);
    expect(isCommonPassword('заливной-слон-лужа')).toBe(false);
  });
});

describe('assessPassword', () => {
  it('asks for the minimum length first', () => {
    const check = assessPassword('kot1234');
    expect(check.isValid).toBe(false);
    expect(check.problem).toBe('short');
    expect(check.hint).toBe('Ещё 1 символ до минимума');
  });

  it('rejects a leaked password without asking for symbols', () => {
    const check = assessPassword('password123');
    expect(check.isValid).toBe(false);
    expect(check.problem).toBe('common');
    expect(check.hint).toContain('утечек');
  });

  it('rejects a password built from the e-mail local part', () => {
    const check = assessPassword('annaegorova2026', 'anna.egorova@example.com');
    expect(check.isValid).toBe(false);
    expect(check.problem).toBe('email');
  });

  it('accepts a long passphrase and calls it strong', () => {
    const check = assessPassword('korrekt-horse-battery');
    expect(check.isValid).toBe(true);
    expect(check.problem).toBeNull();
    expect(check.score).toBe(3);
    expect(check.hint).toBe('Надёжный пароль');
  });

  it('scores by length, not by character classes', () => {
    expect(assessPassword('ulitka-polzet').score).toBe(2);
    expect(assessPassword('ulitka-polzet-medlenno').score).toBe(3);
    expect(assessPassword('ulitkaaa').score).toBe(1);
  });
});
