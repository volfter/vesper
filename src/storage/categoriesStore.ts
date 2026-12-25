import AsyncStorage from '@react-native-async-storage/async-storage';

import { CATEGORY_PRESETS } from '@/utils/categories';

/**
 * Вкладки категорий живут для каждого workspace, так что общий журнал держит
 * один список, а гость без входа — свой приватный. Суффикс версии позволяет
 * менять форму без правки записей платежей.
 */
const KEY_PREFIX = 'vesper/categories/v1';
const MAX_NAME_LENGTH = 32;

function storageKey(workspaceId: string | null): string {
  return `${KEY_PREFIX}/${workspaceId ?? 'local'}`;
}

/** Обрезанное и схлопнутое имя; `null`, когда ничего не осталось. */
export function normalizeCategoryName(raw: string): string | null {
  const name = raw.trim().replace(/\s+/g, ' ');
  return name === '' ? null : name.slice(0, MAX_NAME_LENGTH);
}

/** Текст ошибки для имени, которое не может войти в `existing`; `null`, если имя свободно. */
export function validateCategoryName(raw: string, existing: readonly string[]): string | null {
  const name = normalizeCategoryName(raw);
  if (name === null) {
    return 'Введи название категории';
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
 * Сохранённые категории workspace. Отсутствующая запись засевает привычные
 * пресеты, так что строка вкладок никогда не пустая, а последующие
 * переименования и удаления закрепляются.
 */
export async function loadCategories(workspaceId: string | null): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(workspaceId));
    if (raw === null) {
      return [...CATEGORY_PRESETS];
    }
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? cleanList(parsed) : [...CATEGORY_PRESETS];
  } catch {
    // Повреждённое или недоступное хранилище никогда не должно ломать строку вкладок.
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
    // Неудачная запись оставляет список в памяти живым до следующего изменения.
  }
}
