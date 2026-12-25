import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { useAuth } from '@/hooks/useAuth';
import { usePeriodPayments } from '@/hooks/usePeriodPayments';
import {
  loadCategories,
  normalizeCategoryName,
  saveCategories,
  validateCategoryName,
} from '@/storage/categoriesStore';
import { CATEGORY_PRESETS, collectCategories, mergeCategories } from '@/utils/categories';

export interface CategoriesState {
  /** Названия вкладок в порядке показа; «Без категории» подразумевается и в списке не значится. */
  categories: readonly string[];
  isHydrated: boolean;
  /** Текст ошибки при неудаче, `null` после добавления вкладки. */
  addCategory: (name: string) => string | null;
  /** Текст ошибки при неудаче, `null` после переименования (платежи следуют за ним). */
  renameCategory: (from: string, to: string) => string | null;
  /** Удаляет вкладку; её платежи возвращаются в «Без категории». */
  removeCategory: (name: string) => void;
}

const CategoriesContext = createContext<CategoriesState | null>(null);

/**
 * Список категорий пользователя, не зависящий от видимого периода: вкладки
 * не должны пропадать только из-за того, что в текущем окне нет трат по
 * категории. Хранится для каждого workspace и отражается в платежах при
 * переименовании/удалении, чтобы лента никогда не ссылалась на исчезнувшую вкладку.
 */
export function CategoriesProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const {
    sync,
    payments,
    isHydrated: paymentsHydrated,
    renameCategory: renameInPayments,
    clearCategory: clearInPayments,
  } = usePeriodPayments();

  const [categories, setCategories] = useState<string[]>([...CATEGORY_PRESETS]);
  /**
   * Бакет, для которого загружен список; `undefined`, пока не пришло первое
   * чтение. Выводить гидратацию из него — способ избежать setState внутри
   * тела эффекта.
   */
  const [hydratedBucket, setHydratedBucket] = useState<string | undefined>(undefined);

  // Тот же бакет, который ставит `savePayment`: гость и вошедший пользователь
  // никогда не перезапишут список вкладок друг друга.
  const workspaceId = sync.workspaceId ?? (user ? `ws_${user.id}` : null);
  const bucket = workspaceId ?? 'local';

  const listRef = useRef<string[]>(categories);

  useEffect(() => {
    let cancelled = false;
    void loadCategories(workspaceId).then((stored) => {
      if (cancelled) {
        return;
      }
      listRef.current = stored;
      setCategories(stored);
      setHydratedBucket(workspaceId ?? 'local');
    });
    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  const commit = useCallback(
    (next: string[]) => {
      listRef.current = next;
      setCategories(next);
      void saveCategories(workspaceId, next);
    },
    [workspaceId],
  );

  useEffect(() => {
    if (!paymentsHydrated || hydratedBucket !== bucket) return;
    const next = mergeCategories(listRef.current, collectCategories(payments));
    if (next.length !== listRef.current.length) commit(next);
  }, [payments, paymentsHydrated, hydratedBucket, bucket, commit]);

  const addCategory = useCallback(
    (raw: string): string | null => {
      const error = validateCategoryName(raw, listRef.current);
      const name = normalizeCategoryName(raw);
      if (error !== null || name === null) {
        return error ?? 'Введи название категории';
      }
      commit([...listRef.current, name]);
      return null;
    },
    [commit],
  );

  const renameCategory = useCallback(
    (from: string, to: string): string | null => {
      const index = listRef.current.indexOf(from);
      if (index === -1) {
        return null;
      }
      const others = listRef.current.filter((_, position) => position !== index);
      const error = validateCategoryName(to, others);
      const name = normalizeCategoryName(to);
      if (error !== null || name === null) {
        return error ?? 'Введи название категории';
      }
      if (name === from) {
        return null;
      }
      commit(listRef.current.map((item, position) => (position === index ? name : item)));
      renameInPayments(from, name);
      return null;
    },
    [commit, renameInPayments],
  );

  const removeCategory = useCallback(
    (name: string) => {
      if (!listRef.current.includes(name)) {
        return;
      }
      commit(listRef.current.filter((item) => item !== name));
      clearInPayments(name);
    },
    [commit, clearInPayments],
  );

  const value = useMemo<CategoriesState>(
    () => ({
      categories,
      isHydrated: hydratedBucket === bucket,
      addCategory,
      renameCategory,
      removeCategory,
    }),
    [categories, hydratedBucket, bucket, addCategory, renameCategory, removeCategory],
  );

  return <CategoriesContext.Provider value={value}>{children}</CategoriesContext.Provider>;
}

export function useCategories(): CategoriesState {
  const context = useContext(CategoriesContext);
  if (!context) {
    throw new Error('useCategories must be used inside CategoriesProvider');
  }
  return context;
}
