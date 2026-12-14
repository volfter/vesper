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

// Hold the native splash from the very first frame; AppShell lets it go.
SplashScreen.preventAutoHideAsync();

/** Status bar and stack background follow the selected theme (#6). */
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
 * Boot gate: the native splash lifts once the stored theme and the local
 * payments are in memory. Auth and the cloud settle in the background — the
 * app is fully usable as a guest, so neither may hold the first frame.
 */
function AppShell() {
  const { isLoaded } = useSettings();
  const { isHydrated } = usePeriodPayments();
  const isReady = isLoaded && isHydrated;
  // Pushes the reminder settings and the device time zone to the Telegram
  // channel in the background; it never gates the first frame.
  useNotificationChannelSync();

  useEffect(() => {
    if (!isReady) {
      return;
    }
    // Expected to reject where no native splash exists, e.g. on the web.
    SplashScreen.hideAsync().catch(() => undefined);
  }, [isReady]);

  return <RootNavigator />;
}

export default function RootLayout() {
  return (
    /** Swipeable feed rows need one shared gesture host (#31). */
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
