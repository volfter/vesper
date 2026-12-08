import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import dayjs from 'dayjs';
import { router } from 'expo-router';
import {
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Pencil,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react-native';
import { useState } from 'react';
import {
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
import { SafeAreaView } from 'react-native-safe-area-context';

import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { AppSwitch } from '@/components/AppSwitch';
import { CategoryManagerSheet } from '@/components/CategoryManagerSheet';
import { useAuth } from '@/hooks/useAuth';
import { useCategories } from '@/hooks/useCategories';
import { usePeriodPayments } from '@/hooks/usePeriodPayments';
import { useSettings } from '@/hooks/useSettings';
import { clearAllData, parseImportBundle } from '@/storage/localStore';
import {
  MAX_REMIND_DAYS,
  MIN_REMIND_DAYS,
  clampRemindDays,
  normalizeReminderTime,
  type AppSettings,
} from '@/storage/settingsStore';
import { resetSyncMeta } from '@/storage/syncStore';
import type { Theme, ThemeMeta } from '@/theme';
import { MIN_TOUCH, THEME_META, radius, spacing, surfaceChrome, typography } from '@/theme';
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

const REMIND_PRESETS: readonly { days: number; label: string }[] = [
  { days: 1, label: 'за 1 день' },
  { days: 3, label: 'за 3 дня' },
  { days: 7, label: 'за 7 дней' },
];

const TIME_PRESETS: readonly string[] = ['09:00', '12:00', '18:00'];

const THEME_GROUPS = ['Тёмные', 'Светлые'] as const;

/** "за 5 дн." / "за 1 день" — short label of the custom days chip. */
function daysChipLabel(days: number): string {
  return `за ${days} дн.`;
}

type PromptKind = 'time' | 'days';

interface PromptState {
  kind: PromptKind;
  value: string;
}

export default function SettingsScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  const { settings, updateSettings } = useSettings();
  const { user } = useAuth();
  const { payments, applyBundle, reloadFromStorage } = usePeriodPayments();
  const { categories, addCategory, renameCategory, removeCategory } = useCategories();

  const [reminderStatus, setReminderStatus] = useState<string | null>(null);
  const [isImportOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [isCategoriesOpen, setCategoriesOpen] = useState(false);
  const [prompt, setPrompt] = useState<PromptState | null>(null);
  const [promptError, setPromptError] = useState<string | null>(null);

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
      setReminderStatus(`Запланировано: ${count}`);
    } else {
      setReminderStatus('Нужно разрешение на уведомления');
    }
  };

  const openPrompt = (kind: PromptKind) => {
    hapticSelection();
    setPromptError(null);
    setPrompt({
      kind,
      value:
        kind === 'time'
          ? settings.reminderTime
          : String(settings.remindDaysBefore),
    });
  };

  /** Android gets the system clock dialog; iOS and web use the prompt below. */
  const openTimePrompt = () => {
    if (Platform.OS !== 'android') {
      openPrompt('time');
      return;
    }
    hapticSelection();
    DateTimePickerAndroid.open({
      value: pickerValue,
      mode: 'time',
      is24Hour: true,
      onChange: (event, date) => {
        if (event.type === 'set' && date) {
          void handleReminders({ reminderTime: dayjs(date).format('HH:mm') });
        }
      },
    });
  };

  const closePrompt = () => {
    setPrompt(null);
    setPromptError(null);
  };

  const submitPrompt = () => {
    if (prompt === null) {
      return;
    }
    if (prompt.kind === 'time') {
      const value = normalizeReminderTime(prompt.value);
      if (value === null) {
        setPromptError('Введите время как ЧЧ:ММ');
        return;
      }
      closePrompt();
      void handleReminders({ reminderTime: value });
      return;
    }
    const days = Number(prompt.value.trim());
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
          ? 'Данные будут удалены с устройства. Облачная копия вернётся при следующей синхронизации.'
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

  const expenseTotal = payments.reduce(
    (sum, payment) => (payment.kind === 'income' ? sum : sum + (payment.amount ?? 0)),
    0,
  );
  const incomeTotal = payments.reduce(
    (sum, payment) => (payment.kind === 'income' ? sum + (payment.amount ?? 0) : sum),
    0,
  );

  const isCustomDays = !REMIND_PRESETS.some((preset) => preset.days === settings.remindDaysBefore);
  const isCustomTime = !TIME_PRESETS.includes(settings.reminderTime);
  const accountInitial = user ? user.name.charAt(0).toUpperCase() : null;
  // iOS spinner needs a real Date; "HH:mm" on its own does not parse.
  const [rawHour, rawMinute] = settings.reminderTime.split(':').map(Number);
  const pickerValue = dayjs()
    .hour(Number.isInteger(rawHour) ? Number(rawHour) : 9)
    .minute(Number.isInteger(rawMinute) ? Number(rawMinute) : 0)
    .second(0)
    .toDate();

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
        <View style={styles.header}>
          <Pressable
            onPress={goBackOrHome}
            accessibilityRole="button"
            accessibilityLabel="Назад"
            style={({ pressed }) => [styles.headerPlate, pressed && styles.pressed]}
          >
            <ChevronLeft
              size={20}
              color={isMono ? theme.colors.monoPlateIcon : theme.colors.textSecondary}
              strokeWidth={2}
            />
          </Pressable>
          <Text style={styles.headerTitle}>Настройки</Text>
          <Pressable
            onPress={() => router.replace('/account')}
            accessibilityRole="button"
            accessibilityLabel="Аккаунт"
            style={({ pressed }) => [styles.headerPlate, pressed && styles.pressed]}
          >
            {accountInitial ? (
              <Text style={styles.headerInitial}>{accountInitial}</Text>
            ) : (
              <UserRound
                size={20}
                color={isMono ? theme.colors.monoPlateIcon : theme.colors.textSecondary}
                strokeWidth={2}
              />
            )}
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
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
                onPress={() => openPrompt('days')}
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
                onPress={openTimePrompt}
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
        animationType="slide"
        onRequestClose={() => setImportOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.importOverlay}
        >
          <View style={styles.importCard}>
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
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={prompt !== null}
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
          <View style={styles.promptCard}>
            <Text style={styles.promptTitle}>
              {prompt?.kind === 'time' ? 'Своё время' : 'Своё количество дней'}
            </Text>
            {prompt?.kind === 'time' && Platform.OS === 'ios' ? (
              <DateTimePicker
                value={pickerValue}
                mode="time"
                display="spinner"
                is24Hour
                themeVariant={theme.isDark ? 'dark' : 'light'}
                accentColor={theme.colors.accent}
                onChange={(_event, date) => {
                  if (date) {
                    setPrompt((current) =>
                      current === null
                        ? current
                        : { ...current, value: dayjs(date).format('HH:mm') },
                    );
                  }
                }}
              />
            ) : null}
            <TextInput
              value={prompt?.value ?? ''}
              onChangeText={(text) => {
                setPrompt((current) => (current === null ? current : { ...current, value: text }));
                setPromptError(null);
              }}
              autoFocus
              placeholder={prompt?.kind === 'time' ? 'ЧЧ:ММ' : '1–30'}
              placeholderTextColor={theme.colors.textMuted}
              keyboardType={prompt?.kind === 'time' ? 'numbers-and-punctuation' : 'number-pad'}
              maxLength={prompt?.kind === 'time' ? 5 : 2}
              accessibilityLabel={prompt?.kind === 'time' ? 'Время' : 'Количество дней'}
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
          </View>
        </View>
      </Modal>

      {isCategoriesOpen ? (
        <CategoryManagerSheet
          categories={categories}
          onAdd={addCategory}
          onRename={renameCategory}
          onRemove={removeCategory}
          onClose={() => setCategoriesOpen(false)}
        />
      ) : null}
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
    headerPlate: {
      width: 40,
      height: 40,
      /** Same circle as the home header on every theme. */
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: theme.borderWidth,
      borderColor: theme.variant === 'mono' ? theme.colors.monoPlateBorder : theme.colors.border,
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoPlate : theme.colors.surface,
      ...(theme.variant === 'horizon' ? theme.shadows.pill : {}),
    },
    headerInitial: {
      fontSize: 15,
      fontWeight: '800',
      color: theme.colors.textPrimary,
    },
    headerTitle: {
      ...typography.headline,
      flex: 1,
      textAlign: 'center',
      fontSize: 17,
      color: theme.colors.textPrimary,
    },
    content: {
      width: '100%',
      maxWidth: 640,
      alignSelf: 'center',
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.xxl,
    },
    card: {
      gap: spacing.sm,
      padding: spacing.md,
      ...surfaceChrome(theme),
      backgroundColor: theme.colors.glass,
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
    /** One swatch row per theme: preview plate, name, active check. */
    themeGrid: {
      gap: 6,
    },
    themeCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      padding: 7,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    themeCardActive: {
      /* Monochrome inverts the selected swatch instead of tinting it. */
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.chipActiveBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.chipActiveSurface,
    },
    themePreview: {
      width: 58,
      height: 38,
      borderRadius: 8,
      padding: 6,
      justifyContent: 'space-between',
      overflow: 'hidden',
    },
    themePreviewCard: {
      height: 14,
      borderRadius: 4,
    },
    themePreviewDots: {
      flexDirection: 'row',
      gap: 4,
    },
    themeDot: {
      width: 8,
      height: 8,
      borderRadius: radius.pill,
    },
    themeName: {
      flex: 1,
      fontSize: 12.5,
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
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoSheet : theme.colors.sheetSurface,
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
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoInput : theme.colors.inputFill,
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
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoSheet : theme.colors.sheetSurface,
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
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoInput : theme.colors.inputFill,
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
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorder,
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
    },
    applyButtonText: {
      fontSize: 13.5,
      fontWeight: '700',
      color: theme.variant === 'mono' ? theme.colors.monoPrimaryInk : theme.colors.textOnAccent,
    },
  });
