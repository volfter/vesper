import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { act, createElement, useEffect } from 'react';
import { findNodeHandle, Keyboard, Platform, TextInput, type TextInputFocusEvent } from 'react-native';
import { createRoot, type Root } from 'test-renderer';

import { KeyboardAwareView } from '@/components/KeyboardAwareView';
import { useKeyboardScroll } from '@/hooks/useKeyboardScroll';

jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  findNodeHandle: jest.fn((target: unknown) => target),
  Keyboard: { addListener: jest.fn(() => ({ remove: jest.fn() })) },
  TextInput: { State: { currentlyFocusedInput: jest.fn() } },
}));

let hook: ReturnType<typeof useKeyboardScroll>;
function Harness() {
  const scroll = useKeyboardScroll();
  useEffect(() => { hook = scroll; }, [scroll]);
  return createElement(KeyboardAwareView);
}
let root: Root;
afterEach(async () => {
  if (root) await act(() => root.unmount());
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

async function render() {
  root = createRoot();
  await act(() => root.render(createElement(Harness)));
}

describe('keyboard visibility handling', () => {
  it('retries scrolling after the keyboard frame settles and ignores lost focus', async () => {
    jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback) => { callback(0); return 1; });
    jest.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {});
    await render();
    const scroll = jest.fn();
    Object.assign(hook.ref, { current: { scrollResponderScrollNativeHandleToKeyboard: scroll } });
    jest.mocked(TextInput.State.currentlyFocusedInput).mockReturnValue(42 as never);
    hook.onInputFocus({ target: 42 } as unknown as TextInputFocusEvent);
    expect(scroll).toHaveBeenCalledWith(42, 24, true);
    const show = jest.mocked(Keyboard.addListener).mock.calls.find(([name]) => name === 'keyboardDidShow')![1];
    show({} as never);
    expect(scroll).toHaveBeenCalledTimes(2);
    jest.mocked(TextInput.State.currentlyFocusedInput).mockReturnValue(undefined);
    show({} as never);
    expect(scroll).toHaveBeenCalledTimes(2);
  });

  it('uses browser scrolling without calling native node handles on web', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    await render();
    const scrollIntoView = jest.fn();
    hook.onInputFocus({ target: { scrollIntoView } } as unknown as TextInputFocusEvent);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    expect(findNodeHandle).not.toHaveBeenCalled();
    expect(Keyboard.addListener).not.toHaveBeenCalled();
  });

  it.each(['ios', 'android'] as const)('keeps avoidance enabled on %s', async (os) => {
    jest.replaceProperty(Platform, 'OS', os);
    await render();
    const view = root.container.queryAll((node) => node.type === 'KeyboardAvoidingView')[0]!;
    expect(view.props.behavior).toBe(os === 'ios' ? 'padding' : 'height');
  });
});
