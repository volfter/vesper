/**
 * Вебхук Telegram-бота: привязывает чат к аккаунту Vesper и отвязывает его по
 * `/stop`. Telegram не может прислать учётные данные Supabase, поэтому функция
 * работает с `auth: 'none'` и вместо этого проверяет заголовок
 * `X-Telegram-Bot-Api-Secret-Token` (`setWebhook` получает то же значение как
 * `secret_token`).
 *
 * Деплой: `supabase functions deploy telegram-webhook` (см. TELEGRAM_SETUP.md).
 */

import { withSupabase } from 'npm:@supabase/server@1';

import { sendTelegramMessage } from '../_shared/telegram.ts';

const BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '';
const WEBHOOK_SECRET = Deno.env.get('TELEGRAM_WEBHOOK_SECRET') ?? '';
const LINK_CODE_PATTERN = /^[A-Z0-9]{4,32}$/;

const encoder = new TextEncoder();

async function sha256(value: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return new Uint8Array(digest);
}

/** Сравнение двух байтовых массивов одинаковой длины за константное время. */
function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

/**
 * Отказ по умолчанию: отсутствующий серверный секрет или отсутствующий/несовпадающий
 * заголовок всегда отвергаются. Сначала хешируются обе стороны, чтобы сравнение
 * шло по буферам фиксированной длины за константное время.
 */
async function hasValidSecret(header: string | null): Promise<boolean> {
  if (WEBHOOK_SECRET === '' || header === null || header === '') {
    return false;
  }
  const [expected, received] = await Promise.all([sha256(WEBHOOK_SECRET), sha256(header)]);
  return timingSafeEqualBytes(expected, received);
}

const LINKED_TEXT =
  '✨ Vesper подключён! Напоминания о платежах и поступлениях теперь будут приходить сюда.';
const UNLINKED_TEXT =
  'Vesper отключён. Напоминания в Telegram больше не придут.\nВернуть: «Аккаунт» → «Уведомления в Telegram» → «Подключить».';
const HELP_TEXT = [
  'Vesper присылает сюда напоминания о платежах и поступлениях.',
  '',
  'Подключить: «Аккаунт» → «Уведомления в Telegram» → скопируй код и отправь',
  '/start <код>',
  '',
  'Отключить: /stop',
].join('\n');

interface TelegramChat {
  id?: number;
  username?: string;
  type?: string;
}

interface TelegramUpdate {
  message?: {
    text?: string;
    chat?: TelegramChat;
    from?: { username?: string };
  };
}

function commandOf(text: string): { command: string; argument: string } {
  const [raw = '', ...rest] = text.trim().split(/\s+/);
  // "/start@vesper_bot" приходит, когда бота используют внутри группы.
  const command = raw.toLowerCase().replace(/^\//, '').split('@')[0] ?? '';
  return { command, argument: rest.join(' ').trim() };
}

/** Telegram присылает сюда апдейты; заголовок secret-token — единственная защита. */
export default {
  fetch: withSupabase({ auth: 'none' }, async (request, ctx) => {
    if (request.method !== 'POST') {
      return new Response('Method not allowed', { status: 405 });
    }
    const header = request.headers.get('x-telegram-bot-api-secret-token');
    if (!(await hasValidSecret(header))) {
      return new Response('Unauthorized', { status: 401 });
    }

    const update = (await request.json().catch(() => null)) as TelegramUpdate | null;
    const message = update?.message;
    const chatId = message?.chat?.id;
    if (typeof chatId !== 'number' || !Number.isFinite(chatId)) {
      return new Response('ok');
    }
    // Напоминания приватные: игнорируем апдейты групп и каналов, чтобы `/start <code>`
    // никогда не мог привязать аккаунт к общему чату.
    if (message?.chat?.type !== 'private') {
      return new Response('ok');
    }
    const username = message?.from?.username ?? message?.chat?.username ?? null;
    const { command, argument } = commandOf(message?.text ?? '');
    const db = ctx.supabaseAdmin;

    if (command === 'start') {
      // Свежее нажатие "Start" без кода только объясняет процесс.
      if (!LINK_CODE_PATTERN.test(argument.toUpperCase())) {
        await sendTelegramMessage(BOT_TOKEN, chatId, HELP_TEXT);
        return new Response('ok');
      }
      const code = argument.toUpperCase();
      const { data: channel, error } = await db
        .from('user_notification_channels')
        .select('user_id')
        .eq('link_code', code)
        .gt('link_code_expires_at', new Date().toISOString())
        .maybeSingle();
      if (error !== null) {
        console.error('link lookup failed', error.message);
        await sendTelegramMessage(
          BOT_TOKEN,
          chatId,
          'Не получилось проверить код. Попробуй ещё раз через минуту.',
        );
        return new Response('ok');
      }
      if (channel === null) {
        await sendTelegramMessage(
          BOT_TOKEN,
          chatId,
          'Код не найден или устарел. Открой «Аккаунт» → «Уведомления в Telegram» и сгенерируй новый.',
        );
        return new Response('ok');
      }

      // Один чат Telegram принадлежит одному аккаунту: повторная привязка переносит его.
      // Это выполняется до захвата ниже, потому что `telegram_chat_id` уникален.
      await db
        .from('user_notification_channels')
        .update({ telegram_chat_id: null, telegram_username: null })
        .eq('telegram_chat_id', chatId)
        .neq('user_id', channel.user_id);
      // Потребляем код атомарно: апдейт совпадает, только пока строка всё ещё
      // держит этот точный код и он не истёк, так что параллельный запрос
      // с тем же кодом обновляет ноль строк и отвергается ниже.
      const nowIso = new Date().toISOString();
      const { data: linked, error: linkError } = await db
        .from('user_notification_channels')
        .update({
          telegram_chat_id: chatId,
          telegram_username: username,
          link_code: null,
          link_code_expires_at: null,
          updated_at: nowIso,
        })
        .eq('user_id', channel.user_id)
        .eq('link_code', code)
        .gt('link_code_expires_at', nowIso)
        .select('user_id');
      if (linkError !== null) {
        console.error('link update failed', linkError.message);
        await sendTelegramMessage(BOT_TOKEN, chatId, 'Не удалось подключить чат. Попробуй ещё раз.');
        return new Response('ok');
      }
      if (!Array.isArray(linked) || linked.length === 0) {
        await sendTelegramMessage(
          BOT_TOKEN,
          chatId,
          'Код не найден или устарел. Открой «Аккаунт» → «Уведомления в Telegram» и сгенерируй новый.',
        );
        return new Response('ok');
      }
      await sendTelegramMessage(BOT_TOKEN, chatId, LINKED_TEXT);
      return new Response('ok');
    }

    if (command === 'stop' || command === 'disconnect') {
      const { data: detached, error } = await db
        .from('user_notification_channels')
        .update({ telegram_chat_id: null, telegram_username: null })
        .eq('telegram_chat_id', chatId)
        .select('user_id');
      if (error !== null) {
        console.error('unlink failed', error.message);
        await sendTelegramMessage(BOT_TOKEN, chatId, 'Не удалось отключить чат. Попробуй ещё раз.');
        return new Response('ok');
      }
      const removed = detached?.length ?? 0;
      await sendTelegramMessage(
        BOT_TOKEN,
        chatId,
        removed === 0 ? 'Этот чат не был подключён. /start <код>' : UNLINKED_TEXT,
      );
      return new Response('ok');
    }

    await sendTelegramMessage(BOT_TOKEN, chatId, HELP_TEXT);
    return new Response('ok');
  }),
};
