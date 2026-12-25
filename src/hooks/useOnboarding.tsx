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

/** Что сейчас показывает главный экран: ничего, приглашение или подсказки. */
export type OnboardingPhase = 'idle' | 'welcome' | 'hints';

interface OnboardingContextValue {
  /** Сохранённый флаг ответил: приглашение при первом запуске ждёт именно его. */
  isReady: boolean;
  /** Подсказки уже видели или закрывали хотя бы раз. */
  hasSeenTour: boolean;
  phase: OnboardingPhase;
  /** Первый запуск: показываем компактное приглашение поверх затемнённого экрана. */
  requestWelcome: () => void;
  /** «Показать подсказки» и строка в настройках: бейджи появляются сразу. */
  startHints: () => void;
  /** «Позже»: приглашение само больше не вернётся. */
  dismissWelcome: () => void;
  /** «Готово» и «Выйти из подсказок»: режим сворачивается, флаг сохраняется. */
  finishHints: () => void;
}

const OnboardingContext = createContext<OnboardingContextValue | null>(null);

/**
 * Контроллер контекстных подсказок. Флаг живёт в отдельном ключе хранилища,
 * так что режим бейджей можно в любой момент перезапустить с экрана настроек,
 * не задевая подсказки ленты и общий блоб настроек.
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
    // Уже запущенный или завершённый режим приглашение никогда не открывает заново.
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
