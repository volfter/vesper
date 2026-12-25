import { describe, expect, it, jest } from '@jest/globals';

import {
  DEFAULT_TIME_ZONE,
  channelFromRow,
  channelPayload,
  deviceTimeZone,
  randomLinkCode,
  settingsFromChannel,
  telegramDeepLink,
} from '@/lib/notificationChannels';
import { DEFAULT_SETTINGS } from '@/storage/settingsStore';

/**
 * Строка канала — контракт между приложением и ботом: здесь тестируется
 * клиентская половина полезной нагрузки, а `schema.sql` держит имена колонок.
 */

jest.mock('@/lib/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async (): Promise<null> => null,
    setItem: async (): Promise<void> => undefined,
    removeItem: async (): Promise<void> => undefined,
  },
}));
/** Детерминированные байты: индекс в алфавите и есть байт. */
jest.mock('expo-crypto', () => ({
  __esModule: true,
  getRandomValues: (bytes: Uint8Array): Uint8Array => {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = index;
    }
    return bytes;
  },
}));

const future = (): string => new Date(Date.now() + 60_000).toISOString();
const past = (): string => new Date(Date.now() - 60_000).toISOString();

describe('channelFromRow', () => {
  it('reads a linked row and normalizes its numbers and clocks', () => {
    const channel = channelFromRow({
      user_id: 'user_1',
      telegram_chat_id: '123456789',
      telegram_username: ' vesper_user ',
      timezone: 'Asia/Almaty',
      global_reminders_enabled: true,
      global_reminder_time: '9:5',
      global_days_before: '42',
      updated_at: '2026-12-12T06:00:00.000Z',
    });

    expect(channel).toEqual({
      userId: 'user_1',
      chatId: 123456789,
      username: 'vesper_user',
      timezone: 'Asia/Almaty',
      remindersEnabled: true,
      reminderTime: '09:05',
      daysBefore: 30,
      linkCode: null,
      updatedAt: '2026-12-12T06:00:00.000Z',
    });
  });

  it('keeps defaults for a row the bot has not touched', () => {
    const channel = channelFromRow({ user_id: 'user_1' });

    expect(channel).not.toBeNull();
    expect(channel!.chatId).toBeNull();
    expect(channel!.username).toBeNull();
    expect(channel!.timezone).toBe(DEFAULT_TIME_ZONE);
    expect(channel!.remindersEnabled).toBe(true);
    expect(channel!.reminderTime).toBe('09:00');
    expect(channel!.daysBefore).toBe(1);
  });

  it('drops a link code that has expired and keeps a live one', () => {
    const base = { user_id: 'user_1', link_code: 'ABCDEFGHJK' };

    expect(channelFromRow({ ...base, link_code_expires_at: past() })?.linkCode).toBeNull();
    expect(channelFromRow({ ...base, link_code_expires_at: future() })?.linkCode).toBe('ABCDEFGHJK');
    // Код без срока жизни не должен становиться вечным: приложение само ставит срок.
    expect(channelFromRow({ ...base, link_code_expires_at: null })?.linkCode).toBe('ABCDEFGHJK');
  });

  it('refuses a row without an owner', () => {
    expect(channelFromRow(null)).toBeNull();
    expect(channelFromRow({ telegram_chat_id: 1 })).toBeNull();
  });
});

describe('settings round trip', () => {
  it('turns the row into the settings patch of the first pull', () => {
    const channel = channelFromRow({
      user_id: 'user_1',
      global_reminders_enabled: false,
      global_reminder_time: '7:30',
      global_days_before: 5,
    });

    expect(settingsFromChannel(channel!)).toEqual({
      remindersEnabled: false,
      reminderTime: '07:30',
      remindDaysBefore: 5,
    });
  });

  it('writes only the columns the app owns', () => {
    const payload = channelPayload(
      { ...DEFAULT_SETTINGS, remindersEnabled: true, reminderTime: '7:5', remindDaysBefore: 99 },
      'America/New_York',
    );

    expect(payload).toEqual({
      timezone: 'America/New_York',
      global_reminders_enabled: true,
      global_reminder_time: '07:05',
      global_days_before: 30,
    });
  });
});

describe('deep link', () => {
  it('opens the bot with the one-time code as the start parameter', () => {
    expect(telegramDeepLink('vesper_bot', 'ABCDEFGHJK')).toBe(
      'https://t.me/vesper_bot?start=ABCDEFGHJK',
    );
    expect(telegramDeepLink('@vesper_bot', 'A B')).toBe('https://t.me/vesper_bot?start=A%20B');
  });

  it('generates a ten-character code without ambiguous glyphs', () => {
    expect(randomLinkCode()).toBe('ABCDEFGHJK');
    expect(randomLinkCode()).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]+$/);
  });
});

describe('deviceTimeZone', () => {
  it('reports an IANA zone of the platform', () => {
    expect(typeof deviceTimeZone()).toBe('string');
    expect(deviceTimeZone()).not.toBe('');
  });
});
