import * as SecureStore from 'expo-secure-store';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';

/**
 * Guest-first identity (#7). The app is fully usable without an account;
 * signing in only attaches the local workspace to a stable owner id so a
 * future sync backend can address it. The session lives in the secure
 * keychain — never in AsyncStorage.
 */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

export type AuthStatus = 'loading' | 'guest' | 'signedIn';

interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatus;
  isReady: boolean;
  signIn: (email: string) => Promise<AuthUser>;
  signOut: () => Promise<void>;
}

const SESSION_KEY = 'vesper.session.v1';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const AuthContext = createContext<AuthContextValue | null>(null);

/** Small, stable, non-cryptographic id derived from the e-mail. */
function ownerIdForEmail(email: string): string {
  let hash = 5381;
  const normalized = email.trim().toLowerCase();
  for (let index = 0; index < normalized.length; index += 1) {
    hash = (hash * 33) ^ normalized.charCodeAt(index);
  }
  return `user_${(hash >>> 0).toString(36)}`;
}

function isAuthUser(value: unknown): value is AuthUser {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Partial<AuthUser>;
  return (
    typeof candidate.id === 'string' &&
    candidate.id.length > 0 &&
    typeof candidate.email === 'string' &&
    typeof candidate.name === 'string'
  );
}

async function readSession(): Promise<AuthUser | null> {
  // `expo-secure-store` has no web implementation; the guest session simply
  // stays in memory there.
  if (Platform.OS === 'web') {
    return null;
  }
  try {
    const raw = await SecureStore.getItemAsync(SESSION_KEY);
    if (raw === null) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    return isAuthUser(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function writeSession(user: AuthUser | null): Promise<void> {
  if (Platform.OS === 'web') {
    return;
  }
  try {
    if (user === null) {
      await SecureStore.deleteItemAsync(SESSION_KEY);
    } else {
      await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(user));
    }
  } catch {
    // A failed keychain write only costs the session on the next launch.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isReady, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void readSession().then((stored) => {
      if (!cancelled) {
        setUser(stored);
        setReady(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const signIn = useCallback(async (email: string): Promise<AuthUser> => {
    const normalized = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalized)) {
      throw new Error('Введите e-mail в формате name@example.com');
    }
    const localPart = normalized.split('@')[0] ?? normalized;
    const next: AuthUser = {
      id: ownerIdForEmail(normalized),
      email: normalized,
      name: localPart,
    };
    await writeSession(next);
    setUser(next);
    return next;
  }, []);

  const signOut = useCallback(async () => {
    await writeSession(null);
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status: isReady ? (user ? 'signedIn' : 'guest') : 'loading',
      isReady,
      signIn,
      signOut,
    }),
    [user, isReady, signIn, signOut],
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
