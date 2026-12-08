import { describe, expect, it } from '@jest/globals';

import { evaluateExpression, normalizeExpression } from '@/utils/expression';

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

describe('normalizeExpression', () => {
  it('unifies the minus and division glyphs', () => {
    expect(normalizeExpression('5 − 2 ÷ 2')).toBe('5 - 2 / 2');
  });
});
