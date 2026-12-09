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
  /** Tab names in display order; "Без категории" is implicit and never listed. */
  categories: readonly string[];
  isHydrated: boolean;
  /** Error text on failure, `null` once the tab is added. */
  addCategory: (name: string) => string | null;
  /** Error text on failure, `null` once renamed (payments follow). */
  renameCategory: (from: string, to: string) => string | null;
  /** Drops the tab; its payments return to "Без категории". */
  removeCategory: (name: string) => void;
}

const CategoriesContext = createContext<CategoriesState | null>(null);

/**
 * The user's category list, independent of the visible period: tabs must not
 * disappear just because a category has no charges in the current window.
 * Stored per workspace and mirrored into payments on rename/delete, so the
 * feed never points at a tab that no longer exists.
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
   * Bucket the list was loaded for; `undefined` until the first read lands.
   * Deriving hydration from it avoids a setState call inside the effect body.
   */
  const [hydratedBucket, setHydratedBucket] = useState<string | undefined>(undefined);

  // Same bucket `savePayment` stamps, so a guest and a signed-in user never
  // overwrite each other's tab list.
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
        return error ?? 'Введите название категории';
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
        return error ?? 'Введите название категории';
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
