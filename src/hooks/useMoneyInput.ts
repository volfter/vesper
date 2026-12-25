import { useCallback, useRef, useState } from 'react';
import type { TextInputSelectionChangeEvent } from 'react-native';

import { moneyCaretAfterFormat, normalizeMoneyInput, type MoneyInputOptions } from '@/utils/format';

interface MoneySelection {
  start: number;
  end: number;
}

export interface MoneyInputController {
  /** Отформатированный текст, который показывает поле («3 487,50»). */
  value: string;
  onChangeText: (text: string) => void;
  /** Разовый ручной перехват курсора, пока сдвигаются пробелы группировки (#51). */
  selection: MoneySelection | undefined;
  onSelectionChange: (event: TextInputSelectionChangeEvent) => void;
}

/**
 * Контролируемое денежное поле, которое группирует тысячи прямо при вводе (#51).
 *
 * Правило Expo для контролируемых инпутов: если `onChangeText` переписывает
 * текст, курсор нужно выставлять вместе со значением, иначе при быстром вводе
 * цифры улетят не туда. Сырое нативное изменение сравнивается с последним
 * отформатированным значением, чтоб курсор шёл по тем же значащим символам, а
 * не по пробелам группировки. Как только нативное поле сообщает тот же курсор,
 * перехват снимается и поле снова становится неконтролируемым — так тап или
 * перетаскивание не воюют с устаревшим выделением.
 */
export function useMoneyInput(
  initialText: string,
  options: MoneyInputOptions,
): MoneyInputController {
  const [value, setValue] = useState(initialText);
  const [selection, setSelection] = useState<MoneySelection | undefined>();
  // Два нажатия могут долететь до JS-потока раньше, чем React закоммитит первое,
  // поэтому диф читает последний нативный результат, а не прошлый рендер.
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
