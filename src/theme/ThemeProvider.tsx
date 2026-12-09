import { createContext, useContext, useMemo, type ReactNode } from 'react';

import { useSettings } from '@/hooks/useSettings';

import { buildTheme, type Theme } from './index';
import type { Colors } from './colors';

const ThemeContext = createContext<Theme | null>(null);

/** Eight themes (#36): the stored `themeId` picks the palette; no system mode. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  const theme = useMemo(() => buildTheme(settings.themeId), [settings.themeId]);

  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return context;
}

export function useColors(): Colors {
  return useTheme().colors;
}

/**
 * Styles that depend on the palette are built per theme and memoized.
 * `factory` must be a module-level constant so the memo stays stable.
 */
export function useThemedStyles<T>(factory: (theme: Theme) => T): T {
  const theme = useTheme();
  return useMemo(() => factory(theme), [factory, theme]);
}
