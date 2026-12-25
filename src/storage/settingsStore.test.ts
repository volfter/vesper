import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { DEFAULT_THEME_ID } from '@/theme/colors';

import { DEFAULT_SETTINGS, loadSettings } from '@/storage/settingsStore';

/** Ключ, который читает `loadSettings`; продублирован здесь, чтобы засеять блоб. */
const KEY = 'vesper/settings/v1';

/** AsyncStorage в памяти: сохранённый блоб — весь предмет тестов. */
jest.mock('@react-native-async-storage/async-storage', () => {
  const storage = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: (key: string): Promise<string | null> => Promise.resolve(storage.get(key) ?? null),
      setItem: (key: string, value: string): Promise<void> => {
        storage.set(key, value);
        return Promise.resolve();
      },
      removeItem: (key: string): Promise<void> => {
        storage.delete(key);
        return Promise.resolve();
      },
      /** Тестовые хуки: засеять блоб, прочитать его обратно и очистить хранилище. */
      __seed: (value: string) => storage.set(KEY, value),
      __raw: () => storage.get(KEY) ?? null,
      __clear: () => storage.clear(),
    },
  };
});

/** Хуки, которые мок в памяти выставляет рядом с поверхностью AsyncStorage. */
interface StorageHooks {
  __seed: (value: string) => void;
  __raw: () => string | null;
  __clear: () => void;
}

const storage = (
  jest.requireMock('@react-native-async-storage/async-storage') as unknown as {
    default: StorageHooks;
  }
).default;

const stored = (): Record<string, unknown> =>
  JSON.parse(storage.__raw() ?? '{}') as Record<string, unknown>;

beforeEach(() => {
  storage.__seed('{}');
});

describe('settings load', () => {
  it('falls back to the defaults when no blob was saved', async () => {
    storage.__clear();
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps a palette that is still registered', async () => {
    storage.__seed(JSON.stringify({ themeId: 'vellum', quotesEnabled: false }));
    const settings = await loadSettings();
    expect(settings.themeId).toBe('vellum');
    expect(settings.quotesEnabled).toBe(false);
    expect(stored().themeId).toBe('vellum');
  });

  it('renames the retired black / white / red palette and rewrites the blob', async () => {
    storage.__seed(JSON.stringify({ themeId: 'nothing', quotesEnabled: false }));
    const settings = await loadSettings();
    expect(settings.themeId).toBe('bwr');
    // Остальная часть блоба переживает миграцию без изменений.
    expect(settings.quotesEnabled).toBe(false);
    expect(stored().themeId).toBe('bwr');
  });

  it('drops an unknown palette to the default one', async () => {
    storage.__seed(JSON.stringify({ themeId: 'gone-forever' }));
    const settings = await loadSettings();
    expect(settings.themeId).toBe(DEFAULT_THEME_ID);
    expect(stored().themeId).toBe(DEFAULT_THEME_ID);
  });

  it('keeps a payroll start day inside 1..28 and falls back to the 1st', async () => {
    storage.__seed(JSON.stringify({ cycleStartDay: 15 }));
    expect((await loadSettings()).cycleStartDay).toBe(15);

    storage.__seed(JSON.stringify({ cycleStartDay: 99 }));
    expect((await loadSettings()).cycleStartDay).toBe(28);

    storage.__seed(JSON.stringify({ cycleStartDay: 0 }));
    expect((await loadSettings()).cycleStartDay).toBe(1);

    storage.__seed(JSON.stringify({ cycleStartDay: '15' }));
    expect((await loadSettings()).cycleStartDay).toBe(1);

    storage.__seed(JSON.stringify({}));
    expect((await loadSettings()).cycleStartDay).toBe(1);
  });
});
