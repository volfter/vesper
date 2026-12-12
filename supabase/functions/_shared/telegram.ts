/**
 * Thin Telegram Bot API client shared by the three functions. `fetch` is a
 * global on Deno and on Node, so this file stays runtime-agnostic.
 */

export interface TelegramSendResult {
  ok: boolean;
  /** HTTP status, 0 when the request never reached Telegram. */
  status: number;
  description: string;
}

export async function sendTelegramMessage(
  token: string,
  chatId: number,
  text: string,
): Promise<TelegramSendResult> {
  // A stray space or newline pasted into the secret leaks into the URL and
  // makes `fetch` throw `TypeError: Invalid URL`, so the token is normalised
  // at the single place it is used.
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

/** Telegram answers 403 when the user blocked the bot or deleted the chat. */
export function isChatUnreachable(result: TelegramSendResult): boolean {
  return result.status === 403 || (result.status === 400 && /chat not found/i.test(result.description));
}
