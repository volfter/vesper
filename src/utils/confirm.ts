import { Alert, Platform } from 'react-native';

/**
 * Простое уведомление с одной кнопкой закрытия. Подтверждения никогда не идут через
 * него: каждый вопрос «вы уверены?» — это тематический `ConfirmDialog` (#57).
 */
export function notifyAction(title: string, message?: string): void {
  if (Platform.OS === 'web') {
    window.alert(message ? `${title}\n\n${message}` : title);
    return;
  }
  Alert.alert(title, message);
}
