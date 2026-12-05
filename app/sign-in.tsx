import { router } from 'expo-router';
import { ChevronLeft, CloudOff } from 'lucide-react-native';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { AuthForm } from '@/components/AuthForm';
import { useAuth } from '@/hooks/useAuth';
import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

/**
 * Guest-first sign-in (#7). The account is optional: without a session every
 * payment stays in the local cache, and signing in only adds the cloud
 * workspace on top of what is already on the device.
 */
export default function SignInScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { user } = useAuth();

  return (
    <View style={styles.root}>
      <AmbientBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Назад"
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          >
            <ChevronLeft size={20} color={theme.colors.textSecondary} strokeWidth={2.4} />
          </Pressable>
          <Text style={styles.headerTitle}>Аккаунт</Text>
          <View style={styles.back} />
        </View>

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.keyboard}
        >
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.hero}>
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
              <AuthForm onSignedIn={() => router.back()} />
            </View>

            <View style={styles.note}>
              <CloudOff size={14} color={theme.colors.textMuted} strokeWidth={2.2} />
              <Text style={styles.noteText}>
                Без аккаунта приложение работает как раньше: данные не покидают устройство.
              </Text>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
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
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    back: {
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    headerTitle: {
      ...typography.headline,
      flex: 1,
      textAlign: 'center',
      fontSize: 18,
      color: theme.colors.textPrimary,
    },
    keyboard: {
      flex: 1,
    },
    content: {
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: spacing.xxl,
    },
    hero: {
      gap: spacing.sm,
      padding: spacing.lg,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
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
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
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
