import type { Payment } from '@/types';

/** Ключ вкладки, показывающий все платежи независимо от категории. */
export const ALL_CATEGORY_TAB = 'all';

/**
 * Предлагаемые категории в форме. Лента выводит вкладки из реально используемых
 * категорий, так что этот список только засевает новые платежи.
 */
export const CATEGORY_PRESETS = [
  'Кредиты',
  'Подписки',
  'Коммуналка',
  'Аренда',
  'Связь',
  'Страховка',
  'Обучение',
] as const;

/** Обрезанная категория платежа, `null`, если он не относится ни к одной вкладке. */
export function paymentCategory(payment: Payment): string | null {
  const value = payment.category?.trim();
  return value ? value : null;
}

/**
 * Уникальные категории в стабильном порядке: сначала пресеты (привычные остаются
 * на месте), потом свои названия по алфавиту.
 */
export function collectCategories(payments: readonly Payment[]): string[] {
  const seen = new Set<string>();
  for (const payment of payments) {
    const category = paymentCategory(payment);
    if (category !== null) {
      seen.add(category);
    }
  }

  const presets = CATEGORY_PRESETS.filter((preset) => seen.has(preset));
  const custom = [...seen].filter(
    (category) => !(CATEGORY_PRESETS as readonly string[]).includes(category),
  );
  custom.sort((left, right) => left.localeCompare(right, 'ru'));

  return [...presets, ...custom];
}

/**
 * Сначала сохранённый порядок, потом имена, которые есть только в записях (платежи,
 * сохранённые до того, как список переехал в своё хранилище). Держит старую вкладку
 * видимой, а не прячет её платежи вообще без вкладки.
 */
export function mergeCategories(
  stored: readonly string[],
  used: readonly string[],
): string[] {
  const seen = new Set(stored);
  const merged = [...stored];
  for (const name of used) {
    if (!seen.has(name)) {
      seen.add(name);
      merged.push(name);
    }
  }
  return merged;
}
