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
  /** Действие выполняется, поэтому спиннер показывает только его кнопка. */
  action: TelegramAction | null;
  error: string | null;
  /** Одноразовый код, ждущий, пока пользователь нажмёт Start в Telegram. */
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
 * Состояние карточки Telegram на экране аккаунта: строка канала, привязка
 * ссылки и тестовое сообщение. Строка перечитывается каждый раз, когда
 * приложение возвращается в фокус — а именно тогда пользователь и приходит
 * назад из Telegram после нажатия Start.
 */
export function useTelegramChannel(): TelegramChannelState {
  const { user } = useAuth();
  const { settings } = useSettings();
  const userId = user?.id ?? null;
  const [channel, setChannel] = useState<TelegramChannel | null>(null);
  const [linkCode, setLinkCode] = useState<string | null>(null);
  /**
   * Аккаунт, которому принадлежат два состояния выше. Спиннер и видимый канал
   * выводятся из него, так что первый кадр и любое переключение аккаунта
   * остаются честными без синхронного `setState` внутри эффекта.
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
      // Строка — источник правды: истёкший код исчезает при следующем обновлении.
      setLinkCode(next?.linkCode ?? null);
      setLoadedFor(userId);
      if (mode === 'initial') {
        setError(null);
      }
    } catch (caught) {
      // Неудачная первая загрузка всё равно гасит спиннер, чтобы карточка могла объясниться.
      setLoadedFor(userId);
      if (mode === 'initial') {
        setError(messageOf(caught, 'Не удалось загрузить настройки уведомлений'));
      }
    }
  }, [userId]);

  useEffect(() => {
    // Загрузка трогает состояние только после своего `await`, поэтому IIFE держит
    // тело эффекта свободным от синхронного обновления.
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
      setError('Бот не настроен: задай EXPO_PUBLIC_TELEGRAM_BOT_USERNAME.');
      return false;
    }
    setAction('link');
    setError(null);
    try {
      const { code, url } = await generateTelegramLink(userId, settingsRef.current, bot);
      setLinkCode(code);
      const opened = await Linking.openURL(url).then(() => true).catch(() => false);
      if (!opened) {
        // Нет приложения Telegram: ссылка уходит в буфер обмена как запасной вариант.
        await Clipboard.setStringAsync(url);
        setError('Telegram не открылся: ссылка скопирована — отправь её боту.');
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

  // Строка другого аккаунта (или разлогиненной сессии) не должна протекать
  // в карточку: показываем только то, что загружено для этого самого аккаунта.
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
