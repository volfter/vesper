import dayjs from 'dayjs';
import { router } from 'expo-router';
import {
  Bell,
  ChevronLeft,
  CloudCheck,
  CloudOff,
  Download,
  LogOut,
  RefreshCw,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { SegmentedControl, type SegmentOption } from '@/components/SegmentedControl';
import { useAuth } from '@/hooks/useAuth';
import { usePeriodPayments } from '@/hooks/usePeriodPayments';
import type { SyncStatus } from '@/hooks/usePaymentSync';
import { useSettings } from '@/hooks/useSettings';
import {
  clearAllData,
  parseImportBundle,
} from '@/storage/localStore';
import {
  type AppSettings,
  type RemindDaysBefore,
  type ThemeSetting,
} from '@/storage/settingsStore';
import { loadSyncMeta, resetSyncMeta, type SyncMeta } from '@/storage/syncStore';
import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { confirmAction, notifyAction } from '@/utils/confirm';
import { formatMoney, pluralRu } from '@/utils/format';
import { hapticImpactLight, hapticSelection } from '@/utils/haptics';
import { goBackOrHome } from '@/utils/navigation';
import {
  cancelReminders,
  requestNotificationPermission,
  rescheduleReminders,
} from '@/utils/reminders';
import { shareExportBundle } from '@/utils/shareExport';

const THEME_OPTIONS: readonly SegmentOption<ThemeSetting>[] = [
  { value: 'dark', label: 'Тёмная' },
  { value: 'light', label: 'Светлая' },
  { value: 'system', label: 'Системная' },
];

const REMIND_OPTIONS: readonly SegmentOption<'1' | '3' | '7'>[] = [
  { value: '1', label: 'за 1 день' },
  { value: '3', label: 'за 3 дня' },
  { value: '7', label: 'за 7 дней' },
];

const TIME_OPTIONS: readonly SegmentOption<'09:00' | '12:00' | '18:00' | '20:00'>[] = [
  { value: '09:00', label: '09:00' },
  { value: '12:00', label: '12:00' },
  { value: '18:00', label: '18:00' },
  { value: '20:00', label: '20:00' },
];

const SYNC_STATUS_TEXT: Record<SyncStatus, string> = {
  synced: 'Синхронизировано',
  syncing: 'Синхронизация…',
  offline: 'Офлайн',
  disabled: 'Выключена',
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

export default function SettingsScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { settings, updateSettings } = useSettings();
  const { user, signOut } = useAuth();
  const { payments, applyBundle, reloadFromStorage, sync } = usePeriodPayments();

  const [syncMeta, setSyncMeta] = useState<SyncMeta | null>(null);
  const [reminderStatus, setReminderStatus] = useState<string | null>(null);
  const [isImportOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  const refreshSync = useCallback(async () => {
    const meta = await loadSyncMeta();
    setSyncMeta(meta);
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

  const applySettings = (patch: Partial<AppSettings>) => {
    updateSettings(patch);
  };

  const handleReminders = async (patch: Partial<AppSettings>) => {
    hapticSelection();
    const next: AppSettings = { ...settings, ...patch };
    applySettings(patch);
    if (next.remindersEnabled) {
      // Asked here, on the explicit switch, not on app launch (#15).
      await requestNotificationPermission();
    }
    const count = await rescheduleReminders(payments, next);
    if (!next.remindersEnabled) {
      setReminderStatus('Напоминания выключены');
    } else if (count > 0) {
      setReminderStatus(
        `Запланировано напоминаний: ${count}. Платежи — за ${next.remindDaysBefore} дн. в ${next.reminderTime}, поступления — в день зачисления.`,
      );
    } else {
      setReminderStatus(
        'Разрешите уведомления в системе, чтобы получать напоминания.',
      );
    }
  };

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

  const handleExport = async () => {
    hapticImpactLight();
    await shareExportBundle();
  };

  const handleImport = () => {
    const bundle = parseImportBundle(importText);
    if (bundle === null) {
      setImportError('Это не похоже на экспорт Vesper. Проверьте JSON.');
      return;
    }
    applyBundle(bundle);
    setImportText('');
    setImportOpen(false);
    setImportError(null);
    hapticImpactLight();
    notifyAction('Импорт завершён', `Платежей: ${bundle.payments.length}.`);
  };

  const handleClearData = async () => {
    const confirmed = await confirmAction({
      title: 'Очистить локальные данные?',
      message:
        user !== null && settings.syncEnabled
          ? 'Платежи, отметки об оплате и суммы будут удалены с этого устройства. Облачная копия останется и вернётся при следующей синхронизации.'
          : 'Платежи, отметки об оплате и суммы будут удалены с этого устройства.',
      confirmLabel: 'Очистить',
      destructive: true,
    });
    if (!confirmed) {
      return;
    }
    await cancelReminders();
    await clearAllData();
    // Dropping the queue too: otherwise the wiped payments would be pushed as
    // deletions and empty the cloud workspace on the next sync.
    await resetSyncMeta();
    await reloadFromStorage();
    hapticImpactLight();
    router.replace('/');
  };

  const totalPending = syncMeta ? pendingChanges(syncMeta) : 0;
  const lastSynced = sync.lastSyncedAt
    ? dayjs(sync.lastSyncedAt).format('D MMM, HH:mm')
    : 'ещё не было';
  const expenseTotal = payments.reduce(
    (sum, payment) => (payment.kind === 'income' ? sum : sum + (payment.amount ?? 0)),
    0,
  );
  const incomeTotal = payments.reduce(
    (sum, payment) => (payment.kind === 'income' ? sum + (payment.amount ?? 0) : sum),
    0,
  );

  return (
    <View style={styles.root}>
      <AmbientBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable
            onPress={goBackOrHome}
            accessibilityRole="button"
            accessibilityLabel="Назад"
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          >
            <ChevronLeft size={20} color={theme.colors.textSecondary} strokeWidth={2.4} />
          </Pressable>
          <Text style={styles.headerTitle}>Настройки</Text>
          <View style={styles.back} />
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Оформление</Text>
            <SegmentedControl
              options={THEME_OPTIONS}
              value={settings.theme}
              onChange={(value) => {
                hapticSelection();
                applySettings({ theme: value });
              }}
            />
            <Text style={styles.hint}>
              «Системная» следует за настройкой телефона. По умолчанию — тёмная.
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Аккаунт</Text>
            {user ? (
              <>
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
                    <Text style={styles.accountEmail} numberOfLines={1}>
                      {user.email}
                    </Text>
                  </View>
                </View>
                <Pressable
                  onPress={() => void handleSignOut()}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.rowButton, pressed && styles.pressed]}
                >
                  <LogOut size={16} color={theme.colors.textSecondary} strokeWidth={2.2} />
                  <Text style={styles.rowButtonText}>Выйти</Text>
                </Pressable>
              </>
            ) : (
              <>
                <View style={styles.accountRow}>
                  <View style={styles.avatar}>
                    <UserRound size={18} color={theme.colors.accent} strokeWidth={2.2} />
                  </View>
                  <View style={styles.accountText}>
                    <Text style={styles.accountName}>Гость</Text>
                    <Text style={styles.accountEmail}>
                      Приложение работает без аккаунта, данные — на устройстве
                    </Text>
                  </View>
                </View>
                <Pressable
                  onPress={() => router.push('/sign-in')}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.primaryRow, pressed && styles.pressed]}
                >
                  <Text style={styles.primaryRowText}>Войти</Text>
                </Pressable>
              </>
            )}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Синхронизация</Text>
            <View style={styles.switchRow}>
              <View style={styles.switchText}>
                <Text style={styles.switchTitle}>Включена</Text>
                <Text style={styles.hint}>
                  Платежи уходят в облако фоном; без сети изменения ждут в очереди
                </Text>
              </View>
              <Switch
                value={settings.syncEnabled}
                onValueChange={(value) => {
                  hapticSelection();
                  applySettings({ syncEnabled: value });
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
                  {sync.status === 'synced' ? (
                    <CloudCheck size={13} color={theme.colors.positive} strokeWidth={2.2} />
                  ) : (
                    <CloudOff
                      size={13}
                      color={sync.status === 'error' ? theme.colors.danger : theme.colors.warning}
                      strokeWidth={2.2}
                    />
                  )}
                  <Text
                    style={[
                      styles.statusValue,
                      sync.status === 'error' ? styles.dangerText : null,
                    ]}
                  >
                    {SYNC_STATUS_TEXT[sync.status]}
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
                  {totalPending} {totalPending === 1 ? 'изменение' : 'изменений'}
                </Text>
              </View>
            </View>
            {sync.error ? <Text style={styles.error}>{sync.error}</Text> : null}
            <Pressable
              onPress={() => {
                hapticSelection();
                sync.syncNow();
                void refreshSync();
              }}
              accessibilityRole="button"
              accessibilityState={{ disabled: sync.isSyncing }}
              style={({ pressed }) => [
                styles.rowButton,
                sync.isSyncing && styles.disabled,
                pressed && styles.pressed,
              ]}
            >
              <RefreshCw size={14} color={theme.colors.textSecondary} strokeWidth={2.2} />
              <Text style={styles.rowButtonText}>
                {sync.isSyncing ? 'Синхронизация…' : 'Синхронизировать сейчас'}
              </Text>
            </Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Напоминания</Text>
            <View style={styles.switchRow}>
              <View style={styles.switchText}>
                <Text style={styles.switchTitle}>Напоминать о платежах и поступлениях</Text>
                <Text style={styles.hint}>
                  Локальные уведомления на 60 дней вперёд; оплаченные и платежи на паузе
                  молчат. Поступления напоминают только в день зачисления и только если
                  включён их переключатель.
                </Text>
              </View>
              <Switch
                value={settings.remindersEnabled}
                onValueChange={(value) => void handleReminders({ remindersEnabled: value })}
                trackColor={{ true: theme.colors.accent, false: theme.colors.glassStrong }}
                thumbColor={theme.colors.textPrimary}
              />
            </View>
            <Text style={styles.subLabel}>Напомнить о платеже</Text>
            <SegmentedControl
              options={REMIND_OPTIONS}
              value={String(settings.remindDaysBefore) as '1' | '3' | '7'}
              onChange={(value) =>
                void handleReminders({
                  remindDaysBefore: Number(value) as RemindDaysBefore,
                })
              }
            />
            <Text style={styles.subLabel}>Время</Text>
            <SegmentedControl
              options={TIME_OPTIONS}
              value={settings.reminderTime as '09:00' | '12:00' | '18:00' | '20:00'}
              onChange={(value) => void handleReminders({ reminderTime: value })}
            />
            <View style={styles.statusLine}>
              <Bell size={13} color={theme.colors.textMuted} strokeWidth={2.2} />
              <Text style={styles.hint}>
                {reminderStatus ?? 'Разрешение спрашивается при включении'}
              </Text>
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Данные</Text>
            <Pressable
              onPress={() => router.push('/payments')}
              accessibilityRole="button"
              style={({ pressed }) => [styles.rowButton, pressed && styles.pressed]}
            >
              <Text style={styles.rowButtonText}>Все записи</Text>
            </Pressable>
            <Pressable
              onPress={() => void handleExport()}
              accessibilityRole="button"
              style={({ pressed }) => [styles.rowButton, pressed && styles.pressed]}
            >
              <Download size={16} color={theme.colors.textSecondary} strokeWidth={2.2} />
              <Text style={styles.rowButtonText}>Экспорт JSON</Text>
            </Pressable>
            <Pressable
              onPress={() => setImportOpen(true)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.rowButton, pressed && styles.pressed]}
            >
              <Upload size={16} color={theme.colors.textSecondary} strokeWidth={2.2} />
              <Text style={styles.rowButtonText}>Импорт JSON</Text>
            </Pressable>
            <Pressable
              onPress={() => void handleClearData()}
              accessibilityRole="button"
              style={({ pressed }) => [styles.rowButton, pressed && styles.pressed]}
            >
              <Trash2 size={16} color={theme.colors.danger} strokeWidth={2.2} />
              <Text style={[styles.rowButtonText, styles.dangerText]}>
                Очистить локальные данные
              </Text>
            </Pressable>
            <Text style={styles.hint}>
              Суммарно в хранилище: {payments.length}{' '}
              {pluralRu(payments.length, ['запись', 'записи', 'записей'])}
              {payments.length > 0
                ? ` · ${formatMoney(expenseTotal)} по платежам · +${formatMoney(
                    incomeTotal,
                  )} по поступлениям`
                : ''}
            </Text>
          </View>
        </ScrollView>
      </SafeAreaView>

      <Modal
        visible={isImportOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setImportOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.importOverlay}
        >
          <View style={styles.importCard}>
            <Text style={styles.cardTitle}>Импорт JSON</Text>
            <Text style={styles.hint}>
              Вставьте текст экспорта. Текущие платежи будут заменены.
            </Text>
            <TextInput
              value={importText}
              onChangeText={(text) => {
                setImportText(text);
                setImportError(null);
              }}
              multiline
              placeholder='{"version":1,...}'
              placeholderTextColor={theme.colors.textMuted}
              accessibilityLabel="JSON экспорта"
              style={styles.importInput}
            />
            {importError ? <Text style={styles.error}>{importError}</Text> : null}
            <View style={styles.importActions}>
              <Pressable
                onPress={() => setImportOpen(false)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.ghostButton, pressed && styles.pressed]}
              >
                <Text style={styles.ghostText}>Отмена</Text>
              </Pressable>
              <Pressable
                onPress={handleImport}
                accessibilityRole="button"
                style={({ pressed }) => [styles.ghostButton, pressed && styles.pressed]}
              >
                <Text style={styles.importAction}>Импортировать</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
    content: {
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.xxl,
    },
    card: {
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radius.card,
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
    hint: {
      ...typography.caption,
      flexShrink: 1,
      fontSize: 12,
      lineHeight: 16,
      color: theme.colors.textSecondary,
    },
    subLabel: {
      ...typography.label,
      fontSize: 11,
      letterSpacing: 0.5,
      color: theme.colors.textMuted,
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
    accountEmail: {
      ...typography.caption,
      fontSize: 12,
      color: theme.colors.textSecondary,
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
    dangerText: {
      color: theme.colors.danger,
    },
    disabled: {
      opacity: 0.5,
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
    pressed: {
      opacity: 0.7,
    },
    importOverlay: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: theme.colors.overlay,
    },
    importCard: {
      gap: spacing.sm,
      padding: spacing.lg,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      borderWidth: 1,
      borderColor: theme.colors.glassBorderStrong,
      backgroundColor: theme.colors.sheetSurface,
    },
    importInput: {
      minHeight: 120,
      maxHeight: 220,
      padding: spacing.sm,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
      color: theme.colors.textPrimary,
      fontSize: 12,
      textAlignVertical: 'top',
    },
    error: {
      ...typography.caption,
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.danger,
    },
    importActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    ghostButton: {
      flex: 1,
      minHeight: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    ghostText: {
      ...typography.label,
      fontSize: 13,
      color: theme.colors.textSecondary,
    },
    importAction: {
      ...typography.label,
      fontSize: 13,
      color: theme.colors.accent,
    },
  });
