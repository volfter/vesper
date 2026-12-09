import { describe, expect, it } from '@jest/globals';

import { evaluateExpression, evaluateLiveExpression, normalizeExpression } from '@/utils/expression';

describe('evaluateExpression', () => {
  it('respects operator precedence', () => {
    expect(evaluateExpression('2 + 3 × 4')).toBe(14);
    expect(evaluateExpression('10 − 6 ÷ 2')).toBe(7);
  });

  it('reads quick-pill segments with a leading sign', () => {
    expect(evaluateExpression('- 1200 + 500')).toBe(-700);
  });

  it('accepts decimal commas and bare percentages', () => {
    expect(evaluateExpression('1,5 + 2')).toBe(3.5);
    expect(evaluateExpression('10%')).toBe(0.1);
    expect(evaluateExpression('200 - 10%')).toBe(199.9);
  });

  it('ignores grouped thousands and keeps decimal commas', () => {
    expect(evaluateExpression('1 490')).toBe(1490);
    expect(evaluateExpression('25 + 1 534')).toBe(1559);
    expect(evaluateExpression('30 000 - 1 490')).toBe(28510);
    expect(evaluateExpression('1\u00A0490 + 1\u2009000')).toBe(2490);
    expect(evaluateExpression('-0,02')).toBe(-0.02);
  });

  it('returns zero for an empty expression', () => {
    expect(evaluateExpression('')).toBe(0);
    expect(evaluateExpression('   ')).toBe(0);
  });

  it('fails safely instead of guessing', () => {
    expect(evaluateExpression('2 +')).toBeNull();
    expect(evaluateExpression('+-')).toBeNull();
    expect(evaluateExpression('1 ÷ 0')).toBeNull();
    expect(evaluateExpression('не число')).toBeNull();
  });
});

describe('evaluateLiveExpression', () => {
  it('previews the running result as the user types', () => {
    expect(evaluateLiveExpression('123')).toBe(123);
    expect(evaluateLiveExpression('123 × 4')).toBe(492);
    expect(evaluateLiveExpression('− 34')).toBe(-34);
  });

  it('falls back to the longest valid prefix after an operator', () => {
    expect(evaluateLiveExpression('123 ×')).toBe(123);
    expect(evaluateLiveExpression('123 × 4 +')).toBe(492);
    expect(evaluateLiveExpression('5 × ÷')).toBe(5);
  });

  it('stays empty for genuinely broken math', () => {
    expect(evaluateLiveExpression('1 ÷ 0')).toBeNull();
    expect(evaluateLiveExpression('не число')).toBeNull();
  });

  it('reads an empty expression as zero', () => {
    expect(evaluateLiveExpression('')).toBe(0);
  });
});

describe('normalizeExpression', () => {
  it('unifies the minus and division glyphs', () => {
    expect(normalizeExpression('5 − 2 ÷ 2')).toBe('5-2/2');
  });

  it('drops thousands separators and turns commas into dots', () => {
    expect(normalizeExpression('1\u00A0490,5')).toBe('1490.5');
  });
});
