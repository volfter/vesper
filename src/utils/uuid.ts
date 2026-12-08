/**
 * UUID helpers. Supabase stores ids as `uuid`, so every record that can be
 * pushed to the cloud needs a valid identifier — legacy local ids such as
 * `pay_rent` are re-keyed before they reach the queue (see `rekeyPaymentIds`).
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
 * RFC 4122 version 4 identifier from the platform CSPRNG (`expo-crypto`).
 * The manual path covers environments where the native module is absent, or
 * where it is present but returns nothing (some web/test shims do).
 */
export function randomUUID(): string {
  try {
    const generated = Crypto.randomUUID();
    // Never hand an empty/unshaped id to the caller: Postgres would reject it
    // and the whole batch with it (22P02).
    if (typeof generated === 'string' && UUID_PATTERN.test(generated)) {
      return generated;
    }
  } catch {
    // Fall through to the manual generator below.
  }
  const bytes = new Uint8Array(16);
  fillRandom(bytes);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  return format(bytes);
}

/** xmur3: tiny deterministic seed generator used for stable occurrence ids. */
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
 * Deterministic identifier for a value: the same text always maps to the same
 * uuid, so occurrence rows can be upserted without remembering server ids.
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
