import type { Payment } from '@/types';

/** Tab key that shows every payment, regardless of its category. */
export const ALL_CATEGORY_TAB = 'all';

/**
 * Suggested categories offered by the form. The feed derives its tabs from
 * the categories actually used, so this list only seeds new payments.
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

/** Trimmed category of a payment, `null` when it belongs to no tab. */
export function paymentCategory(payment: Payment): string | null {
  const value = payment.category?.trim();
  return value ? value : null;
}

/**
 * Unique categories in a stable order: presets first (the familiar ones stay
 * in place), then custom names alphabetically.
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
 * Stored order first, then names that only exist on records (payments saved
 * before the list moved to its own store). Keeps a legacy tab visible instead
 * of hiding its payments behind no tab at all.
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
