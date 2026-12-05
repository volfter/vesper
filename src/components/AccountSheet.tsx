import dayjs from 'dayjs';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import {
  ChevronRight,
  CloudCheck,
  CloudOff,
  Copy,
  LogOut,
  RefreshCw,
  Share2,
  UserRound,
  Users,
  X,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AuthForm } from '@/components/AuthForm';
import { useAuth } from '@/hooks/useAuth';
import { usePeriodPayments } from '@/hooks/usePeriodPayments';
import type { SyncStatus } from '@/hooks/usePaymentSync';
import { loadSyncMeta, type SyncMeta } from '@/storage/syncStore';
import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { confirmAction, notifyAction } from '@/utils/confirm';
import { hapticImpactLight, hapticSelection, hapticSuccess } from '@/utils/haptics';
import { shareExportBundle } from '@/utils/shareExport';

interface AccountSheetProps {
  onClose: () => void;
}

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
 * Account, cloud sync and sharing in one sheet, opened from the header avatar.
 * Works as a guest: signing in only adds the cloud workspace on top of the
 * local cache, it never gates the rest of the app.
 */
export function AccountSheet({ onClose }: AccountSheetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const { user, signOut } = useAuth();
  const { sync, migrateLocalToCloud, isDemoData } = usePeriodPayments();

  const [syncMeta, setSyncMeta] = useState<SyncMeta | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [isJoining, setJoining] = useState(false);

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
    : 'ещё не было';
  const pending = syncMeta ? pendingChanges(syncMeta) : 0;

  const handleSignOut = async () => {
    const confirmed = await confirmAction({
      title: 'Выйти из аккаунта?',
      message: 'Платежи останутся в локальном кэше на этом устройстве.',
      confirmLabel: 'Выйти',
    });
    if (!confirmed) {
      return;
    }
    await signOut();
    notifyAction('Вы вышли', 'Данные остались на устройстве.');
    onClose();
  };

  const handleCopyCode = async () => {
    if (sync.inviteCode === null) {
      return;
    }
    hapticImpactLight();
    await Clipboard.setStringAsync(sync.inviteCode);
    notifyAction('Код скопирован', sync.inviteCode);
  };

  const handleMigrate = async () => {
    const confirmed = await confirmAction({
      title: 'Перенести платежи в облако?',
      message: 'Демо-данные станут вашим реальным бюджетом и уйдут в аккаунт.',
      confirmLabel: 'Перенести',
    });
    if (!confirmed) {
      return;
    }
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
      setJoinCode('');
      notifyAction('Вы в общем бюджете', 'Платежи партнёра уже подтягиваются.');
    } catch (caught) {
      setJoinError(caught instanceof Error ? caught.message : 'Не удалось присоединиться');
    } finally {
      setJoining(false);
    }
  };

  const openSettings = () => {
    onClose();
    router.push('/settings');
  };

  return (
    <Modal visible transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть окно аккаунта"
        />

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.keyboard}
          pointerEvents="box-none"
        >
          <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
            <LinearGradient
              colors={theme.gradients.sheen}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
            <View style={styles.grabber} />

            <View style={styles.header}>
              <View style={styles.headerText}>
                <Text style={styles.overline}>АККАУНТ</Text>
                <Text style={styles.title}>{user ? 'Профиль и синхронизация' : 'Вход в аккаунт'}</Text>
              </View>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Закрыть"
                style={({ pressed }) => [styles.close, pressed && styles.pressed]}
              >
                <X size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />
              </Pressable>
            </View>

            <ScrollView
              contentContainerStyle={styles.content}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {user === null ? (
                <>
                  <View style={styles.card}>
                    <View style={styles.accountRow}>
                      <View style={styles.avatar}>
                        <UserRound size={18} color={theme.colors.accent} strokeWidth={2.2} />
                      </View>
                      <View style={styles.accountText}>
                        <Text style={styles.accountName}>Гость</Text>
                        <Text style={styles.accountHint} numberOfLines={2}>
                          Платежи хранятся только на этом устройстве
                        </Text>
                      </View>
                    </View>
                    <AuthForm />
                  </View>

                  <Pressable
                    onPress={onClose}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.rowButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.rowButtonText}>Продолжить без аккаунта (локально)</Text>
                  </Pressable>

                  <Text style={styles.footnote}>
                    Вход нужен только для облака: всё работает офлайн, изменения
                    уходят на сервер фоном, когда есть сеть.
                  </Text>
                </>
              ) : (
                <>
                  <View style={styles.card}>
                    <View style={styles.accountRow}>
                      <View style={styles.avatar}>
                        <Text style={styles.avatarText}>
                          {user.name.charAt(0).toUpperCase() || '•'}
                        </Text>
                      </View>
                      <View style={styles.accountText}>
                        <Text style={styles.accountName} numberOfLines={1}>
                          {user.name}
                        </Text>
                        <Text style={styles.accountHint} numberOfLines={1}>
                          {user.email}
                        </Text>
                      </View>
                    </View>
                    <Pressable
                      onPress={() => void handleSignOut()}
                      accessibilityRole="button"
                      style={({ pressed }) => [styles.rowButton, pressed && styles.pressed]}
                    >
                      <LogOut size={15} color={theme.colors.textSecondary} strokeWidth={2.2} />
                      <Text style={styles.rowButtonText}>Выйти</Text>
                    </Pressable>
                  </View>

                  <View style={styles.card}>
                    <Text style={styles.cardTitle}>Синхронизация</Text>
                    <View style={styles.statusGrid}>
                      <View style={styles.statusCell}>
                        <Text style={styles.statusLabel}>Состояние</Text>
                        <View style={styles.statusLine}>
                          {sync.status === 'synced' ? (
                            <CloudCheck
                              size={14}
                              color={theme.colors.positive}
                              strokeWidth={2.2}
                            />
                          ) : sync.status === 'syncing' ? (
                            <ActivityIndicator size="small" color={theme.colors.accent} />
                          ) : (
                            <CloudOff
                              size={14}
                              color={
                                sync.status === 'error'
                                  ? theme.colors.danger
                                  : theme.colors.warning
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
                      </View>
                      <View style={styles.statusCell}>
                        <Text style={styles.statusLabel}>Последняя синхронизация</Text>
                        <Text style={styles.statusValue}>{lastSynced}</Text>
                      </View>
                      <View style={styles.statusCell}>
                        <Text style={styles.statusLabel}>Ждут отправки</Text>
                        <Text style={styles.statusValue}>
                          {pending} {pending === 1 ? 'изменение' : 'изменений'}
                        </Text>
                      </View>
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
                        styles.primaryRow,
                        (sync.isSyncing || sync.status === 'offline') && styles.disabled,
                        pressed && styles.pressed,
                      ]}
                    >
                      <RefreshCw size={15} color={theme.colors.accent} strokeWidth={2.2} />
                      <Text style={styles.primaryRowText}>
                        {sync.isSyncing ? 'Синхронизация…' : 'Синхронизировать сейчас'}
                      </Text>
                    </Pressable>

                    {isDemoData ? (
                      <Pressable
                        onPress={() => void handleMigrate()}
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.rowButton, pressed && styles.pressed]}
                      >
                        <Text style={styles.rowButtonText}>
                          Перенести локальные платежи в облако
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>

                  <View style={styles.card}>
                    <View style={styles.cardTitleRow}>
                      <Text style={styles.cardTitle}>Совместный доступ</Text>
                      {sync.role ? (
                        <Text style={styles.badge}>
                          {sync.role === 'owner' ? 'владелец' : 'участник'}
                        </Text>
                      ) : null}
                    </View>

                    {sync.inviteCode ? (
                      <>
                        <Text style={styles.hint}>
                          Отправьте код партнёру: он увидит и дополнит тот же бюджет.
                        </Text>
                        <View style={styles.codeRow}>
                          <Text style={styles.codeText} selectable>
                            {sync.inviteCode}
                          </Text>
                          <Pressable
                            onPress={() => void handleCopyCode()}
                            accessibilityRole="button"
                            accessibilityLabel="Скопировать код приглашения"
                            style={({ pressed }) => [styles.codeAction, pressed && styles.pressed]}
                          >
                            <Copy size={14} color={theme.colors.accent} strokeWidth={2.2} />
                            <Text style={styles.codeActionText}>Копировать</Text>
                          </Pressable>
                        </View>
                      </>
                    ) : (
                      <Text style={styles.hint}>
                        Код появится после первой синхронизации.
                      </Text>
                    )}

                    <View style={styles.divider} />

                    <View style={styles.joinHeader}>
                      <Users size={14} color={theme.colors.textSecondary} strokeWidth={2.2} />
                      <Text style={styles.hint}>
                        Код партнёра переключит устройство на его бюджет
                      </Text>
                    </View>
                    <View style={styles.joinRow}>
                      <TextInput
                        value={joinCode}
                        onChangeText={(text) => {
                          setJoinCode(text.toUpperCase());
                          setJoinError(null);
                        }}
                        placeholder="КОД ПРИГЛАШЕНИЯ"
                        placeholderTextColor={theme.colors.textMuted}
                        autoCapitalize="characters"
                        autoCorrect={false}
                        maxLength={12}
                        accessibilityLabel="Код приглашения партнёра"
                        style={styles.joinInput}
                        onSubmitEditing={() => void handleJoin()}
                      />
                      <Pressable
                        onPress={() => void handleJoin()}
                        accessibilityRole="button"
                        accessibilityState={{ disabled: isJoining || joinCode.trim() === '' }}
                        style={({ pressed }) => [
                          styles.joinButton,
                          (isJoining || joinCode.trim() === '') && styles.disabled,
                          pressed && styles.pressed,
                        ]}
                      >
                        {isJoining ? (
                          <ActivityIndicator size="small" color={theme.colors.accent} />
                        ) : (
                          <Text style={styles.joinButtonText}>Войти в бюджет</Text>
                        )}
                      </Pressable>
                    </View>
                    {joinError ? <Text style={styles.error}>{joinError}</Text> : null}
                  </View>
                </>
              )}

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Данные</Text>
                <Pressable
                  onPress={() => {
                    hapticImpactLight();
                    void shareExportBundle();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Поделиться данными, экспорт JSON"
                  style={({ pressed }) => [styles.rowButton, pressed && styles.pressed]}
                >
                  <Share2 size={15} color={theme.colors.textSecondary} strokeWidth={2.2} />
                  <Text style={styles.rowButtonText}>Поделиться данными</Text>
                </Pressable>
              </View>

              <Pressable
                onPress={openSettings}
                accessibilityRole="button"
                style={({ pressed }) => [styles.linkRow, pressed && styles.pressed]}
              >
                <Text style={styles.linkText}>Все настройки</Text>
                <ChevronRight size={16} color={theme.colors.textMuted} strokeWidth={2.4} />
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: theme.colors.overlay,
    },
    keyboard: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    sheet: {
      maxHeight: '92%',
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      borderWidth: 1,
      borderColor: theme.colors.glassBorderStrong,
      backgroundColor: theme.colors.sheetSurface,
      overflow: 'hidden',
      ...theme.shadows.card,
    },
    grabber: {
      alignSelf: 'center',
      width: 42,
      height: 3,
      marginTop: spacing.xs,
      borderRadius: radius.pill,
      backgroundColor: theme.colors.grabber,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.sm,
      paddingBottom: spacing.xs,
    },
    headerText: {
      flex: 1,
      gap: 2,
    },
    overline: {
      ...typography.overline,
      fontSize: 10,
      letterSpacing: 1.2,
      color: theme.colors.textMuted,
    },
    title: {
      ...typography.headline,
      fontSize: 19,
      color: theme.colors.textPrimary,
    },
    close: {
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    content: {
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.xs,
      paddingBottom: spacing.sm,
    },
    card: {
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
    },
    cardTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
    },
    cardTitle: {
      ...typography.overline,
      fontSize: 10.5,
      letterSpacing: 1.2,
      color: theme.colors.textSecondary,
    },
    badge: {
      ...typography.caption,
      fontSize: 10.5,
      fontWeight: '700',
      letterSpacing: 0.4,
      textTransform: 'uppercase',
      color: theme.colors.accent,
    },
    accountRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    avatar: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.accentSoft,
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
    },
    avatarText: {
      fontSize: 18,
      fontWeight: '800',
      color: theme.colors.accent,
    },
    accountText: {
      flex: 1,
      gap: 2,
    },
    accountName: {
      ...typography.headline,
      fontSize: 15,
      color: theme.colors.textPrimary,
    },
    accountHint: {
      ...typography.caption,
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    hint: {
      ...typography.caption,
      flexShrink: 1,
      fontSize: 12,
      lineHeight: 16,
      color: theme.colors.textSecondary,
    },
    footnote: {
      ...typography.caption,
      fontSize: 11.5,
      lineHeight: 16,
      paddingHorizontal: spacing.xxs,
      color: theme.colors.textMuted,
    },
    statusGrid: {
      gap: spacing.xs,
    },
    statusCell: {
      gap: 1,
    },
    statusLabel: {
      ...typography.caption,
      fontSize: 11,
      color: theme.colors.textMuted,
    },
    statusValue: {
      ...typography.body,
      fontSize: 13.5,
      color: theme.colors.textPrimary,
    },
    statusLine: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    error: {
      ...typography.caption,
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.danger,
    },
    rowButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    rowButtonText: {
      ...typography.label,
      fontSize: 13,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
    primaryRow: {
      flexDirection: 'row',
      minHeight: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
      borderRadius: radius.pill,
      backgroundColor: theme.colors.accentSoft,
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
    },
    primaryRowText: {
      fontSize: 14,
      fontWeight: '800',
      color: theme.colors.accent,
    },
    codeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: MIN_TOUCH,
      paddingLeft: spacing.sm,
      paddingRight: spacing.xxs,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    codeText: {
      flex: 1,
      fontSize: 16,
      fontWeight: '800',
      letterSpacing: 2.5,
      color: theme.colors.accent,
    },
    codeAction: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minHeight: MIN_TOUCH - 8,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.pill,
    },
    codeActionText: {
      ...typography.label,
      fontSize: 12,
      color: theme.colors.accent,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: theme.colors.divider,
    },
    joinHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.xxs,
    },
    joinRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    joinInput: {
      flex: 1,
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
      color: theme.colors.textPrimary,
      fontSize: 14,
      fontWeight: '700',
      letterSpacing: 1.5,
    },
    joinButton: {
      minHeight: MIN_TOUCH,
      minWidth: 104,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    joinButtonText: {
      fontSize: 12.5,
      fontWeight: '700',
      color: theme.colors.accent,
    },
    linkRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.md,
    },
    linkText: {
      ...typography.label,
      fontSize: 13,
      color: theme.colors.textSecondary,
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
