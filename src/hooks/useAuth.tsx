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
 * Real identity through Supabase Auth (#7). The app stays fully usable without
 * an account: no session simply means "guest" and the payments live only in
 * the local cache. Signing in attaches that cache to a cloud workspace.
 */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

export type AuthStatus = 'loading' | 'guest' | 'signedIn';

export interface SignUpResult {
  /** True when the project requires the user to confirm the e-mail first. */
  needsConfirmation: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatus;
  isReady: boolean;
  /** False when `.env` has no Supabase credentials. */
  isConfigured: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<SignUpResult>;
  signOut: () => Promise<void>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONFIG_ERROR = 'Облако не настроено: добавьте ключи Supabase в .env';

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
    throw new Error('Введите e-mail в формате name@example.com');
  }
  if (password.length === 0) {
    throw new Error('Введите пароль');
  }
  // The rules only guard new passwords (#20): an old account may hold a
  // shorter or a leaked one, and rejecting it would lock the owner out.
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

    // Fires on sign-in, sign-out and token refresh; keeps the UI in sync with
    // the persisted session without polling.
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
        // Offline: drop the local session so the device becomes a guest again.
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
