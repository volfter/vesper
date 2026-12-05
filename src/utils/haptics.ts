import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/**
 * Haptics helpers (#19). The OS already suppresses feedback when the user
 * disabled it system-wide; web has no Taptic engine, so it is a no-op there.
 */
function trigger(fn: () => Promise<void>): void {
  if (Platform.OS === 'web') {
    return;
  }
  void fn().catch(() => {
    // Haptics are decorative — never let them break an interaction.
  });
}

export function hapticSelection(): void {
  trigger(() => Haptics.selectionAsync());
}

export function hapticImpactLight(): void {
  trigger(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
}

export function hapticSuccess(): void {
  trigger(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
}

export function hapticWarning(): void {
  trigger(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
}
