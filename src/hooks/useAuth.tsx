import type { Session, User } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { describeError } from '@/lib/errors';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { assessPassword, MIN_PASSWORD_LENGTH } from '@/utils/password';

/**
 * Настоящая личность через Supabase Auth (#7). Приложение полностью работает
 * и без аккаунта: нет сессии — значит «гость», и платежи живут только в
 * локальном кэше. Вход привязывает этот кэш к облачному workspace.
 */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

export type AuthStatus = 'loading' | 'guest' | 'signedIn';

export interface SignUpResult {
  /** True, когда проект требует, чтобы пользователь сначала подтвердил e-mail. */
  needsConfirmation: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatus;
  isReady: boolean;
  /** False, когда в `.env` нет данных Supabase. */
  isConfigured: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<SignUpResult>;
  signOut: () => Promise<void>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONFIG_ERROR = 'Облако не настроено: добавь ключи Supabase в .env';

const AuthContext = createContext<AuthContextValue | null>(null);

function toAuthUser(user: User): AuthUser {
  const email = user.email ?? '';
  const metadataName = user.user_metadata?.name;
  const name =
    typeof metadataName === 'string' && metadataName.trim() !== ''
      ? metadataName.trim()
      : (email.split('@')[0] ?? email) || 'Аккаунт';
  return { id: user.id, email, name };
}

function validateCredentials(
  email: string,
  password: string,
  mode: 'signIn' | 'signUp',
): void {
  if (!EMAIL_PATTERN.test(email)) {
    throw new Error('Введи e-mail в формате name@example.com');
  }
  if (password.length === 0) {
    throw new Error('Введи пароль');
  }
  // Правила проверяют только новые пароли (#20): у старого аккаунта может быть
  // короткий или утёкший пароль, и отказ просто заблокировал бы владельца.
  if (mode === 'signUp') {
    const assessment = assessPassword(password, email);
    if (!assessment.isValid) {
      throw new Error(
        assessment.hint ?? `Пароль должен быть не короче ${MIN_PASSWORD_LENGTH} символов`,
      );
    }
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isReady, setReady] = useState(!isSupabaseConfigured);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      return;
    }
    let cancelled = false;

    void supabase.auth.getSession().then(({ data }) => {
      if (cancelled) {
        return;
      }
      setSession(data.session ?? null);
      setReady(true);
    });

    // Срабатывает при входе, выходе и обновлении токена; держит UI в синхроне
    // с сохранённой сессией без опроса.
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setReady(true);
    });

    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!isSupabaseConfigured) {
      throw new Error(CONFIG_ERROR);
    }
    const normalized = email.trim().toLowerCase();
    validateCredentials(normalized, password, 'signIn');
    const { error } = await supabase.auth.signInWithPassword({
      email: normalized,
      password,
    });
    if (error) {
      throw new Error(describeError(error));
    }
  }, []);

  const signUp = useCallback(
    async (email: string, password: string): Promise<SignUpResult> => {
      if (!isSupabaseConfigured) {
        throw new Error(CONFIG_ERROR);
      }
      const normalized = email.trim().toLowerCase();
      validateCredentials(normalized, password, 'signUp');
      const { data, error } = await supabase.auth.signUp({
        email: normalized,
        password,
      });
      if (error) {
        throw new Error(describeError(error));
      }
      return { needsConfirmation: data.session === null && data.user !== null };
    },
    [],
  );

  const signOut = useCallback(async () => {
    if (isSupabaseConfigured) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Офлайн: сбрасываем локальную сессию, чтобы устройство снова стало гостем.
        await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
      }
    }
    setSession(null);
  }, []);

  const user = useMemo(() => (session?.user ? toAuthUser(session.user) : null), [session]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status: isReady ? (user ? 'signedIn' : 'guest') : 'loading',
      isReady,
      isConfigured: isSupabaseConfigured,
      signIn,
      signUp,
      signOut,
    }),
    [user, isReady, signIn, signUp, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return context;
}
