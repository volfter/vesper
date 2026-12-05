import { Lock, Mail } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { SegmentedControl, type SegmentOption } from '@/components/SegmentedControl';
import { useAuth } from '@/hooks/useAuth';
import { describeError } from '@/lib/errors';
import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSuccess, hapticWarning } from '@/utils/haptics';
import { assessPassword, MIN_PASSWORD_LENGTH } from '@/utils/password';

type AuthMode = 'signIn' | 'signUp';

const MODE_OPTIONS: readonly SegmentOption<AuthMode>[] = [
  { value: 'signIn', label: 'Вход' },
  { value: 'signUp', label: 'Регистрация' },
];

interface AuthFormProps {
  /** Called after the session is established; ignored when confirmation is pending. */
  onSignedIn?: () => void;
}

/**
 * Email + password form backed by Supabase Auth. Used by the account sheet and
 * by the `/sign-in` screen, so both entry points stay identical.
 */
export function AuthForm({ onSignedIn }: AuthFormProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { signIn, signUp, isConfigured } = useAuth();

  const [mode, setMode] = useState<AuthMode>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);

  const passwordCheck = useMemo(() => assessPassword(password, email), [email, password]);
  const passwordInvalid = mode === 'signUp' && password.length > 0 && !passwordCheck.isValid;
  const strengthColor = !passwordCheck.isValid
    ? theme.colors.danger
    : passwordCheck.score >= 3
      ? theme.colors.positive
      : passwordCheck.score === 2
        ? theme.colors.accent
        : theme.colors.warning;

  const handleSubmit = useCallback(async () => {
    if (isBusy) {
      return;
    }
    // The same rule guards the submit below and `signUp()` in useAuth (#20):
    // the field can never send a password the policy rejects.
    if (mode === 'signUp' && !passwordCheck.isValid) {
      setError(passwordCheck.hint ?? `Пароль должен быть не короче ${MIN_PASSWORD_LENGTH} символов`);
      hapticWarning();
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === 'signIn') {
        await signIn(email, password);
        hapticSuccess();
        onSignedIn?.();
      } else {
        const result = await signUp(email, password);
        hapticSuccess();
        if (result.needsConfirmation) {
          setNotice('Аккаунт создан. Подтвердите e-mail по ссылке из письма и войдите.');
        } else {
          onSignedIn?.();
        }
      }
    } catch (caught) {
      setError(describeError(caught));
      hapticWarning();
    } finally {
      setBusy(false);
    }
  }, [email, isBusy, mode, onSignedIn, password, passwordCheck, signIn, signUp]);

  const submitLabel =
    mode === 'signIn' ? (isBusy ? 'Входим…' : 'Войти') : isBusy ? 'Создаём…' : 'Создать аккаунт';

  return (
    <View style={styles.root}>
      <SegmentedControl
        options={MODE_OPTIONS}
        value={mode}
        onChange={(value) => {
          setMode(value);
          setError(null);
          setNotice(null);
        }}
      />

      <View style={styles.field}>
        <Text style={styles.label}>E-mail</Text>
        <View style={[styles.inputWrap, error ? styles.inputWrapError : null]}>
          <Mail size={15} color={theme.colors.textMuted} strokeWidth={2.2} />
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
            textContentType="emailAddress"
            accessibilityLabel="E-mail"
            style={styles.input}
          />
        </View>
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Пароль</Text>
        <View style={[styles.inputWrap, passwordInvalid ? styles.inputWrapError : null]}>
          <Lock size={15} color={theme.colors.textMuted} strokeWidth={2.2} />
          <TextInput
            value={password}
            onChangeText={(text) => {
              setPassword(text);
              setError(null);
            }}
            placeholder={mode === 'signIn' ? 'пароль' : 'не короче 8 символов'}
            placeholderTextColor={theme.colors.textMuted}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
            textContentType={mode === 'signIn' ? 'password' : 'newPassword'}
            accessibilityLabel="Пароль"
            style={styles.input}
            onSubmitEditing={() => void handleSubmit()}
          />
        </View>

        {mode === 'signUp' && password.length > 0 ? (
          <View
            style={styles.strengthRow}
            accessibilityLiveRegion="polite"
            accessibilityLabel={`Сложность пароля: ${passwordCheck.hint ?? ''}`}
          >
            <View style={styles.strengthTrack}>
              {[1, 2, 3].map((step) => (
                <View
                  key={step}
                  style={[
                    styles.strengthSegment,
                    step <= (passwordCheck.isValid ? passwordCheck.score : 0) && {
                      backgroundColor: strengthColor,
                    },
                  ]}
                />
              ))}
            </View>
            <Text style={[styles.strengthHint, { color: strengthColor }]}>
              {passwordCheck.hint}
            </Text>
          </View>
        ) : null}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      <Pressable
        onPress={() => void handleSubmit()}
        accessibilityRole="button"
        accessibilityState={{ disabled: isBusy || !isConfigured }}
        style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
      >
        <Text style={styles.primaryText}>{submitLabel}</Text>
      </Pressable>

      <Text style={styles.hint}>
        {isConfigured
          ? mode === 'signIn'
            ? 'Пароль передаётся только Supabase Auth. Платежи хранятся на устройстве и синхронизируются с вашим бюджетом.'
            : 'После регистрации для аккаунта создаётся личный бюджет, а локальные платежи можно перенести в облако.'
          : 'Облако не настроено: добавьте EXPO_PUBLIC_SUPABASE_URL и EXPO_PUBLIC_SUPABASE_ANON_KEY в .env.'}
      </Text>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: {
      gap: spacing.sm,
    },
    field: {
      gap: spacing.xxs,
    },
    label: {
      ...typography.label,
      fontSize: 11,
      letterSpacing: 0.6,
      color: theme.colors.textSecondary,
    },
    inputWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xxs,
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    inputWrapError: {
      borderColor: theme.colors.danger,
    },
    input: {
      flex: 1,
      minHeight: MIN_TOUCH,
      paddingVertical: spacing.xs,
      color: theme.colors.textPrimary,
      fontSize: 15,
    },
    strengthRow: {
      gap: spacing.xxs,
    },
    strengthTrack: {
      flexDirection: 'row',
      gap: 4,
    },
    strengthSegment: {
      flex: 1,
      height: 3,
      borderRadius: 2,
      backgroundColor: theme.colors.glassBorder,
    },
    strengthHint: {
      ...typography.caption,
      fontSize: 11,
      fontWeight: '600',
    },
    error: {
      ...typography.caption,
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.danger,
    },
    notice: {
      ...typography.caption,
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.positive,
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
      fontSize: 14,
      fontWeight: '800',
      color: theme.colors.accent,
    },
    hint: {
      ...typography.caption,
      fontSize: 11.5,
      lineHeight: 16,
      color: theme.colors.textMuted,
    },
    pressed: {
      opacity: 0.7,
    },
  });
