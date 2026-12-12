import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking } from 'react-native';

import { useAuth } from '@/hooks/useAuth';
import { useSettings } from '@/hooks/useSettings';
import {
  generateTelegramLink,
  loadChannel,
  sendTelegramTest,
  telegramBotUsername,
  unlinkTelegram,
  type TelegramChannel,
} from '@/lib/notificationChannels';
import { describeError } from '@/lib/errors';
import { isSupabaseConfigured } from '@/lib/supabase';

export type TelegramAction = 'link' | 'test' | 'unlink' | 'refresh';

export interface TelegramChannelState {
  channel: TelegramChannel | null;
  isLinked: boolean;
  isLoading: boolean;
  /** Action in flight, so only its own button shows a spinner. */
  action: TelegramAction | null;
  error: string | null;
  /** One-time code waiting for the user to press Start in Telegram. */
  linkCode: string | null;
  botUsername: string;
  connect: () => Promise<boolean>;
  sendTest: () => Promise<boolean>;
  disconnect: () => Promise<boolean>;
  refresh: () => void;
}

function messageOf(caught: unknown, fallback: string): string {
  return caught instanceof Error && caught.message !== '' ? caught.message : fallback;
}

/**
 * State of the Telegram card in the account screen: the channel row, the link
 * handshake and the test message. The row is re-read whenever the app returns
 * to the foreground, which is exactly when the user comes back from Telegram
 * after pressing Start.
 */
export function useTelegramChannel(): TelegramChannelState {
  const { user } = useAuth();
  const { settings } = useSettings();
  const userId = user?.id ?? null;
  const [channel, setChannel] = useState<TelegramChannel | null>(null);
  const [linkCode, setLinkCode] = useState<string | null>(null);
  /**
   * Account whose row the two states above belong to. The spinner and the
   * visible channel derive from it, so the first frame and every account switch
   * stay honest without a synchronous `setState` inside an effect.
   */
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [action, setAction] = useState<TelegramAction | null>(null);
  const [error, setError] = useState<string | null>(null);

  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const load = useCallback(async (mode: 'initial' | 'silent') => {
    if (!isSupabaseConfigured || userId === null) {
      return;
    }
    try {
      const next = await loadChannel(userId);
      setChannel(next);
      // The row is the truth: an expired code disappears on the next refresh.
      setLinkCode(next?.linkCode ?? null);
      setLoadedFor(userId);
      if (mode === 'initial') {
        setError(null);
      }
    } catch (caught) {
      // A failed first load still ends the spinner, so the card can explain itself.
      setLoadedFor(userId);
      if (mode === 'initial') {
        setError(messageOf(caught, 'Не удалось загрузить настройки уведомлений'));
      }
    }
  }, [userId]);

  useEffect(() => {
    // The load only touches state after its own `await`, so the IIFE keeps the
    // effect body itself free of a synchronous update.
    void (async () => {
      await load('initial');
    })();
  }, [load]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void load('silent');
      }
    });
    return () => {
      subscription.remove();
    };
  }, [load]);

  const connect = useCallback(async (): Promise<boolean> => {
    if (userId === null || action !== null) {
      return false;
    }
    const bot = telegramBotUsername();
    if (bot === '') {
      setError('Бот не настроен: задайте EXPO_PUBLIC_TELEGRAM_BOT_USERNAME.');
      return false;
    }
    setAction('link');
    setError(null);
    try {
      const { code, url } = await generateTelegramLink(userId, settingsRef.current, bot);
      setLinkCode(code);
      const opened = await Linking.openURL(url).then(() => true).catch(() => false);
      if (!opened) {
        // No Telegram app: the link goes to the clipboard as a fallback.
        await Clipboard.setStringAsync(url);
        setError('Telegram не открылся: ссылка скопирована — отправьте её боту.');
      }
      return true;
    } catch (caught) {
      setError(messageOf(caught, 'Не удалось создать код подключения'));
      return false;
    } finally {
      setAction(null);
    }
  }, [action, userId]);

  const sendTest = useCallback(async (): Promise<boolean> => {
    if (userId === null || action !== null) {
      return false;
    }
    setAction('test');
    setError(null);
    try {
      await sendTelegramTest();
      return true;
    } catch (caught) {
      setError(messageOf(caught, 'Не удалось отправить тестовое сообщение'));
      return false;
    } finally {
      setAction(null);
    }
  }, [action, userId]);

  const disconnect = useCallback(async (): Promise<boolean> => {
    if (userId === null || action !== null) {
      return false;
    }
    setAction('unlink');
    setError(null);
    try {
      await unlinkTelegram(userId);
      setLinkCode(null);
      await load('silent');
      return true;
    } catch (caught) {
      setError(messageOf(caught, describeError(caught)));
      return false;
    } finally {
      setAction(null);
    }
  }, [action, load, userId]);

  // The row of another account (or of a signed-out session) must never leak
  // into the card: only what was loaded for this very account is shown.
  const isOwn = userId !== null && loadedFor === userId;
  const current = isOwn ? channel : null;
  const currentCode = isOwn ? linkCode : null;

  return {
    channel: current,
    isLinked: current !== null && current.chatId !== null,
    isLoading: isSupabaseConfigured && userId !== null && !isOwn,
    action,
    error,
    linkCode: currentCode,
    botUsername: telegramBotUsername(),
    connect,
    sendTest,
    disconnect,
    refresh: () => {
      void load('silent');
    },
  };
}
