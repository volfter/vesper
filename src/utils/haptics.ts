import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/**
 * Помощники тактильной отдачи (#19). ОС сама глушит отклик, если пользователь
 * отключил его системно; в вебе Taptic-движка нет, так что там это пустышка.
 */
function trigger(fn: () => Promise<void>): void {
  if (Platform.OS === 'web') {
    return;
  }
  void fn().catch(() => {
    // Тактильная отдача декоративна — нельзя давать ей ломать взаимодействие.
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
