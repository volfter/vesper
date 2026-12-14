import { router } from 'expo-router';
import {
  Bell,
  Check,
  ChevronRight,
  Download,
  FileText,
  HelpCircle,
  Pencil,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react-native';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  Modal,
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
import { AnimatedDialog } from '@/components/AnimatedSheet';
import { AppSwitch } from '@/components/AppSwitch';
import { CategoryManagerSheet } from '@/components/CategoryManagerSheet';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ReminderMomentPicker } from '@/components/ReminderMomentPicker';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useAuth } from '@/hooks/useAuth';
import { useCategories } from '@/hooks/useCategories';
import { useOnboarding } from '@/hooks/useOnboarding';
import { usePeriodPayments } from '@/hooks/usePeriodPayments';
import { useSettings } from '@/hooks/useSettings';
import { clearAllData, parseImportBundle, type ExportBundle } from '@/storage/localStore';
import {
  MAX_REMIND_DAYS,
  MIN_REMIND_DAYS,
  clampRemindDays,
  type AppSettings,
} from '@/storage/settingsStore';
import { resetSyncMeta } from '@/storage/syncStore';
import type { Theme, ThemeMeta } from '@/theme';
import {
  MIN_TOUCH,
  THEME_META,
  glassBackdropFilter,
  radius,
  spacing,
  surfaceChrome,
  typography,
  useResponsive,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { notifyAction } from '@/utils/confirm';
import { formatMoney, pluralRu, roundMoney } from '@/utils/format';
import { hapticImpactLight, hapticSelection } from '@/utils/haptics';
import { goBackOrHome } from '@/utils/navigation';
import {
  cancelReminders,
  requestNotificationPermission,
  rescheduleReminders,
} from '@/utils/reminders';
import { shareExportBundle } from '@/utils/shareExport';

const REMIND_PRESETS: readonly { days: number; label: string }[] = [
  { days: 1, label: 'за 1 день' },
  { days: 3, label: 'за 3 дня' },
  { days: 7, label: 'за 7 дней' },
];

const TIME_PRESETS: readonly string[] = ['09:00', '12:00', '18:00'];

/** One push transition of the home screen, then the hint mode turns on. */
const TOUR_HANDOFF_DELAY = 350;

const THEME_GROUPS = ['Тёмные', 'Светлые'] as const;

/** "за 5 дн." / "за 1 день" — short label of the custom days chip. */
function daysChipLabel(days: number): string {
  return days === 0 ? 'в день' : `за ${days} дн.`;
}

export default function SettingsScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const isMono = theme.variant === 'mono';
  const { settings, updateSettings } = useSettings();
  const { user } = useAuth();
  const { payments, applyBundle, reloadFromStorage } = usePeriodPayments();
  const { categories, addCategory, renameCategory, removeCategory } = useCategories();
  const { startHints } = useOnboarding();

  const [reminderStatus, setReminderStatus] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [isImportOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  /** A parsed bundle waits here until the user agrees to replace the records. */
  const [pendingImport, setPendingImport] = useState<ExportBundle | null>(null);
  const [isClearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [isCategoriesOpen, setCategoriesOpen] = useState(false);
  /** The custom lead time is a small numeric prompt; the clock has its own sheet. */
  const [daysPrompt, setDaysPrompt] = useState<string | null>(null);
  const [promptError, setPromptError] = useState<string | null>(null);
  const [isTimePickerOpen, setTimePickerOpen] = useState(false);

  const applySettings = (patch: Partial<AppSettings>) => {
    updateSettings(patch);
  };

  const handleReminders = async (patch: Partial<AppSettings>) => {
    hapticSelection();
    const next: AppSettings = { ...settings, ...patch };
    setPermissionDenied(false);
    applySettings(patch);
    let granted = true;
    if (next.remindersEnabled) {
      // Asked here, on the explicit switch, not on app launch (#15).
      granted = await requestNotificationPermission();
      // The switch keeps the user's choice; the status line below explains what
      // the system or the browser still blocks.
      setPermissionDenied(!granted);
    }
    const count = await rescheduleReminders(payments, next);
    if (!next.remindersEnabled) {
      setReminderStatus('Напоминания выключены');
    } else if (!granted) {
      setReminderStatus(
        Platform.OS === 'web'
          ? 'Браузер не дал разрешение на уведомления'
          : 'Нет разрешения на уведомления',
      );
    } else if (count > 0) {
      setReminderStatus(`Запланировано: ${count}`);
    } else {
      setReminderStatus('Нет подходящих платежей для напоминания');
    }
  };

  const openPrompt = () => {
    hapticSelection();
    setPromptError(null);
    setDaysPrompt(String(settings.remindDaysBefore));
  };

  /** One compact wheel on every platform instead of three different clocks. */
  const openTimePicker = () => {
    hapticSelection();
    setTimePickerOpen(true);
  };

  const closePrompt = () => {
    setDaysPrompt(null);
    setPromptError(null);
  };

  const submitPrompt = () => {
    if (daysPrompt === null) {
      return;
    }
    const days = Number(daysPrompt.trim());
    if (!Number.isInteger(days) || days < MIN_REMIND_DAYS || days > MAX_REMIND_DAYS) {
      setPromptError(`Введите число от ${MIN_REMIND_DAYS} до ${MAX_REMIND_DAYS}`);
      return;
    }
    closePrompt();
    void handleReminders({ remindDaysBefore: clampRemindDays(days) });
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
    // Replacing everything is irreversible, so the sheet hands over to a dialog.
    setImportError(null);
    setImportOpen(false);
    setPendingImport(bundle);
  };

  const confirmImport = async () => {
    const bundle = pendingImport;
    if (bundle === null) {
      return;
    }
    setPendingImport(null);
    await applyBundle(bundle);
    setImportText('');
    setImportError(null);
    hapticImpactLight();
    notifyAction('Импорт завершён', `Платежей: ${bundle.payments.length}.`);
  };

  const handleClearData = () => {
    setClearConfirmOpen(true);
  };

  /**
   * The hint mode lives on the home screen: come back first, then turn the
   * badges on once the push has painted, so nothing is measured off screen.
   */
  const handleTour = () => {
    hapticSelection();
    router.replace('/');
    setTimeout(startHints, TOUR_HANDOFF_DELAY);
  };

  const confirmClearData = async () => {
    setClearConfirmOpen(false);
    await cancelReminders();
    await clearAllData();
    // Dropping the queue too: otherwise the wiped payments would be pushed as
    // deletions and empty the cloud workspace on the next sync.
    await resetSyncMeta();
    await reloadFromStorage();
    hapticImpactLight();
    router.replace('/');
  };

  const expenseTotal = payments.reduce(
    (sum, payment) => (payment.kind === 'income' ? sum : roundMoney(sum + (payment.amount ?? 0))),
    0,
  );
  const incomeTotal = payments.reduce(
    (sum, payment) => (payment.kind === 'income' ? roundMoney(sum + (payment.amount ?? 0)) : sum),
    0,
  );

  const isCustomDays = !REMIND_PRESETS.some((preset) => preset.days === settings.remindDaysBefore);
  const isCustomTime = !TIME_PRESETS.includes(settings.reminderTime);
  const accountInitial = user ? user.name.charAt(0).toUpperCase() : null;

  const renderThemeCard = (meta: ThemeMeta) => {
    const isActive = settings.themeId === meta.id;
    return (
      <Pressable
        key={meta.id}
        onPress={() => {
          hapticSelection();
          applySettings({ themeId: meta.id });
        }}
        accessibilityRole="radio"
        accessibilityState={{ selected: isActive }}
        accessibilityLabel={meta.name}
        style={({ pressed }) => [
          styles.themeCard,
          isActive && styles.themeCardActive,
          pressed && styles.pressed,
        ]}
      >
        <View style={[styles.themePreview, { backgroundColor: meta.preview.background }]}>
          <View style={[styles.themePreviewCard, { backgroundColor: meta.preview.surface }]} />
          <View style={styles.themePreviewDots}>
            <View style={[styles.themeDot, { backgroundColor: meta.preview.accent }]} />
            <View style={[styles.themeDot, { backgroundColor: meta.preview.paid }]} />
          </View>
        </View>
        <Text style={[styles.themeName, isActive && styles.themeNameActive]} numberOfLines={1}>
          {meta.name}
        </Text>
        {isActive ? (
          <Check
            size={14}
            color={isMono ? theme.colors.monoTabActiveInk : theme.colors.accent}
            strokeWidth={3}
          />
        ) : null}
      </Pressable>
    );
  };

  return (
    <View style={styles.root}>
      <AmbientBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScreenHeader
          title="Настройки"
          onBack={goBackOrHome}
          rightLabel="Аккаунт"
          onOpenRight={() => router.replace('/account')}
          right={
            accountInitial ? (
              <Text style={styles.headerInitial}>{accountInitial}</Text>
            ) : (
              <UserRound size={18} color={theme.colors.headerIcon} strokeWidth={2} />
            )
          }
        />

        <ScrollView
          contentContainerStyle={[
            styles.content,
            responsive.screen,
            { paddingHorizontal: responsive.gutter },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Оформление</Text>
            {THEME_GROUPS.map((group) => (
              <View key={group} style={styles.themeGroup}>
                <Text style={styles.subLabel}>{group}</Text>
                <View style={styles.themeGrid}>
                  {THEME_META.filter((meta) => meta.group === group).map(renderThemeCard)}
                </View>
              </View>
            ))}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Лента</Text>
            <View style={styles.switchRow}>
              <View style={styles.switchText}>
                <Text style={styles.switchTitle}>Фраза дня</Text>
                <Text style={styles.hint}>Цитата над лентой</Text>
              </View>
              <AppSwitch
                value={settings.quotesEnabled}
                onValueChange={(value) => {
                  hapticSelection();
                  applySettings({ quotesEnabled: value });
                }}
                accessibilityLabel="Фраза дня"
              />
            </View>
          </View>

          <View style={styles.card}>
            <View style={styles.cardTitleRow}>
              <Text style={[styles.cardTitle, styles.cardTitleInRow]}>Напоминания</Text>
              <AppSwitch
                value={settings.remindersEnabled}
                onValueChange={(value) => void handleReminders({ remindersEnabled: value })}
                accessibilityLabel="Напоминания"
              />
            </View>

            <Text style={styles.hint}>
              О приходе денег — чтобы вовремя раскидать по счетам. Напоминания по конкретным
              платежам настраиваются в их карточках.
            </Text>

            <Text style={styles.subLabel}>Срок по умолчанию</Text>
            <View style={styles.pills}>
              {REMIND_PRESETS.map((preset) => {
                const isActive = settings.remindDaysBefore === preset.days;
                return (
                  <Pressable
                    key={preset.days}
                    onPress={() => void handleReminders({ remindDaysBefore: preset.days })}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isActive }}
                    style={({ pressed }) => [
                      styles.pill,
                      isActive && styles.pillActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.pillText, isActive && styles.pillTextActive]}>
                      {preset.label}
                    </Text>
                  </Pressable>
                );
              })}
              <Pressable
                onPress={openPrompt}
                accessibilityRole="button"
                accessibilityLabel="Своё количество дней"
                accessibilityState={{ selected: isCustomDays }}
                style={({ pressed }) => [
                  styles.pill,
                  isCustomDays && styles.pillActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.pillText, isCustomDays && styles.pillTextActive]}>
                  {isCustomDays ? daysChipLabel(settings.remindDaysBefore) : 'Своё'}
                </Text>
                <Pencil size={11} color={isCustomDays ? theme.colors.textOnAccent : theme.colors.textMuted} strokeWidth={2.4} />
              </Pressable>
            </View>

            <Text style={styles.subLabel}>Время</Text>
            <View style={styles.pills}>
              {TIME_PRESETS.map((value) => {
                const isActive = settings.reminderTime === value;
                return (
                  <Pressable
                    key={value}
                    onPress={() => void handleReminders({ reminderTime: value })}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isActive }}
                    style={({ pressed }) => [
                      styles.pill,
                      isActive && styles.pillActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.pillText, isActive && styles.pillTextActive]}>{value}</Text>
                  </Pressable>
                );
              })}
              <Pressable
                onPress={openTimePicker}
                accessibilityRole="button"
                accessibilityLabel="Своё время напоминания"
                accessibilityState={{ selected: isCustomTime }}
                style={({ pressed }) => [
                  styles.pill,
                  isCustomTime && styles.pillActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.pillText, isCustomTime && styles.pillTextActive]}>
                  {isCustomTime ? settings.reminderTime : 'Своё'}
                </Text>
                <Pencil size={11} color={isCustomTime ? theme.colors.textOnAccent : theme.colors.textMuted} strokeWidth={2.4} />
              </Pressable>
            </View>

            <View style={styles.statusLine}>
              <Bell size={13} color={theme.colors.textMuted} strokeWidth={2.2} />
              <Text style={styles.hint}>
                {reminderStatus ?? 'Разрешение спрашивается при включении'}
              </Text>
            </View>
            {Platform.OS === 'web' ? (
              <Text style={styles.hint}>
                В браузере напомним, пока открыта вкладка. На телефоне — в любое время.
              </Text>
            ) : null}
            {permissionDenied ? (
              Platform.OS === 'web' ? (
                <Text style={styles.hint}>
                  Разрешите уведомления для этого сайта в настройках браузера.
                </Text>
              ) : (
                <Pressable
                  onPress={() => void Linking.openSettings()}
                  accessibilityRole="button"
                  accessibilityLabel="Открыть настройки системы"
                  style={({ pressed }) => [styles.permissionButton, pressed && styles.pressed]}
                >
                  <Text style={styles.permissionButtonText}>Открыть настройки системы</Text>
                </Pressable>
              )
            ) : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Категории</Text>
            <Pressable
              onPress={() => {
                hapticSelection();
                setCategoriesOpen(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="Управление категориями"
              style={({ pressed }) => [styles.linkRow, pressed && styles.pressed]}
            >
              <View style={styles.linkText}>
                <Text style={styles.switchTitle}>Управление категориями</Text>
                <Text style={styles.hint}>
                  {categories.length} {pluralRu(categories.length, ['категория', 'категории', 'категорий'])}
                </Text>
              </View>
              <ChevronRight size={16} color={theme.colors.textMuted} strokeWidth={2.4} />
            </Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Помощь</Text>
            <Pressable
              onPress={handleTour}
              accessibilityRole="button"
              accessibilityLabel="Подсказки по интерфейсу"
              accessibilityHint="Нажмите на любой «?» на экране"
              style={({ pressed }) => [styles.linkRow, pressed && styles.pressed]}
            >
              <HelpCircle size={17} color={theme.colors.textSecondary} strokeWidth={2} />
              <View style={styles.linkText}>
                <Text style={styles.switchTitle}>Подсказки по интерфейсу</Text>
                <Text style={styles.hint}>Нажмите на любой «?» на экране</Text>
              </View>
              <ChevronRight size={16} color={theme.colors.textMuted} strokeWidth={2.4} />
            </Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Данные</Text>
            <View style={styles.dataList}>
              <Pressable
                onPress={() => router.push('/payments')}
                accessibilityRole="button"
                style={({ pressed }) => [styles.dataRow, pressed && styles.dataRowPressed]}
              >
                <FileText size={17} color={theme.colors.textSecondary} strokeWidth={2} />
                <Text style={styles.dataRowText}>Все записи</Text>
                <ChevronRight size={15} color={theme.colors.textMuted} strokeWidth={2.4} />
              </Pressable>
              <View style={styles.separator} />
              <Pressable
                onPress={() => void handleExport()}
                accessibilityRole="button"
                style={({ pressed }) => [styles.dataRow, pressed && styles.dataRowPressed]}
              >
                <Download size={17} color={theme.colors.textSecondary} strokeWidth={2} />
                <Text style={styles.dataRowText}>Экспорт JSON</Text>
                <ChevronRight size={15} color={theme.colors.textMuted} strokeWidth={2.4} />
              </Pressable>
              <View style={styles.separator} />
              <Pressable
                onPress={() => setImportOpen(true)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.dataRow, pressed && styles.dataRowPressed]}
              >
                <Upload size={17} color={theme.colors.textSecondary} strokeWidth={2} />
                <Text style={styles.dataRowText}>Импорт JSON</Text>
                <ChevronRight size={15} color={theme.colors.textMuted} strokeWidth={2.4} />
              </Pressable>
              <View style={styles.separator} />
              <Pressable
                onPress={() => void handleClearData()}
                accessibilityRole="button"
                style={({ pressed }) => [styles.dataRow, pressed && styles.dataRowPressed]}
              >
                <Trash2 size={17} color={theme.colors.danger} strokeWidth={2} />
                <Text style={[styles.dataRowText, styles.dangerText]}>
                  Очистить локальные данные
                </Text>
              </Pressable>
            </View>
            <Text style={styles.storageNote}>
              {payments.length} {pluralRu(payments.length, ['запись', 'записи', 'записей'])}
              {payments.length > 0
                ? ` · ${formatMoney(expenseTotal)} · +${formatMoney(incomeTotal)}`
                : ''}
            </Text>
          </View>
        </ScrollView>
      </SafeAreaView>

      <Modal
        visible={isImportOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setImportOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.importOverlay}
        >
          <AnimatedDialog style={styles.importCard}>
            <Text style={styles.importTitle}>Импорт JSON</Text>
            <Text style={styles.hint}>Вставьте текст экспорта. Текущие платежи будут заменены.</Text>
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
            <View style={styles.promptActions}>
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
                style={({ pressed }) => [styles.applyButton, pressed && styles.pressed]}
              >
                <Text style={styles.applyButtonText}>Импортировать</Text>
              </Pressable>
            </View>
          </AnimatedDialog>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={daysPrompt !== null}
        transparent
        animationType="fade"
        onRequestClose={closePrompt}
      >
        <View style={styles.promptOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={closePrompt}
            accessibilityRole="button"
            accessibilityLabel="Закрыть"
          />
          <AnimatedDialog style={styles.promptCard}>
            <Text style={styles.promptTitle}>Своё количество дней</Text>
            <TextInput
              value={daysPrompt ?? ''}
              onChangeText={(text) => {
                setDaysPrompt(text);
                setPromptError(null);
              }}
              autoFocus
              placeholder="1–30"
              placeholderTextColor={theme.colors.textMuted}
              keyboardType="number-pad"
              maxLength={2}
              accessibilityLabel="Количество дней"
              onSubmitEditing={submitPrompt}
              style={styles.promptInput}
            />
            {promptError ? <Text style={styles.error}>{promptError}</Text> : null}
            <View style={styles.promptActions}>
              <Pressable
                onPress={closePrompt}
                accessibilityRole="button"
                style={({ pressed }) => [styles.ghostButton, pressed && styles.pressed]}
              >
                <Text style={styles.ghostText}>Отмена</Text>
              </Pressable>
              <Pressable
                onPress={submitPrompt}
                accessibilityRole="button"
                style={({ pressed }) => [styles.applyButton, pressed && styles.pressed]}
              >
                <Text style={styles.applyButtonText}>Сохранить</Text>
              </Pressable>
            </View>
          </AnimatedDialog>
        </View>
      </Modal>

      <ReminderMomentPicker
        visible={isTimePickerOpen}
        value={settings.reminderTime}
        onCancel={() => setTimePickerOpen(false)}
        onConfirm={(clock) => {
          setTimePickerOpen(false);
          void handleReminders({ reminderTime: clock });
        }}
      />

      {isCategoriesOpen ? (
        <CategoryManagerSheet
          categories={categories}
          onAdd={addCategory}
          onRename={renameCategory}
          onRemove={removeCategory}
          onClose={() => setCategoriesOpen(false)}
        />
      ) : null}

      <ConfirmDialog
        visible={isClearConfirmOpen}
        title="Очистить локальные данные?"
        message={
          user !== null && settings.syncEnabled
            ? 'Данные будут удалены с устройства. Облачная копия вернётся при следующей синхронизации.'
            : 'Платежи, отметки об оплате и суммы будут удалены с этого устройства.'
        }
        cancelLabel="Отмена"
        confirmLabel="Очистить"
        onCancel={() => setClearConfirmOpen(false)}
        onConfirm={() => void confirmClearData()}
      />

      <ConfirmDialog
        visible={pendingImport !== null}
        title="Импортировать JSON?"
        message={
          pendingImport === null
            ? undefined
            : `Текущие платежи, отметки об оплате и суммы будут заменены. Записей в файле: ${pendingImport.payments.length}.`
        }
        cancelLabel="Отмена"
        confirmLabel="Импортировать"
        onCancel={() => setPendingImport(null)}
        onConfirm={() => void confirmImport()}
      />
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
    headerInitial: {
      fontSize: 15,
      fontWeight: '800',
      color: theme.colors.textPrimary,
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
      marginBottom: 12,
    },
    /** Section header: the loudest level of the card typography. */
    cardTitle: {
      fontSize: 15,
      fontWeight: '700',
      letterSpacing: -0.1,
      color: theme.colors.textPrimary,
      marginBottom: 12,
    },
    /** Inside a header row the row itself carries the bottom margin. */
    cardTitleInRow: {
      marginBottom: 0,
    },
    /** Group sub-header: middle level between the title and the notes. */
    subLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    /** Comments and explanations: the lightest level of the hierarchy. */
    hint: {
      flexShrink: 1,
      fontSize: 12,
      fontWeight: '400',
      lineHeight: 16,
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
    /* ---------- Theme swatches ---------- */
    themeGroup: {
      gap: 6,
    },
    /** Two compact swatches per row: the whole picker is half as tall. */
    themeGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      gap: 8,
    },
    themeCard: {
      width: '48.5%',
      height: 54,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: 8,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.fieldEdge,
      backgroundColor: theme.colors.fieldFill,
    },
    themeCardActive: {
      /* Monochrome inverts the selected swatch instead of tinting it. */
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.chipActiveBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.chipActiveSurface,
      /* Amber halo of the applied palette. */
      ...(theme.controlGlow ? { boxShadow: `0 4px 16px ${theme.controlGlow}` } : {}),
    },
    themePreview: {
      width: 34,
      height: 34,
      borderRadius: 8,
      padding: 4,
      justifyContent: 'space-between',
      overflow: 'hidden',
    },
    themePreviewCard: {
      height: 10,
      borderRadius: 3,
    },
    themePreviewDots: {
      flexDirection: 'row',
      gap: 3,
    },
    themeDot: {
      width: 6,
      height: 6,
      borderRadius: radius.pill,
    },
    themeName: {
      flex: 1,
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    themeNameActive: {
      color: theme.variant === 'mono' ? theme.colors.monoTabActiveInk : theme.colors.textPrimary,
      fontWeight: '700',
    },
    /* ---------- Reminder pills ---------- */
    pills: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    pill: {
      height: 36,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surfaceAlt,
    },
    pillActive: {
      borderColor: theme.colors.accent,
      backgroundColor: theme.colors.accent,
      /* Amber halo of the chosen reminder. */
      ...(theme.controlGlow ? { boxShadow: `0 4px 16px ${theme.controlGlow}` } : {}),
    },
    pillText: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    pillTextActive: {
      color: theme.colors.textOnAccent,
    },
    statusLine: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    /** Refused permission: turns the status line into an actionable row. */
    permissionButton: {
      alignSelf: 'flex-start',
      minHeight: 34,
      justifyContent: 'center',
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
      /* Amber halo of the actionable accent row. */
      ...(theme.controlGlow ? { boxShadow: `0 4px 16px ${theme.controlGlow}` } : {}),
    },
    permissionButtonText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.colors.accent,
    },
    /* ---------- Rows and data list ---------- */
    linkRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: MIN_TOUCH,
    },
    linkText: {
      flex: 1,
      gap: 2,
    },
    dataList: {
      marginTop: spacing.xxs,
      borderRadius: theme.controlRadius,
      overflow: 'hidden',
    },
    dataRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 52,
      paddingHorizontal: spacing.sm,
      backgroundColor: 'transparent',
    },
    dataRowPressed: {
      backgroundColor: theme.colors.inputFill,
    },
    dataRowText: {
      ...typography.body,
      flex: 1,
      fontSize: 14,
      color: theme.colors.textPrimary,
    },
    dangerText: {
      color: theme.colors.danger,
    },
    separator: {
      height: StyleSheet.hairlineWidth,
      marginLeft: spacing.sm,
      backgroundColor: theme.colors.divider,
    },
    storageNote: {
      fontSize: 12,
      fontWeight: '400',
      lineHeight: 16,
      color: theme.colors.textMuted,
    },
    pressed: {
      opacity: 0.7,
    },
    /* ---------- Import sheet ---------- */
    importOverlay: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: theme.colors.overlay,
    },
    importCard: {
      gap: spacing.sm,
      padding: spacing.lg,
      borderTopLeftRadius: radius.lg,
      borderTopRightRadius: radius.lg,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.fieldEdge,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoSheet : theme.colors.sheetGlass,
      /* Brand pane: the moon-white sheen of the main cards over the dusk glass. */
      ...(theme.sheetHighlight ? { borderTopColor: theme.sheetHighlight } : {}),
      ...glassBackdropFilter(theme, theme.sheetBackdropBlur),
    },
    importTitle: {
      ...typography.headline,
      fontSize: 18,
      color: theme.colors.textPrimary,
    },
    importInput: {
      minHeight: 120,
      maxHeight: 220,
      padding: spacing.sm,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.fieldEdge,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoInput : theme.colors.fieldFill,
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
    /* ---------- Prompt (time / days) ---------- */
    promptOverlay: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.lg,
      backgroundColor: theme.colors.overlay,
    },
    promptCard: {
      width: '100%',
      maxWidth: 360,
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: theme.cardRadius,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.fieldEdge,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoSheet : theme.colors.sheetGlass,
      /* Brand pane: the moon-white sheen of the main cards over the dusk glass. */
      ...(theme.sheetHighlight ? { borderTopColor: theme.sheetHighlight } : {}),
      ...glassBackdropFilter(theme, theme.sheetBackdropBlur),
      ...theme.shadows.card,
    },
    promptTitle: {
      ...typography.headline,
      fontSize: 16,
      color: theme.colors.textPrimary,
    },
    promptInput: {
      height: 48,
      paddingHorizontal: spacing.sm,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.fieldEdge,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoInput : theme.colors.fieldFill,
      color: theme.colors.textPrimary,
      fontSize: 16,
      fontWeight: '600',
      letterSpacing: 1,
    },
    promptActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    ghostButton: {
      flex: 1,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.fieldEdge,
      backgroundColor: 'transparent',
    },
    ghostText: {
      ...typography.label,
      fontSize: 13,
      color: theme.colors.textSecondary,
    },
    applyButton: {
      flex: 1,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: theme.controlRadius,
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accent,
      /* Amber halo of the primary action. */
      ...(theme.controlGlow ? { boxShadow: `0 4px 16px ${theme.controlGlow}` } : {}),
    },
    applyButtonText: {
      fontSize: 13.5,
      fontWeight: '700',
      color: theme.variant === 'mono' ? theme.colors.monoPrimaryInk : theme.colors.textOnAccent,
    },
  });
