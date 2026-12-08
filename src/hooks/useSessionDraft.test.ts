import { afterEach, describe, expect, it } from '@jest/globals';
import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'test-renderer';

import { useSessionDraft } from '@/hooks/useSessionDraft';

let current: ReturnType<typeof useSessionDraft<string>>;
function Harness({ scope }: { scope: string }) {
  const draft = useSessionDraft(scope, '');
  useEffect(() => { current = draft; }, [draft]);
  return null;
}
let root: Root;
afterEach(async () => { if (root) await act(() => root.unmount()); });

describe('session-only form drafts', () => {
  it('restores a draft after a route unmount and clears it after submission', async () => {
    root = createRoot();
    await act(() => root.render(createElement(Harness, { scope: 'route-test' })));
    await act(() => current[1]('unfinished'));
    await act(() => root.unmount());
    root = createRoot();
    await act(() => root.render(createElement(Harness, { scope: 'route-test' })));
    expect(current[0]).toBe('unfinished');
    await act(() => current[2]());
    expect(current[0]).toBe('');
  });

  it('isolates account keys and restores the original account on return', async () => {
    root = createRoot();
    await act(() => root.render(createElement(Harness, { scope: 'account-a' })));
    await act(() => current[1]('INVITE-A'));
    await act(() => root.render(createElement(Harness, { scope: 'account-b' })));
    expect(current[0]).toBe('');
    await act(() => root.render(createElement(Harness, { scope: 'account-a' })));
    expect(current[0]).toBe('INVITE-A');
    await act(() => current[2]());
  });
});
