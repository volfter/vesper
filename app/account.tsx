import dayjs from 'dayjs';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import {
  CloudCheck,
  CloudOff,
  Copy,
  LogOut,
  RefreshCw,
  Settings,
  UserRound,
  Users,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { AppSwitch } from '@/components/AppSwitch';
import { AuthForm } from '@/components/AuthForm';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { KeyboardAwareView } from '@/components/KeyboardAwareView';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useAuth } from '@/hooks/useAuth';
import { useKeyboardScroll } from '@/hooks/useKeyboardScroll';
import { usePeriodPayments } from '@/hooks/usePeriodPayments';
import type { SyncStatus } from '@/hooks/usePaymentSync';
import { useSettings } from '@/hooks/useSettings';
import { useSessionDraft } from '@/hooks/useSessionDraft';
import { loadSyncMeta, type SyncMeta } from '@/storage/syncStore';
import type { Theme } from '@/theme';
import { radius, spacing, surfaceChrome, typography, useResponsive } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { notifyAction } from '@/utils/confirm';
import { hapticImpactLight, hapticSelection, hapticSuccess } from '@/utils/haptics';
import { goBackOrHome } from '@/utils/navigation';

const STATUS_TEXT: Record<SyncStatus, string> = {
  synced: 'Синхронизировано',
  syncing: 'Синхронизация…',
  offline: 'Офлайн',
  disabled: 'Синхронизация выключена',
  local: 'Только на устройстве',
  error: 'Ошибка синхронизации',
};

function pendingChanges(meta: SyncMeta): number {
  return (
    Object.keys(meta.dirty).length +
    Object.keys(meta.tombstones).length +
    (meta.stateDirty ? 1 : 0)
  );
}

/**
 * Account screen (#40): sign-in, the Supabase workspace, partner invite and
 * the sync switch live here — settings only keep app preferences. Reached
 * from the header avatar; the plate on the right swaps to Settings in place,
 * so the back arrow always returns to the feed.
 */
export default function AccountScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const isMono = theme.variant === 'mono';
  const { user, signOut } = useAuth();
  const { settings, updateSettings } = useSettings();
  const { sync, migrateLocalToCloud, isDemoData } = usePeriodPayments();
  const { ref: scrollRef, onInputFocus } = useKeyboardScroll();

  const [syncMeta, setSyncMeta] = useState<SyncMeta | null>(null);
  const [joinCode, setJoinCode, clearJoinCode] = useSessionDraft(`join:${user?.id ?? 'guest'}`, '');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [isJoining, setJoining] = useState(false);
  /** Signing out and moving the records to the cloud wait for one dialog. */
  const [pendingAction, setPendingAction] = useState<'signOut' | 'migrate' | null>(null);

  // Re-read the queue every time a pass finishes so the counters stay honest.
  useEffect(() => {
    let cancelled = false;
    loadSyncMeta().then((meta) => {
      if (!cancelled) {
        setSyncMeta(meta);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [sync.lastSyncedAt]);

  const lastSynced = sync.lastSyncedAt
    ? dayjs(sync.lastSyncedAt).format('D MMM, HH:mm')
    : 'Ещё не было';
  const pending = syncMeta ? pendingChanges(syncMeta) : 0;

  const handleSignOut = () => {
    hapticSelection();
    setPendingAction('signOut');
  };

  const confirmSignOut = async () => {
    setPendingAction(null);
    await signOut();
    notifyAction('Вы вышли', 'Данные остались на устройстве.');
  };

  const handleCopyCode = async () => {
    if (sync.inviteCode === null) {
      return;
    }
    hapticImpactLight();
    await Clipboard.setStringAsync(sync.inviteCode);
    notifyAction('Код скопирован', sync.inviteCode);
  };

  const handleMigrate = () => {
    hapticSelection();
    setPendingAction('migrate');
  };

  const confirmMigrate = () => {
    setPendingAction(null);
    hapticImpactLight();
    migrateLocalToCloud();
  };

  const handleJoin = async () => {
    const code = joinCode.trim();
    if (isJoining || code === '') {
      return;
    }
    setJoining(true);
    setJoinError(null);
    try {
      await sync.joinWorkspace(code);
      hapticSuccess();
      clearJoinCode();
      notifyAction('Вы в общем бюджете', 'Платежи партнёра уже подтягиваются.');
    } catch (caught) {
      setJoinError(caught instanceof Error ? caught.message : 'Не удалось присоединиться');
    } finally {
      setJoining(false);
    }
  };

  const accountInitial = user ? user.name.charAt(0).toUpperCase() : null;

  return (
    <KeyboardAwareView style={styles.root}>
      <AmbientBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScreenHeader
          title="Аккаунт"
          onBack={goBackOrHome}
          rightLabel="Настройки"
          onOpenRight={() => router.replace('/settings')}
          right={<Settings size={18} color={theme.colors.headerIcon} strokeWidth={2} />}
        />

        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[
            styles.content,
            responsive.screen,
            { paddingHorizontal: responsive.gutter },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {user === null ? (
            <>
              <View style={styles.card}>
                <View style={styles.profileRow}>
                  <View style={styles.avatar}>
                    <UserRound
                      size={18}
                      color={isMono ? theme.colors.monoPlateIcon : theme.colors.accent}
                      strokeWidth={2.1}
                    />
                  </View>
                  <View style={styles.profileText}>
                    <Text style={styles.profileName}>Гость</Text>
                    <Text style={styles.profileMeta}>Данные хранятся на этом устройстве</Text>
                  </View>
                </View>
                <AuthForm onInputFocus={onInputFocus} />
              </View>

              <Pressable
                onPress={goBackOrHome}
                accessibilityRole="button"
                style={({ pressed }) => [styles.ghostButton, pressed && styles.pressed]}
              >
                <Text style={styles.ghostText}>Продолжить без аккаунта</Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.card}>
                <View style={styles.profileRow}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{accountInitial || '•'}</Text>
                  </View>
                  <View style={styles.profileText}>
                    <Text style={styles.profileName} numberOfLines={1}>
                      {user.name}
                    </Text>
                    <Text style={styles.profileMeta} numberOfLines={1}>
                      {user.email}
                    </Text>
                  </View>
                </View>
                <View style={styles.separator} />
                <Pressable
                  onPress={handleSignOut}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.actionRow, pressed && styles.rowPressed]}
                >
                  <LogOut size={16} color={theme.colors.danger} strokeWidth={2} />
                  <Text style={[styles.actionRowText, styles.dangerText]}>Выйти</Text>
                </Pressable>
              </View>

              <View style={styles.card}>
                <View style={styles.cardTitleRow}>
                  <Text style={styles.cardTitle}>Синхронизация</Text>
                  <AppSwitch
                    value={settings.syncEnabled}
                    onValueChange={(value) => {
                      hapticSelection();
                      updateSettings({ syncEnabled: value });
                    }}
                    accessibilityLabel="Синхронизация"
                  />
                </View>

                <View style={styles.statusLine}>
                  {sync.status === 'synced' ? (
                    <CloudCheck size={14} color={theme.colors.positive} strokeWidth={2.2} />
                  ) : sync.status === 'syncing' ? (
                    <ActivityIndicator size="small" color={theme.colors.accent} />
                  ) : (
                    <CloudOff
                      size={14}
                      color={
                        sync.status === 'error' ? theme.colors.danger : theme.colors.warning
                      }
                      strokeWidth={2.2}
                    />
                  )}
                  <Text
                    style={[
                      styles.statusValue,
                      sync.status === 'error' ? styles.dangerText : null,
                    ]}
                  >
                    {STATUS_TEXT[sync.status]}
                  </Text>
                </View>

                <View style={styles.separator} />
                <View style={styles.metaRow}>
                  <Text style={styles.metaLabel}>Последняя синхронизация</Text>
                  <Text style={styles.metaValue}>{lastSynced}</Text>
                </View>
                <View style={styles.separator} />
                <View style={styles.metaRow}>
                  <Text style={styles.metaLabel}>Ждут отправки</Text>
                  <Text style={styles.metaValue}>
                    {pending} {pending === 1 ? 'изменение' : 'изменений'}
                  </Text>
                </View>

                {sync.error ? <Text style={styles.error}>{sync.error}</Text> : null}

                <Pressable
                  onPress={() => {
                    hapticSelection();
                    sync.syncNow();
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: sync.isSyncing || sync.status === 'offline' }}
                  style={({ pressed }) => [
                    styles.accentButton,
                    (sync.isSyncing || sync.status === 'offline') && styles.disabled,
                    pressed && styles.pressed,
                  ]}
                >
                  <RefreshCw
                    size={15}
                    color={isMono ? theme.colors.monoPrimaryInk : theme.colors.accent}
                    strokeWidth={2.2}
                  />
                  <Text style={styles.accentButtonText}>
                    {sync.isSyncing ? 'Синхронизация…' : 'Синхронизировать сейчас'}
                  </Text>
                </Pressable>

                {isDemoData ? (
                  <Pressable
                    onPress={handleMigrate}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.ghostButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.ghostText}>Перенести локальные платежи в облако</Text>
                  </Pressable>
                ) : null}
              </View>

              <View style={styles.card}>
                <View style={styles.cardTitleRow}>
                  <Text style={styles.cardTitle}>Совместный доступ</Text>
                  {sync.role ? (
                    <Text style={styles.roleBadge}>
                      {sync.role === 'owner' ? 'Владелец' : 'Участник'}
                    </Text>
                  ) : null}
                </View>

                {sync.inviteCode ? (
                  <View style={styles.codeRow}>
                    <Text style={styles.codeText} selectable numberOfLines={1}>
                      {sync.inviteCode}
                    </Text>
                    <Pressable
                      onPress={() => void handleCopyCode()}
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel="Скопировать код приглашения"
                      style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                    >
                      <Copy size={16} color={theme.colors.accent} strokeWidth={2.2} />
                    </Pressable>
                  </View>
                ) : (
                  <Text style={styles.hint}>Код появится после первой синхронизации.</Text>
                )}

                <View style={styles.separator} />

                <View style={styles.joinHeader}>
                  <Users size={14} color={theme.colors.textSecondary} strokeWidth={2.2} />
                  <Text style={styles.hint}>Код партнёра переключит на его бюджет</Text>
                </View>
                <View style={styles.joinRow}>
                  <TextInput
                    value={joinCode}
                    onChangeText={(text) => {
                      setJoinCode(text.toUpperCase());
                      setJoinError(null);
                    }}
                    placeholder="Код партнёра"
                    placeholderTextColor={theme.colors.textMuted}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    maxLength={12}
                    editable={!isJoining}
                    accessibilityLabel="Код приглашения партнёра"
                    onFocus={onInputFocus}
                    style={styles.joinInput}
                    onSubmitEditing={() => void handleJoin()}
                  />
                  <Pressable
                    onPress={() => void handleJoin()}
                    accessibilityRole="button"
                    disabled={isJoining || joinCode.trim() === ''}
                    accessibilityState={{ disabled: isJoining || joinCode.trim() === '' }}
                    style={({ pressed }) => [
                      styles.joinButton,
                      (isJoining || joinCode.trim() === '') && styles.disabled,
                      pressed && styles.pressed,
                    ]}
                  >
                    {isJoining ? (
                      <ActivityIndicator size="small" color={theme.colors.textOnAccent} />
                    ) : (
                      <Text style={styles.joinButtonText}>Войти</Text>
                    )}
                  </Pressable>
                </View>
                {joinError ? <Text style={styles.error}>{joinError}</Text> : null}
              </View>
            </>
          )}
        </ScrollView>
      </SafeAreaView>

      <ConfirmDialog
        visible={pendingAction !== null}
        title={pendingAction === 'migrate' ? 'Перенести платежи в облако?' : 'Выйти из аккаунта?'}
        message={
          pendingAction === 'migrate'
            ? 'Демо-данные станут вашим реальным бюджетом и уйдут в аккаунт.'
            : 'Платежи останутся в локальном кэше на этом устройстве.'
        }
        cancelLabel={pendingAction === 'migrate' ? 'Отмена' : 'Остаться'}
        confirmLabel={pendingAction === 'migrate' ? 'Перенести' : 'Выйти'}
        tone="neutral"
        onCancel={() => setPendingAction(null)}
        onConfirm={() => {
          if (pendingAction === 'migrate') {
            confirmMigrate();
            return;
          }
          void confirmSignOut();
        }}
      />
    </KeyboardAwareView>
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
    content: {
      gap: spacing.md,
      paddingBottom: spacing.xxl,
    },
    card: {
      gap: spacing.sm,
      padding: spacing.md,
      ...surfaceChrome(theme),
      backgroundColor: theme.colors.cardGlass,
    },
    cardTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    cardTitle: {
      ...typography.overline,
      fontSize: 10.5,
      letterSpacing: 1.2,
      color: theme.colors.textSecondary,
    },
    profileRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 44,
    },
    avatar: {
      width: 44,
      height: 44,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoPlateBorder : theme.colors.fieldEdge,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoPlate : theme.colors.fieldFill,
    },
    avatarText: {
      fontSize: 18,
      fontWeight: '800',
      color: theme.colors.textPrimary,
    },
    profileText: {
      flex: 1,
      gap: 2,
    },
    profileName: {
      ...typography.headline,
      fontSize: 15,
      color: theme.colors.textPrimary,
    },
    profileMeta: {
      ...typography.caption,
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    actionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: 48,
    },
    actionRowText: {
      ...typography.body,
      fontSize: 14,
      color: theme.colors.textPrimary,
    },
    rowPressed: {
      opacity: 0.65,
    },
    statusLine: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: 32,
    },
    statusValue: {
      ...typography.body,
      fontSize: 14,
      color: theme.colors.textPrimary,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
      minHeight: 36,
    },
    metaLabel: {
      ...typography.caption,
      fontSize: 12.5,
      color: theme.colors.textMuted,
    },
    metaValue: {
      ...typography.caption,
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    separator: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: theme.colors.divider,
    },
    hint: {
      ...typography.caption,
      flexShrink: 1,
      fontSize: 11.5,
      lineHeight: 15,
      color: theme.colors.textMuted,
    },
    error: {
      ...typography.caption,
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.danger,
    },
    accentButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
      height: 44,
      borderRadius: theme.controlRadius,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accentSoft,
      /* Amber halo of the card's main action. */
      ...(theme.controlGlow ? { boxShadow: `0 4px 16px ${theme.controlGlow}` } : {}),
    },
    accentButtonText: {
      fontSize: 13,
      fontWeight: '700',
      color: theme.variant === 'mono' ? theme.colors.monoPrimaryInk : theme.colors.accent,
    },
    ghostButton: {
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.fieldEdge,
      backgroundColor: 'transparent',
    },
    ghostText: {
      ...typography.label,
      fontSize: 13,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
    roleBadge: {
      ...typography.caption,
      fontSize: 10.5,
      fontWeight: '700',
      letterSpacing: 0.4,
      textTransform: 'uppercase',
      color: theme.colors.accent,
    },
    codeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: 48,
      paddingLeft: spacing.sm,
      paddingRight: spacing.xxs,
      borderRadius: theme.controlRadius,
      backgroundColor: theme.colors.fieldFill,
    },
    codeText: {
      flex: 1,
      fontSize: 16,
      fontWeight: '800',
      letterSpacing: 2.5,
      color: theme.colors.accent,
    },
    iconButton: {
      width: 36,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: theme.controlRadius,
    },
    joinHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xxs,
    },
    joinRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    joinInput: {
      flex: 1,
      height: 48,
      paddingHorizontal: spacing.sm,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.fieldEdge,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoInput : theme.colors.fieldFill,
      color: theme.colors.textPrimary,
      fontSize: 14,
      fontWeight: '700',
      letterSpacing: 1.5,
    },
    joinButton: {
      minWidth: 88,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
      borderRadius: theme.controlRadius,
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accent,
      /* Amber halo of the join action. */
      ...(theme.controlGlow ? { boxShadow: `0 4px 16px ${theme.controlGlow}` } : {}),
    },
    joinButtonText: {
      fontSize: 13,
      fontWeight: '700',
      color: theme.variant === 'mono' ? theme.colors.monoPrimaryInk : theme.colors.textOnAccent,
    },
    dangerText: {
      color: theme.colors.danger,
    },
    disabled: {
      opacity: 0.5,
    },
    pressed: {
      opacity: 0.7,
    },
  });
