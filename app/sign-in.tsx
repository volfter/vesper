import { CloudOff } from 'lucide-react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { AuthForm } from '@/components/AuthForm';
import { GlassBackdrop } from '@/components/GlassSurface';
import { KeyboardAwareView } from '@/components/KeyboardAwareView';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useAuth } from '@/hooks/useAuth';
import { useKeyboardScroll } from '@/hooks/useKeyboardScroll';
import type { Theme } from '@/theme';
import { cardSurface, spacing, typography, useResponsive } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { goBackOrHome } from '@/utils/navigation';

/**
 * Guest-first sign-in (#7). The account is optional: without a session every
 * payment stays in the local cache, and signing in only adds the cloud
 * workspace on top of what is already on the device.
 */
export default function SignInScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const { user } = useAuth();
  const { ref: scrollRef, onInputFocus } = useKeyboardScroll();

  return (
    <View style={styles.root}>
      <AmbientBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScreenHeader title="Аккаунт" onBack={goBackOrHome} />

        <KeyboardAwareView style={styles.keyboard}>
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={[
              styles.content,
              responsive.screen,
              { paddingHorizontal: responsive.gutter },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.hero}>
              <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
              <Text style={styles.title}>
                {user ? 'Вы уже вошли' : 'Войдите, чтобы синхронизировать'}
              </Text>
              <Text style={styles.text}>
                {user
                  ? `Аккаунт ${user.email} привязан к бюджету. Платежи синхронизируются фоном.`
                  : 'Платежи хранятся на устройстве и открываются мгновенно без интернета. Вход включает облако и общий бюджет с партнёром.'}
              </Text>
            </View>

            <View style={styles.card}>
              <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
              <AuthForm onSignedIn={goBackOrHome} onInputFocus={onInputFocus} />
            </View>

            <View style={styles.note}>
              <CloudOff size={14} color={theme.colors.textMuted} strokeWidth={2.2} />
              <Text style={styles.noteText}>
                Без аккаунта приложение работает как раньше: данные не покидают устройство.
              </Text>
            </View>
          </ScrollView>
        </KeyboardAwareView>
      </SafeAreaView>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    safeArea: {
      flex: 1,
    },
    keyboard: {
      flex: 1,
    },
    content: {
      gap: spacing.md,
      paddingTop: spacing.md,
      paddingBottom: spacing.xxl,
    },
    hero: {
      gap: spacing.sm,
      padding: spacing.lg,
      ...cardSurface(theme),
    },
    title: {
      ...typography.title,
      fontSize: 22,
      color: theme.colors.textPrimary,
    },
    text: {
      ...typography.body,
      fontSize: 14,
      color: theme.colors.textSecondary,
    },
    card: {
      padding: spacing.md,
      ...cardSurface(theme),
    },
    note: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.xs,
      paddingHorizontal: spacing.xxs,
    },
    noteText: {
      ...typography.caption,
      flex: 1,
      fontSize: 11.5,
      lineHeight: 16,
      color: theme.colors.textMuted,
    },
    pressed: {
      opacity: 0.7,
    },
  });
