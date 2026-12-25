import { useCallback, useEffect, useRef } from 'react';
import {
  findNodeHandle,
  Keyboard,
  Platform,
  TextInput,
  type ScrollViewInstance,
  type TextInputFocusEvent,
} from 'react-native';

/** Отступ над активным полем, чтобы его подпись и ошибка оставались в кадре. */
const FOCUS_MARGIN = 24;

interface KeyboardScrollHandle {
  scrollResponderScrollNativeHandleToKeyboard?: (
    handle: number,
    offset?: number,
    preventNegativeScrollOffset?: boolean,
  ) => void;
}

/**
 * Прокручивает форму к только что сфокусированному полю (#32/#33), чтобы
 * клавиатура не прятала его подпись или ошибку. Сам респондер живёт на
 * экземпляре ScrollView, но в публичных типах его нет.
 */
export function useKeyboardScroll() {
  const ref = useRef<ScrollViewInstance>(null);
  const focusedHandle = useRef<number | null>(null);
  const frame = useRef<number | null>(null);

  const scrollToFocused = useCallback(() => {
    const handle = focusedHandle.current;
    const focused = TextInput.State.currentlyFocusedInput();
    if (handle === null || !focused || findNodeHandle(focused) !== handle) return;
    const responder = ref.current as unknown as KeyboardScrollHandle | null;
    responder?.scrollResponderScrollNativeHandleToKeyboard?.(handle, FOCUS_MARGIN, true);
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const scrollAfterLayout = () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(scrollToFocused);
    };
    // Фокус может сработать до того, как у клавиатуры появится кадр. Повторяем, когда она устоится.
    const show = Keyboard.addListener('keyboardDidShow', scrollAfterLayout);
    const change = Keyboard.addListener('keyboardDidChangeFrame', scrollAfterLayout);
    return () => {
      show.remove();
      change.remove();
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [scrollToFocused]);

  const onInputFocus = useCallback((event: TextInputFocusEvent) => {
    // `findNodeHandle` падает в react-native-web: браузер сам прокручивает
    // фокусное поле в вид, а `block: 'nearest'` не дёргает вёрстку.
    if (Platform.OS === 'web') {
      const target = event.target as unknown as HTMLElement | null;
      target?.scrollIntoView?.({ block: 'nearest' });
      return;
    }
    const handle = findNodeHandle(event.target);
    if (handle == null) {
      return;
    }
    focusedHandle.current = handle;
    scrollToFocused();
  }, [scrollToFocused]);

  return { ref, onInputFocus };
}

export type InputFocusHandler = (event: TextInputFocusEvent) => void;
