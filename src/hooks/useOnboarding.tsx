import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { loadOnboardingSeen, saveOnboardingSeen } from '@/storage/onboardingStore';

/** What the home screen shows right now: nothing, the invitation or the hints. */
export type OnboardingPhase = 'idle' | 'welcome' | 'hints';

interface OnboardingContextValue {
  /** The stored flag answered: the first-launch invitation waits for this. */
  isReady: boolean;
  /** The hints were seen or dismissed at least once. */
  hasSeenTour: boolean;
  phase: OnboardingPhase;
  /** First launch: show the compact invitation over the dimmed screen. */
  requestWelcome: () => void;
  /** «Показать подсказки» and the settings row: the badges appear at once. */
  startHints: () => void;
  /** «Позже»: the invitation never comes back on its own. */
  dismissWelcome: () => void;
  /** «Готово» and «Выйти из подсказок»: the mode folds and the flag is stored. */
  finishHints: () => void;
}

const OnboardingContext = createContext<OnboardingContextValue | null>(null);

/**
 * Controller of the contextual hints. The flag lives in its own storage key,
 * so the badge mode can be replayed from the settings screen at any moment
 * without touching the feed hints or the settings blob.
 */
export function OnboardingProvider({ children }: { children: ReactNode }) {
  const [isReady, setReady] = useState(false);
  const [hasSeenTour, setSeenTour] = useState(false);
  const [phase, setPhase] = useState<OnboardingPhase>('idle');

  useEffect(() => {
    let cancelled = false;
    void loadOnboardingSeen().then((seen) => {
      if (!cancelled) {
        setSeenTour(seen);
        setReady(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const markSeen = useCallback(() => {
    setSeenTour(true);
    setPhase('idle');
    void saveOnboardingSeen();
  }, []);

  const requestWelcome = useCallback(() => {
    // A running mode or an already finished one never re-opens the invitation.
    setPhase((current) => (current === 'idle' ? 'welcome' : current));
  }, []);

  const startHints = useCallback(() => {
    setPhase('hints');
  }, []);

  const dismissWelcome = useCallback(() => markSeen(), [markSeen]);

  const value = useMemo(
    () => ({
      isReady,
      hasSeenTour,
      phase,
      requestWelcome,
      startHints,
      dismissWelcome,
      finishHints: markSeen,
    }),
    [dismissWelcome, hasSeenTour, isReady, markSeen, phase, requestWelcome, startHints],
  );

  return <OnboardingContext.Provider value={value}>{children}</OnboardingContext.Provider>;
}

export function useOnboarding(): OnboardingContextValue {
  const context = useContext(OnboardingContext);
  if (!context) {
    throw new Error('useOnboarding must be used inside OnboardingProvider');
  }
  return context;
}
