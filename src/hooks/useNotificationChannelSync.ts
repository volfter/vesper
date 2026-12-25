import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/hooks/useAuth';
import { useSettings } from '@/hooks/useSettings';
import { loadChannel, saveChannelSettings, settingsFromChannel } from '@/lib/notificationChannels';
import { isSupabaseConfigured } from '@/lib/supabase';
import { loadChannelsPullUserId, saveChannelsPullUserId } from '@/storage/settingsStore';

/**
 * Держит `user_notification_channels` в актуальном состоянии вслед за
 * настройками напоминаний.
 *
 * Источник правды — устройство: любое изменение переключателя, времени или
 * запаса дней уходит в облако (с дебаунсом), а каждый возврат в приложение
 * отправляет всё заново с текущим часовым поясом. Один pull делается на
 * связку устройство+аккаунт, чтобы второй телефон стартовал с настроек первого,
 * а не затирал их своими значениями по умолчанию.
 *
 * Здесь ничего не должно блокировать приложение: нет миграции, офлайн-старт
 * или выключенная синхронизация — просто оставляем строку как есть.
 */
export function useNotificationChannelSync(): void {
  const { user } = useAuth();
  const { settings, isLoaded, updateSettings } = useSettings();
  const userId = user?.id ?? null;
  /** Аккаунт, для которого однократное подхватывание уже завершено в этой сессии. */
  const [pulledFor, setPulledFor] = useState<string | null>(null);

  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const enabled = isSupabaseConfigured && isLoaded && settings.syncEnabled && userId !== null;

  useEffect(() => {
    if (!enabled || userId === null) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const stored = await loadChannelsPullUserId();
        if (cancelled) {
          return;
        }
        if (stored !== userId) {
          const channel = await loadChannel(userId);
          if (cancelled) {
            return;
          }
          if (channel !== null) {
            updateSettings(settingsFromChannel(channel));
          }
          await saveChannelsPullUserId(userId);
        }
      } catch {
        // Схема не применена или нет сети: локальные настройки остаются главными.
      }
      if (!cancelled) {
        setPulledFor(userId);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, userId, updateSettings]);

  useEffect(() => {
    if (!enabled || userId === null || pulledFor !== userId) {
      return;
    }
    const push = () => {
      void saveChannelSettings(userId, settingsRef.current).catch(() => undefined);
    };
    const timer = setTimeout(push, 700);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        push();
      }
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [enabled, userId, pulledFor, settings.remindersEnabled, settings.reminderTime, settings.remindDaysBefore]);
}
