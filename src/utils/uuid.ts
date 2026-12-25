/**
 * Хелперы UUID. Supabase хранит id как `uuid`, поэтому каждой записи, которую можно
 * отправить в облако, нужен валидный идентификатор — старые локальные id вроде
 * `pay_rent` перешифровываются до попадания в очередь (см. `rekeyPaymentIds`).
 */
import * as Crypto from 'expo-crypto';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface CryptoLike {
  getRandomValues?: (target: Uint8Array) => Uint8Array;
}

function fillRandom(bytes: Uint8Array): void {
  const crypto = (globalThis as { crypto?: CryptoLike }).crypto;
  if (crypto?.getRandomValues) {
    crypto.getRandomValues(bytes);
    return;
  }
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Math.floor(Math.random() * 256);
  }
}

function format(bytes: Uint8Array): string {
  const hex: string[] = [];
  for (let index = 0; index < bytes.length; index += 1) {
    hex.push((bytes[index] ?? 0).toString(16).padStart(2, '0'));
  }
  const value = hex.join('');
  return [
    value.slice(0, 8),
    value.slice(8, 12),
    value.slice(12, 16),
    value.slice(16, 20),
    value.slice(20, 32),
  ].join('-');
}

/**
 * Идентификатор RFC 4122 версии 4 из платформенного CSPRNG (`expo-crypto`).
 * Ручной путь покрывает окружения, где нативный модуль отсутствует или где он есть,
 * но ничего не возвращает (такое бывает у веб/тестовых шимов).
 */
export function randomUUID(): string {
  try {
    const generated = Crypto.randomUUID();
    // Никогда не отдаём вызывающему пустой/битый id: Postgres отверг бы его
    // и всю пачку вместе с ним (22P02).
    if (typeof generated === 'string' && UUID_PATTERN.test(generated)) {
      return generated;
    }
  } catch {
    // Переходим к ручному генератору ниже.
  }
  const bytes = new Uint8Array(16);
  fillRandom(bytes);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  return format(bytes);
}

/** xmur3: крошечный детерминированный генератор сида для стабильных id вхождений. */
function seedHash(seed: string): () => number {
  let state = 1779033703 ^ seed.length;
  for (let index = 0; index < seed.length; index += 1) {
    state = Math.imul(state ^ seed.charCodeAt(index), 3432918353);
    state = (state << 13) | (state >>> 19);
  }
  return () => {
    state = Math.imul(state ^ (state >>> 16), 2246822507);
    state = Math.imul(state ^ (state >>> 13), 3266489909);
    state ^= state >>> 16;
    return state >>> 0;
  };
}

/**
 * Детерминированный идентификатор для значения: один текст всегда даёт один и тот же
 * uuid, так что строки вхождений можно обновлять без запоминания серверных id.
 */
export function uuidFromString(value: string): string {
  const next = seedHash(value);
  const bytes = new Uint8Array(16);
  for (let index = 0; index < 4; index += 1) {
    const word = next();
    bytes[index * 4] = (word >>> 24) & 0xff;
    bytes[index * 4 + 1] = (word >>> 16) & 0xff;
    bytes[index * 4 + 2] = (word >>> 8) & 0xff;
    bytes[index * 4 + 3] = word & 0xff;
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  return format(bytes);
}

export function isUUID(value: string): boolean {
  return UUID_PATTERN.test(value);
}
