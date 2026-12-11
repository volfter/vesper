import { Alert, Platform } from 'react-native';

/**
 * Simple notice with a single dismiss button. Confirmations never come through
 * here: every "are you sure?" question is the themed `ConfirmDialog` (#57).
 */
export function notifyAction(title: string, message?: string): void {
  if (Platform.OS === 'web') {
    window.alert(message ? `${title}\n\n${message}` : title);
    return;
  }
  Alert.alert(title, message);
}
