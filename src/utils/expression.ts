/**
 * Arithmetic behind the in-app calculator. `eval` is never used: the string is
 * walked by a tiny recursive-descent parser, so a malformed expression simply
 * yields `null` instead of running anything.
 */

/**
 * Accepts the glyphs the keypad and the quick pills print. Whitespace is
 * dropped entirely, so grouped thousands ("1 490", "1\u00A0490") collapse into
 * one number and a decimal comma becomes a dot.
 */
export function normalizeExpression(input: string): string {
  return input
    .replace(/\s/g, '')
    .replace(/[−–—]/g, '-')
    .replace(/[×х]/g, '*')
    .replace(/÷/g, '/')
    .replace(/,/g, '.');
}

/**
 * Result of `input`, or `null` while the expression is incomplete or invalid
 * (a trailing operator, unbalanced or unclosed brackets, division by zero). An
 * empty expression counts as zero. `%` is a postfix "divide by 100".
 */
export function evaluateExpression(input: string): number | null {
  const source = normalizeExpression(input);

  if (source === '') {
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

  /** A number or a bracketed sum: `(456 + 44)` counts as one operand. */
  const parsePrimary = (): number | null => {
    skipSpaces();
    if (source[index] === '(') {
      index += 1;
      const inner = parseSum();
      skipSpaces();
      if (inner === null || source[index] !== ')') {
        return null;
      }
      index += 1;
      return inner;
    }
    return parseNumber();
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
    let value = parsePrimary();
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

/**
 * Value to show while the user is still typing: the result of the whole
 * expression when it parses, otherwise the longest parseable prefix
 * ("123 ×" → 123). Keeps the big display alive between operands instead of
 * flickering a dash after every operator.
 */
export function evaluateLiveExpression(input: string): number | null {
  let candidate = input.trimEnd();

  for (;;) {
    const value = evaluateExpression(candidate);
    if (value !== null) {
      return value;
    }
    // Only a dangling operator or bracket means "still typing"; anything else
    // is broken math. Checked on the normalized text so `−` and `×` count too.
    if (!/[+\-*/%,.(]$/.test(normalizeExpression(candidate))) {
      return null;
    }
    candidate = candidate.slice(0, -1).trimEnd();
  }
}

/** A trailing sign that is still waiting for its right-hand operand. */
export function endsWithOperator(input: string): boolean {
  return /[+−×÷-]$/.test(input);
}

/**
 * Joins the charges ticked in the period checklist into the manual entry. The
 * ticked rows always read as one additive group; how it joins depends on the
 * sign sitting at the seam:
 * - an empty entry (or a lone `0`) takes the group as is — `456 + 44`;
 * - a finished number takes a plus — `1000 + 456 + 44`;
 * - a trailing `+` glues the group on as is — `334 + 456 + 44`;
 * - a trailing `−`, `×` or `÷` binds the whole group, so two or more charges
 *   get brackets — `334 − (456 + 44)` — while a single one stays bare.
 */
export function composeCheckedGroup(base: string, amounts: readonly number[]): string {
  if (amounts.length === 0) {
    return base.trimEnd();
  }
  const group = amounts.join(' + ');
  const head = base.trimEnd();

  if (endsWithOperator(head)) {
    const operator = head.slice(-1);
    const rest = head.slice(0, -1).trimEnd();
    const joined = operator !== '+' && amounts.length > 1 ? `(${group})` : group;
    return rest === '' ? `${operator} ${joined}` : `${rest} ${operator} ${joined}`;
  }

  // A lone zero is an empty entry: the group replaces it outright.
  if (head === '' || /^0+$/.test(head)) {
    return group;
  }
  return `${head} + ${group}`;
}

/**
 * Backspace inside the calculator: one glyph at a time, except that a
 * bracketed group leaves as a whole — dropping only `)` would leave the entry
 * unbalanced — and takes the operator that introduced it along.
 */
export function backspaceExpression(input: string): string {
  const text = input.trimEnd();

  if (!text.endsWith(')')) {
    return text.slice(0, -1).trimEnd();
  }

  let depth = 0;
  for (let index = text.length - 1; index >= 0; index -= 1) {
    if (text[index] === ')') {
      depth += 1;
    } else if (text[index] === '(') {
      depth -= 1;
      if (depth === 0) {
        return text.slice(0, index).replace(/[+−×÷-]\s*$/, '').trimEnd();
      }
    }
  }
  return text.slice(0, -1);
}
