import AsyncStorage from '@react-native-async-storage/async-storage';

export type ThemeSetting = 'dark' | 'light' | 'system';
export type RemindDaysBefore = 1 | 3 | 7;

export interface AppSettings {
  theme: ThemeSetting;
  /** Mood-boosting quote of the day in the header (#2). */
  quotesEnabled: boolean;
  /** Local payment reminders (#15). */
  remindersEnabled: boolean;
  remindDaysBefore: RemindDaysBefore;
  /** Local time of the reminder, "HH:mm". */
  reminderTime: string;
  /** Cloud sync toggle (#6/#7). */
  syncEnabled: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  quotesEnabled: true,
  remindersEnabled: false,
  remindDaysBefore: 1,
  reminderTime: '09:00',
  syncEnabled: true,
};

const KEY = 'vesper/settings/v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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
    return {
      theme:
        parsed.theme === 'light' || parsed.theme === 'system' || parsed.theme === 'dark'
          ? parsed.theme
          : DEFAULT_SETTINGS.theme,
      quotesEnabled:
        typeof parsed.quotesEnabled === 'boolean'
          ? parsed.quotesEnabled
          : DEFAULT_SETTINGS.quotesEnabled,
      remindersEnabled:
        typeof parsed.remindersEnabled === 'boolean'
          ? parsed.remindersEnabled
          : DEFAULT_SETTINGS.remindersEnabled,
      remindDaysBefore:
        parsed.remindDaysBefore === 1 || parsed.remindDaysBefore === 3 || parsed.remindDaysBefore === 7
          ? parsed.remindDaysBefore
          : DEFAULT_SETTINGS.remindDaysBefore,
      reminderTime:
        typeof parsed.reminderTime === 'string' && /^\d{2}:\d{2}$/.test(parsed.reminderTime)
          ? parsed.reminderTime
          : DEFAULT_SETTINGS.reminderTime,
      syncEnabled:
        typeof parsed.syncEnabled === 'boolean'
          ? parsed.syncEnabled
          : DEFAULT_SETTINGS.syncEnabled,
    };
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
