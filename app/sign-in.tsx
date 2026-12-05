import { router } from 'expo-router';
import { ChevronLeft, CloudOff, Mail } from 'lucide-react-native';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { useAuth } from '@/hooks/useAuth';
import { usePeriodPayments } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSuccess, hapticWarning } from '@/utils/haptics';

/**
 * Guest-first sign-in (#7). There is no backend yet: the form creates a local
 * session in the secure keychain and attaches the current workspace to it, so
 * a future sync server already has a stable owner id.
 */
export default function SignInScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { signIn, user } = useAuth();
  const { attachOwner } = usePeriodPayments();

  const [email, setEmail] = useState(user?.email ?? '');
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);

  const handleSignIn = async () => {
    if (isBusy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const next = await signIn(email);
      attachOwner(next.id);
      hapticSuccess();
      router.back();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Не удалось войти');
      hapticWarning();
    } finally {
      setBusy(false);
    }
  };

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
          <Text style={styles.headerTitle}>Вход</Text>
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
              <View style={styles.heroIcon}>
                <Mail size={20} color={theme.colors.accent} strokeWidth={2.2} />
              </View>
              <Text style={styles.title}>
                {user ? 'Вы уже вошли' : 'Войдите, чтобы синхронизировать'}
              </Text>
              <Text style={styles.text}>
                {user
                  ? `Аккаунт ${user.email} привязан к платежам на этом устройстве.`
                  : 'Без аккаунта приложением можно пользоваться как раньше: платежи хранятся на устройстве. Вход нужен только для будущей синхронизации — сейчас сервер не подключён.'}
              </Text>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>E-mail</Text>
              <TextInput
                value={email}
                onChangeText={(text) => {
                  setEmail(text);
                  setError(null);
                }}
                placeholder="name@example.com"
                placeholderTextColor={theme.colors.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                accessibilityLabel="E-mail"
                style={[styles.input, error ? styles.inputError : null]}
              />
              {error ? <Text style={styles.error}>{error}</Text> : null}
            </View>

            <Pressable
              onPress={() => void handleSignIn()}
              accessibilityRole="button"
              accessibilityState={{ disabled: isBusy }}
              accessibilityLabel={user ? 'Обновить аккаунт' : 'Войти'}
              style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
            >
              <Text style={styles.primaryText}>
                {isBusy ? 'Сохраняем…' : user ? 'Обновить аккаунт' : 'Войти'}
              </Text>
            </Pressable>

            <View style={styles.note}>
              <CloudOff size={14} color={theme.colors.textMuted} strokeWidth={2.2} />
              <Text style={styles.noteText}>
                Сессия хранится в защищённом хранилище устройства. Пароль не запрашивается —
                вход локальный, пока не подключён провайдер.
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
    heroIcon: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.accentSoft,
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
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
    field: {
      gap: spacing.xs,
    },
    label: {
      ...typography.label,
      fontSize: 11,
      letterSpacing: 0.6,
      color: theme.colors.textSecondary,
    },
    input: {
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
      color: theme.colors.textPrimary,
      fontSize: 16,
    },
    inputError: {
      borderColor: theme.colors.danger,
    },
    error: {
      ...typography.caption,
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.danger,
    },
    primary: {
      minHeight: MIN_TOUCH + 4,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    primaryText: {
      fontSize: 15,
      fontWeight: '800',
      color: theme.colors.accent,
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
