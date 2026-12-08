import { useCallback, useEffect, useRef } from 'react';
import {
  findNodeHandle,
  Keyboard,
  Platform,
  TextInput,
  type ScrollViewInstance,
  type TextInputFocusEvent,
} from 'react-native';

/** Space above the focused field so its label and error stay in view. */
const FOCUS_MARGIN = 24;

interface KeyboardScrollHandle {
  scrollResponderScrollNativeHandleToKeyboard?: (
    handle: number,
    offset?: number,
    preventNegativeScrollOffset?: boolean,
  ) => void;
}

/**
 * Scrolls the form to the input that just took focus (#32/#33), so the
 * keyboard never hides the field or its error. The responder lives on the
 * ScrollView instance but is missing from the public typings.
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
    // Focus can fire before the keyboard has a frame. Retry after it settles.
    const show = Keyboard.addListener('keyboardDidShow', scrollAfterLayout);
    const change = Keyboard.addListener('keyboardDidChangeFrame', scrollAfterLayout);
    return () => {
      show.remove();
      change.remove();
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [scrollToFocused]);

  const onInputFocus = useCallback((event: TextInputFocusEvent) => {
    // `findNodeHandle` throws on react-native-web: the browser already pulls a
    // focused input into view, and `block: 'nearest'` keeps the layout still.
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
