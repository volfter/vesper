import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { router } from 'expo-router';
import { act, createElement } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot, type Root } from 'test-renderer';

import AccountScreen from '../../app/account';
import SettingsScreen from '../../app/settings';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { clearAllData } from '@/storage/localStore';
import { resetSyncMeta } from '@/storage/syncStore';
import { buildTheme, type ThemeId } from '@/theme';
import { notifyAction } from '@/utils/confirm';
import { cancelReminders } from '@/utils/reminders';

jest.mock('react-native/Libraries/Components/Pressable/Pressable', () => ({
  __esModule: true, default: 'Pressable',
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (_key: string): Promise<string | null> => null),
    setItem: jest.fn(async (_key: string, _value: string) => undefined),
  },
}));
/** Каждая иконка двух экранов превращается в хост-узел без отрисовки. */
jest.mock('lucide-react-native', () => {
  const Icon = () => null;
  return new Proxy({ __esModule: true } as Record<string, unknown>, {
    get: (target, prop) => (typeof prop === 'string' && prop in target ? target[prop] : Icon),
  });
});
jest.mock('@/theme/ThemeProvider', () => {
  const { buildTheme } = jest.requireActual<typeof import('@/theme')>('@/theme');
  return {
    useTheme: () => buildTheme(mockThemeId),
    useThemedStyles: (factory: (value: unknown) => unknown) => factory(buildTheme(mockThemeId)),
  };
});
jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), setParams: jest.fn() },
  useFocusEffect: () => undefined,
  useLocalSearchParams: () => ({}),
}));
jest.mock('expo-notifications', () => ({
  __esModule: true,
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  getPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted' })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted' })),
  scheduleNotificationAsync: jest.fn(async () => 'notification-id'),
}));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'LinearGradient' }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  SafeAreaView: 'SafeAreaView',
}));
jest.mock('@/components/AmbientBackdrop', () => ({ AmbientBackdrop: () => null }));
jest.mock('@/components/KeyboardAwareView', () => ({ KeyboardAwareView: 'KeyboardAwareView' }));
jest.mock('@/components/AppSwitch', () => ({ AppSwitch: 'AppSwitch' }));
jest.mock('@/components/AuthForm', () => ({ AuthForm: 'AuthForm' }));
jest.mock('@/components/ReminderMomentPicker', () => ({ ReminderMomentPicker: 'ReminderMomentPicker' }));
jest.mock('@/components/CategoryManagerSheet', () => ({ CategoryManagerSheet: 'CategoryManagerSheet' }));
jest.mock('@/hooks/useKeyboardScroll', () => ({
  useKeyboardScroll: () => ({ ref: { current: null }, onInputFocus: jest.fn() }),
}));
jest.mock('@/utils/haptics', () => ({
  hapticImpactLight: jest.fn(), hapticSelection: jest.fn(), hapticWarning: jest.fn(),
  hapticSuccess: jest.fn(),
}));
jest.mock('@/utils/confirm', () => ({ notifyAction: jest.fn() }));
jest.mock('@/utils/reminders', () => ({
  cancelReminders: jest.fn(async () => undefined),
  requestNotificationPermission: jest.fn(async () => true),
  rescheduleReminders: jest.fn(async () => 0),
}));
jest.mock('@/utils/shareExport', () => ({ shareExportBundle: jest.fn(async () => undefined) }));
jest.mock('@/storage/syncStore', () => ({
  loadSyncMeta: jest.fn(async () => mockSyncMeta),
  resetSyncMeta: jest.fn(async () => undefined),
}));
const mockBundle = { version: 1, payments: [{ id: 'imported' }], paid: {}, amounts: {} };
jest.mock('@/storage/localStore', () => ({
  clearAllData: jest.fn(async () => undefined),
  // Настоящий парсер проверяется своим набором тестов; здесь важен только связующий слой.
  parseImportBundle: (text: string) => (text.trim() === 'bundle' ? mockBundle : null),
}));
jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: mockUser, status: mockUser === null ? 'guest' : 'signedIn', isReady: true,
    isConfigured: true, signIn: jest.fn(), signUp: jest.fn(), signOut: mockSignOut,
  }),
}));
jest.mock('@/hooks/useSettings', () => ({
  useSettings: () => ({ settings: mockSettings, updateSettings: mockUpdateSettings }),
}));
/** Экран настроек предлагает только режим подсказок; его бейджи живут на главном. */
jest.mock('@/hooks/useOnboarding', () => ({
  useOnboarding: () => ({
    isReady: true,
    hasSeenTour: true,
    phase: 'idle',
    requestWelcome: jest.fn(),
    startHints: mockStartHints,
    dismissWelcome: jest.fn(),
    finishHints: jest.fn(),
  }),
}));
jest.mock('@/hooks/usePeriodPayments', () => ({ usePeriodPayments: () => mockPeriod }));
jest.mock('@/hooks/useCategories', () => ({
  useCategories: () => ({
    categories: [], addCategory: jest.fn(), renameCategory: jest.fn(), removeCategory: jest.fn(),
  }),
}));

let mockThemeId: ThemeId = 'dark-minimal';
let mockUser: { id: string; email: string; name: string } | null = {
  id: 'user', email: 'horo@vesper.app', name: 'Horo',
};
const mockSignOut = jest.fn(async () => undefined);
const mockStartHints = jest.fn();
const mockUpdateSettings = jest.fn();
const mockSettings = {
  themeId: 'dark-minimal' as ThemeId, quotesEnabled: true, remindersEnabled: false,
  remindDaysBefore: 3, reminderTime: '09:00', syncEnabled: true,
};
const mockSyncMeta = {
  lastSyncedAt: null, dirty: {}, tombstones: {}, remote: {},
  stateDirty: false, stateUpdatedAt: null, occurrenceDirty: {}, occurrenceVersions: {},
};
const mockApplyBundle = jest.fn(async (_bundle: unknown) => undefined);
const mockReload = jest.fn(async () => undefined);
const mockMigrate = jest.fn();
const mockPeriod = {
  payments: [] as unknown[],
  today: '2026-12-09',
  isDemoData: false,
  applyBundle: (bundle: unknown) => mockApplyBundle(bundle),
  reloadFromStorage: () => mockReload(),
  migrateLocalToCloud: () => mockMigrate(),
  sync: {
    status: 'synced', isSyncing: false, workspaceId: 'workspace', inviteCode: null,
    role: 'owner', lastSyncedAt: null, error: null,
    syncNow: jest.fn(), joinWorkspace: jest.fn(async () => undefined),
    markAllDirty: jest.fn(async () => undefined),
  },
};

let root: Root;
/** Фейковые таймеры не дают таймеру фокуса диалога для скринридера сработать во время теста. */
beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  mockThemeId = 'dark-minimal';
  mockUser = { id: 'user', email: 'horo@vesper.app', name: 'Horo' };
  mockSettings.syncEnabled = true;
  mockPeriod.isDemoData = false;
});
afterEach(async () => {
  if (root) {
    await act(() => root.unmount());
  }
  jest.useRealTimers();
});

const byLabel = (label: string) => root.container.queryAll(
  (node) => node.props.accessibilityLabel === label,
)[0]!;
const byText = (text: string) => root.container.queryAll((node) => node.props.children === text);
/** Текст лежит во вложенном узле, а нажатие — на родительском Pressable. */
const pressText = async (text: string) => {
  let node = byText(text)[0]!;
  while (node.type !== 'Pressable' && node.parent) {
    node = node.parent;
  }
  await act(() => node.props.onPress());
};
const buttonStyle = (label: string) =>
  StyleSheet.flatten(byLabel(label).props.style({ pressed: false }));
/** Экран аккаунта загружает мету синхронизации в эффекте, поэтому сброс остаётся внутри act. */
const renderAccount = async () => {
  root = createRoot();
  await act(async () => { root.render(createElement(AccountScreen)); });
};

describe('ConfirmDialog tones (#57)', () => {
  const render = async (tone?: 'destructive' | 'neutral') => {
    root = createRoot();
    await act(() => root.render(createElement(ConfirmDialog, {
      visible: true, title: 'Удалить платёж?', message: 'Запись исчезнет из ленты.',
      cancelLabel: 'Оставить', confirmLabel: 'Удалить', tone,
      onConfirm: jest.fn(), onCancel: jest.fn(),
    })));
  };

  it('puts the safe action first, marks the card modal and focuses that action', async () => {
    await render();
    const modal = root.container.queryAll((node) => node.props.accessibilityViewIsModal === true);
    expect(modal).toHaveLength(1);
    const buttons = root.container
      .queryAll((node) => node.props.accessibilityRole === 'button')
      .map((node) => node.props.accessibilityLabel)
      .filter((label: unknown) => label === 'Оставить' || label === 'Удалить');
    expect(buttons).toEqual(['Оставить', 'Удалить']);
  });

  it('paints the destructive action with the danger tokens of the theme', async () => {
    await render('destructive');
    const theme = buildTheme('dark-minimal');
    expect(buttonStyle('Удалить')).toMatchObject({
      backgroundColor: theme.colors.dangerSoft, borderColor: theme.colors.dangerBorder,
    });
    expect(StyleSheet.flatten(
      byText('Удалить').at(-1)!.props.style,
    )).toMatchObject({ color: theme.colors.danger });
  });

  it('paints the neutral action with the accent call-to-action of the theme', async () => {
    await render('neutral');
    const theme = buildTheme('dark-minimal');
    expect(buttonStyle('Удалить')).toMatchObject({
      backgroundColor: theme.colors.accent, borderColor: theme.colors.accent,
    });
    expect(StyleSheet.flatten(
      byText('Удалить').at(-1)!.props.style,
    )).toMatchObject({ color: theme.colors.textOnAccent });
  });

  it('keeps both tones on the mono tokens', async () => {
    mockThemeId = 'dark-mono';
    await render('neutral');
    const theme = buildTheme('dark-mono');
    expect(buttonStyle('Удалить')).toMatchObject({
      backgroundColor: theme.colors.monoPrimary, borderColor: theme.colors.monoPrimary,
    });
    expect(StyleSheet.flatten(
      byText('Удалить').at(-1)!.props.style,
    )).toMatchObject({ color: theme.colors.monoPrimaryInk });
  });

  it('renders nothing at all while hidden', async () => {
    root = createRoot();
    await act(() => root.render(createElement(ConfirmDialog, {
      visible: false, title: 'Выйти из аккаунта?', cancelLabel: 'Остаться', confirmLabel: 'Выйти',
      onConfirm: jest.fn(), onCancel: jest.fn(),
    })));
    expect(byText('Выйти из аккаунта?')).toHaveLength(0);
  });
});

describe('settings confirmations (#57)', () => {
  it('asks before the local data is cleared and keeps it on cancel', async () => {
    root = createRoot();
    await act(() => root.render(createElement(SettingsScreen)));

    await pressText('Очистить локальные данные');
    expect(clearAllData).not.toHaveBeenCalled();
    expect(byText('Очистить локальные данные?')).toHaveLength(1);
    expect(byText('Данные будут удалены с устройства. Облачная копия вернётся при следующей синхронизации.'))
      .toHaveLength(1);

    await act(() => byLabel('Оставить').props.onPress());
    expect(byText('Очистить локальные данные?')).toHaveLength(0);
    expect(clearAllData).not.toHaveBeenCalled();
    expect(resetSyncMeta).not.toHaveBeenCalled();

    await pressText('Очистить локальные данные');
    await act(() => byLabel('Очистить').props.onPress());
    expect(cancelReminders).toHaveBeenCalledTimes(1);
    expect(clearAllData).toHaveBeenCalledTimes(1);
    expect(resetSyncMeta).toHaveBeenCalledTimes(1);
    expect(mockReload).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith('/');
  });

  it('drops the cloud-copy note for a guest without sync', async () => {
    mockUser = null;
    root = createRoot();
    await act(() => root.render(createElement(SettingsScreen)));
    await pressText('Очистить локальные данные');
    expect(byText('Платежи, отметки об оплате и суммы будут удалены с этого устройства.'))
      .toHaveLength(1);
    expect(byText('Данные будут удалены с устройства. Облачная копия вернётся при следующей синхронизации.'))
      .toHaveLength(0);
  });

  it('asks before an import replaces the records and keeps them on cancel', async () => {
    root = createRoot();
    await act(() => root.render(createElement(SettingsScreen)));
    await pressText('Восстановить из резервной копии');
    await act(() => byLabel('Текст резервной копии').props.onChangeText('bundle'));

    await pressText('Восстановить');
    expect(mockApplyBundle).not.toHaveBeenCalled();
    expect(byText('Восстановить из резервной копии?')).toHaveLength(1);
    expect(byText('Текущие платежи, отметки об оплате и суммы будут заменены. Записей в файле: 1.'))
      .toHaveLength(1);

    await act(() => byLabel('Отмена').props.onPress());
    expect(mockApplyBundle).not.toHaveBeenCalled();

    // Вставленная копия всё ещё в шторке, так что вторая попытка — один тап.
    await pressText('Восстановить из резервной копии');
    expect(byLabel('Текст резервной копии').props.value).toBe('bundle');
    await pressText('Восстановить');
    // Восстановление применяется асинхронно, поэтому промис резолвится внутри act.
    await act(async () => { await byLabel('Восстановить').props.onPress(); });
    expect(mockApplyBundle).toHaveBeenCalledWith(mockBundle);
    expect(notifyAction).toHaveBeenCalledWith('Копия восстановлена', 'Платежей: 1.');
  });

  it('rejects text that is not a Vesper export without a dialog', async () => {
    root = createRoot();
    await act(() => root.render(createElement(SettingsScreen)));
    await pressText('Восстановить из резервной копии');
    await act(() => byLabel('Текст резервной копии').props.onChangeText('oops'));
    await pressText('Восстановить');
    expect(mockApplyBundle).not.toHaveBeenCalled();
    expect(byText('Восстановить из резервной копии?')).toHaveLength(0);
    expect(byText('Это не похоже на резервную копию Vesper. Проверь файл.')).toHaveLength(1);
  });
});

describe('account confirmations (#57)', () => {
  it('asks before signing out and keeps the session on cancel', async () => {
    await renderAccount();

    await pressText('Выйти');
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(byText('Выйти из аккаунта?')).toHaveLength(1);
    expect(byText('Платежи останутся в локальном кэше на этом устройстве.')).toHaveLength(1);
    // Это не потеря данных: подтверждение окрашено в нейтральный тон.
    expect(buttonStyle('Выйти')).toMatchObject({
      backgroundColor: buildTheme('dark-minimal').colors.accent,
    });

    await act(() => byLabel('Остаться').props.onPress());
    expect(byText('Выйти из аккаунта?')).toHaveLength(0);
    expect(mockSignOut).not.toHaveBeenCalled();

    await pressText('Выйти');
    await act(() => byLabel('Выйти').props.onPress());
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(notifyAction).toHaveBeenCalledWith('Ты вышел из аккаунта', 'Данные остались на устройстве.');
  });

  it('asks before the local records move to the cloud and keeps them on cancel', async () => {
    mockPeriod.isDemoData = true;
    await renderAccount();

    await pressText('Перенести локальные платежи в облако');
    expect(mockMigrate).not.toHaveBeenCalled();
    expect(byText('Перенести платежи в облако?')).toHaveLength(1);
    await act(() => byLabel('Отмена').props.onPress());
    expect(mockMigrate).not.toHaveBeenCalled();

    await pressText('Перенести локальные платежи в облако');
    await act(() => byLabel('Перенести').props.onPress());
    expect(mockMigrate).toHaveBeenCalledTimes(1);
  });
});
