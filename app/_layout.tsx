import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider } from '@/hooks/useAuth';
import { CategoriesProvider } from '@/hooks/useCategories';
import { useNotificationChannelSync } from '@/hooks/useNotificationChannelSync';
import { OnboardingProvider } from '@/hooks/useOnboarding';
import { PaymentsProvider, usePeriodPayments } from '@/hooks/usePeriodPayments';
import { SettingsProvider, useSettings } from '@/hooks/useSettings';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';
import { configureNotifications } from '@/utils/reminders';

// Держим нативный сплэш с самого первого кадра; AppShell потом его убирает.
SplashScreen.preventAutoHideAsync();

/** Строка состояния и фон стека следуют за выбранной темой (#6). */
function RootNavigator() {
  const { colors, isDark } = useTheme();

  useEffect(() => {
    configureNotifications();
  }, []);

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      />
    </>
  );
}

/**
 * Ворота загрузки: нативный сплэш снимается, когда сохранённая тема и локальные
 * платежи уже в памяти. Авторизация и облако догружаются в фоне — приложением
 * можно полноценно пользоваться как гостем, поэтому ни то ни другое не держит первый кадр.
 */
function AppShell() {
  const { isLoaded } = useSettings();
  const { isHydrated } = usePeriodPayments();
  const isReady = isLoaded && isHydrated;
  // В фоне отправляем настройки напоминаний и часовой пояс устройства в канал
  // Telegram; на первый кадр это никак не влияет.
  useNotificationChannelSync();

  useEffect(() => {
    if (!isReady) {
      return;
    }
    // Ожидаемо отклоняется там, где нативного сплэша нет, например на вебе.
    SplashScreen.hideAsync().catch(() => undefined);
  }, [isReady]);

  return <RootNavigator />;
}

export default function RootLayout() {
  return (
    /** Свайпаемым строкам ленты нужен один общий хост жестов (#31). */
    <GestureHandlerRootView style={gestureRoot}>
      <SafeAreaProvider>
        <OnboardingProvider>
          <SettingsProvider>
            <ThemeProvider>
              <AuthProvider>
                <PaymentsProvider>
                  <CategoriesProvider>
                    <AppShell />
                  </CategoriesProvider>
                </PaymentsProvider>
              </AuthProvider>
            </ThemeProvider>
          </SettingsProvider>
        </OnboardingProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const gestureRoot = { flex: 1 } as const;
