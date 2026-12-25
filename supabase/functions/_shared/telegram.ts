/**
 * Тонкий клиент Telegram Bot API, общий для трёх функций. `fetch` есть глобально
 * и на Deno, и на Node, так что файл не зависит от рантайма.
 */

export interface TelegramSendResult {
  ok: boolean;
  /** HTTP-статус, 0 если запрос так и не дошёл до Telegram. */
  status: number;
  description: string;
}

export async function sendTelegramMessage(
  token: string,
  chatId: number,
  text: string,
): Promise<TelegramSendResult> {
  // Случайный пробел или перевод строки, вставленные в секрет, попадают в URL и
  // заставляют `fetch` бросить `TypeError: Invalid URL`, поэтому токен нормализуется
  // в единственном месте, где он используется.
  const botToken = token.trim();
  if (botToken === '') {
    return { ok: false, status: 0, description: 'TELEGRAM_BOT_TOKEN is not set' };
  }
  try {
    const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        disable_web_page_preview: true,
      }),
    });
    const payload = (await response.json().catch(() => null)) as
      | { ok?: boolean; description?: string }
      | null;
    return {
      ok: response.ok && payload?.ok === true,
      status: response.status,
      description: payload?.description ?? response.statusText,
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      description: error instanceof Error ? error.message : 'Telegram is unreachable',
    };
  }
}

/** Telegram отвечает 403, когда пользователь заблокировал бота или удалил чат. */
export function isChatUnreachable(result: TelegramSendResult): boolean {
  return result.status === 403 || (result.status === 400 && /chat not found/i.test(result.description));
}
