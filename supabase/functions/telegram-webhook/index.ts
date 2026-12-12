/**
 * Telegram bot webhook: links a chat to a Vesper account and unlinks it on
 * `/stop`. Telegram cannot send a Supabase credential, so the function runs
 * with `auth: 'none'` and verifies the `X-Telegram-Bot-Api-Secret-Token`
 * header instead (`setWebhook` receives the same value as `secret_token`).
 *
 * Deploy: `supabase functions deploy telegram-webhook` (see TELEGRAM_SETUP.md).
 */

import { withSupabase } from 'npm:@supabase/server@1';

import { sendTelegramMessage } from '../_shared/telegram.ts';

const BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '';
const WEBHOOK_SECRET = Deno.env.get('TELEGRAM_WEBHOOK_SECRET') ?? '';
const LINK_CODE_PATTERN = /^[A-Z0-9]{4,32}$/;

const LINKED_TEXT =
  '✨ Vesper подключён! Напоминания о платежах и поступлениях теперь будут приходить сюда.';
const UNLINKED_TEXT =
  'Vesper отключён. Напоминания в Telegram больше не придут.\nВернуть: «Аккаунт» → «Подключить Telegram».';
const HELP_TEXT = [
  'Vesper присылает сюда напоминания о платежах и поступлениях.',
  '',
  'Подключить: в приложении «Аккаунт» → «Уведомления в Telegram» → скопируйте код и отправьте',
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
  // "/start@vesper_bot" arrives when the bot is used inside a group.
  const command = raw.toLowerCase().replace(/^\//, '').split('@')[0] ?? '';
  return { command, argument: rest.join(' ').trim() };
}

/** Telegram posts updates here; the secret-token header is the only guard. */
export default {
  fetch: withSupabase({ auth: 'none' }, async (request, ctx) => {
    if (request.method !== 'POST') {
      return new Response('Method not allowed', { status: 405 });
    }
    if (WEBHOOK_SECRET !== '' && request.headers.get('x-telegram-bot-api-secret-token') !== WEBHOOK_SECRET) {
      return new Response('Forbidden', { status: 401 });
    }

    const update = (await request.json().catch(() => null)) as TelegramUpdate | null;
    const message = update?.message;
    const chatId = message?.chat?.id;
    if (typeof chatId !== 'number' || !Number.isFinite(chatId)) {
      return new Response('ok');
    }
    const username = message?.from?.username ?? message?.chat?.username ?? null;
    const { command, argument } = commandOf(message?.text ?? '');
    const db = ctx.supabaseAdmin;

    if (command === 'start') {
      // A fresh press of "Start" without a code only explains the flow.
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
          'Не получилось проверить код. Попробуйте ещё раз через минуту.',
        );
        return new Response('ok');
      }
      if (channel === null) {
        await sendTelegramMessage(
          BOT_TOKEN,
          chatId,
          'Код не найден или устарел. Откройте «Аккаунт» → «Уведомления в Telegram» и сгенерируйте новый.',
        );
        return new Response('ok');
      }

      // One Telegram chat belongs to one account: a re-link moves it over.
      await db
        .from('user_notification_channels')
        .update({ telegram_chat_id: null, telegram_username: null })
        .eq('telegram_chat_id', chatId)
        .neq('user_id', channel.user_id);
      const { error: linkError } = await db
        .from('user_notification_channels')
        .update({
          telegram_chat_id: chatId,
          telegram_username: username,
          link_code: null,
          link_code_expires_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', channel.user_id);
      if (linkError !== null) {
        console.error('link update failed', linkError.message);
        await sendTelegramMessage(BOT_TOKEN, chatId, 'Не удалось подключить чат. Попробуйте ещё раз.');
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
        await sendTelegramMessage(BOT_TOKEN, chatId, 'Не удалось отключить чат. Попробуйте ещё раз.');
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
