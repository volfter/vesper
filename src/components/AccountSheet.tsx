import dayjs from 'dayjs';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import {
  ChevronRight,
  CloudOff,
  LogOut,
  Share2,
  UserRound,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/hooks/useAuth';
import { useSettings } from '@/hooks/useSettings';
import { loadSyncMeta, type SyncMeta } from '@/storage/syncStore';
import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { confirmAction, notifyAction } from '@/utils/confirm';
import { hapticImpactLight, hapticSelection } from '@/utils/haptics';
import { shareExportBundle } from '@/utils/shareExport';

interface AccountSheetProps {
  onClose: () => void;
}

function pendingChanges(meta: SyncMeta): number {
  return (
    Object.keys(meta.dirty).length +
    Object.keys(meta.tombstones).length +
    (meta.stateDirty ? 1 : 0)
  );
}

/**
 * Account, sync and sharing in one sheet, opened from the header avatar.
 * The full settings screen stays one tap away for theme and reminders.
 */
export function AccountSheet({ onClose }: AccountSheetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const { user, signOut } = useAuth();
  const { settings, updateSettings } = useSettings();

  const [syncMeta, setSyncMeta] = useState<SyncMeta | null>(null);

  const refreshSync = useCallback(async () => {
    setSyncMeta(await loadSyncMeta());
  }, []);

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
  }, []);

  const lastSynced = syncMeta?.lastSyncedAt
    ? dayjs(syncMeta.lastSyncedAt).format('D MMM, HH:mm')
    : 'ещё не было';
  const pending = syncMeta ? pendingChanges(syncMeta) : 0;

  const handleSignOut = async () => {
    const confirmed = await confirmAction({
      title: 'Выйти из аккаунта?',
      message: 'Локальные платежи останутся на устройстве.',
      confirmLabel: 'Выйти',
    });
    if (!confirmed) {
      return;
    }
    await signOut();
    notifyAction('Вы вышли', 'Данные остались на устройстве.');
  };

  const openSignIn = () => {
    onClose();
    router.push('/sign-in');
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
              <Text style={styles.title}>Профиль и данные</Text>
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
          >
            <View style={styles.card}>
              <View style={styles.accountRow}>
                <View style={styles.avatar}>
                  {user ? (
                    <Text style={styles.avatarText}>
                      {user.name.charAt(0).toUpperCase() || '•'}
                    </Text>
                  ) : (
                    <UserRound size={18} color={theme.colors.accent} strokeWidth={2.2} />
                  )}
                </View>
                <View style={styles.accountText}>
                  <Text style={styles.accountName} numberOfLines={1}>
                    {user ? user.name : 'Гость'}
                  </Text>
                  <Text style={styles.accountHint} numberOfLines={2}>
                    {user
                      ? user.email
                      : 'Данные хранятся на устройстве; вход привяжет их к аккаунту'}
                  </Text>
                </View>
              </View>

              {user ? (
                <Pressable
                  onPress={() => void handleSignOut()}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.rowButton, pressed && styles.pressed]}
                >
                  <LogOut size={15} color={theme.colors.textSecondary} strokeWidth={2.2} />
                  <Text style={styles.rowButtonText}>Выйти</Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={openSignIn}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.primaryRow, pressed && styles.pressed]}
                >
                  <Text style={styles.primaryRowText}>Войти</Text>
                </Pressable>
              )}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Синхронизация</Text>
              <View style={styles.switchRow}>
                <View style={styles.switchText}>
                  <Text style={styles.switchTitle}>Включена</Text>
                  <Text style={styles.hint}>
                    Изменения копятся в очереди и уйдут на сервер, когда он появится
                  </Text>
                </View>
                <Switch
                  value={settings.syncEnabled}
                  onValueChange={(value) => {
                    hapticSelection();
                    updateSettings({ syncEnabled: value });
                    void refreshSync();
                  }}
                  trackColor={{ true: theme.colors.accent, false: theme.colors.glassStrong }}
                  thumbColor={theme.colors.textPrimary}
                />
              </View>

              <View style={styles.statusGrid}>
                <View style={styles.statusCell}>
                  <Text style={styles.statusLabel}>Состояние</Text>
                  <View style={styles.statusLine}>
                    <CloudOff size={13} color={theme.colors.warning} strokeWidth={2.2} />
                    <Text style={styles.statusValue}>
                      {settings.syncEnabled ? 'Сервер не подключён' : 'Выключена'}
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

              <Pressable
                onPress={() => {
                  hapticSelection();
                  void refreshSync();
                }}
                accessibilityRole="button"
                style={({ pressed }) => [styles.rowButton, pressed && styles.pressed]}
              >
                <Text style={styles.rowButtonText}>Обновить состояние</Text>
              </Pressable>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Общий доступ</Text>
              <Text style={styles.hint}>
                Экспорт передаёт платежи, отметки об оплате и период одним JSON-файлом.
              </Text>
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
    sheet: {
      maxHeight: '88%',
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
    cardTitle: {
      ...typography.overline,
      fontSize: 10.5,
      letterSpacing: 1.2,
      color: theme.colors.textSecondary,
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
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: MIN_TOUCH,
    },
    switchText: {
      flex: 1,
      gap: 2,
    },
    switchTitle: {
      ...typography.body,
      fontSize: 14,
      color: theme.colors.textPrimary,
    },
    hint: {
      ...typography.caption,
      flexShrink: 1,
      fontSize: 12,
      lineHeight: 16,
      color: theme.colors.textSecondary,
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
    },
    primaryRow: {
      minHeight: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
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
    pressed: {
      opacity: 0.7,
    },
  });
