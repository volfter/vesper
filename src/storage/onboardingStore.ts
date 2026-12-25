import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Ставится, когда тур с прожектором пройден или закрыт. Хранится отдельно от
 * одноразовых подсказок ленты в `localStore`, потому что тур можно перезапустить
 * из настроек в любой момент.
 */
const SEEN_KEY = 'vesper:onboarding_seen';

export async function loadOnboardingSeen(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(SEEN_KEY)) === 'true';
  } catch {
    // Нечитаемый флаг значит, что приветствие снова встретит при следующем запуске.
    return false;
  }
}

export async function saveOnboardingSeen(): Promise<void> {
  try {
    await AsyncStorage.setItem(SEEN_KEY, 'true');
  } catch {
    // Флаг в памяти остаётся главным для этой сессии.
  }
}
