import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Set once the spotlight tour was walked through or dismissed. Kept apart from
 * the one-time feed hints of `localStore`, because the tour may be replayed
 * from the settings screen at any moment.
 */
const SEEN_KEY = 'vesper:onboarding_seen';

export async function loadOnboardingSeen(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(SEEN_KEY)) === 'true';
  } catch {
    // An unreadable flag means the welcome greets the next launch again.
    return false;
  }
}

export async function saveOnboardingSeen(): Promise<void> {
  try {
    await AsyncStorage.setItem(SEEN_KEY, 'true');
  } catch {
    // The in-memory flag stays authoritative for this session.
  }
}
