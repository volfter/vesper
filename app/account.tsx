import dayjs from 'dayjs';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import {
  CloudCheck,
  CloudOff,
  Copy,
  LogOut,
  RefreshCw,
  Send,
  Settings,
  Unlink,
  UserRound,
  Users,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { AppButton } from '@/components/AppButton';
import { AppIconButton } from '@/components/AppIconButton';
import { AppSwitch } from '@/components/AppSwitch';
import { AppTextInput } from '@/components/AppTextInput';
import { AuthForm } from '@/components/AuthForm';
import { ConfirmDialog, type ConfirmTone } from '@/components/ConfirmDialog';
import { GlassBackdrop } from '@/components/GlassSurface';
import { KeyboardAwareView } from '@/components/KeyboardAwareView';
import { LinkRow } from '@/components/ListRow';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useAuth } from '@/hooks/useAuth';
import { useKeyboardScroll } from '@/hooks/useKeyboardScroll';
import { usePeriodPayments } from '@/hooks/usePeriodPayments';
import type { SyncStatus } from '@/hooks/usePaymentSync';
import { useSettings } from '@/hooks/useSettings';
import { useSessionDraft } from '@/hooks/useSessionDraft';
import { useTelegramChannel } from '@/hooks/useTelegramChannel';
import { loadSyncMeta, type SyncMeta } from '@/storage/syncStore';
import type { Theme } from '@/theme';
import { cardSurface, radius, spacing, typography, useResponsive } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { notifyAction } from '@/utils/confirm';
import { formatDayMonth, pluralRu } from '@/utils/format';
import { hapticImpactLight, hapticSelection, hapticSuccess } from '@/utils/haptics';
import { goBackOrHome } from '@/utils/navigation';

/**
 * Карточка общего доступа отложена до возвращения поддержки нескольких бюджетов.
 * API рабочего пространства, обработчики и состояние на месте, так что включить её можно одним флагом.
 */
const SHOW_SHARED_ACCESS = false;

const STATUS_TEXT: Record<SyncStatus, string> = {
  synced: 'Синхронизировано',
  syncing: 'Синхронизация…',
  offline: 'Офлайн',
  disabled: 'Синхронизация выключена',
  local: 'Только на устройстве',
  error: 'Ошибка синхронизации',
};

/** Что обещает сборка Local-First под тизером Vesper Pro. */
const PRO_FEATURES = [
  'Веб-версия и облачная синхронизация Android + Web',
  'Напоминания в Telegram (работают даже при закрытом приложении)',
  'Глубокая статистика (сравнение периодов, разрез по категориям, План/Факт)',
  'Все дополнительные темы оформления',
  'В планах: общий бюджет с партнёром',
] as const;

/**
 * Разрешаем конфликты только по одному: пока промис в работе, `busy` держит
 * все кнопки диалога выключенными, а второй вызов просто игнорируется.
 */
async function runConflictAction(
  busy: boolean,
  setBusy: (busy: boolean) => void,
  action: () => Promise<void>,
): Promise<void> {
  if (busy) {
    return;
  }
  setBusy(true);
  try {
    await action();
  } finally {
    setBusy(false);
  }
}

function pendingChanges(meta: SyncMeta): number {
  return (
    Object.keys(meta.dirty).length +
    Object.keys(meta.tombstones).length +
    (meta.stateDirty ? 1 : 0)
  );
}

/**
 * Экран аккаунта (#40): здесь вход, рабочее пространство Supabase, приглашение
 * партнёра и переключатель синхронизации — в настройках остались только настройки приложения.
 * Открывается по аватару в шапке; кнопка справа на месте переключается на настройки,
 * поэтому стрелка «назад» всегда возвращает в ленту.
 */
export default function AccountScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const isMono = theme.variant === 'mono';
  const isLightMinimal = theme.id === 'light-minimal';
  const { user, signOut, isConfigured } = useAuth();
  const { settings, updateSettings } = useSettings();
  const { sync, migrateLocalToCloud, isDemoData } = usePeriodPayments();
  const { ref: scrollRef, onInputFocus } = useKeyboardScroll();
  const telegram = useTelegramChannel();

  const [syncMeta, setSyncMeta] = useState<SyncMeta | null>(null);
  const [joinCode, setJoinCode, clearJoinCode] = useSessionDraft(`join:${user?.id ?? 'guest'}`, '');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [isJoining, setJoining] = useState(false);
  /** Выход из аккаунта и перенос записей в облако ждут подтверждения в одном диалоге. */
  const [pendingAction, setPendingAction] = useState<'signOut' | 'migrate' | 'telegram' | null>(null);
  /** Конфликты разрешаются по одному: кнопки диалога остаются выключенными, пока он не закроется. */
  const [resolvingConflict, setResolvingConflict] = useState(false);

  // Перечитываем очередь после каждого завершённого прохода, чтобы счётчики не врали.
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

  /** "12 дек, 15:49" — короткая русская дата последнего завершённого прохода. */
  const lastSynced = sync.lastSyncedAt
    ? `${formatDayMonth(sync.lastSyncedAt)}, ${dayjs(sync.lastSyncedAt).format('HH:mm')}`
    : 'Ещё не было';
  const pending = syncMeta ? pendingChanges(syncMeta) : 0;

  const handleSignOut = () => {
    hapticSelection();
    setPendingAction('signOut');
  };

  const confirmSignOut = async () => {
    setPendingAction(null);
    await signOut();
    notifyAction('Ты вышел из аккаунта', 'Данные остались на устройстве.');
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

  const handleProNotify = () => {
    if (telegram.botUsername === '') {
      return;
    }
    hapticSelection();
    void Linking.openURL(`https://t.me/${telegram.botUsername}`).catch(() => undefined);
  };

  const handleTelegramConnect = async () => {
    hapticSelection();
    await telegram.connect();
  };

  const handleTelegramTest = async () => {
    hapticImpactLight();
    const sent = await telegram.sendTest();
    if (sent) {
      notifyAction('Тест отправлен', 'Проверь чат с ботом Vesper.');
    }
  };

  const handleTelegramCopy = async () => {
    if (telegram.linkCode === null) {
      return;
    }
    hapticImpactLight();
    const command = `/start ${telegram.linkCode}`;
    await Clipboard.setStringAsync(command);
    notifyAction('Команда скопирована', command);
  };

  const confirmTelegramUnlink = async () => {
    setPendingAction(null);
    hapticSelection();
    const detached = await telegram.disconnect();
    if (detached) {
      notifyAction('Telegram отключён', 'Напоминания больше не придут в чат.');
    }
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
      notifyAction('Ты в общем бюджете', 'Платежи партнёра уже подтягиваются.');
    } catch (caught) {
      setJoinError(caught instanceof Error ? caught.message : 'Не удалось присоединиться');
    } finally {
      setJoining(false);
    }
  };

  const runConflict = (action: () => Promise<void>) => {
    void runConflictAction(resolvingConflict, setResolvingConflict, action);
  };

  const conflict = sync.syncConflict;
  const conflictDialog: {
    title: string;
    message: string;
    confirmLabel: string;
    tone: ConfirmTone;
    extra?: { label: string; onPress: () => void; tone?: ConfirmTone };
    onConfirm: () => void;
  } | null =
    conflict?.type === 'merge-conflict'
      ? {
        title: 'Найдены локальные записи',
        message: `На устройстве ${conflict.localCount} ${
          pluralRu(conflict.localCount, ['запись', 'записи', 'записей'])
        }, а в аккаунте уже ${conflict.remoteCount} ${
          pluralRu(conflict.remoteCount, ['запись', 'записи', 'записей'])
        }. Объединить их или загрузить только облачные данные?`,
        confirmLabel: 'Объединить',
        tone: 'neutral',
        extra: {
          label: 'Загрузить облачные',
          tone: 'destructive',
          onPress: () => {
            runConflict(sync.resolveWithCloud);
          },
        },
        onConfirm: () => {
          runConflict(sync.resolveWithMerge);
        },
      }
      : conflict?.type === 'workspace-mismatch'
        ? {
          title: 'На устройстве есть данные',
          message:
            conflict.lastSyncedAt === null
              ? 'На устройстве есть несохранённые данные. Если очистить сейчас, они пропадут. Всё равно очистить и загрузить этот аккаунт?'
              : conflict.dirtyCount === 0
                ? 'На устройстве остались данные другого аккаунта — они уже сохранены в облаке. Очистить их и загрузить этот аккаунт?'
                : `На устройстве есть данные другого аккаунта и ${conflict.dirtyCount} ${
                  pluralRu(conflict.dirtyCount, [
                    'несохранённое изменение',
                    'несохранённых изменения',
                    'несохранённых изменений',
                  ])
                }. Если очистить сейчас, они не попадут в облако. Всё равно очистить и загрузить этот аккаунт?`,
          confirmLabel: 'Очистить и подключить',
          tone: 'destructive',
          onConfirm: () => {
            runConflict(sync.resetAndConnectWorkspace);
          },
        }
        : null;

  const accountInitial = user ? user.name.charAt(0).toUpperCase() : null;

  const dialog = pendingAction === 'migrate'
    ? {
      title: 'Перенести платежи в облако?',
      message: 'Демо-данные станут твоим реальным бюджетом и уйдут в аккаунт.',
      cancelLabel: 'Отмена',
      confirmLabel: 'Перенести',
    }
    : pendingAction === 'telegram'
      ? {
        title: 'Отключить Telegram?',
        message: 'Напоминания перестанут приходить в чат. Подключить можно снова в любой момент.',
        cancelLabel: 'Оставить',
        confirmLabel: 'Отключить',
      }
      : {
        title: 'Выйти из аккаунта?',
        message: 'Платежи останутся в локальном кэше на этом устройстве.',
        cancelLabel: 'Остаться',
        confirmLabel: 'Выйти',
      };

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
          {!isConfigured ? (
            <View style={styles.card}>
              <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
              <Text style={styles.proTitle}>Vesper Pro (скоро)</Text>
              <Text style={styles.proSubtitle}>
                Базовая версия Vesper всегда бесплатна и хранит данные локально на вашем устройстве.
              </Text>
              <View style={styles.proFeatures}>
                {PRO_FEATURES.map((feature) => (
                  <View key={feature} style={styles.proFeatureRow}>
                    <View style={styles.proBullet} />
                    <Text style={styles.proFeatureText}>{feature}</Text>
                  </View>
                ))}
              </View>
              <View style={styles.separator} />
              <Text style={styles.hint}>
                Резервное копирование и восстановление (JSON) всегда доступны в «Настройках» →
                «Данные».
              </Text>
              {telegram.botUsername !== '' ? (
                <AppButton
                  variant="primary"
                  label="Занять место и получить уведомление"
                  onPress={handleProNotify}
                />
              ) : null}
              <Text style={styles.proCaption}>
                Сейчас деньги не списываются. Когда запустим сервер в РФ, пришлём уведомление.
              </Text>
            </View>
          ) : user === null ? (
            <>
              <View style={styles.card}>
                <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
                <View style={styles.profileRow}>
                  <View style={styles.avatar}>
                    <UserRound
                      size={18}
                      color={
                        isLightMinimal
                          ? theme.colors.textPrimary
                          : isMono
                            ? theme.colors.monoPlateIcon
                            : theme.colors.accent
                      }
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

              <AppButton
                variant="secondary"
                label="Продолжить без аккаунта"
                onPress={goBackOrHome}
              />
            </>
          ) : (
            <>
              <View style={styles.card}>
                <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
                <View style={styles.profileRow}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{accountInitial || '•'}</Text>
                  </View>
                  <View style={styles.profileText}>
                    <Text style={styles.profileName} numberOfLines={1}>
                      {user.name}
                    </Text>
                    <Text style={styles.profileMeta} numberOfLines={1} selectable>
                      {user.email}
                    </Text>
                  </View>
                </View>
                <View style={styles.separator} />
                <LinkRow
                  title="Выйти"
                  icon={<LogOut size={16} color={theme.colors.danger} strokeWidth={2} />}
                  danger
                  showChevron={false}
                  onPress={handleSignOut}
                />
              </View>

              <View style={styles.card}>
                <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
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
                    <CloudCheck
                      size={14}
                      color={isLightMinimal ? theme.colors.textPrimary : theme.colors.positive}
                      strokeWidth={2.2}
                    />
                  ) : sync.status === 'syncing' ? (
                    <ActivityIndicator
                      size="small"
                      color={isLightMinimal ? theme.colors.textSecondary : theme.colors.accent}
                    />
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
                  <Text style={[styles.metaLabel, styles.syncLabel]}>
                    Последняя синхронизация
                  </Text>
                  <Text style={[styles.metaValue, styles.syncValue]} numberOfLines={1}>
                    {lastSynced}
                  </Text>
                </View>
                <View style={styles.separator} />
                <View style={styles.metaRow}>
                  <Text style={styles.metaLabel}>Ждут отправки</Text>
                  <Text style={styles.metaValue}>
                    {pending} {pluralRu(pending, ['изменение', 'изменения', 'изменений'])}
                  </Text>
                </View>

                {sync.error ? <Text style={styles.error}>{sync.error}</Text> : null}

                <AppButton
                  label={sync.isSyncing ? 'Синхронизация…' : 'Синхронизировать сейчас'}
                  onPress={() => {
                    hapticSelection();
                    sync.syncNow();
                  }}
                  disabled={sync.isSyncing || sync.status === 'offline'}
                  icon={(color) => (
                    <RefreshCw size={15} color={color} strokeWidth={2.2} />
                  )}
                />

                {isDemoData ? (
                  <AppButton
                    variant="link"
                    label="Перенести локальные платежи в облако"
                    onPress={handleMigrate}
                  />
                ) : null}
              </View>

              {SHOW_SHARED_ACCESS ? (
                <View style={styles.card}>
                  <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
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
                      <AppIconButton
                        onPress={() => void handleCopyCode()}
                        hitSlop={6}
                        accessibilityLabel="Скопировать код приглашения"
                        variant="ghost"
                        shape="rounded"
                        size="sm"
                        icon={
                          <Copy
                            size={16}
                            color={isLightMinimal ? theme.colors.textPrimary : theme.colors.accent}
                            strokeWidth={2.2}
                          />
                        }
                      />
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
                    <AppTextInput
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
                      containerStyle={styles.joinInputShell}
                      style={styles.joinInput}
                      onSubmitEditing={() => void handleJoin()}
                    />
                    <AppButton
                      variant="primary"
                      label={isJoining ? undefined : 'Войти'}
                      onPress={() => void handleJoin()}
                      disabled={isJoining || joinCode.trim() === ''}
                      icon={
                        isJoining
                          ? (color) => <ActivityIndicator size="small" color={color} />
                          : undefined
                      }
                    />
                  </View>
                  {joinError ? <Text style={styles.error}>{joinError}</Text> : null}
                </View>
              ) : null}

              <View style={styles.card}>
                <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
                <View style={styles.cardTitleRow}>
                  <Text style={styles.cardTitle}>Уведомления в Telegram</Text>
                  {telegram.isLinked ? <Text style={styles.roleBadge}>Подключён</Text> : null}
                </View>

                {telegram.isLoading ? (
                  <View style={styles.statusLine}>
                    <ActivityIndicator
                      size="small"
                      color={isLightMinimal ? theme.colors.textSecondary : theme.colors.accent}
                    />
                    <Text style={styles.metaLabel}>Проверяем подключение…</Text>
                  </View>
                ) : telegram.isLinked ? (
                  <>
                    <View style={styles.statusLine}>
                      <Send
                        size={14}
                        color={isLightMinimal ? theme.colors.textPrimary : theme.colors.positive}
                        strokeWidth={2.2}
                      />
                      <Text style={[styles.statusValue, styles.telegramHandle]} numberOfLines={1}>
                        {telegram.channel?.username
                          ? `@${telegram.channel.username}`
                          : 'Чат подключён'}
                      </Text>
                    </View>
                    <Text style={styles.hint}>
                      {settings.remindersEnabled
                        ? `Напомним в чате за ${settings.remindDaysBefore} ${
                          pluralRu(settings.remindDaysBefore, ['день', 'дня', 'дней'])
                        } до срока, в ${settings.reminderTime} — даже если приложение закрыто.`
                        : 'Напоминания выключены в Настройках — Telegram будет молчать.'}
                    </Text>
                    <View style={styles.telegramRow}>
                      <AppButton
                        flex
                        label={telegram.action === 'test' ? undefined : 'Тест'}
                        onPress={() => void handleTelegramTest()}
                        accessibilityLabel="Отправить тестовое сообщение"
                        disabled={telegram.action !== null}
                        icon={(color) =>
                          telegram.action === 'test' ? (
                            <ActivityIndicator size="small" color={color} />
                          ) : (
                            <Send size={15} color={color} strokeWidth={2.2} />
                          )
                        }
                      />
                      <AppButton
                        variant="secondary"
                        flex
                        label={telegram.action === 'unlink' ? undefined : 'Отключить'}
                        onPress={() => {
                          hapticSelection();
                          setPendingAction('telegram');
                        }}
                        accessibilityLabel="Отключить Telegram"
                        disabled={telegram.action !== null}
                        icon={(color) =>
                          telegram.action === 'unlink' ? (
                            <ActivityIndicator size="small" color={color} />
                          ) : (
                            <Unlink size={14} color={color} strokeWidth={2.2} />
                          )
                        }
                      />
                    </View>
                  </>
                ) : telegram.linkCode !== null ? (
                  <>
                    <Text style={styles.hint}>
                      Отправь боту команду ниже — подтверждение придёт в Telegram, и карточка
                      обновится сама.
                    </Text>
                    <View style={styles.codeRow}>
                      <Text
                        style={[styles.codeText, styles.telegramCode]}
                        selectable
                        numberOfLines={1}
                      >
                        /start {telegram.linkCode}
                      </Text>
                      <AppIconButton
                        onPress={() => void handleTelegramCopy()}
                        hitSlop={6}
                        accessibilityLabel="Скопировать команду подключения"
                        variant="ghost"
                        shape="rounded"
                        size="sm"
                        icon={
                          <Copy
                            size={16}
                            color={isLightMinimal ? theme.colors.textPrimary : theme.colors.accent}
                            strokeWidth={2.2}
                          />
                        }
                      />
                    </View>
                    <AppButton
                      variant="secondary"
                      label="Проверить подключение"
                      onPress={telegram.refresh}
                    />
                  </>
                ) : (
                  <>
                    <Text style={styles.hint}>
                      Платежи и поступления придут в чат с ботом{settings.remindersEnabled
                        ? ` за ${settings.remindDaysBefore} ${
                          pluralRu(settings.remindDaysBefore, ['день', 'дня', 'дней'])
                        } до срока, в ${settings.reminderTime}`
                        : ''} — даже если приложение закрыто.
                    </Text>
                    <AppButton
                      label={telegram.action === 'link' ? undefined : 'Подключить Telegram'}
                      onPress={() => void handleTelegramConnect()}
                      disabled={telegram.action !== null || telegram.botUsername === ''}
                      icon={(color) =>
                        telegram.action === 'link' ? (
                          <ActivityIndicator size="small" color={color} />
                        ) : (
                          <Send size={15} color={color} strokeWidth={2.2} />
                        )
                      }
                    />
                    {telegram.botUsername === '' ? (
                      <Text style={styles.hint}>
                        Бот не настроен: задай EXPO_PUBLIC_TELEGRAM_BOT_USERNAME.
                      </Text>
                    ) : null}
                  </>
                )}

                {telegram.error ? <Text style={styles.error}>{telegram.error}</Text> : null}
              </View>
            </>
          )}
        </ScrollView>
      </SafeAreaView>

      <ConfirmDialog
        visible={pendingAction !== null && conflictDialog === null}
        title={dialog.title}
        message={dialog.message}
        cancelLabel={dialog.cancelLabel}
        confirmLabel={dialog.confirmLabel}
        tone="neutral"
        onCancel={() => setPendingAction(null)}
        onConfirm={() => {
          if (pendingAction === 'migrate') {
            confirmMigrate();
            return;
          }
          if (pendingAction === 'telegram') {
            void confirmTelegramUnlink();
            return;
          }
          void confirmSignOut();
        }}
      />

      {conflictDialog ? (
        <ConfirmDialog
          visible
          title={conflictDialog.title}
          message={conflictDialog.message}
          cancelLabel="Отмена входа"
          confirmLabel={conflictDialog.confirmLabel}
          tone={conflictDialog.tone}
          extraAction={conflictDialog.extra}
          busy={resolvingConflict}
          onCancel={() => {
            runConflict(sync.cancelSyncConflict);
          }}
          onConfirm={conflictDialog.onConfirm}
        />
      ) : null}
    </KeyboardAwareView>
  );
}

const createStyles = (theme: Theme) => {
  const isLightMinimal = theme.id === 'light-minimal';
  return StyleSheet.create({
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
      ...cardSurface(theme),
    },
    cardTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    proTitle: {
      ...typography.headline,
      fontSize: 20,
      lineHeight: 26,
      color: theme.colors.textPrimary,
    },
    proSubtitle: {
      ...typography.body,
      fontSize: 14,
      lineHeight: 20,
      color: theme.colors.textMuted,
    },
    proFeatures: {
      gap: spacing.xs,
      paddingTop: spacing.xxs,
    },
    proFeatureRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.xs,
    },
    proBullet: {
      width: 6,
      height: 6,
      marginTop: 7,
      borderRadius: radius.pill,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accent,
    },
    proFeatureText: {
      ...typography.body,
      flex: 1,
      fontSize: 14,
      lineHeight: 20,
      color: theme.colors.textPrimary,
    },
    proCaption: {
      ...typography.caption,
      fontSize: 11.5,
      lineHeight: 15,
      color: theme.colors.textMuted,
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
    /** Строка синхронизации: подпись отдаёт ширину, чтобы дата не заезжала на отступ карточки. */
    syncLabel: {
      flex: 1,
      flexShrink: 1,
    },
    syncValue: {
      flexShrink: 0,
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
    roleBadge: {
      ...typography.caption,
      fontSize: 10.5,
      fontWeight: '700',
      letterSpacing: 0.4,
      textTransform: 'uppercase',
      color: isLightMinimal ? theme.colors.textPrimary : theme.colors.accent,
    },
    codeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: 48,
      paddingLeft: spacing.sm,
      paddingRight: spacing.xxs,
      borderRadius: theme.controlRadius,
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.fieldEdge,
      backgroundColor: theme.colors.fieldFill,
    },
    codeText: {
      flex: 1,
      fontSize: 16,
      fontWeight: '800',
      letterSpacing: 2.5,
      color: isLightMinimal ? theme.colors.textPrimary : theme.colors.accent,
    },
    joinHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xxs,
    },
    /** Прижато к верху, чтобы крафтовая подложка свисала ниже линии плашки. */
    joinRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.xs,
    },
    joinInputShell: {
      flex: 1,
    },
    joinInput: {
      fontSize: 14,
      fontWeight: '700',
      letterSpacing: 1.5,
    },
    dangerText: {
      color: theme.colors.danger,
    },
    /** Карточка Telegram: две равные кнопки под одной строкой статуса. */
    telegramRow: {
      flexDirection: 'row',
      gap: spacing.xs,
    },
    telegramHandle: {
      flexShrink: 1,
    },
    telegramCode: {
      fontSize: 14,
      letterSpacing: 1.2,
    },
  });
};
