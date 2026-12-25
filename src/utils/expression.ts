/**
 * Арифметика встроенного калькулятора. `eval` не используется: строку
 * обходит крошечный рекурсивный парсер, так что кривое выражение просто
 * возвращает `null`, а не выполняет что-то.
 */

/**
 * Принимает символы, которые печатает клавиатура и быстрые пилюли. Пробелы
 * выкидываются целиком, так что сгруппированные тысячи («1 490», «1\u00A0490»)
 * схлопываются в одно число, а десятичная запятая становится точкой.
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
 * Результат `input` или `null`, пока выражение неполное или некорректное
 * (оператор в конце, несбалансированные или незакрытые скобки, деление на
 * ноль). Пустое выражение считается нулём. `%` — постфиксная операция «делить на 100».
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

  /** Число или сумма в скобках: `(456 + 44)` считается одним операндом. */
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
 * Значение для показа, пока пользователь ещё печатает: результат всего
 * выражения, если оно разбирается, иначе самый длинный разбираемый префикс
 * («123 ×» → 123). Так большой дисплей остаётся живым между операндами,
 * а не мигает прочерком после каждого оператора.
 */
export function evaluateLiveExpression(input: string): number | null {
  let candidate = input.trimEnd();

  for (;;) {
    const value = evaluateExpression(candidate);
    if (value !== null) {
      return value;
    }
    // Только висящий оператор или скобка означают «ещё печатает»; всё остальное —
    // сломанная математика. Проверяем по нормализованному тексту, чтобы `−` и `×` тоже считались.
    if (!/[+\-*/%,.(]$/.test(normalizeExpression(candidate))) {
      return null;
    }
    candidate = candidate.slice(0, -1).trimEnd();
  }
}

/** Знак в конце, который всё ещё ждёт правый операнд. */
export function endsWithOperator(input: string): boolean {
  return /[+−×÷-]$/.test(input);
}

/**
 * Склеивает отмеченные траты из чек-листа периода с ручным вводом.
 * Отмеченные строки всегда читаются как одна группа сложения; как именно они
 * присоединяются, зависит от знака на стыке:
 * - пустая запись (или одинокий `0`) принимает группу как есть — `456 + 44`;
 * - законченное число принимает плюс — `1000 + 456 + 44`;
 * - висящий `+` приклеивает группу как есть — `334 + 456 + 44`;
 * - висящий `−`, `×` или `÷` связывает всю группу, поэтому две и больше траты
 *   получают скобки — `334 − (456 + 44)` — а одна остаётся без них.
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

  // Одинокий ноль — пустая запись: группа просто заменяет его.
  if (head === '' || /^0+$/.test(head)) {
    return group;
  }
  return `${head} + ${group}`;
}

/**
 * Backspace внутри калькулятора: по одному символу, кроме группы в скобках —
 * она уходит целиком (оставить только `)` означало бы несбалансированную
 * запись) и уводит с собой оператор, который её ввёл.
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
