import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/hooks/useAuth';
import { useSettings } from '@/hooks/useSettings';
import { loadChannel, saveChannelSettings, settingsFromChannel } from '@/lib/notificationChannels';
import { isSupabaseConfigured } from '@/lib/supabase';
import { loadChannelsPullUserId, saveChannelsPullUserId } from '@/storage/settingsStore';

/**
 * Keeps `user_notification_channels` in step with the reminder settings.
 *
 * The device is the source of truth: every change of the switch, the clock or
 * the lead time is pushed (debounced), and every return to the foreground
 * pushes again with the current time zone. One pull happens per device and
 * account, so a second phone starts from the settings of the first instead of
 * overwriting them with its defaults.
 *
 * Nothing here may block the app: a missing migration, an offline start or a
 * disabled sync switch simply leaves the row untouched.
 */
export function useNotificationChannelSync(): void {
  const { user } = useAuth();
  const { settings, isLoaded, updateSettings } = useSettings();
  const userId = user?.id ?? null;
  /** Account whose one-time adoption already finished in this session. */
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
        // Schema not applied or offline: local settings stay authoritative.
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
