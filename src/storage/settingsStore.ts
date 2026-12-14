import AsyncStorage from '@react-native-async-storage/async-storage';

import { DEFAULT_THEME_ID, isThemeId, type ThemeId } from '@/theme/colors';

/** Days before the due date when its reminder fires; 0 is the due day itself. */
export const MIN_REMIND_DAYS = 0;
export const MAX_REMIND_DAYS = 30;

/** Payroll month anchor: kept inside 1..28 so every month has the day. */
export const MIN_CYCLE_START_DAY = 1;
export const MAX_CYCLE_START_DAY = 28;

export interface AppSettings {
  /** One of the nine palettes (#36); `vesper` until the user picks another. */
  themeId: ThemeId;
  /** Mood-boosting quote of the day above the feed (#42). */
  quotesEnabled: boolean;
  /** Local payment reminders (#15). */
  remindersEnabled: boolean;
  remindDaysBefore: number;
  /** Local time of the reminder, "HH:mm". */
  reminderTime: string;
  /** Cloud sync toggle (#6/#7). */
  syncEnabled: boolean;
  /** Day (1..28) the payroll month starts on, driving stats cycles. */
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
/** Which account already adopted its cloud reminder settings on this device. */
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

/** Accepts "9:5", "09:05", "9.05" and returns "09:05"; `null` when invalid. */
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

/** Palettes that were renamed or dropped before release keep their stored choice. */
const LEGACY_THEME_IDS: Record<string, ThemeId> = {
  'warm-journal': 'vellum',
  'horizon-night': 'dark-minimal',
  'horizon-day': 'light-minimal',
  /** The black / white / red palette shipped under a retired id. */
  'nothing': 'bwr',
};

/** Old builds stored `dark | light | system`; map them onto the six themes. */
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
    // A renamed palette rewrites the blob once, so the old key never comes back
    // and the chosen theme survives an upgrade.
    if (parsed.themeId !== settings.themeId) {
      try {
        await AsyncStorage.setItem(KEY, JSON.stringify(settings));
      } catch {
        // A failed rewrite must never cost the user their settings.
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
    // In-memory settings stay authoritative if the write fails.
  }
}

/**
 * Cloud reminder settings are adopted once per device and account: afterwards
 * this device is the source of truth and only pushes. A read or write failure
 * simply means the adoption happens again on the next launch.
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
    // The next launch repeats the one-time adoption.
  }
}
