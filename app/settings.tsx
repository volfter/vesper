import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  Check,
  Download,
  HelpCircle,
  Send,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { AnimatedDialog } from '@/components/AnimatedSheet';
import { AppButton } from '@/components/AppButton';
import { AppSwitch } from '@/components/AppSwitch';
import { AppTextInput } from '@/components/AppTextInput';
import { CategoryManagerSheet } from '@/components/CategoryManagerSheet';
import { ChoiceChip } from '@/components/ChoiceChip';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { GlassBackdrop } from '@/components/GlassSurface';
import { LinkRow, SwitchRow } from '@/components/ListRow';
import { ReminderMomentPicker } from '@/components/ReminderMomentPicker';
import { ReminderScheduleRow } from '@/components/ReminderScheduleRow';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useAuth } from '@/hooks/useAuth';
import { useCategories } from '@/hooks/useCategories';
import { useOnboarding } from '@/hooks/useOnboarding';
import { usePeriodPayments } from '@/hooks/usePeriodPayments';
import { useSettings } from '@/hooks/useSettings';
import { clearAllData, parseImportBundle, type ExportBundle } from '@/storage/localStore';
import {
  MAX_REMIND_DAYS,
  clampRemindDays,
  type AppSettings,
} from '@/storage/settingsStore';
import { resetSyncMeta } from '@/storage/syncStore';
import type { Theme, ThemeMeta } from '@/theme';
import {
  MOTION_EASING,
  THEME_META,
  cardSurface,
  glassBackdropFilter,
  radius,
  sheetFrame,
  sheetShell,
  spacing,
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
  { days: 1, label: 'За 1 день' },
  { days: 3, label: 'За 3 дня' },
  { days: 7, label: 'За 7 дней' },
];

const MIN_SETTINGS_REMIND_DAYS = 1;

/** One push transition of the home screen, then the hint mode turns on. */
const TOUR_HANDOFF_DELAY = 350;

/** One calm breath of the reminder halo, both ways. */
const REMINDER_HALO_DURATION = 1400;
const REMINDER_HALO_LOW = 0.25;
const REMINDER_HALO_HIGH = 0.9;
/** A little air above the card when the receipt form hands the screen over. */
const REMINDER_SCROLL_MARGIN = 16;

const THEME_GROUPS = ['Тёмные', 'Светлые'] as const;

/** "За 3 дня" / "За 5 дн." — compact label of the default reminder lead. */
function reminderDaysLabel(days: number): string {
  const preset = REMIND_PRESETS.find((item) => item.days === days);
  if (preset) {
    return preset.label;
  }
  if (days === 0) {
    return 'В день платежа';
  }
  return `За ${days} дн.`;
}

export default function SettingsScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const isMono = theme.variant === 'mono';
  const isLightMinimal = theme.id === 'light-minimal';
  const { settings, updateSettings } = useSettings();
  const { user } = useAuth();
  const { payments, applyBundle, reloadFromStorage } = usePeriodPayments();
  const { categories, addCategory, renameCategory, removeCategory } = useCategories();
  const { startHints } = useOnboarding();
  const { focus } = useLocalSearchParams<{ focus?: string }>();

  const [permissionDenied, setPermissionDenied] = useState(false);
  const [isImportOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  /** A parsed bundle waits here until the user agrees to replace the records. */
  const [pendingImport, setPendingImport] = useState<ExportBundle | null>(null);
  const [isClearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [isCategoriesOpen, setCategoriesOpen] = useState(false);
  /** The default lead opens a compact card with presets and a custom input. */
  const [daysPrompt, setDaysPrompt] = useState<string | null>(null);
  const [promptError, setPromptError] = useState<string | null>(null);
  const [isTimePickerOpen, setTimePickerOpen] = useState(false);
  /** The receipt form can hand the screen over with the reminders card in focus. */
  const [highlightReminders, setHighlightReminders] = useState(focus === 'reminders');
  const [reminderHalo] = useState(() => new Animated.Value(REMINDER_HALO_LOW));
  const scrollRef = useRef<ScrollViewInstance>(null);
  const hasScrolledToReminders = useRef(false);

  const dismissReminderHighlight = useCallback(() => {
    setHighlightReminders(false);
  }, []);

  /** Leaving the screen ends the invitation; coming back does not replay it. */
  useFocusEffect(
    useCallback(() => {
      return () => dismissReminderHighlight();
    }, [dismissReminderHighlight]),
  );

  useEffect(() => {
    if (!highlightReminders) {
      reminderHalo.stopAnimation();
      reminderHalo.setValue(REMINDER_HALO_LOW);
      return;
    }

    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(reminderHalo, {
          toValue: REMINDER_HALO_HIGH,
          duration: REMINDER_HALO_DURATION,
          easing: MOTION_EASING,
          useNativeDriver: true,
        }),
        Animated.timing(reminderHalo, {
          toValue: REMINDER_HALO_LOW,
          duration: REMINDER_HALO_DURATION,
          easing: MOTION_EASING,
          useNativeDriver: true,
        }),
      ]),
    );
    pulse.start();

    return () => pulse.stop();
  }, [highlightReminders, reminderHalo]);

  const handleRemindersLayout = (event: LayoutChangeEvent) => {
    if (focus !== 'reminders' || hasScrolledToReminders.current) {
      return;
    }
    hasScrolledToReminders.current = true;
    const cardY = event.nativeEvent.layout.y;
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({
        y: Math.max(0, cardY - REMINDER_SCROLL_MARGIN),
        animated: true,
      });
    });
  };

  const applySettings = (patch: Partial<AppSettings>) => {
    updateSettings(patch);
  };

  const handleReminders = async (patch: Partial<AppSettings>) => {
    dismissReminderHighlight();
    hapticSelection();
    const next: AppSettings = { ...settings, ...patch };
    setPermissionDenied(false);
    applySettings(patch);
    if (next.remindersEnabled) {
      // Asked here, on the explicit switch, not on app launch (#15).
      const granted = await requestNotificationPermission();
      // The switch keeps the user's choice; the warning below explains what
      // the system or the browser still blocks.
      setPermissionDenied(!granted);
    }
    await rescheduleReminders(payments, next);
  };

  const openPrompt = () => {
    dismissReminderHighlight();
    hapticSelection();
    setPromptError(null);
    setDaysPrompt(String(settings.remindDaysBefore));
  };

  /** One compact wheel on every platform instead of three different clocks. */
  const openTimePicker = () => {
    dismissReminderHighlight();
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
    if (!Number.isInteger(days) || days < MIN_SETTINGS_REMIND_DAYS || days > MAX_REMIND_DAYS) {
      setPromptError(`Введи число от ${MIN_SETTINGS_REMIND_DAYS} до ${MAX_REMIND_DAYS}`);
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
      setImportError('Это не похоже на резервную копию Vesper. Проверь файл.');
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
    notifyAction('Копия восстановлена', `Платежей: ${bundle.payments.length}.`);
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

  const accountInitial = user ? user.name.charAt(0).toUpperCase() : null;
  const defaultDaysLabel = reminderDaysLabel(settings.remindDaysBefore);
  const permissionWarning = permissionDenied
    ? Platform.OS === 'web'
      ? 'Разреши уведомления для этого сайта в настройках браузера.'
      : 'Нет разрешения на уведомления'
    : null;

  const renderThemeCard = (meta: ThemeMeta) => {
    const isActive = settings.themeId === meta.id;
    const card = (
      <Pressable
        key={isLightMinimal ? undefined : meta.id}
        onPress={() => {
          hapticSelection();
          applySettings({ themeId: meta.id });
        }}
        accessibilityRole="radio"
        accessibilityState={{ selected: isActive }}
        accessibilityLabel={meta.name}
        style={({ pressed }) => [
          styles.themeCard,
          isLightMinimal && styles.themeCardPaper,
          isActive && !isLightMinimal && styles.themeCardActive,
          isLightMinimal && isActive && styles.themeCardPaperActive,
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
            color={
              isLightMinimal
                ? theme.colors.textPrimary
                : isMono
                  ? theme.colors.monoTabActiveInk
                  : theme.colors.accent
            }
            strokeWidth={3}
          />
        ) : null}
      </Pressable>
    );

    if (!isLightMinimal) {
      return card;
    }

    return (
      <View key={meta.id} style={styles.themeCardPaperFrame}>
        {isActive ? (
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.themeCardPaperBackplate}
          />
        ) : null}
        {card}
      </View>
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
          ref={scrollRef}
          contentContainerStyle={[
            styles.content,
            responsive.screen,
            { paddingHorizontal: responsive.gutter },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.card}>
            <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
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
            <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
            <Text style={styles.cardTitle}>Лента</Text>
            <SwitchRow
              title="Фраза дня"
              hint="Цитата над лентой"
              value={settings.quotesEnabled}
              onValueChange={(value) => {
                hapticSelection();
                applySettings({ quotesEnabled: value });
              }}
              accessibilityLabel="Фраза дня"
            />
          </View>

          <View
            style={styles.card}
            onLayout={handleRemindersLayout}
            onTouchStart={dismissReminderHighlight}
          >
            <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
            <View style={styles.cardTitleRow}>
              <Text style={[styles.cardTitle, styles.cardTitleInRow]}>
                Напоминания по умолчанию
              </Text>
              <AppSwitch
                value={settings.remindersEnabled}
                onValueChange={(value) => void handleReminders({ remindersEnabled: value })}
                accessibilityLabel="Напоминания по умолчанию"
              />
            </View>

            <Text style={styles.hint}>
              О приходе денег — чтобы вовремя раскидать по счетам
            </Text>

            <ReminderScheduleRow
              leftLabel="Срок"
              leftValue={defaultDaysLabel}
              onPressLeft={openPrompt}
              leftAccessibilityLabel={`Срок напоминания ${defaultDaysLabel}. Изменить`}
              rightLabel="Время"
              rightValue={settings.reminderTime}
              onPressRight={openTimePicker}
              rightAccessibilityLabel={`Время напоминания ${settings.reminderTime}. Изменить`}
              summaryText={permissionWarning}
              isWarning={permissionDenied}
            />

            {highlightReminders ? (
              <Animated.View
                pointerEvents="none"
                style={[styles.reminderHalo, { opacity: reminderHalo }]}
              />
            ) : null}
          </View>

          <View style={styles.card}>
            <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
            <Text style={styles.cardTitle}>Категории</Text>
            <LinkRow
              title="Управление категориями"
              subtitle={`${categories.length} ${pluralRu(categories.length, ['категория', 'категории', 'категорий'])}`}
              onPress={() => {
                hapticSelection();
                setCategoriesOpen(true);
              }}
              accessibilityLabel="Управление категориями"
            />
          </View>

          <View style={styles.card}>
            <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
            <Text style={styles.cardTitle}>Помощь</Text>
            <LinkRow
              title="Подсказки по интерфейсу"
              subtitle={'Показывает значки «?» на\u00A0кнопках экрана — можно перечитать справку и\u00A0закрыть в\u00A0любой момент'}
              icon={<HelpCircle size={16} color={theme.colors.textSecondary} strokeWidth={2} />}
              onPress={handleTour}
              accessibilityLabel="Подсказки по интерфейсу"
              accessibilityHint={'Показывает значки «?» на\u00A0кнопках экрана — можно перечитать справку и\u00A0закрыть в\u00A0любой момент'}
            />
            <LinkRow
              title="Telegram-канал"
              subtitle="@vesper_log"
              icon={<Send size={16} color={theme.colors.textSecondary} strokeWidth={2} />}
              onPress={() => {
                hapticSelection();
                void Linking.openURL('https://t.me/vesper_log');
              }}
              accessibilityLabel="Telegram-канал @vesper_log"
              accessibilityHint="Открыть канал в Telegram"
            />
          </View>

          <View style={styles.card}>
            <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
            <Text style={styles.cardTitle}>Данные</Text>
            <View style={styles.dataList}>
              <LinkRow
                title="Сохранить резервную копию"
                icon={<Download size={16} color={theme.colors.textSecondary} strokeWidth={2} />}
                onPress={() => void handleExport()}
                style={styles.dataRow}
              />
              <View style={styles.separator} />
              <LinkRow
                title="Восстановить из резервной копии"
                icon={<Upload size={16} color={theme.colors.textSecondary} strokeWidth={2} />}
                onPress={() => setImportOpen(true)}
                style={styles.dataRow}
              />
              <View style={styles.separator} />
              <LinkRow
                title="Очистить локальные данные"
                icon={<Trash2 size={16} color={theme.colors.danger} strokeWidth={2} />}
                danger
                showChevron={false}
                onPress={() => void handleClearData()}
                style={styles.dataRow}
              />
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
          <AnimatedDialog style={[sheetShell(theme, responsive), styles.importCard]}>
            <GlassBackdrop
              tone="sheet"
              radius={theme.sheetRadius}
              corners={responsive.isWide ? 'all' : 'top'}
            />
            <Text style={styles.importTitle}>Восстановить из резервной копии</Text>
            <ScrollView
              style={styles.importBody}
              contentContainerStyle={styles.importBodyContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.hint}>Вставь текст резервной копии. Текущие платежи будут заменены.</Text>
              <AppTextInput
                value={importText}
                onChangeText={(text) => {
                  setImportText(text);
                  setImportError(null);
                }}
                multiline
                placeholder="Текст резервной копии"
                placeholderTextColor={theme.colors.textMuted}
                accessibilityLabel="Текст резервной копии"
                surface={isMono ? 'mono' : 'field'}
                containerStyle={styles.importInputShell}
                style={styles.importInput}
              />
              {importError ? <Text style={styles.error}>{importError}</Text> : null}
            </ScrollView>
            <View style={styles.promptActions}>
              <AppButton
                variant="secondary"
                flex
                label="Отмена"
                onPress={() => setImportOpen(false)}
                legacyStyle={styles.ghostButton}
                legacyTextStyle={styles.ghostText}
                legacyPressedOpacity={0.75}
              />
              <AppButton
                variant="primary"
                flex
                label="Восстановить"
                onPress={handleImport}
                legacyStyle={styles.applyButton}
                legacyTextStyle={styles.applyButtonText}
                legacyPressedOpacity={0.75}
              />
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
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.promptOverlay}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={closePrompt}
            accessibilityRole="button"
            accessibilityLabel="Закрыть"
          />
          <AnimatedDialog style={[sheetFrame(responsive, 360), styles.promptCard]}>
            <Text style={styles.promptTitle}>Срок напоминания</Text>
            <View style={styles.pills}>
              {REMIND_PRESETS.map((preset) => (
                <ChoiceChip
                  key={preset.days}
                  label={preset.label}
                  selected={daysPrompt !== null && Number(daysPrompt.trim()) === preset.days}
                  haptic={false}
                  onPress={() => {
                    closePrompt();
                    void handleReminders({ remindDaysBefore: preset.days });
                  }}
                />
              ))}
            </View>
            <Text style={styles.subLabel}>Свои дни</Text>
            <AppTextInput
              value={daysPrompt ?? ''}
              onChangeText={(text) => {
                setDaysPrompt(text);
                setPromptError(null);
              }}
              placeholder="1–30"
              placeholderTextColor={theme.colors.textMuted}
              keyboardType="number-pad"
              maxLength={2}
              accessibilityLabel="Количество дней"
              accessibilityHint="Своё количество дней от 1 до 30"
              onSubmitEditing={submitPrompt}
              surface={isMono ? 'mono' : 'field'}
              containerStyle={styles.promptInputShell}
              style={styles.promptInput}
            />
            {promptError ? <Text style={styles.error}>{promptError}</Text> : null}
            <View style={styles.promptActions}>
              <AppButton
                variant="secondary"
                flex
                label="Отмена"
                onPress={closePrompt}
                legacyStyle={styles.ghostButton}
                legacyTextStyle={styles.ghostText}
                legacyPressedOpacity={0.75}
              />
              <AppButton
                variant="primary"
                flex
                label="Сохранить"
                onPress={submitPrompt}
                legacyStyle={styles.applyButton}
                legacyTextStyle={styles.applyButtonText}
                legacyPressedOpacity={0.75}
              />
            </View>
          </AnimatedDialog>
        </KeyboardAvoidingView>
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
        cancelLabel="Оставить"
        confirmLabel="Очистить"
        onCancel={() => setClearConfirmOpen(false)}
        onConfirm={() => void confirmClearData()}
      />

      <ConfirmDialog
        visible={pendingImport !== null}
        title="Восстановить из резервной копии?"
        message={
          pendingImport === null
            ? undefined
            : `Текущие платежи, отметки об оплате и суммы будут заменены. Записей в файле: ${pendingImport.payments.length}.`
        }
        cancelLabel="Отмена"
        confirmLabel="Восстановить"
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
      ...cardSurface(theme),
    },
    /** A breathing edge that points the receipt form's hand-off to this card. */
    reminderHalo: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      borderRadius: theme.cardRadius,
      borderWidth: 1.5,
      borderColor: theme.colors.accent,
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
    /** Kraft notebook: room for the 3 px ink backplate behind the active card. */
    themeCardPaperFrame: {
      width: '48.5%',
      position: 'relative',
      paddingRight: 3,
      paddingBottom: 3,
      overflow: 'visible',
    },
    /** Kraft notebook: solid ink duplicate shifted down-right behind the active card. */
    themeCardPaperBackplate: {
      position: 'absolute',
      top: 3,
      left: 3,
      right: 0,
      bottom: 0,
      borderRadius: theme.controlRadius,
      backgroundColor: theme.colors.border,
    },
    /** Kraft notebook: framed paper swatch inside the offset frame. */
    themeCardPaper: {
      width: 'auto',
      alignSelf: 'stretch',
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.fieldFill,
    },
    /** Kraft notebook: active swatch lifts to light paper with an ink checkmark. */
    themeCardPaperActive: {
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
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
    /* ---------- Reminder controls ---------- */
    pills: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    /* ---------- Rows and data list ---------- */
    dataList: {
      marginTop: spacing.xxs,
      borderRadius: theme.controlRadius,
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.fieldEdge,
      backgroundColor: theme.colors.fieldFill,
      overflow: 'hidden',
    },
    /** Grouped data rows keep their inset from the card border. */
    dataRow: {
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.sm,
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
      minHeight: 0,
      padding: spacing.lg,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.fieldEdge,
      backgroundColor:
        theme.variant === 'mono'
          ? theme.colors.monoSheet
          : theme.variant === 'glass'
            ? 'transparent'
            : theme.colors.sheetGlass,
      /* Brand pane: the moon-white sheen of the main cards over the dusk glass. */
      ...(theme.sheetHighlight ? { borderTopColor: theme.sheetHighlight } : {}),
      overflow: 'hidden',
      ...glassBackdropFilter(theme, theme.sheetBackdropBlur),
    },
    importBody: {
      flexShrink: 1,
      minHeight: 0,
    },
    importBodyContent: {
      gap: spacing.sm,
    },
    importTitle: {
      ...typography.headline,
      fontSize: 18,
      color: theme.colors.textPrimary,
    },
    importInputShell: {
      minHeight: 120,
      maxHeight: 220,
      paddingHorizontal: 0,
    },
    importInput: {
      minHeight: 118,
      maxHeight: 218,
      padding: spacing.sm,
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
    promptInputShell: {
      height: 48,
      minHeight: 48,
    },
    promptInput: {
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
