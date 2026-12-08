/**
 * Arithmetic behind the in-app calculator. `eval` is never used: the string is
 * walked by a tiny recursive-descent parser, so a malformed expression simply
 * yields `null` instead of running anything.
 */

/** Accepts the glyphs the keypad and the quick pills print. */
export function normalizeExpression(input: string): string {
  return input
    .replace(/[−–—]/g, '-')
    .replace(/[×х]/g, '*')
    .replace(/÷/g, '/')
    .replace(/,/g, '.');
}

/**
 * Result of `input`, or `null` while the expression is incomplete or invalid
 * (a trailing operator, unbalanced symbols, division by zero). An empty
 * expression counts as zero. `%` is a postfix "divide by 100".
 */
export function evaluateExpression(input: string): number | null {
  const source = normalizeExpression(input);

  if (source.trim() === '') {
    return 0;
  }

  let index = 0;

  const skipSpaces = () => {
    while (source[index] === ' ') {
      index += 1;
    }
  };

  const parseNumber = (): number | null => {
    skipSpaces();
    const start = index;
    while (index < source.length && /[0-9.]/.test(source[index] as string)) {
      index += 1;
    }
    if (start === index) {
      return null;
    }
    const value = Number(source.slice(start, index));
    return Number.isFinite(value) ? value : null;
  };

  const parseFactor = (): number | null => {
    skipSpaces();
    let sign = 1;
    while (source[index] === '+' || source[index] === '-') {
      if (source[index] === '-') {
        sign = -sign;
      }
      index += 1;
      skipSpaces();
    }
    let value = parseNumber();
    if (value === null) {
      return null;
    }
    skipSpaces();
    while (source[index] === '%') {
      value /= 100;
      index += 1;
      skipSpaces();
    }
    return sign * value;
  };

  const parseTerm = (): number | null => {
    let value = parseFactor();
    if (value === null) {
      return null;
    }
    for (;;) {
      skipSpaces();
      const operator = source[index];
      if (operator !== '*' && operator !== '/') {
        return value;
      }
      index += 1;
      const right = parseFactor();
      if (right === null) {
        return null;
      }
      if (operator === '/' && right === 0) {
        return null;
      }
      value = operator === '*' ? value * right : value / right;
    }
  };

  const parseSum = (): number | null => {
    let value = parseTerm();
    if (value === null) {
      return null;
    }
    for (;;) {
      skipSpaces();
      const operator = source[index];
      if (operator !== '+' && operator !== '-') {
        return value;
      }
      index += 1;
      const right = parseTerm();
      if (right === null) {
        return null;
      }
      value = operator === '+' ? value + right : value - right;
    }
  };

  const total = parseSum();
  skipSpaces();
  if (total === null || index !== source.length || !Number.isFinite(total)) {
    return null;
  }
  return total;
}
