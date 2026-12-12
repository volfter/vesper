import * as Crypto from 'expo-crypto';

import { describeError, errorCode } from '@/lib/errors';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { clampRemindDays, normalizeReminderTime, type AppSettings } from '@/storage/settingsStore';

/**
 * Telegram delivery channel of the signed-in account (`user_notification_channels`).
 *
 * The app writes the reminder settings, the device time zone and the one-time
 * link code; the bot webhook writes the chat id once the user presses Start.
 * Every helper degrades quietly when the migration has not been applied yet,
 * so an older deployment keeps working without Telegram.
 */

const TABLE = 'user_notification_channels';
/** Where the bot lives; without it the card can only explain the setup. */
const BOT_USERNAME = (process.env.EXPO_PUBLIC_TELEGRAM_BOT_USERNAME ?? '')
  .trim()
  .replace(/^@/, '');

export const DEFAULT_TIME_ZONE = 'Europe/Moscow';

/** The code is typed by hand in Telegram, so ambiguous glyphs are dropped. */
const LINK_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LINK_CODE_LENGTH = 10;
/** Enough time to switch apps and press Start, short enough to stay one-time. */
const LINK_CODE_TTL_MS = 15 * 60 * 1000;

export interface TelegramChannel {
  userId: string;
  /** Telegram chat id; `null` until the bot confirms the link code. */
  chatId: number | null;
  username: string | null;
  timezone: string;
  remindersEnabled: boolean;
  /** "HH:mm", already normalized. */
  reminderTime: string;
  daysBefore: number;
  /** Pending one-time code, still valid. */
  linkCode: string | null;
  updatedAt: string;
}

type Row = Record<string, unknown>;

export function telegramBotUsername(): string {
  return BOT_USERNAME;
}

/** `null` when the platform has no usable Intl time zone. */
export function deviceTimeZone(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof zone === 'string' && zone.trim() !== '' ? zone : DEFAULT_TIME_ZONE;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

export function randomLinkCode(): string {
  const bytes = Crypto.getRandomValues(new Uint8Array(LINK_CODE_LENGTH));
  let code = '';
  for (const byte of bytes) {
    code += LINK_CODE_ALPHABET.charAt(byte % LINK_CODE_ALPHABET.length);
  }
  return code;
}

export function telegramDeepLink(botUsername: string, code: string): string {
  const handle = botUsername.trim().replace(/^@/, '');
  return `https://t.me/${handle}?start=${encodeURIComponent(code)}`;
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

/** PostgREST row → channel; `null` when the row has no owner. */
export function channelFromRow(row: Row | null): TelegramChannel | null {
  if (row === null) {
    return null;
  }
  const userId = toText(row.user_id);
  if (userId === null) {
    return null;
  }
  const expiresAt = toText(row.link_code_expires_at);
  const linkCode = toText(row.link_code);
  const stillValid = expiresAt === null || Date.parse(expiresAt) > Date.now();
  return {
    userId,
    chatId: toNumber(row.telegram_chat_id),
    username: toText(row.telegram_username),
    timezone: toText(row.timezone) ?? DEFAULT_TIME_ZONE,
    remindersEnabled: row.global_reminders_enabled !== false,
    reminderTime: normalizeReminderTime(toText(row.global_reminder_time) ?? '') ?? '09:00',
    daysBefore: clampRemindDays(toNumber(row.global_days_before) ?? 1),
    linkCode: linkCode !== null && stillValid ? linkCode : null,
    updatedAt: toText(row.updated_at) ?? new Date(0).toISOString(),
  };
}

/** Settings patch for the first pull on a device; empty fields are omitted. */
export function settingsFromChannel(channel: TelegramChannel): Partial<AppSettings> {
  const patch: Partial<AppSettings> = {
    remindersEnabled: channel.remindersEnabled,
    remindDaysBefore: clampRemindDays(channel.daysBefore),
  };
  const time = normalizeReminderTime(channel.reminderTime);
  if (time !== null) {
    patch.reminderTime = time;
  }
  return patch;
}

/** Columns the app owns; the chat id and the username belong to the bot. */
export function channelPayload(
  settings: Pick<AppSettings, 'remindersEnabled' | 'reminderTime' | 'remindDaysBefore'>,
  timezone: string,
): Row {
  return {
    timezone,
    global_reminders_enabled: settings.remindersEnabled,
    global_reminder_time: normalizeReminderTime(settings.reminderTime) ?? '09:00',
    global_days_before: clampRemindDays(settings.remindDaysBefore),
  };
}

/** The schema half of this feature may not be deployed yet. */
export function isMissingChannelSchema(error: unknown): boolean {
  const code = errorCode(error);
  return code === '42P01' || code === '42703' || code === 'PGRST204' || code === 'PGRST205';
}

export function isChannelConfigured(): boolean {
  return isSupabaseConfigured && BOT_USERNAME !== '';
}

/** Current channel row of the account; `null` before the first write. */
export async function loadChannel(userId: string): Promise<TelegramChannel | null> {
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error !== null) {
    if (isMissingChannelSchema(error)) {
      return null;
    }
    throw new Error(describeError(error));
  }
  return channelFromRow(data as Row | null);
}

/** Upserts the reminder settings and the device time zone. */
export async function saveChannelSettings(userId: string, settings: AppSettings): Promise<void> {
  const { error } = await supabase.from(TABLE).upsert(
    {
      user_id: userId,
      ...channelPayload(settings, deviceTimeZone()),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error !== null && !isMissingChannelSchema(error)) {
    throw new Error(describeError(error));
  }
}

/** Fresh one-time code plus the deep link the app opens. */
export async function generateTelegramLink(
  userId: string,
  settings: AppSettings,
  botUsername: string,
): Promise<{ code: string; url: string }> {
  const code = randomLinkCode();
  const { error } = await supabase.from(TABLE).upsert(
    {
      user_id: userId,
      ...channelPayload(settings, deviceTimeZone()),
      link_code: code,
      link_code_expires_at: new Date(Date.now() + LINK_CODE_TTL_MS).toISOString(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error !== null) {
    throw new Error(describeError(error));
  }
  return { code, url: telegramDeepLink(botUsername, code) };
}

export async function unlinkTelegram(userId: string): Promise<void> {
  const { error } = await supabase
    .from(TABLE)
    .update({
      telegram_chat_id: null,
      telegram_username: null,
      link_code: null,
      link_code_expires_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq('user_id', userId);
  if (error !== null) {
    throw new Error(describeError(error));
  }
}

/**
 * `functions.invoke` reports a non-2xx answer as an error whose `context` is
 * the raw response. The functions put `{ error }` there, which explains more
 * than the generic "non-2xx status code" of the client.
 */
async function functionFailure(error: unknown): Promise<string | null> {
  const context = typeof error === 'object' && error !== null && 'context' in error
    ? (error as { context: unknown }).context
    : null;
  if (!(context instanceof Response)) {
    return null;
  }
  try {
    const body = (await context.json()) as { error?: unknown } | null;
    return typeof body?.error === 'string' && body.error !== '' ? body.error : null;
  } catch {
    return null;
  }
}

/** One real message to the linked chat, through the JWT-guarded function. */
export async function sendTelegramTest(): Promise<void> {
  const { data, error } = await supabase.functions.invoke('telegram-test', { body: {} });
  const payload = data as { error?: unknown } | null;
  const detail = error !== null
    ? await functionFailure(error)
    : typeof payload?.error === 'string'
      ? payload.error
      : null;
  if (detail === 'not_linked') {
    throw new Error('Чат не подключён: привяжите Telegram заново.');
  }
  if (detail !== null) {
    throw new Error(`Telegram не ответил: ${detail}`);
  }
  if (error !== null) {
    throw new Error(describeError(error));
  }
}
