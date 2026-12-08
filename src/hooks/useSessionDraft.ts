import { useCallback, useState, useSyncExternalStore, type SetStateAction } from 'react';

// Route replacements unmount forms. Drafts survive only in this JS session;
// credentials must never be written to AsyncStorage or cloud payment rows.
const drafts = new Map<string, unknown>();
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function notify() {
  for (const listener of listeners) listener();
}

export function useSessionDraft<T>(key: string, initial: T) {
  const [fallback] = useState(initial);
  const snapshot = useCallback(() => drafts.has(key) ? drafts.get(key) as T : fallback, [key, fallback]);
  const value = useSyncExternalStore(subscribe, snapshot, snapshot);
  const update = useCallback((action: SetStateAction<T>) => {
    const next = typeof action === 'function'
      ? (action as (value: T) => T)(snapshot()) : action;
    drafts.set(key, next);
    notify();
  }, [key, snapshot]);
  const clear = useCallback(() => {
    drafts.delete(key);
    notify();
  }, [key]);
  return [value, update, clear] as const;
}
