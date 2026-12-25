import * as Crypto from 'expo-crypto';

import { describeError, errorCode } from '@/lib/errors';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { clampRemindDays, normalizeReminderTime, type AppSettings } from '@/storage/settingsStore';

/**
 * Канал доставки Telegram для вошедшего аккаунта (`user_notification_channels`).
 *
 * Приложение пишет настройки напоминаний, часовой пояс устройства и одноразовый
 * код привязки; вебхук бота пишет chat id, как только пользователь нажимает Start.
 * Все хелперы тихо деградируют, если миграция ещё не применена, так что старый
 * деплой продолжает работать без Telegram.
 */

const TABLE = 'user_notification_channels';
/** Где живёт бот; без него карточка может только объяснить настройку. */
const BOT_USERNAME = (process.env.EXPO_PUBLIC_TELEGRAM_BOT_USERNAME ?? '')
  .trim()
  .replace(/^@/, '');

export const DEFAULT_TIME_ZONE = 'Europe/Moscow';

/** Код вводят руками в Telegram, поэтому неоднозначные символы убраны. */
const LINK_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LINK_CODE_LENGTH = 10;
/** Достаточно времени переключить приложение и нажать Start, но коротко, чтобы код остался одноразовым. */
const LINK_CODE_TTL_MS = 15 * 60 * 1000;

export interface TelegramChannel {
  userId: string;
  /** Chat id в Telegram; `null`, пока бот не подтвердит код привязки. */
  chatId: number | null;
  username: string | null;
  timezone: string;
  remindersEnabled: boolean;
  /** "HH:mm", уже нормализованное. */
  reminderTime: string;
  daysBefore: number;
  /** Ожидающий одноразовый код, ещё действительный. */
  linkCode: string | null;
  updatedAt: string;
}

type Row = Record<string, unknown>;

export function telegramBotUsername(): string {
  return BOT_USERNAME;
}

/** `null`, если у платформы нет пригодного часового пояса Intl. */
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

/** Строка PostgREST → канал; `null`, если у строки нет владельца. */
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

/** Патч настроек для первого подтягивания на устройстве; пустые поля опускаются. */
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

/** Колонки, которыми владеет приложение; chat id и username принадлежат боту. */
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

/** Схемная половина этой фичи может быть ещё не задеплоена. */
export function isMissingChannelSchema(error: unknown): boolean {
  const code = errorCode(error);
  return code === '42P01' || code === '42703' || code === 'PGRST204' || code === 'PGRST205';
}

export function isChannelConfigured(): boolean {
  return isSupabaseConfigured && BOT_USERNAME !== '';
}

/** Текущая строка канала аккаунта; `null` до первой записи. */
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

/** Обновляет настройки напоминаний и часовой пояс устройства. */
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

/** Свежий одноразовый код и диплинк, который открывает приложение. */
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
 * `functions.invoke` сообщает о не-2xx ответе как об ошибке, у которой `context` —
 * сырой ответ. Функции кладут туда `{ error }`, и это говорит больше, чем общее
 * "non-2xx status code" от клиента.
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

/** Одно реальное сообщение в привязанный чат через функцию, защищённую JWT. */
export async function sendTelegramTest(): Promise<void> {
  const { data, error } = await supabase.functions.invoke('telegram-test', { body: {} });
  const payload = data as { error?: unknown } | null;
  const detail = error !== null
    ? await functionFailure(error)
    : typeof payload?.error === 'string'
      ? payload.error
      : null;
  if (detail === 'not_linked') {
    throw new Error('Чат не подключён: привяжи Telegram заново.');
  }
  if (detail !== null) {
    throw new Error(`Telegram не ответил: ${detail}`);
  }
  if (error !== null) {
    throw new Error(describeError(error));
  }
}
