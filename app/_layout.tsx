import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider } from '@/hooks/useAuth';
import { PaymentsProvider } from '@/hooks/usePeriodPayments';
import { SettingsProvider } from '@/hooks/useSettings';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';
import { configureNotifications } from '@/utils/reminders';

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

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SettingsProvider>
        <ThemeProvider>
          <AuthProvider>
            <PaymentsProvider>
              <RootNavigator />
            </PaymentsProvider>
          </AuthProvider>
        </ThemeProvider>
      </SettingsProvider>
    </SafeAreaProvider>
  );
}
