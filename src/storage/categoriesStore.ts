import AsyncStorage from '@react-native-async-storage/async-storage';

import { CATEGORY_PRESETS } from '@/utils/categories';

/**
 * Category tabs live per workspace, so a shared ledger keeps one list and a
 * signed-out guest keeps a private one. The version suffix allows a shape
 * change without touching payment records.
 */
const KEY_PREFIX = 'vesper/categories/v1';
const MAX_NAME_LENGTH = 32;

function storageKey(workspaceId: string | null): string {
  return `${KEY_PREFIX}/${workspaceId ?? 'local'}`;
}

/** Trimmed, collapsed name; `null` when nothing is left. */
export function normalizeCategoryName(raw: string): string | null {
  const name = raw.trim().replace(/\s+/g, ' ');
  return name === '' ? null : name.slice(0, MAX_NAME_LENGTH);
}

/** Error text for a name that cannot join `existing`, `null` when it is free. */
export function validateCategoryName(raw: string, existing: readonly string[]): string | null {
  const name = normalizeCategoryName(raw);
  if (name === null) {
    return 'Введите название категории';
  }
  const lower = name.toLocaleLowerCase('ru');
  return existing.some((item) => item.toLocaleLowerCase('ru') === lower)
    ? 'Такая категория уже есть'
    : null;
}

function cleanList(raw: readonly unknown[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') {
      continue;
    }
    const name = normalizeCategoryName(item);
    if (name === null) {
      continue;
    }
    const lower = name.toLocaleLowerCase('ru');
    if (seen.has(lower)) {
      continue;
    }
    seen.add(lower);
    result.push(name);
  }
  return result;
}

/**
 * Stored categories of the workspace. A missing entry seeds the familiar
 * presets, so the tab row is never empty and later renames/deletions stick.
 */
export async function loadCategories(workspaceId: string | null): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(workspaceId));
    if (raw === null) {
      return [...CATEGORY_PRESETS];
    }
    const parsed: unknown = JSON.parse(raw);
    const list = Array.isArray(parsed) ? cleanList(parsed) : [];
    return list.length > 0 ? list : [...CATEGORY_PRESETS];
  } catch {
    // Corrupted or unavailable storage must never break the tab row.
    return [...CATEGORY_PRESETS];
  }
}

export async function saveCategories(
  workspaceId: string | null,
  categories: readonly string[],
): Promise<void> {
  try {
    await AsyncStorage.setItem(storageKey(workspaceId), JSON.stringify(categories));
  } catch {
    // A failed write keeps the in-memory list alive until the next change.
  }
}
