import AsyncStorage from '@react-native-async-storage/async-storage';

import { DEFAULT_THEME_ID, isThemeId, type ThemeId } from '@/theme/colors';

/** За сколько дней до срока срабатывает напоминание; 0 — сам день платежа. */
export const MIN_REMIND_DAYS = 0;
export const MAX_REMIND_DAYS = 30;

/** Якорь зарплатного месяца: держим в пределах 1..28, чтобы день был в любом месяце. */
export const MIN_CYCLE_START_DAY = 1;
export const MAX_CYCLE_START_DAY = 28;

export interface AppSettings {
  /** Одна из девяти палитр (#36); `vesper`, пока пользователь не выберет другую. */
  themeId: ThemeId;
  /** Поднимающая настроение цитата дня над лентой (#42). */
  quotesEnabled: boolean;
  /** Локальные напоминания о платежах (#15). */
  remindersEnabled: boolean;
  remindDaysBefore: number;
  /** Локальное время напоминания, "HH:mm". */
  reminderTime: string;
  /** Переключатель облачной синхронизации (#6/#7). */
  syncEnabled: boolean;
  /** День (1..28), с которого начинается зарплатный месяц, задающий циклы статистики. */
  cycleStartDay: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  themeId: DEFAULT_THEME_ID,
  quotesEnabled: true,
  remindersEnabled: false,
  remindDaysBefore: 3,
  reminderTime: '09:00',
  syncEnabled: true,
  cycleStartDay: 1,
};

const KEY = 'vesper/settings/v1';
/** Какой аккаунт уже перенял свои облачные настройки напоминаний на этом устройстве. */
const CHANNELS_PULL_KEY = 'vesper/channels/pull/v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function clampRemindDays(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_SETTINGS.remindDaysBefore;
  }
  return Math.min(MAX_REMIND_DAYS, Math.max(MIN_REMIND_DAYS, Math.trunc(value)));
}

export function clampCycleStartDay(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_SETTINGS.cycleStartDay;
  }
  return Math.min(MAX_CYCLE_START_DAY, Math.max(MIN_CYCLE_START_DAY, Math.trunc(value)));
}

/** Принимает "9:5", "09:05", "9.05" и возвращает "09:05"; `null`, если неверно. */
export function normalizeReminderTime(raw: string): string | null {
  const match = /^(\d{1,2})\s*[:.]\s*(\d{1,2})$/.exec(raw.trim());
  if (!match) {
    return null;
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    return null;
  }
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) {
    return null;
  }
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** Палитры, переименованные или удалённые до релиза, сохраняют свой выбор. */
const LEGACY_THEME_IDS: Record<string, ThemeId> = {
  'warm-journal': 'vellum',
  'horizon-night': 'dark-minimal',
  'horizon-day': 'light-minimal',
  /** Чёрно-бело-красная палитра выходила под устаревшим id. */
  'nothing': 'bwr',
};

/** Старые сборки хранили `dark | light | system`; маппим их на шесть тем. */
function migrateTheme(parsed: Record<string, unknown>): ThemeId {
  if (isThemeId(parsed.themeId)) {
    return parsed.themeId;
  }
  const renamed = typeof parsed.themeId === 'string'
    ? LEGACY_THEME_IDS[parsed.themeId]
    : undefined;
  if (renamed) {
    return renamed;
  }
  if (parsed.theme === 'light') {
    return 'light-minimal';
  }
  return DEFAULT_SETTINGS.themeId;
}

export async function loadSettings(): Promise<AppSettings> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw === null) {
      return DEFAULT_SETTINGS;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return DEFAULT_SETTINGS;
    }
    const settings: AppSettings = {
      themeId: migrateTheme(parsed),
      quotesEnabled:
        typeof parsed.quotesEnabled === 'boolean'
          ? parsed.quotesEnabled
          : DEFAULT_SETTINGS.quotesEnabled,
      remindersEnabled:
        typeof parsed.remindersEnabled === 'boolean'
          ? parsed.remindersEnabled
          : DEFAULT_SETTINGS.remindersEnabled,
      remindDaysBefore:
        typeof parsed.remindDaysBefore === 'number'
          ? clampRemindDays(parsed.remindDaysBefore)
          : DEFAULT_SETTINGS.remindDaysBefore,
      reminderTime:
        typeof parsed.reminderTime === 'string'
          ? normalizeReminderTime(parsed.reminderTime) ?? DEFAULT_SETTINGS.reminderTime
          : DEFAULT_SETTINGS.reminderTime,
      syncEnabled:
        typeof parsed.syncEnabled === 'boolean'
          ? parsed.syncEnabled
          : DEFAULT_SETTINGS.syncEnabled,
      cycleStartDay:
        typeof parsed.cycleStartDay === 'number'
          ? clampCycleStartDay(parsed.cycleStartDay)
          : DEFAULT_SETTINGS.cycleStartDay,
    };
    // Переименованная палитра один раз переписывает блоб, чтобы старый ключ не вернулся
    // и выбранная тема пережила обновление.
    if (parsed.themeId !== settings.themeId) {
      try {
        await AsyncStorage.setItem(KEY, JSON.stringify(settings));
      } catch {
        // Неудачная перезапись не должна стоить пользователю настроек.
      }
    }
    return settings;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Настройки в памяти остаются главными, если запись не удалась.
  }
}

/**
 * Облачные настройки напоминаний перенимаются один раз на устройство и аккаунт:
 * потом это устройство — источник истины и только отправляет. Ошибка чтения
 * или записи просто значит, что перенос повторится при следующем запуске.
 */
export async function loadChannelsPullUserId(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(CHANNELS_PULL_KEY);
    return raw !== null && raw !== '' ? raw : null;
  } catch {
    return null;
  }
}

export async function saveChannelsPullUserId(userId: string): Promise<void> {
  try {
    await AsyncStorage.setItem(CHANNELS_PULL_KEY, userId);
  } catch {
    // Следующий запуск повторит одноразовый перенос.
  }
}
