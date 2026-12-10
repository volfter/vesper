import { useCallback, useRef, useState } from 'react';
import type { TextInputSelectionChangeEvent } from 'react-native';

import { moneyCaretAfterFormat, normalizeMoneyInput, type MoneyInputOptions } from '@/utils/format';

interface MoneySelection {
  start: number;
  end: number;
}

export interface MoneyInputController {
  /** Grouped text the field renders ("3 487,50"). */
  value: string;
  onChangeText: (text: string) => void;
  /** One-commit caret override while grouping spaces shift (#51). */
  selection: MoneySelection | undefined;
  onSelectionChange: (event: TextInputSelectionChangeEvent) => void;
}

/**
 * Controlled money field that groups thousands as the user types (#51).
 *
 * Expo's rule for controlled inputs: when `onChangeText` rewrites the text, the
 * caret must be written together with the value, or fast typing lands digits in
 * the wrong spot. The raw native edit is diffed against the last formatted
 * value, so the caret follows the same significant characters, never the
 * grouping spaces. Once the native field reports that same caret, the override
 * is dropped and the field is uncontrolled again, so a tap or drag is never
 * fought by a stale selection.
 */
export function useMoneyInput(
  initialText: string,
  options: MoneyInputOptions,
): MoneyInputController {
  const [value, setValue] = useState(initialText);
  const [selection, setSelection] = useState<MoneySelection | undefined>();
  // Two keystrokes can reach the JS thread before React commits the first one,
  // so the diff reads the last native result instead of the last render.
  const valueRef = useRef(initialText);
  const { maxIntegerDigits, maxDecimals } = options;

  const onChangeText = useCallback((text: string) => {
    const next = normalizeMoneyInput(text, { maxIntegerDigits, maxDecimals });
    const caret = next === text ? null : moneyCaretAfterFormat(valueRef.current, text, next);
    valueRef.current = next;
    setValue(next);
    setSelection(caret === null ? undefined : { start: caret, end: caret });
  }, [maxIntegerDigits, maxDecimals]);

  const onSelectionChange = useCallback(
    (event: TextInputSelectionChangeEvent) => {
      const { start, end } = event.nativeEvent.selection;
      setSelection((current) =>
        current !== undefined && current.start === start && current.end === end
          ? undefined
          : current,
      );
    },
    [],
  );

  return { value, onChangeText, selection, onSelectionChange };
}
