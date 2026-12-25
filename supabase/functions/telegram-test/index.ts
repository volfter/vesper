/**
 * Кнопка «Тест» в карточке аккаунта: отправляет одно сообщение в привязанный
 * чат вызывающего. Работает с его JWT (`auth: 'user'`), поэтому строка канала
 * читается через его собственную RLS-политику — id пользователя из тела не берётся.
 */

import { withSupabase } from 'npm:@supabase/server@1';

import { pluralRu } from '../_shared/messages.ts';
import { normalizeClock } from '../_shared/schedule.ts';
import { isChatUnreachable, sendTelegramMessage } from '../_shared/telegram.ts';

// Случайный пробел или перевод строки, вставленные в секрет, попали бы в URL Bot API,
// поэтому значение нормализуется сразу у источника.
const BOT_TOKEN = (Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '').trim();

interface ChannelRow {
  telegram_chat_id: number | string | null;
  global_reminders_enabled: boolean;
  global_reminder_time: string;
  global_days_before: number;
  timezone: string;
}

const GENERIC_ERROR = 'Не удалось отправить тестовое сообщение. Попробуй ещё раз.';

export default {
  fetch: withSupabase({ auth: 'user' }, async (request, ctx) => {
    if (request.method !== 'POST') {
      return Response.json({ error: 'Method not allowed' }, { status: 405 });
    }
    // Всё, что брошено ниже, иначе уронило бы изолят и вылезло как
    // непрозрачная 502, поэтому весь обработчик отвечает читаемой JSON-ошибкой.
    try {
      if (BOT_TOKEN === '') {
        return Response.json({ error: 'Бот не настроен' }, { status: 500 });
      }
      const { data: auth, error: authError } = await ctx.supabase.auth.getUser();
      if (authError !== null || auth.user === null) {
        return Response.json({ error: 'unauthorized' }, { status: 401 });
      }

      const { data, error } = await ctx.supabase
        .from('user_notification_channels')
        .select('telegram_chat_id, global_reminders_enabled, global_reminder_time, global_days_before, timezone')
        .eq('user_id', auth.user.id)
        .maybeSingle();
      if (error !== null) {
        console.error('telegram-test channel load failed:', error.message);
        return Response.json({ error: GENERIC_ERROR }, { status: 500 });
      }
      const channel = data as ChannelRow | null;
      const rawChatId = channel?.telegram_chat_id ?? null;
      const chatId = rawChatId === null ? null : Number(rawChatId);
      if (chatId === null || !Number.isFinite(chatId) || chatId === 0) {
        return Response.json({ error: 'not_linked' }, { status: 409 });
      }

      const days = Number(channel?.global_days_before ?? 3);
      const clock = normalizeClock(channel?.global_reminder_time ?? '09:00');
      const unit = pluralRu(days, ['день', 'дня', 'дней']);
      const text = channel?.global_reminders_enabled === true
        ? [
          '✨ Это тестовое сообщение Vesper.',
          `Напоминания придут за ${days}\u00A0${unit} до срока, в ${clock} (${channel?.timezone ?? 'UTC'}).`,
        ].join('\n')
        : '✨ Это тестовое сообщение Vesper.\nНапоминания сейчас выключены — включи их в Настройках.';

      const result = await sendTelegramMessage(BOT_TOKEN, chatId, text);
      if (!result.ok) {
        if (isChatUnreachable(result)) {
          // Заблокированный бот или удалённый чат: удаляем привязку, чтобы cron перестал повторять.
          await ctx.supabase
            .from('user_notification_channels')
            .update({ telegram_chat_id: null, telegram_username: null })
            .eq('user_id', auth.user.id);
          return Response.json({ error: 'not_linked' }, { status: 409 });
        }
        console.error('telegram-test send failed:', result.description);
        return Response.json({ error: GENERIC_ERROR }, { status: 502 });
      }

      return Response.json({ ok: true });
    } catch (err) {
      // `withSupabase` ставит CORS-заголовки на каждый ответ по пути
      // наружу, включая этот, так что здесь собирается только полезная нагрузка.
      console.error('telegram-test error:', err instanceof Error ? err.message : String(err));
      return Response.json({ error: GENERIC_ERROR }, { status: 500 });
    }
  }),
};
