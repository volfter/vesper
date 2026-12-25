import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { act, createElement, isValidElement, useState, type ReactNode, type Ref } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { createRoot, type Root } from 'test-renderer';

import AllPaymentsScreen from '../../app/payments';
import { AppHeader } from '@/components/AppHeader';
import { AuthForm } from '@/components/AuthForm';
import { CategoryPickerSheet } from '@/components/CategoryPickerSheet';
import { CategoryTabs } from '@/components/CategoryTabs';
import { PaymentRow } from '@/components/PaymentRow';
import { PeriodSheet } from '@/components/PeriodSheet';
import { PeriodSummaryBar } from '@/components/PeriodSummaryBar';
import { CalculatorSheet } from '@/components/CalculatorSheet';
import { PeriodStatsCard } from '@/components/PeriodStatsCard';
import { UnpricedSheet } from '@/components/UnpricedSheet';
import { IncomeFormSheet } from '@/components/IncomeFormSheet';
import { OccurrenceAmountModal } from '@/components/OccurrenceAmountModal';
import { PaymentFormSheet } from '@/components/PaymentFormSheet';
import { PaymentsPanel } from '@/components/PaymentsPanel';
import { ReminderMomentPicker } from '@/components/ReminderMomentPicker';
import type { SyncStatus } from '@/hooks/usePaymentSync';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '@/storage/settingsStore';
import { buildTheme, isThemeId, THEME_IDS, THEME_META, type ThemeId } from '@/theme';
import type { Currency, Payment, PaymentFormValues } from '@/types';
import { scheduleDueDates, schedulePayments, summarizeOccurrences, toISODate } from '@/utils/dateEngine';
import { CURRENCY_PRESETS, formatDateInput, formatDayMonth, formatDayMonthLong, formatMoney, formatPaymentAmount, formatScheduleLabel } from '@/utils/format';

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
jest.mock('lucide-react-native', () => ({
  Trash2: () => null, X: () => null, Pencil: () => null, Settings: () => null,
  Lock: () => null, Mail: () => null, ChevronLeft: 'ChevronLeft', Pause: () => null,
  Play: () => null, Search: () => null, Wallet: () => null, Check: 'Check',
  LogIn: 'LogIn', Cloud: 'Cloud', CloudOff: 'CloudOff',
  Calendar: 'Calendar', CalendarDays: 'CalendarDays', Calculator: 'Calculator', BarChart2: 'BarChart2',
  ChevronRight: 'ChevronRight', Plus: 'Plus',
  ChevronDown: 'ChevronDown', ChevronUp: () => null, Copy: () => null,
  Coins: () => null, Clock: () => null, Info: 'Info',
  MoreVertical: () => null,
}));
// Точка входа Reanimated поднимает нативный модуль Worklets, который jest не
// загружает; строке нужны только хуки и хост `Animated.View`.
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: <T,>(component: T): T => component },
    useSharedValue: <T,>(init: T) => {
      // Повторяет настоящий handle: `value` и пара `get`/`set`, которой пользуются строки.
      const shared = {
        value: init,
        get: () => shared.value,
        set: (next: T) => {
          shared.value = next;
        },
      };
      return shared;
    },
    useAnimatedStyle: <T,>(factory: () => T): T => factory(),
    withTiming: <T,>(value: T): T => value,
    withDelay: <T,>(_delay: number, animation: T): T => animation,
    withSequence: () => 0,
    cancelAnimation: () => undefined,
  };
});
// Свайп-полоса тянет нативные модули Reanimated и Worklets; тесты читают
// только дерево самой строки, так что оболочка заменена простым хостом.
jest.mock('react-native-gesture-handler/ReanimatedSwipeable', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const progress = { value: 0 };
  // React 19 передаёт `ref` в функциональный компонент обычным пропсом.
  const Swipeable = (props: {
    ref?: Ref<unknown>;
    children?: ReactNode;
    onSwipeableClose?: () => void;
    renderLeftActions?: (progress: unknown, translation: unknown, api: unknown) => ReactNode;
    renderRightActions?: (progress: unknown, translation: unknown, api: unknown) => ReactNode;
  }) => {
    // `close()` вызывается на событии конца закрытия, как и в настоящей полосе.
    React.useImperativeHandle(props.ref, () => ({
      close: () => props.onSwipeableClose?.(),
      openLeft() {},
      openRight() {},
      reset() {},
    }));
    const methods = { close() {}, openLeft() {}, openRight() {}, reset() {} };
    return React.createElement(
      View,
      { testID: 'swipeable' },
      props.renderLeftActions?.(progress, progress, methods),
      props.renderRightActions?.(progress, progress, methods),
      props.children,
    );
  };
  return {
    __esModule: true,
    default: Swipeable,
    SwipeDirection: { LEFT: 'left', RIGHT: 'right' },
  };
});
// Шторки импортируют планировщик напоминаний, поэтому нативный модуль заменяем
// заглушкой, чтобы expo-notifications не печатал предупреждение Expo Go в каждом тесте.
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
jest.mock('@/theme/ThemeProvider', () => {
  const { buildTheme } = jest.requireActual<typeof import('@/theme')>('@/theme');
  return {
    useTheme: () => buildTheme(mockThemeId),
    useThemedStyles: (factory: (value: unknown) => unknown) => factory(buildTheme(mockThemeId)),
  };
});
jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ isConfigured: true, signIn: async () => undefined, signUp: async () => ({ needsConfirmation: false }) }),
}));
jest.mock('@/components/SegmentedControl', () => ({
  ...jest.requireActual<typeof import('@/components/SegmentedControl')>('@/components/SegmentedControl'),
  SegmentedControl: 'SegmentedControl',
}));
jest.mock('expo-router', () => ({
  router: { setParams: jest.fn() }, useLocalSearchParams: () => mockRoute,
}));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'LinearGradient' }));
jest.mock('@/hooks/usePeriodPayments', () => ({ usePeriodPayments: () => mockPeriod }));
jest.mock('@/hooks/useCategories', () => ({ useCategories: () => ({ categories: [] }) }));
jest.mock('@/components/AmbientBackdrop', () => ({ AmbientBackdrop: () => null }));
jest.mock('@/components/AddEntryFab', () => ({ AddEntryFab: 'AddEntryFab' }));
jest.mock('@/components/UndoSnackbar', () => ({ UndoSnackbar: 'UndoSnackbar' }));
jest.mock('@/hooks/useSettings', () => ({
  useSettings: () => ({
    settings: { themeId: mockThemeId, remindDaysBefore: 3, reminderTime: '09:00' },
    updateSettings: (patch: unknown) => mockUpdateSettings(patch),
  }),
}));
jest.mock('@/hooks/useKeyboardScroll', () => ({
  useKeyboardScroll: () => ({ ref: { current: null }, onInputFocus: jest.fn() }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  SafeAreaView: 'SafeAreaView',
}));
jest.mock('@/components/DateField', () => ({ DateField: 'DateField' }));
jest.mock('@/components/RepeatStepFields', () => ({ RepeatStepFields: 'RepeatStepFields' }));
jest.mock('@/components/ConfirmDialog', () => ({ ConfirmDialog: 'ConfirmDialog' }));
jest.mock('@/components/GlassSurface', () => ({ GlassBackdrop: () => null }));
jest.mock('@/utils/haptics', () => ({
  hapticImpactLight: jest.fn(), hapticSelection: jest.fn(), hapticWarning: jest.fn(),
  hapticSuccess: jest.fn(),
}));

const payment: Payment = {
  id: 'entry', workspaceId: 'workspace', userId: 'user', kind: 'income',
  title: 'Salary', amount: 1000, currency: 'USD', variance: null, isApproximate: false,
  scheduleType: 'monthly_date', intervalValue: 1, intervalUnit: 'month', dayOfMonth: 31,
  startDate: '2026-02-28', endDate: '2027-12-31', isActive: false,
  remindOnDate: true, remindEnabled: true, remindDaysBefore: 7,
  updatedAt: '2026-12-01T00:00:00.000Z',
};
let mockThemeId: ThemeId = 'dark-minimal';
/** Компактная ссылка в блоке напоминаний включает общий переключатель. */
const mockUpdateSettings = jest.fn();
const mockRoute: { kind?: string } = {};
const mockPeriod = {
  today: '2026-12-09', payments: [] as Payment[], savePayment: jest.fn(),
  deletePayment: jest.fn((id: string) => ({ payment: { ...payment, id }, paid: {}, amounts: {} })),
  restorePayment: jest.fn(),
  sync: { status: 'synced' },
};
/** Пропсы заголовка периода для каждого рендера карточки статистики. */
const periodHeader = {
  startDate: '2026-12-09', endDate: '2026-12-22', days: 14, isDayFiltered: false,
  onEditPeriod: jest.fn(), onOpenCalendar: jest.fn(), onOpenCalculator: jest.fn(),
  onOpenStats: jest.fn(),
};
beforeEach(() => {
  jest.clearAllMocks();
  mockThemeId = 'dark-minimal';
  mockRoute.kind = undefined;
  mockPeriod.payments = [];
});
let root: Root;
const byType = (type: string) => root.container.queryAll((node) => node.type === type)[0]!;
const byLabel = (label: string) => root.container.queryAll((node) => node.props.accessibilityLabel === label)[0]!;
/** На одном экране может быть несколько диалогов, поэтому ищем их по заголовку. */
const dialog = (title: string) => root.container.queryAll(
  (node) => node.type === 'ConfirmDialog' && node.props.title === title,
)[0]!;
afterEach(async () => { if (root) await act(() => root.unmount()); });

async function selectCurrency(label: string, currency: Currency) {
  const current = byLabel(label).props.accessibilityValue.text;
  expect(byLabel(label).props.accessibilityState.expanded).toBe(false);
  await act(() => byLabel(label).props.onPress());
  expect(byLabel(label).props.accessibilityState.expanded).toBe(true);
  for (const preset of CURRENCY_PRESETS) {
    expect(byLabel(preset.label).props.accessibilityState.selected).toBe(preset.value === current);
  }
  const preset = CURRENCY_PRESETS.find((option) => option.value === currency)!;
  await act(() => byLabel(preset.label).props.onPress());
  expect(byLabel(label).props.accessibilityValue.text).toBe(currency);
  expect(byLabel(label).props.accessibilityState.expanded).toBe(false);
  expect(byLabel(preset.label).props.disabled).toBe(true);
}

async function income(initialIncome: Payment | null = payment) {
  const onClose = jest.fn();
  const onSubmit = jest.fn();
  root = createRoot();
  await act(() => root.render(createElement(IncomeFormSheet, {
    initialIncome, defaultDate: '2026-12-09', onClose, onSubmit, onDelete: null,
  })));
  return { onClose, onSubmit };
}

describe('Vesper theme', () => {
  it('registers the brand palette first among the dark themes and as the default', () => {
    expect(THEME_META[0]?.id).toBe('vesper');
    expect(THEME_META.filter((meta) => meta.group === 'Тёмные').map((meta) => meta.name)).toEqual([
      'Vesper', 'Обсидиан', 'Ночь', 'B&W', 'BWR',
    ]);
    expect(THEME_META.find((meta) => meta.id === 'vesper')).toMatchObject({
      name: 'Vesper', group: 'Тёмные', isDark: true,
      /** Страница, карточка, золотой акцент и маркер цвета сумеречного индиго. */
      preview: {
        background: '#0C101D', surface: '#182034', accent: '#D4984A', paid: '#8B98D8',
      },
    });
    expect(THEME_IDS.filter((id) => id === 'vesper')).toHaveLength(1);
    expect(DEFAULT_SETTINGS.themeId).toBe('vesper');
    expect(buildTheme().id).toBe('vesper');
  });

  it('builds the sapphire night palette on evening glass with amber accents', () => {
    const theme = buildTheme('vesper');
    expect(theme).toMatchObject({
      variant: 'minimal', isDark: true, borderWidth: 1,
      cardRadius: 20, controlRadius: 14, checkSize: 22, checkRadius: 999,
      /** Веб-стекло: векторные ленты размываются в чистый оттенок под каждой плашкой. */
      cardBackdropBlur: 12, backdropSaturate: 165,
      cardHighlight: 'rgba(255, 255, 255, 0.22)',
      backdropGradient: null,
      /** Ореол приглушённой янтарной звезды и полоса оплаченного от коралла к янтарю. */
      progressRamp: ['#F28B66', '#D4984A'],
      accentGlow: 'rgba(212, 152, 74, 0.45)',
      gradients: {
        /** Галочка оплаченного остаётся сплошным янтарным диском, без градиента. */
        paid: ['#D4984A', '#D4984A'],
      },
      colors: {
        background: '#0C101D', surface: 'rgba(14, 19, 34, 0.66)',
        surfaceAlt: 'rgba(24, 33, 58, 0.56)',
        border: 'rgba(148, 175, 230, 0.14)', borderSubtle: 'rgba(148, 175, 230, 0.08)',
        textPrimary: '#F3F1ED', textSecondary: '#C2CADB', textMuted: '#98A4BE',
        textOnAccent: '#111625', accent: '#D4984A', sparkle: '#D4984A',
        sparkleSoft: '#8B98D8', paid: '#5BB5A2', rowAccent: '#8B98D8',
        rowSettledAccent: '#5BB5A2',
        checkboxBorder: '#647294', checkboxChecked: '#D4984A', checkboxCheck: '#111625',
        progressFill: '#D4984A', progressTrack: 'rgba(243, 241, 237, 0.10)',
        switchTrackOn: '#D4984A', switchTrackOff: '#202B45',
        switchThumbOn: '#111625', switchThumbOff: '#9AA6C4',
        headerPlate: 'rgba(14, 19, 34, 0.66)',
        headerPlateBorder: 'rgba(148, 175, 230, 0.14)',
        sheetSurface: '#13192B', inputFill: 'rgba(24, 33, 58, 0.52)',
        overdueSurface: 'rgba(224, 82, 99, 0.14)',
        overdueBadgeSurface: 'rgba(224, 82, 99, 0.16)',
        overdueBorder: 'rgba(224, 82, 99, 0.34)',
        overdueAccent: '#E05263', overdueText: '#E05263',
      },
    });
  });

  it('paints the evening scene behind the cards and only for this theme', () => {
    expect(buildTheme('dark-minimal').backdropScene).toBeNull();
    expect(buildTheme('dark-minimal').accentGlow).toBeNull();
    const scene = buildTheme('vesper').backdropScene;
    expect(scene).toMatchObject({
      base: '#0C101D',
      /** В списке остаётся лишь лёгкий оттенок индиго, а ленты живут выше. */
      orbs: [{ color: '#312E81', opacity: 0.14 }],
    });
    const ribbons = scene!.ribbons ?? [];
    /** Росчерк-лента убран: Vesper теперь держится на дугах и угловых акцентах. */
    expect(ribbons).toHaveLength(0);
    /** Каждая дуга берёт полярное сияние: свечение, ореол и один более светлый контур. */
    expect(scene!.neon).toEqual({
      halo: ['#F59E0B', '#F43F5E', '#4F46E5'],
      glow: ['#F59E0B', '#F43F5E', '#4F46E5'],
      core: ['#FBBF24', '#FB7185', '#818CF8'],
      shadow: 'drop-shadow(0 0 8px rgba(245, 158, 11, 0.25))',
    });
    expect(buildTheme('dark-glass').backdropScene?.ribbons).toBeUndefined();
    /** Светится только брендовая тема: матовая сцена остаётся только со светящимися шарами. */
    expect(buildTheme('dark-glass').backdropScene?.neon).toBeUndefined();
  });

  it('paints the paid bar as a coral-to-amber ramp under a halo', async () => {
    mockThemeId = 'vesper';
    root = createRoot();
    await act(() => root.render(createElement(PeriodStatsCard, {
      ...periodHeader,
      summary: summarizeOccurrences([], '2026-12-09'),
      periodIncome: { totals: {} },
      nextIncome: null, lastIncome: null,
      onAddIncome: jest.fn(), onViewIncomes: jest.fn(), onOpenUnpriced: jest.fn(),
    })));
    const bars = root.container.queryAll((node) => node.type === 'LinearGradient');
    expect(bars).toHaveLength(1);
    expect(bars[0]!.props).toMatchObject({
      colors: ['#F28B66', '#D4984A'],
      start: { x: 0, y: 0.5 },
      end: { x: 1, y: 0.5 },
    });
    /** Внутри карточки градиент не рисуется: цвет приходит от сцены. */
    expect(root.container.queryAll((node) =>
      StyleSheet.flatten(node.props.style)?.boxShadow === '0 0 12px rgba(212, 152, 74, 0.45)'))
      .toHaveLength(1);
  });

  it('keeps other palettes on a flat bar and a solid page plate', async () => {
    mockThemeId = 'light-minimal';
    root = createRoot();
    await act(() => root.render(createElement(PeriodStatsCard, {
      ...periodHeader,
      summary: summarizeOccurrences([], '2026-12-09'),
      periodIncome: { totals: {} },
      nextIncome: null, lastIncome: null,
      onAddIncome: jest.fn(), onViewIncomes: jest.fn(), onOpenUnpriced: jest.fn(),
    })));
    expect(root.container.queryAll((node) => node.type === 'LinearGradient')).toHaveLength(0);
  });

  it('gives Obsidian an icy logo star, bevelled plates and a cold card wash', async () => {
    const theme = buildTheme('dark-minimal');
    expect(theme).toMatchObject({
      cardGlow: ['rgba(56, 189, 248, 0.08)', 'rgba(20, 21, 23, 0)'],
      controlGlow: null,
      colors: {
        sparkle: '#38BDF8', sparkleSoft: '#7DD3FC',
        headerPlate: '#111214', headerPlateBorder: '#3A3E45',
        cardTopHighlight: 'rgba(255, 255, 255, 0.10)',
        wellFill: '#1B1E24', wellEdge: '#313540',
        fieldFill: '#1B1E24', fieldEdge: '#313540',
        chipSurface: '#1B1E24', chipBorder: '#313540',
        chipActiveSurface: 'rgba(56, 189, 248, 0.12)',
        chipActiveBorder: '#38BDF8',
        chipActiveText: '#7DD3FC',
      },
    });
    root = createRoot();
    await act(() => root.render(createElement(PeriodStatsCard, {
      ...periodHeader,
      summary: summarizeOccurrences([], '2026-12-09'),
      periodIncome: { totals: {} },
      nextIncome: null, lastIncome: null,
      onAddIncome: jest.fn(), onViewIncomes: jest.fn(), onOpenUnpriced: jest.fn(),
    })));
    const glows = root.container.queryAll((node) => node.type === 'LinearGradient');
    expect(glows).toHaveLength(3);
    for (const glow of glows) {
      expect(glow.props.colors).toEqual(['rgba(56, 189, 248, 0.08)', 'rgba(20, 21, 23, 0)']);
    }
    const bevelled = root.container.queryAll((node) => {
      const style = typeof node.props.style === 'function'
        ? node.props.style({ pressed: false })
        : node.props.style;
      return StyleSheet.flatten(style)?.borderTopColor === 'rgba(255, 255, 255, 0.10)';
    });
    expect(bevelled).toHaveLength(3);
  });

  it('draws the Obsidian progress rail as a recessed instrument scale', async () => {
    const entry = { ...payment, kind: 'expense' as const, amount: 100, currency: 'RUB' as const, isActive: true };
    const row = (id: string, isPaid: boolean) => ({
      payment: entry,
      occurrence: {
        id, paymentId: entry.id, dueDate: '2026-12-09', actualAmount: null,
        isPaid, paidAt: isPaid ? '2026-12-09T10:00:00.000Z' : null,
      },
    });
    root = createRoot();
    await act(() => root.render(createElement(PeriodStatsCard, {
      ...periodHeader,
      summary: summarizeOccurrences([row('paid', true), row('open', false)], '2026-12-09'),
      periodIncome: { totals: {} },
      nextIncome: null, lastIncome: null,
      onAddIncome: jest.fn(), onViewIncomes: jest.fn(), onOpenUnpriced: jest.fn(),
    })));
    const track = root.container.queryAll((node) => {
      const style = StyleSheet.flatten(node.props.style);
      return style?.height === 6 && style?.borderRadius === 3 && style?.backgroundColor === '#1B1E24';
    })[0]!;
    const trackStyle = StyleSheet.flatten(track.props.style);
    expect(trackStyle).toMatchObject({
      height: 6, borderRadius: 3, borderWidth: 1, borderColor: '#313540', backgroundColor: '#1B1E24',
    });
    expect(trackStyle.boxShadow).toBeUndefined();
    expect(trackStyle.shadowColor).toBeUndefined();
    const marks = root.container.queryAll((node) => {
      const style = StyleSheet.flatten(node.props.style);
      return style?.width === 1 && style?.height === '100%' && style?.backgroundColor === '#313540';
    });
    expect(marks.map((node) => StyleSheet.flatten(node.props.style).left)).toEqual([
      '25%', '50%', '75%',
    ]);
    const cursors = root.container.queryAll((node) => {
      const style = StyleSheet.flatten(node.props.style);
      return style?.width === 2 && style?.height === '100%' && style?.backgroundColor === '#7DD3FC';
    });
    expect(cursors).toHaveLength(1);
    expect(StyleSheet.flatten(cursors[0]!.props.style).left).toBe('50%');
  });
});

describe('Vellum theme', () => {
  it('registers one light preview and builds every palette with complete tokens', () => {
    const meta = THEME_META.find((candidate) => candidate.id === 'vellum');
    expect(meta).toMatchObject({
      name: 'Vellum', group: 'Светлые', isDark: false,
      preview: { background: '#F6F4EF', surface: '#FFFFFF', accent: '#C88A2B', paid: '#3C7462' },
    });
    expect(THEME_IDS.filter((id) => id === 'vellum')).toHaveLength(1);
    expect(isThemeId('vellum')).toBe(true);
    expect(isThemeId('unknown')).toBe(false);
    for (const id of THEME_IDS) {
      const theme = buildTheme(id);
      expect(theme.id).toBe(id);
      expect(Object.keys(theme.colors)).toEqual(Object.keys(buildTheme().colors));
      expect(Object.values(theme.colors).every((color) => typeof color === 'string' && !color.includes('NaN'))).toBe(true);
    }
  });

  it('uses paper surfaces, graphite overdue cues, flat green checks and no glow', () => {
    const theme = buildTheme('vellum');
    expect(theme).toMatchObject({
      variant: 'vellum', isDark: false, borderWidth: 1, overdueBorderWidth: 1,
      backdropGradient: null, backdropScene: null, cardHighlight: null,
      cardBackdropBlur: 0, sheetBackdropBlur: 0,
      gradients: { accent: ['#3C7462', '#3C7462'], paid: ['#3C7462', '#3C7462'] },
      shadows: { card: { elevation: 0, shadowOpacity: 0 }, pill: { elevation: 0, shadowOpacity: 0 } },
      colors: {
        background: '#F6F4EF', surface: '#FFFFFF', surfaceAlt: '#EFECE4',
        border: '#E4DFD4', borderSubtle: 'rgba(31, 33, 36, 0.08)',
        textPrimary: '#1C1E21', textSecondary: '#6A6762', textMuted: '#9B968E',
        headerIcon: '#1C1E21', paid: '#3C7462', positive: '#3C7462', warning: '#C88A2B',
        dangerBadgeSurface: '#E4E3D7', dangerBadgeText: '#1C1E21', overdueSurface: '#FFFFFF',
        checkboxBorder: '#6A6762', checkboxChecked: '#3C7462', checkboxCheck: '#FFFFFF',
        sheetSurface: '#FFFFFF', controlFill: '#EFECE4', controlEdge: '#E4DFD4', chipBorder: '#E4DFD4',
      },
    });
    const minimal = buildTheme('light-minimal');
    for (const key of ['cardRadius', 'controlRadius', 'sheetRadius'] as const) {
      expect(theme[key]).toBe(minimal[key]);
    }
    /** Крафтовый блокнот держит чёткие чернильные обводки 1.5 px, а веленевая — 1 px. */
    expect(minimal.borderWidth).toBe(1.5);
  });

  it('stacks the overdue label over its sum in the remaining plate', async () => {
    mockThemeId = 'vellum';
    const overdue = {
      payment: { ...payment, kind: 'expense' as const, amount: 534, currency: 'RUB' as const, isActive: true },
      occurrence: { id: 'entry@2026-12-01', paymentId: 'entry', dueDate: '2026-12-01', actualAmount: null, isPaid: false, paidAt: null },
    };
    root = createRoot();
    await act(() => root.render(createElement(PeriodStatsCard, {
      ...periodHeader,
      summary: summarizeOccurrences([overdue], '2026-12-09'),
      periodIncome: { totals: {} },
      nextIncome: null, lastIncome: null,
      onAddIncome: jest.fn(), onViewIncomes: jest.fn(), onOpenUnpriced: jest.fn(),
    })));
    const text = (value: string) => root.container.queryAll((node) => node.props.children === value)[0]!;
    expect(text('Просрочено').props.numberOfLines).toBe(1);
    expect(StyleSheet.flatten(text('Просрочено').props.style))
      .toMatchObject({ fontSize: 11, fontWeight: '500' });
    const sum = root.container.queryAll((node) => node.props.children === formatMoney(534, 'RUB')).at(-1)!;
    expect(sum.props).toMatchObject({ numberOfLines: 1, adjustsFontSizeToFit: true });
    expect(StyleSheet.flatten(sum.props.style))
      .toMatchObject({ fontSize: 12, fontWeight: '700', color: '#1C1E21' });
  });

  it('round-trips the selection through AsyncStorage without changing other settings', async () => {
    const settings = { ...DEFAULT_SETTINGS, themeId: 'vellum' as const, quotesEnabled: false };
    await saveSettings(settings);
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('vesper/settings/v1', JSON.stringify(settings));
    const written = jest.mocked(AsyncStorage.setItem).mock.calls[0]![1];
    jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce(written);
    expect(await loadSettings()).toEqual(settings);
    jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce(JSON.stringify({ themeId: 'removed-theme' }));
    expect((await loadSettings()).themeId).toBe(DEFAULT_SETTINGS.themeId);
    jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce(JSON.stringify({ theme: 'light' }));
    expect((await loadSettings()).themeId).toBe('light-minimal');
    jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce(JSON.stringify({ themeId: 'warm-journal' }));
    expect((await loadSettings()).themeId).toBe('vellum');
  });

  it('updates the real provider palette and light-mode flag when the selection changes', async () => {
    const { ThemeProvider, useTheme } = jest.requireActual<typeof import('@/theme/ThemeProvider')>('@/theme/ThemeProvider');
    function ThemeProbe() {
      const theme = useTheme();
      return createElement('ThemeProbe', { id: theme.id, isDark: theme.isDark, background: theme.colors.background });
    }
    const render = () => createElement(ThemeProvider, null, createElement(ThemeProbe));
    root = createRoot();
    await act(() => root.render(render()));
    expect(byType('ThemeProbe').props.isDark).toBe(true);
    mockThemeId = 'vellum';
    await act(() => root.render(render()));
    expect(byType('ThemeProbe').props).toMatchObject({ id: 'vellum', isDark: false, background: '#F6F4EF' });
    mockThemeId = 'dark-mono';
    await act(() => root.render(render()));
    expect(byType('ThemeProbe').props).toMatchObject({ id: 'dark-mono', isDark: true });
  });

  it('keeps header geometry and the account/settings actions intact', async () => {
    mockThemeId = 'vellum';
    const onOpenAccount = jest.fn();
    const onOpenSettings = jest.fn();
    const render = (isSignedIn: boolean, syncStatus: SyncStatus) =>
      createElement(AppHeader, { isSignedIn, syncStatus, onOpenAccount, onOpenSettings });
    root = createRoot();
    await act(() => root.render(render(false, 'local')));
    const settings = byLabel('Настройки');
    expect(StyleSheet.flatten(settings.props.style({ pressed: false }))).toMatchObject({
      width: 40, height: 40, borderRadius: 999, borderWidth: 1,
      backgroundColor: '#EFECE4', borderColor: '#E4DFD4',
    });
    const account = byLabel('Войти в аккаунт');
    expect(StyleSheet.flatten(account.props.style({ pressed: false }))).toMatchObject({
      width: 40, height: 40, borderRadius: 999,
    });
    expect(byType('LogIn').props).toMatchObject({ color: '#6A6762', strokeWidth: 2 });
    await act(() => account.props.onPress());
    await act(() => settings.props.onPress());
    expect(onOpenAccount).toHaveBeenCalledTimes(1);
    expect(onOpenSettings).toHaveBeenCalledTimes(1);

    // Если пользователь вошёл, та же плашка показывает состояние облака вместо буквы.
    await act(() => root.render(render(true, 'synced')));
    expect(byLabel('Аккаунт и синхронизация')).toBeTruthy();
    expect(byType('Cloud').props).toMatchObject({ color: '#3C7462', opacity: 1 });
    await act(() => root.render(render(true, 'offline')));
    expect(byType('CloudOff').props).toMatchObject({ color: '#9B968E', opacity: 0.65 });
    await act(() => root.render(render(true, 'error')));
    expect(byType('CloudOff').props).toMatchObject({ color: '#B0523A', opacity: 1 });
  });

  it('keeps period controls and category selection in their existing order', async () => {
    mockThemeId = 'vellum';
    const onChange = jest.fn();
    const onEditPeriod = jest.fn();
    const onOpenCalendar = jest.fn();
    const onOpenCalculator = jest.fn();
    const onOpenStats = jest.fn();
    root = createRoot();
    await act(() => root.render(createElement(PeriodSummaryBar, {
      startDate: '2026-12-01', endDate: '2026-12-31', days: 31, isDayFiltered: false,
      onEditPeriod, onOpenCalendar, onOpenCalculator, onOpenStats,
    })));
    const buttons = root.container.queryAll((node) => node.type === 'Pressable');
    expect(buttons.map((node) => node.props.accessibilityHint)).toEqual([
      'Открыть выбор границ периода', 'Открыть статистику по периодам и категориям',
      'Открыть калькулятор с суммами периода', 'Открыть сетку месяца и выбрать день',
    ]);
    for (const button of buttons) await act(() => button.props.onPress());
    for (const callback of [onEditPeriod, onOpenStats, onOpenCalculator, onOpenCalendar]) expect(callback).toHaveBeenCalledTimes(1);
    await act(() => root.render(createElement(CategoryTabs, {
      tabs: [{ key: 'all', label: 'Все' }, { key: 'Home', label: 'Дом' }], value: 'all', onChange,
    })));
    expect(StyleSheet.flatten(byLabel('Дом').props.style({ pressed: false }))).toMatchObject({
      height: 36, borderRadius: 999, borderWidth: 1, borderColor: '#E4DFD4', backgroundColor: '#FFFFFF',
    });
    await act(() => byLabel('Все').props.onPress());
    expect(onChange).not.toHaveBeenCalled();
    await act(() => byLabel('Дом').props.onPress());
    expect(onChange).toHaveBeenCalledWith('Home');
  });

  it.each(['expense', 'income'] as const)('preserves %s row layout/actions and mutes settled amounts', async (kind) => {
    const entry = { ...payment, kind, isActive: true };
    const occurrence = { id: 'entry@2026-12-01', paymentId: entry.id, dueDate: '2026-12-01', actualAmount: null, isPaid: false, paidAt: null };
    const onToggle = jest.fn();
    const onEdit = jest.fn();
    const onEditAmount = jest.fn();
    const onTogglePause = jest.fn();
    const onDelete = jest.fn();
    const render = (isPaid: boolean) => createElement(PaymentRow, {
      payment: entry, occurrence: { ...occurrence, isPaid }, today: '2026-12-09',
      onToggle, onEdit, onEditAmount, onTogglePause, onDelete,
    });
    root = createRoot();
    mockThemeId = 'light-minimal';
    await act(() => root.render(render(false)));
    if (kind === 'expense') {
      const paperOverdue = root.container.queryAll((node) => typeof node.props.children === 'string'
        && node.props.children.startsWith('−'))[0]!;
      expect(paperOverdue.props).toMatchObject({ children: '−8\u00A0дн.', numberOfLines: 1 });
      const paperOverdueWrap = paperOverdue.parent!;
      expect(StyleSheet.flatten(paperOverdueWrap.props.style)).toMatchObject({
        flexShrink: 0, paddingHorizontal: 7, paddingVertical: 2,
      });
      const metaRowNode = paperOverdueWrap.parent!;
      expect(StyleSheet.flatten(metaRowNode.props.style)).toMatchObject({
        flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', columnGap: 8,
      });
      const paperMeta = metaRowNode.queryAll((node) => node.type === 'Text'
        && node.props.numberOfLines === 1 && node !== paperOverdue)[0]!;
      expect(paperMeta.props).toMatchObject({ numberOfLines: 1, ellipsizeMode: 'tail' });
    }
    const controls = () => root.container.queryAll((node) => node.type === 'Pressable');
    const order = controls().map((node) => [node.props.accessibilityRole, node.props.accessibilityLabel]);
    mockThemeId = 'vellum';
    await act(() => root.render(render(false)));
    expect(controls().map((node) => [node.props.accessibilityRole, node.props.accessibilityLabel])).toEqual(order);
    const titleNode = root.container.queryAll((node) => node.props.children === entry.title)[0]!;
    expect(titleNode.props).toMatchObject({ numberOfLines: 1, ellipsizeMode: 'tail' });
    expect(StyleSheet.flatten(titleNode.parent!.props.style)).toMatchObject({ paddingRight: 8 });
    const row = controls().find((node) => String(node.props.accessibilityHint).startsWith('Открыть форму'))!.parent!;
    const rowStyle = StyleSheet.flatten(row.props.style);
    expect(rowStyle).toMatchObject({
      flexDirection: 'row', minHeight: 46, borderWidth: 1, backgroundColor: '#FFFFFF',
    });
    if (kind === 'expense') {
      expect(rowStyle.borderColor).toBe('#3C7462');
      expect(rowStyle.borderBottomColor).toBe('#3C7462');
      expect(root.container.queryAll((node) => StyleSheet.flatten(node.props.style)?.backgroundColor === '#E4E3D7').length).toBeGreaterThan(0);
      const overdue = root.container.queryAll((node) => typeof node.props.children === 'string'
        && node.props.children.startsWith('−'))[0]!;
      expect(overdue.props).toMatchObject({ children: '−8\u00A0дн.', numberOfLines: 1 });
      expect(StyleSheet.flatten(overdue.props.style)).toMatchObject({
        flexShrink: 0, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6,
        fontSize: 11, fontWeight: '600', backgroundColor: '#E4E3D7', color: '#1C1E21',
      });
      expect(StyleSheet.flatten(overdue.parent!.props.style)).toMatchObject({
        flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', columnGap: 8,
      });
    } else {
      expect(rowStyle.borderBottomColor).toBe('rgba(31, 33, 36, 0.08)');
    }
    for (const control of controls()) await act(() => control.props.onPress());
    expect(onEdit).toHaveBeenCalledWith(entry);
    expect(onEditAmount).toHaveBeenCalledWith(entry, occurrence);
    expect(onToggle).toHaveBeenCalledWith(occurrence.id);
    expect(onTogglePause).toHaveBeenCalledWith(entry);
    expect(onDelete).toHaveBeenCalledWith(entry);
    /* Долгое нажатие больше не прячет форму за полем суммы (#31). */
    expect(controls().some((node) => node.props.onLongPress !== undefined)).toBe(false);
    await act(() => root.render(render(true)));
    const amount = root.container.queryAll((node) => node.props.minimumFontScale === 0.75)[0]!;
    expect(StyleSheet.flatten(amount.props.style).color).toBe('#6A6762');
    expect(byType('LinearGradient').props.colors).toEqual(['#3C7462', '#3C7462']);
    expect(byType('Check').props.color).toBe('#FFFFFF');
    expect(controls().find((node) => node.props.accessibilityRole === 'checkbox')!.props.accessibilityState.checked).toBe(true);
  });

  const formProps = { defaultDate: '2026-12-09', onClose: jest.fn(), onSubmit: jest.fn(), onDelete: null };
  const { CategoryManagerSheet } = jest.requireActual<typeof import('@/components/CategoryManagerSheet')>('@/components/CategoryManagerSheet');
  it.each([
    { name: 'payment', render: () => createElement(PaymentFormSheet, { ...formProps, initialPayment: { ...payment, kind: 'expense' } }) },
    { name: 'income', render: () => createElement(IncomeFormSheet, { ...formProps, initialIncome: payment }) },
    { name: 'period', render: () => createElement(PeriodSheet, { startDate: '2026-12-01', endDate: '2026-12-31', today: '2026-12-09', upcomingIncomeDates: [], onApply: jest.fn(), onClose: jest.fn() }) },
    { name: 'calculator', render: () => createElement(CalculatorSheet, { rows: [], summary: summarizeOccurrences([], '2026-12-09'), nextIncome: null, onClose: jest.fn() }) },
    { name: 'categories', render: () => createElement(CategoryManagerSheet, { categories: ['Home'], onAdd: () => null, onRename: () => null, onRemove: jest.fn(), onClose: jest.fn() }) },
    { name: 'category picker', render: () => createElement(CategoryPickerSheet, { categories: ['Home'], value: 'Home', onSelect: jest.fn(), onClose: jest.fn(), onAdd: () => null, onRename: () => null, onRemove: jest.fn() }) },
  ])('applies vellum tokens to the $name sheet without changing its fields or order', async ({ render }) => {
    root = createRoot();
    mockThemeId = 'light-minimal';
    await act(() => root.render(render()));
    const controlOrder = () => root.container.queryAll((node) => node.props.accessibilityLabel !== undefined)
      .map((node) => [node.type, node.props.accessibilityRole, node.props.accessibilityLabel]);
    const before = controlOrder();
    mockThemeId = 'vellum';
    await act(() => root.render(render()));
    expect(controlOrder()).toEqual(before);
    const sheet = root.container.queryAll((node) => {
      const style = StyleSheet.flatten(node.props.style);
      return style?.backgroundColor === '#FFFFFF' && style?.borderColor === '#E4DFD4' && style?.borderWidth === 1;
    });
    expect(sheet.length).toBeGreaterThan(0);
  });
});

describe('decimal money input (#51)', () => {
  it.each(['expense', 'income'] as const)('prefills and saves %s sums with kopecks', async (kind) => {
    const onSubmit = jest.fn();
    const decimal = { ...payment, kind, currency: 'RUB' as const, amount: 3487.5, variance: 500.5, isApproximate: true };
    root = createRoot();
    await act(() => root.render(kind === 'expense'
      ? createElement(PaymentFormSheet, {
          initialPayment: decimal, defaultDate: '2026-12-09',
          onClose: jest.fn(), onSubmit, onDelete: null,
        })
      : createElement(IncomeFormSheet, {
          initialIncome: decimal, defaultDate: '2026-12-09',
          onClose: jest.fn(), onSubmit, onDelete: null,
        })));
    const amountLabel = kind === 'expense' ? 'Сумма платежа' : 'Сумма поступления';
    expect(byLabel(amountLabel).props.value).toBe('3\u00A0487,50');
    expect(byLabel('Вилка отклонения, RUB').props.value).toBe('500,50');
    // Вставленная строка с валютой приводится к грамматике поля.
    await act(() => byLabel(amountLabel).props.onChangeText('1 234,56 ₽'));
    expect(byLabel(amountLabel).props.value).toBe('1\u00A0234,56');
    await act(() => byLabel(kind === 'expense' ? 'Сохранить платёж' : 'Сохранить поступление').props.onPress());
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({
      amount: 1234.56, variance: 500.5, isApproximate: true,
    }));
  });

  it('writes the caret with the grouping and hands it back once applied', async () => {
    root = createRoot();
    await act(() => root.render(createElement(PaymentFormSheet, {
      initialPayment: { ...payment, kind: 'expense', currency: 'RUB', amount: 3487.5 },
      defaultDate: '2026-12-09', onClose: jest.fn(), onSubmit: jest.fn(), onDelete: null,
    })));
    const field = () => byLabel('Сумма платежа');
    expect(field().props.value).toBe('3\u00A0487,50');
    expect(field().props.selection).toBeUndefined();
    // Цифра сразу после пробела-разделителя: «3 487,50» → «39 487,50».
    await act(() => field().props.onChangeText('3 9487,50'));
    expect(field().props.value).toBe('39\u00A0487,50');
    expect(field().props.selection).toEqual({ start: 2, end: 2 });
    // Поле возвращает ту же позицию курсора, так что управление отпускается.
    await act(() => field().props.onSelectionChange({
      nativeEvent: { selection: { start: 2, end: 2 } },
    }));
    expect(field().props.selection).toBeUndefined();
  });

  it('prefills a confirmed occurrence sum with two decimals and saves it back', async () => {
    const onSave = jest.fn();
    const occurrence = {
      id: 'entry@2026-12-09', paymentId: 'entry', dueDate: '2026-12-09',
      actualAmount: 12.5, isPaid: false, paidAt: null,
    };
    root = createRoot();
    await act(() => root.render(createElement(OccurrenceAmountModal, {
      payment: { ...payment, amount: 100, currency: 'RUB' }, occurrence,
      actualAmount: 12.5, onSave, onClose: jest.fn(),
    })));
    const field = () => byLabel('Фактическая сумма этой оплаты');
    expect(field().props.value).toBe('12,50');
    await act(() => field().props.onChangeText('12.5'));
    expect(field().props.value).toBe('12,5');
    let save = root.container.queryAll((node) => node.props.children === 'Сохранить')[0]!;
    while (save.type !== 'Pressable' && save.parent) {
      save = save.parent;
    }
    await act(() => save.props.onPress());
    expect(onSave).toHaveBeenCalledWith(12.5);
  });
});

describe('kopeck sums stay whole on a narrow feed (#51)', () => {
  it('keeps the row sum on one line with a real minimum width', async () => {
    const entry = { ...payment, kind: 'expense' as const, currency: 'RUB' as const, amount: 12830.5 };
    const occurrence = {
      id: 'entry@2026-12-01', paymentId: 'entry', dueDate: '2026-12-01',
      actualAmount: null, isPaid: false, paidAt: null,
    };
    root = createRoot();
    await act(() => root.render(createElement(PaymentRow, {
      payment: entry, occurrence, today: '2026-12-09',
      onToggle: jest.fn(), onEdit: jest.fn(), onEditAmount: jest.fn(),
      onTogglePause: jest.fn(), onDelete: jest.fn(),
    })));
    const sum = root.container.queryAll((node) => Array.isArray(node.props.children)
      ? node.props.children.join('') === formatMoney(12830.5, 'RUB')
      : node.props.children === formatMoney(12830.5, 'RUB')).at(-1)!;
    expect(sum.props).toMatchObject({ numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.75 });
    expect(StyleSheet.flatten(sum.props.style)).toMatchObject({ flexShrink: 0 });
    expect(StyleSheet.flatten(sum.parent!.props.style({ pressed: false }))).toMatchObject({ minWidth: 84 });
  });

  it('keeps the period total and mini plates on one line', async () => {
    const entry = {
      payment: { ...payment, kind: 'expense' as const, currency: 'RUB' as const, amount: 12830.5, isActive: true },
      occurrence: {
        id: 'entry@2026-12-09', paymentId: 'entry', dueDate: '2026-12-09',
        actualAmount: null, isPaid: false, paidAt: null,
      },
    };
    root = createRoot();
    await act(() => root.render(createElement(PeriodStatsCard, {
      ...periodHeader,
      summary: summarizeOccurrences([entry], '2026-12-09'),
      periodIncome: { totals: {} },
      nextIncome: null, lastIncome: null,
      onAddIncome: jest.fn(), onViewIncomes: jest.fn(), onOpenUnpriced: jest.fn(),
    })));
    const sums = root.container.queryAll((node) => node.props.children === formatMoney(12830.5, 'RUB'));
    expect(sums.length).toBeGreaterThan(0);
    for (const sum of sums) {
      expect(sum.props).toMatchObject({ numberOfLines: 1, adjustsFontSizeToFit: true });
      expect(sum.props.minimumFontScale).toBeGreaterThanOrEqual(0.75);
      expect(StyleSheet.flatten(sum.props.style)).toMatchObject({ flexShrink: 0 });
    }
  });
});

describe('period sheet stepping', () => {
  const mount = async (
    onApply = jest.fn(),
    startDate = '2026-12-01',
    endDate = '2026-12-31',
  ) => {
    root = createRoot();
    await act(() => root.render(createElement(PeriodSheet, {
      startDate: startDate, endDate: endDate, today: '2026-12-09',
      upcomingIncomeDates: [], onApply, onClose: jest.fn(),
    })));
    return onApply;
  };
  const control = (label: string) => byLabel(label);
  const startChip = (iso: string) => control(`Начало периода: ${formatDayMonth(iso)}`);
  const endChip = (iso: string) => control(`Конец периода: ${formatDayMonth(iso)}`);
  const bandOf = (label: string) => root.container.queryAll((node) =>
    StyleSheet.flatten(node.props.style)?.position === 'absolute' &&
    node.parent?.props.accessibilityLabel === label)[0]!;
  const applyControl = () => root.container.queryAll((node) =>
    node.type === 'Pressable' && node.props.accessibilityState?.disabled !== undefined)[0]!;
  /** Чипы держат текст на узле Text, а нажатие — на родителе. */
  const pressChip = async (label: string) => {
    const text = root.container.queryAll((node) => node.props.children === label)[0]!;
    await act(() => text.parent!.props.onPress());
  };
  const hasChip = (label: string) =>
    root.container.queryAll((node) => node.props.children === label).length > 0;

  it('opens on the end edge and moves only the closing date', async () => {
    const onApply = await mount();
    expect(endChip('2026-12-31').props.accessibilityState.selected).toBe(true);
    expect(startChip('2026-12-01').props.accessibilityState.selected).toBe(false);

    await act(() => byLabel(formatDayMonth('2026-12-22')).props.onPress());
    expect(startChip('2026-12-01').props.accessibilityState.selected).toBe(false);
    expect(endChip('2026-12-22').props.accessibilityState.selected).toBe(true);
    expect(root.container.queryAll((node) => node.props.children === '· 22\u00A0дн.')).toHaveLength(1);

    // Полоса начинается под кружком начала и заканчивается под кружком конца.
    expect(StyleSheet.flatten(bandOf(`${formatDayMonth('2026-12-01')}, начало`).props.style))
      .toMatchObject({ left: '50%', right: 0 });
    expect(StyleSheet.flatten(bandOf(`${formatDayMonth('2026-12-22')}, конец`).props.style))
      .toMatchObject({ left: 0, right: '50%' });
    // В воскресенье полоса заворачивает за угол и продолжается в понедельник.
    expect(StyleSheet.flatten(bandOf(formatDayMonth('2026-12-13')).props.style))
      .toMatchObject({ borderTopRightRadius: 8, borderBottomRightRadius: 8 });
    expect(StyleSheet.flatten(bandOf(formatDayMonth('2026-12-14')).props.style))
      .toMatchObject({ borderTopLeftRadius: 8, borderBottomLeftRadius: 8 });

    await act(() => applyControl().props.onPress());
    expect(onApply).toHaveBeenCalledWith('2026-12-01', '2026-12-22');
  });

  it('turns an earlier tap into the new start and keeps the end', async () => {
    const onApply = await mount(jest.fn(), '2026-12-09', '2026-12-22');
    await act(() => byLabel(formatDayMonth('2026-12-05')).props.onPress());
    expect(startChip('2026-12-05').props.accessibilityState.selected).toBe(false);
    expect(endChip('2026-12-22').props.accessibilityState.selected).toBe(true);
    await act(() => applyControl().props.onPress());
    expect(onApply).toHaveBeenCalledWith('2026-12-05', '2026-12-22');
  });

  it('switches the edited edge from the footer and drops only an inverted end', async () => {
    await mount(jest.fn(), '2026-12-09', '2026-12-22');
    await act(() => startChip('2026-12-09').props.onPress());
    expect(startChip('2026-12-09').props.accessibilityState.selected).toBe(true);
    await act(() => byLabel(formatDayMonth('2026-12-12')).props.onPress());
    expect(startChip('2026-12-12').props.accessibilityState.selected).toBe(false);
    expect(endChip('2026-12-22').props.accessibilityState.selected).toBe(true);

    await act(() => startChip('2026-12-12').props.onPress());
    await act(() => byLabel(formatDayMonth('2026-12-25')).props.onPress());
    expect(control('Конец периода не выбран').props.accessibilityState.selected).toBe(true);
    expect(applyControl().props.accessibilityState.disabled).toBe(true);
  });

  it.each([
    ['7 дней', '2026-12-15'],
    ['14 дней', '2026-12-22'],
    ['30 дней', '2027-01-07'],
  ] as const)('turns the %s preset into its inclusive window', async (label, end) => {
    const onApply = await mount();
    await pressChip(label);
    await act(() => applyControl().props.onPress());
    expect(onApply).toHaveBeenCalledWith('2026-12-09', end);
  });

  it('opens the current month for the month preset', async () => {
    const onApply = await mount();
    await pressChip('Этот месяц');
    await act(() => applyControl().props.onPress());
    expect(onApply).toHaveBeenCalledWith('2026-12-01', '2026-12-31');
  });

  it('leads the quick row with the two receipt windows', async () => {
    const onApply = jest.fn();
    root = createRoot();
    await act(() => root.render(createElement(PeriodSheet, {
      startDate: '2026-12-01', endDate: '2026-12-31', today: '2026-12-09',
      upcomingIncomeDates: ['2026-12-15', '2026-12-30'], onApply, onClose: jest.fn(),
    })));
    await pressChip(`До следующего поступления (${formatDayMonth('2026-12-15')})`);
    await act(() => applyControl().props.onPress());
    expect(onApply).toHaveBeenLastCalledWith('2026-12-09', '2026-12-15');

    await pressChip(
      `Между поступлениями (${formatDayMonth('2026-12-15')} — ${formatDayMonth('2026-12-30')})`,
    );
    await act(() => applyControl().props.onPress());
    expect(onApply).toHaveBeenLastCalledWith('2026-12-15', '2026-12-30');
  });

  it('hides the between-receipts window until the next receipt is known', async () => {
    root = createRoot();
    await act(() => root.render(createElement(PeriodSheet, {
      startDate: '2026-12-01', endDate: '2026-12-31', today: '2026-12-09',
      upcomingIncomeDates: ['2026-12-15'], onApply: jest.fn(), onClose: jest.fn(),
    })));
    expect(hasChip(`До следующего поступления (${formatDayMonth('2026-12-15')})`)).toBe(true);
    expect(hasChip(
      `Между поступлениями (${formatDayMonth('2026-12-15')} — ${formatDayMonth('2026-12-30')})`,
    )).toBe(false);
  });

  it('keeps one clean title without the period overline', async () => {
    await mount();
    expect(root.container.queryAll((node) => node.props.children === 'ПЕРИОД')).toHaveLength(0);
    const title = root.container.queryAll((node) => node.props.children === 'Изменить период')[0]!;
    expect(StyleSheet.flatten(title.props.style)).toMatchObject({
      fontSize: 18, fontWeight: '600',
    });
  });

  it('keeps the status line light and the action pair equal', async () => {
    await mount();
    const chip = (node: any) => StyleSheet.flatten(node.props.style({ pressed: false }));
    // Обе границы — пилюли по ширине текста, а не половины широкой плашки.
    expect(chip(startChip('2026-12-01'))).toMatchObject({
      height: 36, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1,
    });
    expect(chip(endChip('2026-12-31'))).toMatchObject({
      height: 36, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1,
    });
    expect(root.container.queryAll((node) => node.props.children === '· 31\u00A0дн.')).toHaveLength(1);

    const action = (label: string) => {
      const text = root.container.queryAll((node) => node.props.children === label)[0]!;
      return StyleSheet.flatten(text.parent!.props.style({ pressed: false }));
    };
    const cancel = action('Отмена');
    const apply = action('Применить');
    expect(cancel).toMatchObject({ flex: 1, height: 48, borderRadius: 12 });
    expect(apply).toMatchObject({ flex: 1, height: 48, borderRadius: 12 });
    expect(cancel.borderRadius).toBe(apply.borderRadius);
  });
});

describe('income editing and draft protection', () => {
  it('preserves income estimates and lets the approximate button hide their variance', async () => {
    const { onSubmit } = await income({ ...payment, isApproximate: true, variance: 50 });
    expect(byLabel('Примерная сумма').props.accessibilityState.checked).toBe(true);
    expect(byLabel('Вилка отклонения, USD').props.value).toBe('50');
    await selectCurrency('Валюта поступления', 'EUR');
    await act(() => byLabel('Сохранить поступление').props.onPress());
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({
      currency: 'EUR', amount: 1000, isApproximate: true, variance: 50,
    }));
    await act(() => byLabel('Примерная сумма').props.onPress());
    expect(byLabel('Вилка отклонения, EUR')).toBeUndefined();
    await act(() => byLabel('Сохранить поступление').props.onPress());
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ isApproximate: false, variance: null }));
    await act(() => byLabel('Примерная сумма').props.onPress());
    expect(byLabel('Вилка отклонения, EUR').props.value).toBe('50');
  });

  it('validates only visible income variance and clears estimates for amountless receipts', async () => {
    const { onSubmit, onClose } = await income();
    await act(() => byLabel('Примерная сумма').props.onPress());
    await act(() => byLabel('Закрыть').props.onPress());
    expect(onClose).not.toHaveBeenCalled();
    await act(() => byType('ConfirmDialog').props.onCancel());
    await act(() => byLabel('Сохранить поступление').props.onPress());
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ isApproximate: true, variance: null }));
    await act(() => byLabel('Вилка отклонения, USD').props.onChangeText('0'));
    await act(() => byLabel('Сохранить поступление').props.onPress());
    expect(onSubmit).toHaveBeenCalledTimes(1);
    await act(() => byLabel('Примерная сумма').props.onPress());
    await act(() => byLabel('Сохранить поступление').props.onPress());
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ isApproximate: false, variance: null }));
    await act(() => byLabel('Примерная сумма').props.onPress());
    await act(() => byLabel('Сумма поступления').props.onChangeText(''));
    await act(() => byLabel('Сохранить поступление').props.onPress());
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ amount: null, isApproximate: false, variance: null }));
  });

  it('keeps hidden end date, pause, reminder settings and the monthly anchor on save', async () => {
    const { onSubmit } = await income();
    await act(() => byLabel('Название поступления').props.onChangeText('New title'));
    await act(() => byLabel('Сохранить поступление').props.onPress());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      title: 'New title', kind: 'income', currency: 'USD', endDate: payment.endDate, isActive: false,
      remindOnDate: true, remindEnabled: true, remindDaysBefore: 7, dayOfMonth: 31,
    }));
  });

  it('starts new income in RUB and protects currency-only edits', async () => {
    const { onClose, onSubmit } = await income(null);
    expect(byLabel('Валюта поступления').props.accessibilityValue.text).toBe('RUB');
    await selectCurrency('Валюта поступления', 'KZT');
    await act(() => byLabel('Закрыть').props.onPress());
    expect(onClose).not.toHaveBeenCalled();
    expect(byType('ConfirmDialog').props.visible).toBe(true);
    await act(() => byType('ConfirmDialog').props.onCancel());
    expect(byLabel('Валюта поступления').props.accessibilityValue.text).toBe('KZT');
    await act(() => byLabel('Добавить поступление').props.onPress());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ currency: 'KZT', kind: 'income' }));
  });

  it('protects an incomplete date, restores it after Continue and rejects saving it', async () => {
    const { onClose, onSubmit } = await income(null);
    await act(() => byType('DateField').props.onDraftChange('09.12.'));
    await act(() => byLabel('Закрыть').props.onPress());
    expect(onClose).not.toHaveBeenCalled();
    expect(byType('ConfirmDialog').props.visible).toBe(true);
    await act(() => byType('ConfirmDialog').props.onCancel());
    expect(byType('DateField').props.draftValue).toBe('09.12.');
    await act(() => byLabel('Добавить поступление').props.onPress());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(byType('DateField').props.error).toBeTruthy();
    await act(() => byType('DateField').props.onDraftChange('09.12.2026'));
    await act(() => byLabel('Закрыть').props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not silently drop a stored end date when the first date is moved past it', async () => {
    const { onSubmit } = await income();
    await act(() => {
      byType('DateField').props.onChange('2028-01-01');
      byType('DateField').props.onDraftChange('01.01.2028');
    });
    await act(() => byLabel('Сохранить поступление').props.onPress());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(byType('DateField').props.error).toBeTruthy();
  });
});

describe.each(['expense', 'income'] as const)('%s monthly date anchors', (kind) => {
  const saveLabel = kind === 'expense' ? 'Сохранить платёж' : 'Сохранить поступление';
  const titleLabel = kind === 'expense' ? 'Название платежа' : 'Название поступления';
  const mount = async (overrides: Partial<Payment> = {}) => {
    const initial = { ...payment, kind, isActive: true, endDate: null, ...overrides };
    const onSubmit = jest.fn<(values: PaymentFormValues) => void>();
    const props = { defaultDate: '2026-12-09', onClose: jest.fn(), onSubmit, onDelete: null };
    root = createRoot();
    await act(() => root.render(kind === 'expense'
      ? createElement(PaymentFormSheet, { ...props, initialPayment: initial })
      : createElement(IncomeFormSheet, { ...props, initialIncome: initial })));
    return onSubmit;
  };
  const changeDate = async (iso: string) => {
    await act(() => {
      byType('DateField').props.onChange(iso);
      byType('DateField').props.onDraftChange(formatDateInput(iso));
    });
  };

  it.each([29, 30, 31])('preserves the clamped %s anchor on unrelated edits and same-date commits', async (dayOfMonth) => {
    const onSubmit = await mount({ dayOfMonth });
    await act(() => byLabel(titleLabel).props.onChangeText('Renamed'));
    await changeDate(payment.startDate);
    await act(() => byLabel(saveLabel).props.onPress());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ dayOfMonth, startDate: payment.startDate }));
  });

  it.each([
    ['2026-03-15', 15], ['2026-04-30', 30], ['2028-02-29', 29],
  ])('uses the newly selected %s date as anchor %s', async (date, dayOfMonth) => {
    const onSubmit = await mount();
    await changeDate(String(date));
    await act(() => byLabel(saveLabel).props.onPress());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      scheduleType: 'monthly_date', dayOfMonth, startDate: date,
    }));
  });

  it.each([
    ['2027-01-31', ['2027-01-31', '2027-02-28', '2027-03-31']],
    ['2028-01-31', ['2028-01-31', '2028-02-29', '2028-03-31']],
    ['2028-01-29', ['2028-01-29', '2028-02-29', '2028-03-29']],
  ] as const)('clamps %s to February and restores its anchor afterward', async (date, expected) => {
    const onSubmit = await mount({ dayOfMonth: 15 });
    await changeDate(date);
    await act(() => byLabel(saveLabel).props.onPress());
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const saved = { ...payment, ...onSubmit.mock.calls[0]![0] };
    expect(scheduleDueDates(saved, { start: date, end: `${date.slice(0, 4)}-03-31` }).map(toISODate)).toEqual(expected);
  });

  it('restores the original anchor on reverting the date and rejects incomplete drafts', async () => {
    const onSubmit = await mount();
    await changeDate('2026-03-15');
    await act(() => byType('DateField').props.onDraftChange('28.02.'));
    await act(() => byLabel(saveLabel).props.onPress());
    expect(onSubmit).not.toHaveBeenCalled();
    await changeDate(payment.startDate);
    await act(() => byLabel(saveLabel).props.onPress());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ dayOfMonth: 31 }));
  });
});

describe('authentication drafts', () => {
  it('keeps credentials across mode switches and route remounts, then clears after sign-in', async () => {
    root = createRoot();
    await act(async () => { root.render(createElement(AuthForm)); });
    await act(() => {
      byLabel('E-mail').props.onChangeText('draft@example.com');
      byLabel('Пароль').props.onChangeText('test-only-password');
      byType('SegmentedControl').props.onChange('signUp');
    });
    expect(byLabel('Пароль').props.value).toBe('test-only-password');
    await act(() => root.unmount());
    root = createRoot();
    await act(async () => { root.render(createElement(AuthForm)); });
    expect(byLabel('E-mail').props.value).toBe('draft@example.com');
    expect(byLabel('Пароль').props.value).toBe('test-only-password');
    expect(byType('SegmentedControl').props.value).toBe('signUp');
    await act(() => byType('SegmentedControl').props.onChange('signIn'));
    await act(async () => { byLabel('Пароль').props.onSubmitEditing(); });
    expect(byLabel('Пароль').props.value).toBe('');
    expect(byLabel('E-mail').props.value).toBe('');
  });
});

describe('expense editing', () => {
  it('shows and hides the variance with the approximate button without saving hidden values', async () => {
    const onSubmit = jest.fn();
    root = createRoot();
    await act(() => root.render(createElement(PaymentFormSheet, {
      initialPayment: { ...payment, kind: 'expense' }, defaultDate: '2026-12-09',
      onClose: jest.fn(), onSubmit, onDelete: null,
    })));
    expect(byLabel('Вилка отклонения, USD')).toBeUndefined();
    expect(byLabel('Сумма может меняться')).toBeUndefined();
    await act(() => byLabel('Примерная сумма').props.onPress());
    expect(byLabel('Примерная сумма').props.accessibilityState).toMatchObject({ checked: true, expanded: true });
    await act(() => byLabel('Вилка отклонения, USD').props.onChangeText('50'));
    await selectCurrency('Валюта платежа', 'EUR');
    expect(byLabel('Вилка отклонения, EUR').props.value).toBe('50');
    await act(() => byLabel('Сохранить платёж').props.onPress());
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ isApproximate: true, variance: 50, currency: 'EUR' }));
    await act(() => byLabel('Примерная сумма').props.onPress());
    expect(byLabel('Вилка отклонения, EUR')).toBeUndefined();
    await act(() => byLabel('Сохранить платёж').props.onPress());
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ isApproximate: false, variance: null }));
    await act(() => byLabel('Примерная сумма').props.onPress());
    expect(byLabel('Вилка отклонения, EUR').props.value).toBe('50');
  });

  it.each([null, 50])('opens the variance field for an existing estimate with spread %s', async (variance) => {
    root = createRoot();
    await act(() => root.render(createElement(PaymentFormSheet, {
      initialPayment: { ...payment, kind: 'expense', isApproximate: true, variance },
      defaultDate: '2026-12-09', onClose: jest.fn(), onSubmit: jest.fn(), onDelete: null,
    })));
    expect(byLabel('Примерная сумма').props.accessibilityState.checked).toBe(true);
    expect(byLabel('Вилка отклонения, USD').props.value).toBe(variance === null ? '' : String(variance));
  });

  it('allows an estimate without a spread and ignores a hidden invalid spread', async () => {
    const onSubmit = jest.fn();
    root = createRoot();
    await act(() => root.render(createElement(PaymentFormSheet, {
      initialPayment: { ...payment, kind: 'expense' }, defaultDate: '2026-12-09',
      onClose: jest.fn(), onSubmit, onDelete: null,
    })));
    await act(() => byLabel('Примерная сумма').props.onPress());
    await act(() => byLabel('Сохранить платёж').props.onPress());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ isApproximate: true, variance: null }));
    await act(() => byLabel('Вилка отклонения, USD').props.onChangeText('0'));
    await act(() => byLabel('Сохранить платёж').props.onPress());
    expect(onSubmit).toHaveBeenCalledTimes(1);
    await act(() => byLabel('Примерная сумма').props.onPress());
    await act(() => byLabel('Сохранить платёж').props.onPress());
    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ isApproximate: false, variance: null }));
  });

  it('loads the stored currency and saves currency-only edits with draft protection', async () => {
    const onClose = jest.fn();
    const onSubmit = jest.fn();
    root = createRoot();
    await act(() => root.render(createElement(PaymentFormSheet, {
      initialPayment: { ...payment, kind: 'expense' }, defaultDate: '2026-12-09',
      onClose, onSubmit, onDelete: null,
    })));
    expect(byLabel('Валюта платежа').props.accessibilityValue.text).toBe('USD');
    await selectCurrency('Валюта платежа', 'EUR');
    await act(() => byLabel('Закрыть').props.onPress());
    expect(onClose).not.toHaveBeenCalled();
    expect(byType('ConfirmDialog').props.visible).toBe(true);
    await act(() => byType('ConfirmDialog').props.onCancel());
    await act(() => byLabel('Сохранить платёж').props.onPress());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ currency: 'EUR', amount: 1000 }));
  });

  it('defaults new expense currency to RUB', async () => {
    root = createRoot();
    await act(() => root.render(createElement(PaymentFormSheet, {
      initialPayment: null, defaultDate: '2026-12-09', onClose: jest.fn(), onSubmit: jest.fn(), onDelete: null,
    })));
    expect(byLabel('Валюта платежа').props.accessibilityValue.text).toBe('RUB');
  });

  it('preserves pause and reminders and protects the raw end-date draft', async () => {
    const onClose = jest.fn();
    const onSubmit = jest.fn();
    root = createRoot();
    await act(() => root.render(createElement(PaymentFormSheet, {
      initialPayment: { ...payment, kind: 'expense' }, defaultDate: '2026-12-09',
      onClose, onSubmit, onDelete: null,
    })));
    await act(() => byLabel('Сохранить платёж').props.onPress());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      isActive: false, currency: 'USD', endDate: payment.endDate, remindEnabled: true, remindDaysBefore: 7,
    }));
    const endField = () => root.container.queryAll((node) => node.type === 'DateField' && node.props.label === 'Дата окончания')[0]!;
    await act(() => endField().props.onDraftChange('31.12.'));
    await act(() => byLabel('Закрыть').props.onPress());
    expect(onClose).not.toHaveBeenCalled();
    await act(() => byType('ConfirmDialog').props.onCancel());
    expect(endField().props.draftValue).toBe('31.12.');
  });

  it('falls back to the due-day preset when a relative nudge is already past', async () => {
    const onSubmit = jest.fn();
    root = createRoot();
    // У платежа, который уже закончился, нет ближайшей даты, поэтому срок 1–3 дня
    // сработал бы в прошлом; переключатель должен перейти на «В день платежа».
    await act(() => root.render(createElement(PaymentFormSheet, {
      initialPayment: {
        ...payment, kind: 'expense', scheduleType: 'once', startDate: '2020-01-10',
        endDate: null, remindEnabled: false, remindDaysBefore: 3,
      },
      defaultDate: '2026-12-09', onClose: jest.fn(), onSubmit, onDelete: null,
    })));
    await act(async () => {
      byLabel('Напомнить о платеже').props.onPress();
    });
    await act(() => byLabel('Сохранить платёж').props.onPress());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      remindEnabled: true, remindDaysBefore: 0,
    }));
  });

  it('turns the global reminders on from the compact link', async () => {
    root = createRoot();
    await act(() => root.render(createElement(PaymentFormSheet, {
      initialPayment: null, defaultDate: '2026-12-09',
      onClose: jest.fn(), onSubmit: jest.fn(), onDelete: null,
    })));
    await act(async () => {
      byLabel('Напомнить о платеже').props.onPress();
    });
    await act(async () => {
      byLabel('Уведомления выключены в Настройках. Включить').props.onPress();
    });
    // Ссылка чинит переключатель на месте, а не отправляет черновик в /settings.
    expect(mockUpdateSettings).toHaveBeenCalledWith({ remindersEnabled: true });
  });
});

describe('reminder layout', () => {
  const datePill = () => root.container.queryAll((node) =>
    typeof node.props.accessibilityLabel === 'string' &&
    node.props.accessibilityLabel.startsWith('Дата напоминания'))[0]!;

  it('reads the nudge as two pills and takes the lead from the calendar', async () => {
    const onSubmit = jest.fn();
    root = createRoot();
    await act(() => root.render(createElement(PaymentFormSheet, {
      initialPayment: {
        ...payment, kind: 'expense', scheduleType: 'monthly_date', dayOfMonth: 31,
        startDate: '2020-01-31', endDate: null, isActive: true,
        remindEnabled: false, remindDaysBefore: 0,
      },
      defaultDate: '2026-12-09', onClose: jest.fn(), onSubmit, onDelete: null,
    })));
    await act(async () => {
      byLabel('Напомнить о платеже').props.onPress();
    });
    // Строки чипов больше нет: день и время читаются как равные пилюли.
    expect(datePill().props.accessibilityLabel).toMatch(
      /^Дата напоминания \d{2}\.\d{2}\.\d{4}\. Изменить$/,
    );
    expect(root.container.queryAll((node) =>
      typeof node.props.accessibilityLabel === 'string' &&
      node.props.accessibilityLabel.startsWith('Время напоминания')).length).toBe(1);
    await act(async () => {
      datePill().props.onPress();
    });
    // Чипы срока лежат под сеткой и по-прежнему означают относительные дни.
    await act(async () => {
      byLabel('За 1 день').props.onPress();
    });
    await act(() => byLabel('Сохранить платёж').props.onPress());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      remindEnabled: true, remindDaysBefore: 1, remindAt: null,
    }));
  });

  it('maps the receipt preset to its one-day lead', async () => {
    const onSubmit = jest.fn();
    root = createRoot();
    await act(() => root.render(createElement(IncomeFormSheet, {
      initialIncome: {
        ...payment, scheduleType: 'monthly_date', dayOfMonth: 31,
        startDate: '2020-01-31', endDate: null,
        remindEnabled: false, remindOnDate: false, remindDaysBefore: 0,
      },
      defaultDate: '2026-12-09', onClose: jest.fn(), onSubmit, onDelete: null,
    })));
    await act(async () => {
      byLabel('Напомнить о поступлении').props.onPress();
    });
    await act(async () => {
      datePill().props.onPress();
    });
    await act(async () => {
      byLabel('За 1 день').props.onPress();
    });
    await act(() => byLabel('Сохранить поступление').props.onPress());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      remindOnDate: false, remindDaysBefore: 1, remindAt: null,
    }));
  });
});

describe('reminder time wheel', () => {
  const openWheel = async (value: string, onConfirm: (clock: string) => void) => {
    root = createRoot();
    await act(() => root.render(createElement(ReminderMomentPicker, {
      visible: true, value, onCancel: jest.fn(), onConfirm,
    })));
  };

  it('keeps a midnight clock instead of falling back to 09:00', async () => {
    const onConfirm = jest.fn();
    await openWheel('00:30', onConfirm);
    expect(byLabel('Часы 00').props.accessibilityState.selected).toBe(true);
    expect(byLabel('Минуты 30').props.accessibilityState.selected).toBe(true);
    await act(() => byLabel('Готово').props.onPress());
    expect(onConfirm).toHaveBeenCalledWith('00:30');
  });

  it('takes a tapped neighbour row and applies it on confirm', async () => {
    const onConfirm = jest.fn();
    await openWheel('09:00', onConfirm);
    await act(() => byLabel('Минуты 45').props.onPress());
    expect(byLabel('Минуты 45').props.accessibilityState.selected).toBe(true);
    await act(() => byLabel('Готово').props.onPress());
    expect(onConfirm).toHaveBeenCalledWith('09:45');
  });

  it('applies a quick clock preset in one tap', async () => {
    const onConfirm = jest.fn();
    await openWheel('09:00', onConfirm);
    await act(() => byLabel('21:00').props.onPress());
    expect(onConfirm).toHaveBeenCalledWith('21:00');
  });
});

describe('amount row layout', () => {
  it.each(['expense', 'income'] as const)('keeps long %s amounts flexible and controls fixed at the right', async (kind) => {
    root = createRoot();
    const props = { defaultDate: '2026-12-09', onClose: jest.fn(), onSubmit: jest.fn(), onDelete: null };
    await act(() => root.render(kind === 'expense'
      ? createElement(PaymentFormSheet, { ...props, initialPayment: { ...payment, kind } })
      : createElement(IncomeFormSheet, { ...props, initialIncome: payment })));
    const amountLabel = kind === 'expense' ? 'Сумма платежа' : 'Сумма поступления';
    const currencyLabel = kind === 'expense' ? 'Валюта платежа' : 'Валюта поступления';
    await act(() => byLabel(amountLabel).props.onLayout({ nativeEvent: { layout: { width: 140 } } }));
    await act(() => byLabel(amountLabel).props.onChangeText('999999999'));
    const style = StyleSheet.flatten(byLabel(amountLabel).props.style);
    expect(style).toMatchObject({ flex: 1, flexShrink: 1, minWidth: 56 });
    expect(style.width).toBeUndefined();
    expect(style.fontSize).toBeLessThan(26);
    const controls = byLabel(currencyLabel).parent!;
    expect(StyleSheet.flatten(controls.props.style)).toMatchObject({
      flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, minWidth: 0,
    });
    expect(StyleSheet.flatten(byLabel(currencyLabel).props.style({ pressed: false }))).toMatchObject({
      flexShrink: 0, height: 36, paddingHorizontal: 12, borderRadius: 999,
    });
    expect(byLabel(currencyLabel).props.hitSlop).toBe(4);
    expect(StyleSheet.flatten(byLabel('Примерная сумма').props.style({ pressed: false }))).toMatchObject({
      flexShrink: 0, minWidth: 44, minHeight: 44,
    });
    for (const preset of CURRENCY_PRESETS) {
      await selectCurrency(currencyLabel, preset.value);
      expect(byLabel(amountLabel).props.value).toBe('999\u00A0999\u00A0999');
      expect(StyleSheet.flatten(byLabel(amountLabel).props.style).fontSize).toBe(style.fontSize);
    }
    await act(() => byLabel('Примерная сумма').props.onPress());
    expect(byLabel(amountLabel).props.value).toBe('999\u00A0999\u00A0999');
    expect(StyleSheet.flatten(byLabel(amountLabel).props.style).fontSize).toBe(style.fontSize);
  });

  it.each([
    ['expense', 360], ['expense', 390], ['income', 360], ['income', 390],
  ] as const)('animates %s currency strip at %spx', async (kind, screenWidth) => {
    jest.useFakeTimers();
    const timing = jest.spyOn(Animated, 'timing');
    try {
      root = createRoot();
      const props = { defaultDate: '2026-12-09', onClose: jest.fn(), onSubmit: jest.fn(), onDelete: null };
      await act(() => root.render(kind === 'expense'
        ? createElement(PaymentFormSheet, { ...props, initialPayment: { ...payment, kind } })
        : createElement(IncomeFormSheet, { ...props, initialIncome: payment })));
      const currencyLabel = kind === 'expense' ? 'Валюта платежа' : 'Валюта поступления';
      const stripLabel = kind === 'expense' ? 'Варианты валюты платежа' : 'Варианты валюты поступления';
      const strip = () => root.container.queryAll((node) => node.props.importantForAccessibility !== undefined)[0]!;
      const stripStyle = () => StyleSheet.flatten(strip().props.style);
      const chevronRotated = () => {
        const arrow = byLabel(currencyLabel).queryAll((node) => node.type === 'ChevronDown')[0]!;
        const style = StyleSheet.flatten(arrow.parent!.props.style) as {
          transform?: readonly { rotate?: string }[];
        };
        return style.transform?.[0]?.rotate === '180deg';
      };
      const controls = byLabel(currencyLabel).parent!;
      const row = controls.parent!;
      const rowWidth = screenWidth - 46;
      const expandedWidth = rowWidth - 50 - 44 - 56 - 8 - 12;
      const assertSynchronized = () => {
        const progress = stripStyle().width / expandedWidth;
        expect(stripStyle().height / 44).toBeCloseTo(progress, 6);
      };
      await act(() => {
        row.props.onLayout({ nativeEvent: { layout: { width: rowWidth } } });
        byLabel(currencyLabel).props.onLayout({ nativeEvent: { layout: { width: 50 } } });
        byLabel('Примерная сумма').props.onLayout({ nativeEvent: { layout: { width: 44 } } });
      });
      expect(strip().parent).toBe(controls);
      expect(byLabel('Примерная сумма').parent).toBe(controls);
      expect(controls.parent!.queryAll((node) => node.props.keyboardType === 'decimal-pad')).toHaveLength(1);
      expect(root.container.queryAll((node) => node.props.accessibilityRole === 'menu')).toHaveLength(0);
      expect(byLabel(stripLabel).props).toMatchObject({
        horizontal: true, showsHorizontalScrollIndicator: false, keyboardShouldPersistTaps: 'handled',
      });
      expect(StyleSheet.flatten(byLabel(stripLabel).props.contentContainerStyle)).toMatchObject({
        flexDirection: 'row', alignItems: 'center', gap: 6,
      });
      await act(() => byLabel(stripLabel).props.onContentSizeChange(222, 44));
      expect(stripStyle()).toMatchObject({ width: 0, height: 0, flexShrink: 1, minWidth: 0, overflow: 'hidden' });
      expect(StyleSheet.flatten(byLabel(stripLabel).props.style)).toMatchObject({ height: 44, flexShrink: 0 });
      expect(chevronRotated()).toBe(false);
      expect(strip().props).toMatchObject({ pointerEvents: 'none', accessibilityElementsHidden: true });
      await act(() => byLabel(currencyLabel).props.onPress());
      expect(chevronRotated()).toBe(true);
      expect(timing).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({
        toValue: 1, duration: 190, useNativeDriver: false,
      }));
      await act(() => jest.advanceTimersByTime(80));
      expect(stripStyle().width).toBeGreaterThan(0);
      expect(stripStyle().width).toBeLessThan(expandedWidth);
      assertSynchronized();
      await act(() => jest.advanceTimersByTime(160));
      expect(stripStyle()).toMatchObject({ width: expandedWidth, height: 44 });
      expect(chevronRotated()).toBe(true);
      expect(expandedWidth).toBeLessThan(222);
      expect(expandedWidth + 50 + 44 + 56 + 8 + 12).toBe(rowWidth);
      expect(strip().props).toMatchObject({ pointerEvents: 'auto', accessibilityElementsHidden: false });
      const { buildTheme } = jest.requireActual<typeof import('@/theme')>('@/theme');
      const theme = buildTheme('dark-minimal');
      for (const preset of CURRENCY_PRESETS) {
        const option = byLabel(preset.label);
        const isSelected = preset.value === 'USD';
        expect(StyleSheet.flatten(option.props.style({ pressed: false }))).toMatchObject({
          height: 30, paddingHorizontal: 10, borderRadius: 999,
          backgroundColor: isSelected ? theme.colors.chipActiveSurface : theme.colors.chipSurface,
        });
        const label = option.queryAll((node) => node.props.children === preset.value)[0]!;
        expect(StyleSheet.flatten(label.props.style)).toMatchObject({
          fontSize: 12.5, fontWeight: isSelected ? '700' : '600',
        });
      }
      await act(() => byLabel('KZT ₸').props.onPress());
      expect(byLabel(currencyLabel).props.accessibilityValue.text).toBe('KZT');
      expect(byLabel(currencyLabel).props.accessibilityState.expanded).toBe(false);
      expect(chevronRotated()).toBe(false);
      expect(timing).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({
        toValue: 0, duration: 190, useNativeDriver: false,
      }));
      expect(stripStyle().width).toBe(expandedWidth);
      await act(() => jest.advanceTimersByTime(80));
      expect(stripStyle().width).toBeGreaterThan(0);
      expect(stripStyle().width).toBeLessThan(expandedWidth);
      assertSynchronized();
      await act(() => jest.advanceTimersByTime(160));
      expect(stripStyle()).toMatchObject({ width: 0, height: 0 });
      expect(chevronRotated()).toBe(false);
      expect(strip().props.importantForAccessibility).toBe('no-hide-descendants');
      await act(() => byLabel(currencyLabel).props.onPress());
      await act(() => jest.advanceTimersByTime(80));
      const partialWidth = stripStyle().width;
      await act(() => byLabel(currencyLabel).props.onPress());
      expect(stripStyle().width).toBe(partialWidth);
      assertSynchronized();
      await act(() => jest.advanceTimersByTime(48));
      const closingWidth = stripStyle().width;
      expect(closingWidth).toBeLessThan(partialWidth);
      await act(() => byLabel(currencyLabel).props.onPress());
      expect(stripStyle().width).toBe(closingWidth);
      assertSynchronized();
      await act(() => jest.advanceTimersByTime(240));
      expect(stripStyle()).toMatchObject({ width: expandedWidth, height: 44 });
      expect(chevronRotated()).toBe(true);
    } finally {
      await act(() => root.unmount());
      timing.mockRestore();
      jest.useRealTimers();
    }
  });

  it('does not dirty a form just by opening and dismissing the currency strip', async () => {
    const { onClose } = await income();
    await act(() => byLabel('Валюта поступления').props.onPress());
    await act(() => byLabel('Валюта поступления').props.onPress());
    expect(byLabel('Валюта поступления').props.accessibilityState.expanded).toBe(false);
    await act(() => byLabel('Закрыть').props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('income discovery', () => {
  const receipt = { payment: { ...payment, isActive: true }, currency: 'RUB' as const, amount: 444 };

  it('sums the receipts of the period and opens the full income list', async () => {
    const onViewIncomes = jest.fn();
    root = createRoot();
    await act(() => root.render(createElement(PeriodStatsCard, {
      ...periodHeader,
      summary: summarizeOccurrences([], '2026-12-09'),
      periodIncome: { totals: { RUB: 488 } },
      nextIncome: { payment, currency: 'USD', amount: 1000, dueDate: '2026-12-10' },
      lastIncome: null,
      onAddIncome: jest.fn(), onViewIncomes, onOpenUnpriced: jest.fn(),
    })));
    const text = (value: string) => root.container.queryAll((node) => node.props.children === value)[0]!;
    expect(text(`+${formatMoney(488)}`).props).toMatchObject({ numberOfLines: 1, adjustsFontSizeToFit: true });
    // Подпись и дата делят стопку: дата никогда не обрезается до «15 д…».
    expect(text('Ближайшее').props.numberOfLines).toBe(1);
    expect(text(formatDayMonth('2026-12-10')).props.numberOfLines).toBe(1);
    expect(text(`+${formatMoney(1000, 'USD')}`).props)
      .toMatchObject({ numberOfLines: 1, adjustsFontSizeToFit: true });
    await act(() => byLabel('Поступления').props.onPress());
    expect(onViewIncomes).toHaveBeenCalledTimes(1);
  });

  it('falls back to a zero total and the add action when the period has no receipts', async () => {
    const onViewIncomes = jest.fn();
    const onAddIncome = jest.fn();
    root = createRoot();
    await act(() => root.render(createElement(PeriodStatsCard, {
      ...periodHeader,
      summary: summarizeOccurrences([], '2026-12-09'),
      periodIncome: { totals: {} },
      nextIncome: null, lastIncome: null,
      onAddIncome, onViewIncomes, onOpenUnpriced: jest.fn(),
    })));
    const text = (value: string) => root.container.queryAll((node) => node.props.children === value)[0]!;
    expect(text(formatMoney(0))).toBeTruthy();
    expect(root.container.queryAll((node) => typeof node.props.children === 'string' &&
      (node.props.children.startsWith('Последнее ·') || node.props.children.startsWith('Ближайшее ·'))))
      .toHaveLength(0);
    expect(StyleSheet.flatten(byLabel('Добавить поступление').props.style({ pressed: false })))
      .toMatchObject({ justifyContent: 'flex-end' });
    await act(() => byLabel('Добавить поступление').props.onPress());
    expect(onAddIncome).toHaveBeenCalledTimes(1);
    await act(() => byLabel('Поступления').props.onPress());
    expect(onViewIncomes).toHaveBeenCalledTimes(1);
  });

  it.each(THEME_IDS)('keeps two neighbour lines in %s', async (themeId) => {
    mockThemeId = themeId;
    const theme = buildTheme(themeId);
    const onViewIncomes = jest.fn();
    root = createRoot();
    await act(() => root.render(createElement(PeriodStatsCard, {
      ...periodHeader,
      summary: summarizeOccurrences([], '2026-12-10'),
      periodIncome: { totals: { RUB: 488 } },
      nextIncome: { ...receipt, dueDate: '2026-12-15' },
      lastIncome: { ...receipt, amount: 44, dueDate: '2026-12-07' },
      onAddIncome: jest.fn(), onViewIncomes, onOpenUnpriced: jest.fn(),
    })));
    const text = (value: string) => root.container.queryAll((node) => node.props.children === value)[0]!;
    const header = byLabel('Поступления');
    expect(StyleSheet.flatten(text('Поступления').props.style))
      .toMatchObject({ fontSize: 12, color: theme.colors.textSecondary });
    expect(byType('ChevronRight').props).toMatchObject({ size: 12, color: theme.colors.textSecondary });
    expect(text(`+${formatMoney(488)}`)).toBeTruthy();
    const nextKicker = text('Ближайшее');
    expect(nextKicker.props.numberOfLines).toBe(1);
    expect(StyleSheet.flatten(nextKicker.props.style))
      .toMatchObject({ fontSize: 11, fontWeight: '500', color: theme.colors.textSecondary });
    expect(text(formatDayMonth('2026-12-15')).props.numberOfLines).toBe(1);
    const nextSum = text(`+${formatMoney(444)}`);
    expect(nextSum.props).toMatchObject({ numberOfLines: 1, adjustsFontSizeToFit: true });
    expect(StyleSheet.flatten(nextSum.props.style))
      .toMatchObject({ fontSize: 12, fontWeight: '700', color: theme.colors.textPrimary });
    expect(root.container.queryAll((node) => typeof node.props.children === 'string' &&
      node.props.children.startsWith('Последнее ·'))).toHaveLength(0);
    expect(byLabel('Добавить поступление')).toBeUndefined();
    expect(text('Нет будущих')).toBeUndefined();
    expect(text('Не задано')).toBeUndefined();
    await act(() => header.props.onPress());
    expect(onViewIncomes).toHaveBeenCalledTimes(1);
  });

  it.each([null, 44])('falls back to the last receipt with amount %s', async (amount) => {
    /** Ожидания следуют отрисованной палитре, а не значению по умолчанию при первом запуске. */
    const theme = buildTheme(mockThemeId);
    const onViewIncomes = jest.fn();
    const onAddIncome = jest.fn();
    root = createRoot();
    await act(() => root.render(createElement(PeriodStatsCard, {
      ...periodHeader,
      summary: summarizeOccurrences([], '2026-12-10'),
      periodIncome: { totals: amount === null ? {} : { RUB: amount } },
      nextIncome: null,
      lastIncome: { payment, currency: 'RUB', amount, dueDate: '2026-12-07' },
      onAddIncome, onViewIncomes, onOpenUnpriced: jest.fn(),
    })));
    const text = (value: string) => root.container.queryAll((node) => node.props.children === value)[0]!;
    const kicker = text('Последнее');
    expect(kicker.props.numberOfLines).toBe(1);
    expect(StyleSheet.flatten(kicker.props.style))
      .toMatchObject({ fontSize: 11, fontWeight: '500', color: theme.colors.textMuted });
    expect(text(formatDayMonth('2026-12-07')).props.numberOfLines).toBe(1);
    if (amount === null) {
      const sum = text('Зачисление');
      expect(sum.props).toMatchObject({ numberOfLines: 1, adjustsFontSizeToFit: true });
    } else {
      // Единственное поступление, равное итогу периода, уже есть в шапке:
      // та же сумма не повторяется под датой.
      const sums = root.container.queryAll(
        (node) => node.props.children === `+${formatMoney(amount)}`,
      );
      expect(sums).toHaveLength(1);
    }
    expect(root.container.queryAll((node) => typeof node.props.children === 'string' &&
      node.props.children.startsWith('Ближайшее ·'))).toHaveLength(0);
    expect(byLabel('Добавить поступление')).toBeUndefined();
    await act(() => byLabel('Поступления').props.onPress());
    expect(onViewIncomes).toHaveBeenCalledTimes(1);
    expect(onAddIncome).not.toHaveBeenCalled();
  });

  it.each([null, 999999999])('keeps the upcoming sum with amount %s on one scalable line', async (amount) => {
    root = createRoot();
    await act(() => root.render(createElement(PeriodStatsCard, {
      ...periodHeader,
      summary: summarizeOccurrences([], '2026-12-09'),
      periodIncome: { totals: { RUB: 488 } },
      lastIncome: null,
      nextIncome: { payment, currency: 'RUB', amount, dueDate: '2026-12-15' },
      onAddIncome: jest.fn(), onViewIncomes: jest.fn(), onOpenUnpriced: jest.fn(),
    })));
    const text = (value: string) => root.container.queryAll((node) => node.props.children === value)[0]!;
    const kicker = text('Ближайшее');
    expect(kicker.props.numberOfLines).toBe(1);
    const sum = text(amount === null ? 'Зачисление' : `+${formatMoney(amount)}`);
    expect(sum.props).toMatchObject({ numberOfLines: 1, adjustsFontSizeToFit: true });
    expect(root.container.queryAll((node) => typeof node.props.children === 'string' &&
      node.props.children.startsWith('Последнее ·'))).toHaveLength(0);
    expect(byLabel('Добавить поступление')).toBeUndefined();
  });

  it('filters all entries by income and supports searching, editing, deleting and undoing', async () => {
    mockRoute.kind = 'income';
    mockPeriod.payments = [
      payment,
      { ...payment, id: 'expense', title: 'Rent', kind: 'expense', currency: 'EUR' },
      { ...payment, id: 'old-income', title: 'Past receipt', scheduleType: 'once', startDate: '2025-01-01', endDate: null, isActive: true },
    ];
    root = createRoot();
    await act(() => root.render(createElement(AllPaymentsScreen)));
    const entries = () => root.container.queryAll((node) => node.props.accessibilityHint === 'Открыть форму');
    expect(byLabel('Тип записей').props.value).toBe('income');
    expect(entries()).toHaveLength(2);
    expect(entries().every((node) => node.props.accessibilityLabel.includes('Поступление'))).toBe(true);
    await act(() => byLabel('Поиск по названию платежа').props.onChangeText('Salary'));
    expect(entries()).toHaveLength(1);
    await act(() => entries()[0]!.props.onPress());
    expect(byLabel('Валюта поступления').props.accessibilityValue.text).toBe('USD');
    await selectCurrency('Валюта поступления', 'KZT');
    await act(() => byLabel('Сохранить поступление').props.onPress());
    expect(mockPeriod.savePayment).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'income', currency: 'KZT' }), { id: payment.id },
    );
    await act(() => entries()[0]!.props.onPress());
    await act(() => byLabel('Удалить поступление').props.onPress());
    expect(mockPeriod.deletePayment).not.toHaveBeenCalled();
    await act(() => dialog('Удалить поступление?').props.onCancel());
    expect(mockPeriod.deletePayment).not.toHaveBeenCalled();
    await act(() => byLabel('Удалить поступление').props.onPress());
    await act(() => dialog('Удалить поступление?').props.onConfirm());
    expect(mockPeriod.deletePayment).toHaveBeenCalledWith(payment.id);
    await act(() => byType('UndoSnackbar').props.onAction());
    expect(mockPeriod.restorePayment).toHaveBeenCalledWith(expect.objectContaining({ payment }));
    await act(() => byLabel('Тип записей').props.onChange('all'));
    expect(router.setParams).toHaveBeenCalledWith({ kind: 'all' });
  });
});

describe('income date window actions', () => {
  const windowed: Payment = {
    ...payment,
    isActive: true,
    dayOfMonth: 30,
    startDate: '2026-12-30',
    windowStartDate: '2026-12-25',
  };

  it('shows the range on the home card and confirms an exact date in the compact picker', async () => {
    const onConfirmIncomeDate = jest.fn();
    root = createRoot();
    await act(() => root.render(createElement(PeriodStatsCard, {
      ...periodHeader,
      summary: summarizeOccurrences([], '2026-12-09'),
      periodIncome: { totals: {} },
      nextIncome: { payment: windowed, currency: 'USD', amount: 1000, dueDate: '2026-12-30' },
      lastIncome: null,
      onAddIncome: jest.fn(), onViewIncomes: jest.fn(), onOpenUnpriced: jest.fn(),
      onConfirmIncomeDate,
    })));
    expect(root.container.queryAll((node) => node.props.children === '25–30 дек')).toHaveLength(1);
    expect(root.container.queryAll((node) => node.props.children === formatDayMonth('2026-12-30')))
      .toHaveLength(0);
    await act(() => byLabel('Указать дату').props.onPress());
    await act(() => byLabel('2026-12-27').props.onPress());
    let save = root.container.queryAll((node) => node.props.children === 'Сохранить')[0]!;
    while (save.type !== 'Pressable' && save.parent) {
      save = save.parent;
    }
    await act(() => save.props.onPress());
    expect(onConfirmIncomeDate).toHaveBeenCalledWith(windowed, '2026-12-27');
  });

  it('replaces the passive caption on all entries and preserves the recurring window', async () => {
    mockPeriod.payments = [windowed];
    root = createRoot();
    await act(() => root.render(createElement(AllPaymentsScreen)));
    expect(root.container.queryAll((node) => typeof node.props.children === 'string' &&
      node.props.children.includes('ожидает дату'))).toHaveLength(0);
    expect(root.container.queryAll((node) => node.props.children === 'Указать\u00A0дату\u00A0›'))
      .toHaveLength(1);
    await act(() => byLabel('Указать дату').props.onPress());
    await act(() => byLabel('2026-12-27').props.onPress());
    let save = root.container.queryAll((node) => node.props.children === 'Сохранить')[0]!;
    while (save.type !== 'Pressable' && save.parent) {
      save = save.parent;
    }
    await act(() => save.props.onPress());
    expect(mockPeriod.savePayment).toHaveBeenCalledWith(
      expect.objectContaining({
        startDate: '2026-12-27',
        dayOfMonth: 27,
        windowStartDate: '2026-12-25',
      }),
      { id: windowed.id },
    );
  });

  /** Видимый текст действия несёт неразрывные пробелы, а лейбл для скринридера — обычные. */
  const actionNodes = () =>
    root.container.queryAll((node) => node.props.children === 'Указать\u00A0дату\u00A0›');
  /** Расписание и диапазон лежат вложенно во фрагментах мета-Text: ищем текст рекурсивно. */
  const containsText = (children: unknown, value: string): boolean => {
    if (children === value) return true;
    if (Array.isArray(children)) return children.some((child) => containsText(child, value));
    if (isValidElement(children)) {
      return containsText((children.props as { children?: unknown }).children, value);
    }
    return false;
  };
  const textNodes = (value: string) =>
    root.container.queryAll((node) => node.type === 'Text' && containsText(node.props.children, value));

  /** Подтверждение даты в компактном пикере: день, затем «Сохранить» его Pressable. */
  async function confirmDate(iso: string) {
    await act(() => byLabel('Указать дату').props.onPress());
    await act(() => byLabel(iso).props.onPress());
    let save = root.container.queryAll((node) => node.props.children === 'Сохранить')[0]!;
    while (save.type !== 'Pressable' && save.parent) {
      save = save.parent;
    }
    await act(() => save.props.onPress());
  }

  it('renders the recurring monthly window as schedule word plus range with a plain spoken label', async () => {
    mockPeriod.payments = [
      { ...windowed, dayOfMonth: 27, startDate: '2026-12-27', windowStartDate: '2026-12-23' },
    ];
    root = createRoot();
    await act(() => root.render(createElement(AllPaymentsScreen)));
    expect(textNodes('27 числа')).toHaveLength(1);
    expect(textNodes('23–27 дек')).toHaveLength(1);
    expect(actionNodes()).toHaveLength(1);
    const action = byLabel('Указать дату');
    expect(action.props.accessibilityLabel).toBe('Указать дату');
    expect(action.props.children).toBe('Указать\u00A0дату\u00A0›');
    const entry = root.container.queryAll(
      (node) => node.props.accessibilityHint === 'Открыть форму',
    )[0]!;
    expect(entry.props.accessibilityLabel).toContain('23–27 дек, укажите дату');
  });

  it('clears the window and the action after a one-off income confirms an exact date', async () => {
    const onceWindowed: Payment = {
      ...windowed, scheduleType: 'once', dayOfMonth: null, endDate: null,
    };
    mockPeriod.payments = [onceWindowed];
    root = createRoot();
    await act(() => root.render(createElement(AllPaymentsScreen)));
    expect(textNodes('разовый')).toHaveLength(1);
    expect(textNodes('25–30 дек')).toHaveLength(1);
    expect(actionNodes()).toHaveLength(1);
    await confirmDate('2026-12-28');
    expect(mockPeriod.savePayment).toHaveBeenCalledWith(
      expect.objectContaining({ startDate: '2026-12-28', dayOfMonth: null, windowStartDate: null }),
      { id: onceWindowed.id },
    );
    mockPeriod.payments = [{ ...onceWindowed, startDate: '2026-12-28', windowStartDate: null }];
    await act(() => root.render(createElement(AllPaymentsScreen)));
    expect(actionNodes()).toHaveLength(0);
    expect(textNodes('25–30 дек')).toHaveLength(0);
    expect(textNodes(`разовый · ${formatDayMonth('2026-12-28')}`)).toHaveLength(1);
  });

  it('keeps the floating template after a recurring confirmation and refreshes the range', async () => {
    mockPeriod.payments = [windowed];
    root = createRoot();
    await act(() => root.render(createElement(AllPaymentsScreen)));
    expect(textNodes('25–30 дек')).toHaveLength(1);
    await confirmDate('2026-12-27');
    mockPeriod.payments = [{ ...windowed, startDate: '2026-12-27', dayOfMonth: 27 }];
    await act(() => root.render(createElement(AllPaymentsScreen)));
    expect(textNodes('27 числа')).toHaveLength(1);
    expect(textNodes('25–27 дек')).toHaveLength(1);
    expect(actionNodes()).toHaveLength(1);
  });

  it('keeps the interval schedule word next to the window range', async () => {
    mockPeriod.payments = [
      {
        ...windowed, scheduleType: 'interval', intervalValue: 2, intervalUnit: 'week',
        dayOfMonth: null,
      },
    ];
    root = createRoot();
    await act(() => root.render(createElement(AllPaymentsScreen)));
    expect(textNodes('каждые 2 недели')).toHaveLength(1);
    expect(textNodes('25–30 дек')).toHaveLength(1);
    expect(actionNodes()).toHaveLength(1);
  });

  it('renders month-end and year-crossing windows without clipping the range', async () => {
    mockPeriod.payments = [
      { ...windowed, id: 'month-end', dayOfMonth: 31, startDate: '2027-01-31', windowStartDate: '2027-01-29' },
      { ...windowed, id: 'new-year', dayOfMonth: 2, startDate: '2027-01-02', windowStartDate: '2026-12-29' },
    ];
    root = createRoot();
    await act(() => root.render(createElement(AllPaymentsScreen)));
    expect(textNodes('29–31 янв')).toHaveLength(1);
    expect(textNodes('29 дек – 2 янв')).toHaveLength(1);
    expect(actionNodes()).toHaveLength(2);
  });
});

describe('monthly overview end dates', () => {
  it('excludes ended expenses and income from monthly totals while keeping their rows', async () => {
    mockPeriod.payments = [
      { ...payment, id: 'ended-expense', title: 'Ended expense', kind: 'expense', isActive: true, amount: 900, endDate: '2026-12-08' },
      { ...payment, id: 'active-expense', title: 'Current expense', kind: 'expense', isActive: true, amount: 100, endDate: '2026-12-09' },
      { ...payment, id: 'ended-income', title: 'Ended income', isActive: true, amount: 5000, endDate: '2026-12-08' },
      { ...payment, id: 'active-income', title: 'Current income', isActive: true, amount: 2000, endDate: null },
    ];
    root = createRoot();
    await act(() => root.render(createElement(AllPaymentsScreen)));
    const entries = root.container.queryAll((node) => node.props.accessibilityHint === 'Открыть форму');
    expect(entries).toHaveLength(4);
    expect(root.container.queryAll((node) => Array.isArray(node.props.children) &&
      node.props.children.join('') === `${formatMoney(100, 'USD')} в месяц`).length).toBeGreaterThan(0);
    expect(root.container.queryAll((node) => Array.isArray(node.props.children) &&
      node.props.children.join('') === `+ ${formatMoney(2000, 'USD')} в месяц поступлений`).length).toBeGreaterThan(0);
  });
});

describe('calculator result commitment and precision', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });
  const mount = async () => {
    root = createRoot();
    await act(() => root.render(createElement(CalculatorSheet, {
      rows: [], summary: summarizeOccurrences([], '2026-12-09'), nextIncome: null, onClose: jest.fn(),
    })));
  };
  const keys = async (...labels: string[]) => {
    for (const label of labels) await act(async () => { byLabel(label).props.onPress(); });
  };
  /** Верхняя строка: активный ввод; пробелы-разделители обычные, не неразрывные. */
  const expectEntry = (text: string) => {
    expect(byLabel('Ввод').props.children).toBe(text.replace(/\u00A0/g, ' '));
  };
  /** Нижняя строка: живой результат, виден только когда во вводе есть оператор. */
  const expectResult = (text: string, symbol = '₽') => {
    expect(root.container.queryAll((node) => node.props.children === `= ${text}\u00A0${symbol}`).length).toBeGreaterThan(0);
  };
  const expectNoResult = () => {
    expect(root.container.queryAll((node) => typeof node.props.children === 'string' &&
      node.props.children.startsWith('= ')).length).toBe(0);
  };

  it('commits addition before multiplication and starts a fresh number after equals', async () => {
    await mount();
    await keys('2', '+', '3', 'Равно', '×', '4', 'Равно');
    expectEntry('20');
    expectNoResult();
    await keys('7');
    expectEntry('7');
  });

  it('keeps zero results usable as an operand and preserves their decimal separator', async () => {
    await mount();
    await keys('2', '−', '2', 'Равно', '×', '4', 'Равно');
    expectEntry('0');
    await keys(',', '5');
    expectEntry('0,5');
  });

  it('replaces a dangling operator instead of chaining signs', async () => {
    await mount();
    await keys('9', '6', '5', '4', '+');
    expect(root.container.queryAll((node) => node.props.children === '9 654 +').length).toBeGreaterThan(0);
    await keys('+', '−', '1', '0');
    expectResult('9\u00A0644');
    expect(root.container.queryAll((node) => node.props.children === '9 654 − 10').length).toBeGreaterThan(0);
  });

  it('keeps one comma per number and never stacks leading zeros', async () => {
    await mount();
    await keys(',', '5', ',', '2');
    expectEntry('0,52');
    await keys('Очистить', '0', '0', '7');
    expectEntry('7');
    await keys('Очистить', '0', '0');
    expectEntry('0');
  });

  it('starts a fresh number after a quick pill instead of gluing digits', async () => {
    const expense = { ...payment, kind: 'expense' as const, isActive: true, currency: 'RUB' as const,
      scheduleType: 'once' as const, startDate: '2026-12-09', endDate: null, amount: 100, title: 'RUB bill' };
    const rows = schedulePayments([expense], { start: '2026-12-09', end: '2026-12-09' });
    root = createRoot();
    await act(() => root.render(createElement(CalculatorSheet, {
      rows, summary: summarizeOccurrences(rows, '2026-12-09'), nextIncome: null, onClose: jest.fn(),
    })));
    await act(() => byLabel(`Осталось, ${formatMoney(100, 'RUB')}`).props.onPress());
    expectEntry('100');
    await keys('7');
    expectEntry('7');
  });

  it.each([
    { keys: ['1', ',', '2', '5', '+', '2', ',', '5'], value: '3.75', shown: '3,75' },
    { keys: ['1', '÷', '3'], value: '0.33', shown: '0,33' },
    { keys: ['0', '−', '1', '÷', '4'], value: '-0.25', shown: '−0,25' },
    { keys: ['1', '2', '3', '4', ',', '5'], value: '1234.5', shown: '1\u00A0234,5' },
  ])('copies the displayed precision for $value before and after equals', async ({ keys: input, value, shown }) => {
    await mount();
    await keys(...input);
    if (input.some((key) => ['+', '−', '×', '÷', '%'].includes(key))) {
      expectResult(shown);
    } else {
      expectEntry(shown);
      expectNoResult();
    }
    await keys('Скопировать итог');
    expect(Clipboard.setStringAsync).toHaveBeenLastCalledWith(value);
    await keys('Равно');
    expectEntry(shown);
    expectNoResult();
    await keys('Скопировать итог');
    expect(Clipboard.setStringAsync).toHaveBeenLastCalledWith(value);
  });

  it('does not commit invalid arithmetic or allow copying it', async () => {
    await mount();
    await keys('2', '+', 'Равно', '3');
    expectResult('5');
    await keys('Очистить', '1', '÷', '0', 'Равно');
    expect(byLabel('Скопировать итог').props.disabled).toBe(true);
    expect(Clipboard.setStringAsync).not.toHaveBeenCalled();
  });

  it('commits the ticked group once before subsequent operations', async () => {
    const rows = schedulePayments([{ ...payment, kind: 'expense', isActive: true, amount: 3,
      scheduleType: 'once', startDate: '2026-12-09', endDate: null,
    }], { start: '2026-12-09', end: '2026-12-09' });
    root = createRoot();
    await act(() => root.render(createElement(CalculatorSheet, {
      rows, summary: summarizeOccurrences(rows, '2026-12-09'), nextIncome: null, onClose: jest.fn(),
    })));
    await keys('1', '0', 'Платежи периода, 1');
    const checkbox = () => root.container.queryAll((node) => node.props.accessibilityRole === 'checkbox')[0]!;
    await act(() => checkbox().props.onPress());
    // Отмеченный платёж присоединяется к вводу с плюсом, а не с принудительным минусом.
    expectEntry('10 + 3');
    expectResult('13', '$');
    await keys('Равно');
    expect(checkbox().props.accessibilityState.checked).toBe(false);
    await keys('Равно', '×', '4', 'Равно');
    expectEntry('52');
  });

  it('brackets a multi-charge group under a minus and takes it away whole', async () => {
    const rows = schedulePayments([
      { ...payment, id: 'big', kind: 'expense', isActive: true, amount: 456,
        scheduleType: 'once', startDate: '2026-12-09', endDate: null },
      { ...payment, id: 'small', kind: 'expense', isActive: true, amount: 44,
        scheduleType: 'once', startDate: '2026-12-09', endDate: null },
    ], { start: '2026-12-09', end: '2026-12-09' });
    root = createRoot();
    await act(() => root.render(createElement(CalculatorSheet, {
      rows, summary: summarizeOccurrences(rows, '2026-12-09'), nextIncome: null, onClose: jest.fn(),
    })));
    const boxes = () => root.container.queryAll((node) => node.props.accessibilityRole === 'checkbox');
    await keys('3', '3', '4', '−', 'Платежи периода, 2');
    await act(() => boxes()[0]!.props.onPress());
    // Одному платежу скобки не нужны: `334 − 456`.
    expectEntry('334 − 456');
    await act(() => boxes()[1]!.props.onPress());
    expectEntry('334 − (456 + 44)');
    expectResult('−166', '$');
    // Снятие отметки разворачивает группу и оставляет минус.
    await act(() => boxes()[1]!.props.onPress());
    expectEntry('334 − 456');
    await act(() => boxes()[1]!.props.onPress());
    // Backspace стирает всю скобку вместе с оператором.
    await keys('Удалить последний символ');
    expectEntry('334');
    expect(boxes().every((node) => node.props.accessibilityState.checked === false)).toBe(true);
  });
});

describe('currency-isolated calculator', () => {
  it('limits totals and checklist to the selected currency and clears arithmetic on switching', async () => {
    const expense = { ...payment, kind: 'expense' as const, isActive: true, scheduleType: 'once' as const, startDate: '2026-12-09' };
    const rows = schedulePayments([
      { ...expense, id: 'rub', title: 'RUB bill', amount: 100, currency: 'RUB' },
      { ...expense, id: 'usd', title: 'USD bill', amount: 20, currency: 'USD' },
    ], { start: '2026-12-09', end: '2026-12-09' });
    root = createRoot();
    await act(() => root.render(createElement(CalculatorSheet, {
      rows, summary: summarizeOccurrences(rows, '2026-12-09'),
      nextIncome: { payment, currency: 'USD', amount: 1000, dueDate: '2026-12-10' }, onClose: jest.fn(),
    })));
    const currencySwitch = () => root.container.queryAll(
      (node) => node.type === 'SegmentedControl' && node.props.accessibilityLabel === 'Валюта расчёта',
    )[0]!;
    expect(currencySwitch().props.value).toBe('RUB');
    expect(byLabel(`Поступление, ${formatMoney(1000, 'USD')}`)).toBeUndefined();
    await act(() => byLabel(`Осталось, ${formatMoney(100, 'RUB')}`).props.onPress());
    await act(() => byLabel('Платежи периода, 1').props.onPress());
    await act(() => byLabel(`RUB bill · ${formatDayMonth('2026-12-09')}, ${formatMoney(100, 'RUB')}`).props.onPress());
    await act(() => currencySwitch().props.onChange('USD'));
    expect(byLabel(`Осталось, ${formatMoney(20, 'USD')}`)).toBeDefined();
    expect(byLabel(`Поступление, ${formatMoney(1000, 'USD')}`)).toBeDefined();
    const items = root.container.queryAll((node) => node.props.accessibilityRole === 'checkbox');
    expect(items).toHaveLength(1);
    expect(items[0]!.props.accessibilityLabel).toContain('USD bill');
    expect(items[0]!.props.accessibilityState.checked).toBe(false);
    expect(byLabel('Ввод').props.children).toBe('0');
    await act(() => currencySwitch().props.onChange('RUB'));
    expect(root.container.queryAll((node) => node.props.accessibilityRole === 'checkbox')[0]!.props.accessibilityState.checked).toBe(false);
  });
});

/** Вхождение без цены: ни определение, ни переопределение не несут сумму. */
const unpricedRow = (id: string, dueDate: string, title = `Счёт ${id}`) => ({
  payment: {
    ...payment, id, title, kind: 'expense' as const, amount: null,
    currency: 'RUB' as const, isActive: true,
  },
  occurrence: {
    id: `${id}@${dueDate}`, paymentId: id, dueDate, actualAmount: null,
    isPaid: false, paidAt: null,
  },
});

describe('unpriced occurrences of the period card (#52)', () => {
  const text = (value: string) =>
    root.container.queryAll((node) => node.props.children === value)[0]!;
  const overdueExpense = {
    payment: {
      ...payment, id: 'rent', title: 'Аренда', kind: 'expense' as const,
      amount: 534, currency: 'RUB' as const, isActive: true,
    },
    occurrence: {
      id: 'rent@2026-12-01', paymentId: 'rent', dueDate: '2026-12-01',
      actualAmount: null, isPaid: false, paidAt: null,
    },
  };

  it('turns the unpriced tail into one clickable count line', async () => {
    root = createRoot();
    const onOpenUnpriced = jest.fn();
    await act(() => root.render(createElement(PeriodStatsCard, {
      ...periodHeader,
      summary: summarizeOccurrences(
        [unpricedRow('a', '2026-12-10'), unpricedRow('b', '2026-12-11')],
        '2026-12-09',
      ),
      periodIncome: { totals: {} },
      nextIncome: null, lastIncome: null,
      onAddIncome: jest.fn(), onViewIncomes: jest.fn(), onOpenUnpriced,
    })));
    expect(text('Без суммы')).toBeTruthy();
    expect(text('2 платежа').props.numberOfLines).toBe(1);
    const opener = byLabel('Показать 2 платежа без суммы');
    expect(opener.props.accessibilityRole).toBe('button');
    await act(() => opener.props.onPress());
    expect(onOpenUnpriced).toHaveBeenCalledTimes(1);
  });

  it('keeps unpriced overdue occurrences inside the single unpriced line', async () => {
    root = createRoot();
    const onOpenUnpriced = jest.fn();
    await act(() => root.render(createElement(PeriodStatsCard, {
      ...periodHeader,
      summary: summarizeOccurrences(
        [unpricedRow('late-a', '2026-12-01'), unpricedRow('late-b', '2026-12-02')],
        '2026-12-09',
      ),
      periodIncome: { totals: {} },
      nextIncome: null, lastIncome: null,
      onAddIncome: jest.fn(), onViewIncomes: jest.fn(), onOpenUnpriced,
    })));
    // Просроченных сумм нет, поэтому просроченные строки рисует сам список.
    expect(root.container.queryAll((node) => node.props.children === 'Просрочено')).toHaveLength(0);
    expect(text('Без суммы')).toBeTruthy();
    const opener = byLabel('Показать 2 платежа без суммы');
    expect(opener.props.accessibilityRole).toBe('button');
    await act(() => opener.props.onPress());
    expect(onOpenUnpriced).toHaveBeenCalledTimes(1);
  });

  it('keeps a lone overdue sum without the unpriced opener', async () => {
    root = createRoot();
    const onOpenUnpriced = jest.fn();
    await act(() => root.render(createElement(PeriodStatsCard, {
      ...periodHeader,
      summary: summarizeOccurrences([overdueExpense], '2026-12-09'),
      periodIncome: { totals: {} },
      nextIncome: null, lastIncome: null,
      onAddIncome: jest.fn(), onViewIncomes: jest.fn(), onOpenUnpriced,
    })));
    expect(text('Просрочено')).toBeTruthy();
    expect(text(formatMoney(534))).toBeTruthy();
    expect(root.container.queryAll(
      (node) => node.props.accessibilityHint === 'Открыть полный список с датами',
    )).toHaveLength(0);
  });

  it('folds the overdue sum and the unpriced tail into one figure line', async () => {
    root = createRoot();
    const onOpenUnpriced = jest.fn();
    await act(() => root.render(createElement(PeriodStatsCard, {
      ...periodHeader,
      summary: summarizeOccurrences([
        overdueExpense,
        unpricedRow('u1', '2026-12-10'),
        unpricedRow('u2', '2026-12-11'),
        unpricedRow('u3', '2026-12-15'),
        unpricedRow('u4', '2026-12-18'),
        unpricedRow('u5', '2026-12-20'),
      ], '2026-12-09'),
      periodIncome: { totals: {} },
      nextIncome: null, lastIncome: null,
      onAddIncome: jest.fn(), onViewIncomes: jest.fn(), onOpenUnpriced,
    })));
    // Одна строка подписи, одна цифра: просроченная сумма и хвост стоят рядом
    // и переносятся друг под друга вместо обрезки.
    expect(root.container.queryAll((node) => node.props.children === 'Просрочено')).toHaveLength(1);
    expect(root.container.queryAll((node) => node.props.children === '+ 5 без суммы'))
      .toHaveLength(1);
    const amountColors = root.container
      .queryAll((node) => node.props.children === formatMoney(534))
      .map((node) => StyleSheet.flatten(node.props.style)?.color);
    expect(amountColors).toContain(buildTheme(mockThemeId).colors.overdueText);
    const opener = byLabel(`Просрочено ${formatMoney(534)}. Показать 5 платежей без суммы`);
    expect(opener.props.accessibilityRole).toBe('button');
    await act(() => opener.props.onPress());
    expect(onOpenUnpriced).toHaveBeenCalledTimes(1);
  });
});

describe('unpriced sheet (#52)', () => {
  it('keeps equal names on different dates as separate read-only rows', async () => {
    root = createRoot();
    const onClose = jest.fn();
    await act(() => root.render(createElement(UnpricedSheet, {
      items: [
        { title: 'Интернет', dueDate: '2026-12-05' },
        { title: 'Интернет', dueDate: '2026-12-20' },
      ],
      onClose,
    })));
    const early = byLabel(`Интернет, ${formatDayMonthLong('2026-12-05')}, без суммы`);
    const late = byLabel(`Интернет, ${formatDayMonthLong('2026-12-20')}, без суммы`);
    expect(early.props.accessibilityRole).toBe('text');
    expect(late.props.accessibilityRole).toBe('text');
    expect(early.props.onPress).toBeUndefined();
    expect(root.container.queryAll((node) => node.props.children === '2 платежа')).toHaveLength(1);
    await act(() => byLabel('Закрыть').props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('explains an empty list instead of leaving a blank sheet', async () => {
    root = createRoot();
    await act(() => root.render(createElement(UnpricedSheet, {
      items: [], onClose: jest.fn(),
    })));
    expect(root.container.queryAll(
      (node) => node.props.children === 'В периоде нет платежей без суммы',
    )).toHaveLength(1);
  });
});

describe('narrow row actions', () => {
  it('keeps one «⋮» button per row and folds both actions into its menu', async () => {
    mockPeriod.payments = [{ ...payment, title: 'Salary', isActive: true }];
    root = createRoot();
    await act(() => root.render(createElement(AllPaymentsScreen)));
    // Короткая подпись поиска остаётся целиком внутри поля рядом с фильтром.
    expect(byLabel('Поиск по названию платежа').props.placeholder).toBe('Поиск');
    // Три строки стопкой: заголовок 16/600, вся сумма 17/700, расписание 13.
    const title = root.container.queryAll(
      (node) => node.props.children === 'Salary' && node.props.numberOfLines === 1,
    )[0]!;
    expect(StyleSheet.flatten(title.props.style)).toMatchObject({ fontSize: 16, fontWeight: '600' });
    const sum = root.container.queryAll(
      (node) => node.props.children === formatPaymentAmount(payment),
    )[0]!;
    expect(StyleSheet.flatten(sum.props.style)).toMatchObject({ fontSize: 17, fontWeight: '700' });
    const meta = root.container.queryAll((node) => Array.isArray(node.props.children) &&
      node.props.children.includes(formatScheduleLabel(payment)))[0]!;
    expect(meta.props.numberOfLines).toBe(2);
    expect(StyleSheet.flatten(meta.props.style)).toMatchObject({ fontSize: 13 });
    // Оба кружка убраны: у строки остался один триггер.
    expect(byLabel('Приостановить Salary')).toBeUndefined();
    expect(byLabel('Удалить Salary')).toBeUndefined();
    expect(byLabel('Действия: Salary').props.accessibilityState.expanded).toBe(false);
    // «⋮» — сосед кликабельной карточки, а не её потомок: на вебе
    // обе роли рендерятся как настоящие <button>, а вкладывать их нельзя.
    let outer = byLabel('Действия: Salary').parent;
    while (outer !== null) {
      expect(outer.props.accessibilityRole).not.toBe('button');
      outer = outer.parent;
    }
    // Нажатие принадлежит только триггеру.
    await act(() => byLabel('Действия: Salary').props.onPress());
    expect(byLabel('Сохранить поступление')).toBeUndefined();
    expect(byLabel('Действия: Salary').props.accessibilityState.expanded).toBe(true);
    expect(byLabel('Приостановить Salary')).toBeDefined();
    expect(byLabel('Удалить Salary')).toBeDefined();
    await act(() => byLabel('Приостановить Salary').props.onPress());
    expect(mockPeriod.savePayment).toHaveBeenCalledWith(
      expect.objectContaining({ isActive: false }), { id: payment.id },
    );
    expect(byLabel('Действия: Salary').props.accessibilityState.expanded).toBe(false);
  });
});

describe('summary card height', () => {
  it('keeps one plate height and a single-line headline on every tab', async () => {
    mockPeriod.payments = [
      { ...payment, id: 'in', title: 'Salary', isActive: true },
      { ...payment, id: 'out', title: 'Rent', kind: 'expense', isActive: true },
    ];
    root = createRoot();
    await act(() => root.render(createElement(AllPaymentsScreen)));
    const plates = () =>
      root.container.queryAll(
        (node) => ((StyleSheet.flatten(node.props.style) as { height?: number } | undefined)
          ?.height) === 96,
      );
    const headline = () =>
      root.container.queryAll((node) => node.props.adjustsFontSizeToFit === true)[0]!;
    // «Все» несёт третью строку поступлений внутри той же фиксированной плашки.
    expect(plates()).toHaveLength(1);
    expect(root.container.queryAll((node) => Array.isArray(node.props.children) &&
      node.props.children.join('').startsWith('+ ')).length).toBeGreaterThan(0);
    for (const tab of ['expense', 'income']) {
      await act(() => byLabel('Тип записей').props.onChange(tab));
      expect(plates()).toHaveLength(1);
      expect(headline().props).toMatchObject({ numberOfLines: 1, minimumFontScale: 0.85 });
      // Направление никогда не возвращается в заголовок: «… в месяц» остаётся одной строкой.
      expect(headline().props.children.join('')).not.toContain('поступлений');
    }
  });
});

describe('deletions ask for a confirmation (#57)', () => {
  /** Текст кнопки лежит во вложенном узле, а нажатие — на её Pressable. */
  const button = (label: string) => {
    let node = root.container.queryAll((child) => child.props.children === label)[0]!;
    while (node.type !== 'Pressable' && node.parent) {
      node = node.parent;
    }
    return node;
  };
  const occurrence = {
    id: 'entry@2026-12-09', paymentId: 'entry', dueDate: '2026-12-09',
    actualAmount: null, isPaid: false, paidAt: null,
  };

  it('keeps the record when the expense delete dialog is cancelled and drops it on confirm', async () => {
    const onDelete = jest.fn();
    root = createRoot();
    await act(() => root.render(createElement(PaymentFormSheet, {
      initialPayment: { ...payment, kind: 'expense', title: 'Rent' }, defaultDate: '2026-12-09',
      onClose: jest.fn(), onSubmit: jest.fn(), onDelete,
    })));
    await act(() => byLabel('Удалить платёж').props.onPress());
    const deleteDialog = () => dialog('Удалить платёж?');
    expect(onDelete).not.toHaveBeenCalled();
    expect(deleteDialog().props).toMatchObject({
      visible: true, cancelLabel: 'Оставить', confirmLabel: 'Удалить',
    });
    // Опасный тон используется по умолчанию, поэтому поле здесь не задано.
    expect(deleteDialog().props.tone).toBeUndefined();
    await act(() => deleteDialog().props.onCancel());
    expect(deleteDialog().props.visible).toBe(false);
    expect(onDelete).not.toHaveBeenCalled();
    await act(() => byLabel('Удалить платёж').props.onPress());
    await act(() => deleteDialog().props.onConfirm());
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('keeps the receipt when the income delete dialog is cancelled and drops it on confirm', async () => {
    const onDelete = jest.fn();
    root = createRoot();
    await act(() => root.render(createElement(IncomeFormSheet, {
      initialIncome: payment, defaultDate: '2026-12-09',
      onClose: jest.fn(), onSubmit: jest.fn(), onDelete,
    })));
    await act(() => byLabel('Удалить поступление').props.onPress());
    const deleteDialog = () => dialog('Удалить поступление?');
    expect(onDelete).not.toHaveBeenCalled();
    expect(deleteDialog().props).toMatchObject({ visible: true, confirmLabel: 'Удалить' });
    await act(() => deleteDialog().props.onCancel());
    expect(onDelete).not.toHaveBeenCalled();
    await act(() => byLabel('Удалить поступление').props.onPress());
    await act(() => deleteDialog().props.onConfirm());
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('asks before the reset drops a confirmed occurrence sum', async () => {
    const onSave = jest.fn();
    root = createRoot();
    await act(() => root.render(createElement(OccurrenceAmountModal, {
      payment: { ...payment, amount: 100 }, occurrence, actualAmount: 12.5,
      onSave, onClose: jest.fn(),
    })));
    await act(() => button('Сбросить').props.onPress());
    const resetDialog = () => dialog('Сбросить фактическую сумму?');
    expect(onSave).not.toHaveBeenCalled();
    expect(resetDialog().props).toMatchObject({ visible: true, confirmLabel: 'Сбросить' });
    await act(() => resetDialog().props.onCancel());
    expect(onSave).not.toHaveBeenCalled();
    await act(() => button('Сбросить').props.onPress());
    await act(() => resetDialog().props.onConfirm());
    expect(onSave).toHaveBeenCalledWith(null);
  });

  it('asks before saving an empty field over a confirmed occurrence sum', async () => {
    const onSave = jest.fn();
    root = createRoot();
    await act(() => root.render(createElement(OccurrenceAmountModal, {
      payment: { ...payment, amount: 100 }, occurrence, actualAmount: 12.5,
      onSave, onClose: jest.fn(),
    })));
    await act(() => byLabel('Фактическая сумма этой оплаты').props.onChangeText(''));
    await act(() => button('Сохранить').props.onPress());
    expect(onSave).not.toHaveBeenCalled();
    expect(dialog('Сбросить фактическую сумму?').props.visible).toBe(true);
    await act(() => dialog('Сбросить фактическую сумму?').props.onCancel());
    expect(onSave).not.toHaveBeenCalled();
    await act(() => button('Сохранить').props.onPress());
    await act(() => dialog('Сбросить фактическую сумму?').props.onConfirm());
    expect(onSave).toHaveBeenCalledWith(null);
  });

  it('saves an empty field straight away when no sum is stored yet', async () => {
    const onSave = jest.fn();
    root = createRoot();
    await act(() => root.render(createElement(OccurrenceAmountModal, {
      payment: { ...payment, amount: 100 }, occurrence, actualAmount: null,
      onSave, onClose: jest.fn(),
    })));
    await act(() => button('Сохранить').props.onPress());
    expect(onSave).toHaveBeenCalledWith(null);
    expect(dialog('Сбросить фактическую сумму?').props.visible).toBe(false);
  });

  it('asks before the row menu removes a record and keeps the undo bar', async () => {
    mockPeriod.payments = [{ ...payment, title: 'Salary' }];
    root = createRoot();
    await act(() => root.render(createElement(AllPaymentsScreen)));
    // Телефонная строка прячет оба действия за кнопкой «⋮».
    const openRowMenu = async () => {
      await act(() => byLabel('Действия: Salary').props.onPress());
      await act(() => byLabel('Удалить Salary').props.onPress());
    };
    await openRowMenu();
    const deleteDialog = () => dialog('Удалить поступление?');
    expect(mockPeriod.deletePayment).not.toHaveBeenCalled();
    expect(deleteDialog().props).toMatchObject({ visible: true, cancelLabel: 'Оставить' });
    await act(() => deleteDialog().props.onCancel());
    expect(mockPeriod.deletePayment).not.toHaveBeenCalled();
    await openRowMenu();
    await act(() => deleteDialog().props.onConfirm());
    expect(mockPeriod.deletePayment).toHaveBeenCalledWith(payment.id);
    expect(byType('UndoSnackbar').props.message).toBe('Поступление удалено');
  });

  it('asks before the demo banner clears the seeded examples', async () => {
    const onClearDemo = jest.fn();
    root = createRoot();
    await act(() => root.render(createElement(PaymentsPanel, {
      rows: [], periodStart: '2026-12-09', today: '2026-12-09', selectedDate: null,
      categorySummary: null, isDemoData: true,
      onToggle: jest.fn(), onEdit: jest.fn(), onEditAmount: jest.fn(),
      onTogglePause: jest.fn(), onDelete: jest.fn(),
      peekEditHint: false, onPeekEditHintShown: jest.fn(), onClearSelection: jest.fn(),
      onOpenAllPayments: jest.fn(), onAddPayment: jest.fn(), onAddIncome: jest.fn(),
      onClearDemo,
    })));
    await act(() => byLabel('Очистить примеры данных').props.onPress());
    const demoDialog = () => dialog('Очистить примеры данных?');
    expect(onClearDemo).not.toHaveBeenCalled();
    expect(demoDialog().props).toMatchObject({ visible: true, confirmLabel: 'Очистить' });
    await act(() => demoDialog().props.onCancel());
    expect(onClearDemo).not.toHaveBeenCalled();
    await act(() => byLabel('Очистить примеры данных').props.onPress());
    await act(() => demoDialog().props.onConfirm());
    expect(onClearDemo).toHaveBeenCalledTimes(1);
  });
});

describe('unified category picker (#59)', () => {
  const formProps = { defaultDate: '2026-12-09', onClose: jest.fn(), onSubmit: jest.fn(), onDelete: null };
  const labels = (label: string) => root.container.queryAll(
    (node) => node.props.accessibilityLabel === label,
  );

  it('keeps one category trigger and opens the picker with management inline', async () => {
    root = createRoot();
    await act(() => root.render(createElement(PaymentFormSheet, {
      ...formProps,
      initialPayment: { ...payment, kind: 'expense', category: 'Food' },
      categories: ['Home', 'Food', 'Transport'],
      onAddCategory: () => null,
      onRenameCategory: () => null,
      onRemoveCategory: jest.fn(),
    })));

    expect(labels('Управление категориями')).toHaveLength(0);
    const triggers = root.container.queryAll((node) =>
      node.type === 'Pressable' && node.props.accessibilityHint === 'Открыть сетку категорий');
    expect(triggers).toHaveLength(1);
    expect(triggers[0]!.props.accessibilityLabel).toBe('Категория: Food');

    await act(() => triggers[0]!.props.onPress());
    expect(labels('Закрыть выбор категории').length).toBeGreaterThan(0);
    expect(byLabel('Без категории')).toBeTruthy();
    for (const name of ['Home', 'Food', 'Transport']) {
      expect(labels(name)).toHaveLength(1);
    }
    // Режим выбора остаётся чистым: без строки добавления и без иконок переименования/удаления.
    expect(labels('Название новой категории')).toHaveLength(0);
    expect(labels('Добавить категорию')).toHaveLength(0);
    expect(labels('Переименовать категорию Home')).toHaveLength(0);
    expect(labels('Удалить категорию Transport')).toHaveLength(0);

    // Карандаш в шапке переключает ту же шторку в одноколоночный редактор.
    expect(labels('Управление категориями')).toHaveLength(1);
    await act(() => byLabel('Управление категориями').props.onPress());
    expect(labels('Название новой категории')).toHaveLength(1);
    expect(labels('Добавить категорию')).toHaveLength(1);
    expect(labels('Переименовать категорию Home')).toHaveLength(1);
    expect(labels('Удалить категорию Transport')).toHaveLength(1);
  });

  it('creates, renames and deletes categories inside the picker without closing it', async () => {
    function CategoryFormHarness() {
      const [categories, setCategories] = useState(['Home', 'Food']);
      const add = (raw: string): string | null => {
        const name = raw.trim();
        if (!name) {
          return 'Введи название категории';
        }
        if (categories.includes(name)) {
          return 'Такая категория уже есть';
        }
        setCategories([...categories, name]);
        return null;
      };
      const rename = (from: string, to: string): string | null => {
        const name = to.trim();
        if (!name) {
          return 'Введи название категории';
        }
        if (categories.some((item) => item !== from && item === name)) {
          return 'Такая категория уже есть';
        }
        setCategories(categories.map((item) => (item === from ? name : item)));
        return null;
      };
      const remove = (name: string) => setCategories(categories.filter((item) => item !== name));
      return createElement(PaymentFormSheet, {
        ...formProps,
        initialPayment: { ...payment, kind: 'expense', category: 'Food' },
        categories,
        onAddCategory: add,
        onRenameCategory: rename,
        onRemoveCategory: remove,
      });
    }

    root = createRoot();
    await act(() => root.render(createElement(CategoryFormHarness)));
    await act(() => byLabel('Категория: Food').props.onPress());
    const pickerOpen = () => labels('Закрыть выбор категории').length > 0;
    expect(pickerOpen()).toBe(true);
    expect(byLabel('Food').props.accessibilityState.selected).toBe(true);
    await act(() => byLabel('Управление категориями').props.onPress());

    // Новая категория попадает в редактор и сразу становится выбранной.
    await act(() => byLabel('Название новой категории').props.onChangeText('Travel'));
    await act(() => byLabel('Добавить категорию').props.onPress());
    expect(pickerOpen()).toBe(true);
    expect(byLabel('Переименовать категорию Travel')).toBeTruthy();
    expect(byLabel('Категория: Travel')).toBeTruthy();

    // Отклонённое имя оставляет шторку открытой и показывает строку ошибки прямо в ней.
    await act(() => byLabel('Название новой категории').props.onChangeText('Home'));
    await act(() => byLabel('Добавить категорию').props.onPress());
    expect(root.container.queryAll(
      (node) => node.props.children === 'Такая категория уже есть',
    )).toHaveLength(1);
    expect(pickerOpen()).toBe(true);

    // Переименование выбранной категории обновляет строку редактора и триггер.
    await act(() => byLabel('Переименовать категорию Travel').props.onPress());
    expect(byLabel('Новое название категории Travel').props.value).toBe('Travel');
    await act(() => byLabel('Новое название категории Travel').props.onChangeText('Trips'));
    await act(() => byLabel('Сохранить название').props.onPress());
    expect(labels('Переименовать категорию Travel')).toHaveLength(0);
    expect(byLabel('Переименовать категорию Trips')).toBeTruthy();
    expect(byLabel('Категория: Trips')).toBeTruthy();
    expect(pickerOpen()).toBe(true);

    // Возврат к выбору показывает обновлённую сетку, не закрывая шторку.
    await act(() => byLabel('Управление категориями').props.onPress());
    expect(labels('Название новой категории')).toHaveLength(0);
    expect(labels('Trips')).toHaveLength(1);
    expect(byLabel('Trips').props.accessibilityState.selected).toBe(true);
    expect(pickerOpen()).toBe(true);
    await act(() => byLabel('Управление категориями').props.onPress());

    // Удаление сначала спрашивает и возвращает платёж в «Без категории».
    await act(() => byLabel('Удалить категорию Trips').props.onPress());
    const deleteDialog = () => dialog('Удалить категорию?');
    expect(deleteDialog().props).toMatchObject({
      visible: true, confirmLabel: 'Удалить', cancelLabel: 'Оставить',
    });
    expect(deleteDialog().props.message).toContain('Trips');
    await act(() => deleteDialog().props.onCancel());
    expect(byLabel('Переименовать категорию Trips')).toBeTruthy();
    await act(() => byLabel('Удалить категорию Trips').props.onPress());
    await act(() => deleteDialog().props.onConfirm());
    expect(labels('Переименовать категорию Trips')).toHaveLength(0);
    expect(byLabel('Категория: Без категории')).toBeTruthy();
    expect(pickerOpen()).toBe(true);
    await act(() => byLabel('Управление категориями').props.onPress());
    expect(byLabel('Без категории').props.accessibilityState.selected).toBe(true);
  });

  it('shows selection only when management callbacks are omitted', async () => {
    const onSelect = jest.fn();
    root = createRoot();
    await act(() => root.render(createElement(CategoryPickerSheet, {
      categories: ['Home', 'Food', 'Transport'],
      value: 'Food',
      onSelect,
      onClose: jest.fn(),
    })));
    expect(byLabel('Food').props.accessibilityState.selected).toBe(true);
    for (const label of [
      'Управление категориями',
      'Название новой категории',
      'Добавить категорию',
      'Переименовать категорию Food',
      'Удалить категорию Food',
    ]) {
      expect(labels(label)).toHaveLength(0);
    }
    await act(() => byLabel('Без категории').props.onPress());
    expect(onSelect).toHaveBeenCalledWith(null);
  });
});

describe('overdue grouping and strict statistics', () => {
  const overdueFixture = () => {
    const utility: Payment = {
      ...payment, id: 'utility', title: 'Коммуналка', kind: 'expense', amount: 1000,
      currency: 'RUB', category: 'Дом', scheduleType: 'monthly_date', dayOfMonth: 15,
      startDate: '2026-08-15', endDate: null, isActive: true,
    };
    const rent: Payment = {
      ...utility, id: 'rent', title: 'Аренда', amount: 5000, dayOfMonth: 1,
      startDate: '2026-08-01',
    };
    const row = (pay: Payment, dueDate: string) => ({
      payment: pay,
      occurrence: {
        id: `${pay.id}@${dueDate}`, paymentId: pay.id, dueDate,
        actualAmount: null, isPaid: false, paidAt: null,
      },
    });
    return { utility, rent, row };
  };

  const panelProps = () => ({
    rows: [], periodStart: '2026-12-15', today: '2026-12-15', selectedDate: null,
    categorySummary: null, isDemoData: false,
    onToggle: jest.fn(), onEdit: jest.fn(), onEditAmount: jest.fn(),
    onTogglePause: jest.fn(), onDelete: jest.fn(),
    peekEditHint: false, onPeekEditHintShown: jest.fn(), onClearSelection: jest.fn(),
    onOpenAllPayments: jest.fn(), onAddPayment: jest.fn(), onAddIncome: jest.fn(),
    onClearDemo: jest.fn(),
  });

  const hasText = (text: string) => root.container.queryAll(
    (node) => node.props.children === text
      || (Array.isArray(node.props.children) && node.props.children.join('') === text),
  ).length > 0;

  it('renames the fold and groups several overdue months into one expandable card', async () => {
    const { utility, rent, row } = overdueFixture();
    const base = panelProps();
    const rows = [
      row(utility, '2026-09-15'),
      row(utility, '2026-10-15'),
      row(utility, '2026-11-15'),
      row(rent, '2026-11-01'),
      row(utility, '2026-12-15'),
    ];
    root = createRoot();
    await act(() => root.render(createElement(PaymentsPanel, { ...base, rows })));

    const fold = () => root.container.queryAll((node) =>
      typeof node.props.accessibilityLabel === 'string'
      && node.props.accessibilityLabel.startsWith('Просрочено ранее: 4'),
    )[0]!;
    expect(fold().props.accessibilityState).toEqual({ expanded: false });
    expect(hasText('Просрочено ранее: 4')).toBe(true);
    expect(root.container.queryAll(
      (node) => node.props.accessibilityHint === 'Показать просроченные платежи',
    )).toHaveLength(0);

    await act(() => fold().props.onPress());
    expect(fold().props.accessibilityState).toEqual({ expanded: true });
    // Одна карточка на три пропущенных месяца; одиночный долг остаётся простой строкой.
    const groupHeaders = () => root.container.queryAll(
      (node) => node.props.accessibilityHint === 'Показать просроченные платежи',
    );
    expect(groupHeaders()).toHaveLength(1);
    expect(groupHeaders()[0]!.props.accessibilityLabel).toContain('Коммуналка');
    expect(groupHeaders()[0]!.props.accessibilityLabel).toContain('3 платежа');
    expect(groupHeaders()[0]!.props.accessibilityLabel).toContain(formatMoney(3000, 'RUB'));
    expect(groupHeaders()[0]!.props.accessibilityLabel).toContain('Просрочено');
    expect(groupHeaders()[0]!.props.accessibilityState).toEqual({ expanded: false });
    expect(hasText(formatMoney(3000, 'RUB'))).toBe(true);
    expect(root.container.queryAll(
      (node) => node.props.accessibilityHint === 'Открыть форму платежа'
        && String(node.props.accessibilityLabel).startsWith('Аренда'),
    )).toHaveLength(1);

    const subLabel = (date: string) =>
      `Коммуналка, ${formatDayMonth(date)}: Не оплачено`;
    expect(root.container.queryAll(
      (node) => node.props.accessibilityLabel === subLabel('2026-09-15'),
    )).toHaveLength(0);

    await act(() => groupHeaders()[0]!.props.onPress());
    expect(root.container.queryAll(
      (node) => node.props.accessibilityHint === 'Свернуть просроченные платежи',
    )[0]!.props.accessibilityState).toEqual({ expanded: true });
    for (const date of ['2026-09-15', '2026-10-15', '2026-11-15']) {
      expect(root.container.queryAll(
        (node) => node.props.accessibilityLabel === subLabel(date),
      )).toHaveLength(1);
    }
    // Отмечаем по отдельности: три месяца, одиночная строка аренды и строка окна.
    expect(root.container.queryAll((node) => node.props.accessibilityRole === 'checkbox')).toHaveLength(5);

    const amountLabel = `Изменить сумму платежа за ${formatDayMonth('2026-09-15')}: ${formatMoney(1000, 'RUB')}`;
    const amountButton = root.container.queryAll(
      (node) => node.props.accessibilityLabel === amountLabel,
    )[0]!;
    await act(() => amountButton.props.onPress());
    expect(base.onEditAmount).toHaveBeenCalledWith(
      utility,
      expect.objectContaining({ id: 'utility@2026-09-15' }),
    );

    const secondBox = root.container.queryAll(
      (node) => node.props.accessibilityLabel === subLabel('2026-10-15'),
    )[0]!;
    expect(secondBox.props.accessibilityState).toEqual({ checked: false });
    await act(() => secondBox.props.onPress());
    expect(base.onToggle).toHaveBeenCalledWith('utility@2026-10-15');

    const collapseHeader = root.container.queryAll(
      (node) => node.props.accessibilityHint === 'Свернуть просроченные платежи',
    )[0]!;
    await act(() => collapseHeader.props.onPress());
    expect(root.container.queryAll(
      (node) => node.props.accessibilityLabel === subLabel('2026-09-15'),
    )).toHaveLength(0);
  });

  it('keeps overdue groups inline on a category tab without the fold', async () => {
    const { utility, row } = overdueFixture();
    const base = panelProps();
    const rows = [
      row(utility, '2026-09-15'),
      row(utility, '2026-10-15'),
      row(utility, '2026-12-15'),
    ];
    root = createRoot();
    await act(() => root.render(createElement(PaymentsPanel, {
      ...base,
      rows,
      periodStart: '2026-12-01',
      today: '2026-12-09',
      categorySummary: {
        category: 'Дом',
        summary: summarizeOccurrences(rows, '2026-12-09', { includeInactive: true }),
      },
    })));
    expect(root.container.queryAll((node) =>
      typeof node.props.accessibilityLabel === 'string'
      && node.props.accessibilityLabel.startsWith('Просрочено ранее'),
    )).toHaveLength(0);
    const group = root.container.queryAll(
      (node) => node.props.accessibilityHint === 'Показать просроченные платежи',
    )[0]!;
    expect(group.props.accessibilityLabel).toContain('2 платежа');
    expect(group.props.accessibilityLabel).toContain(formatMoney(2000, 'RUB'));
    expect(root.container.queryAll(
      (node) => node.props.accessibilityHint === 'Открыть форму платежа'
        && String(node.props.accessibilityLabel).includes(formatDayMonth('2026-12-15')),
    )).toHaveLength(1);
  });

  it('splits window totals from the carried-over overdue tail', async () => {
    const onOpenUnpriced = jest.fn();
    const { utility, rent, row } = overdueFixture();
    const windowRows = [row(rent, '2026-12-05'), row(rent, '2026-12-15')];
    const tailRows = [row(utility, '2026-10-15'), row(utility, '2026-11-15')];
    root = createRoot();
    await act(() => root.render(createElement(PeriodStatsCard, {
      ...periodHeader,
      summary: summarizeOccurrences(windowRows, '2026-12-09'),
      overdueSummary: summarizeOccurrences(tailRows, '2026-12-09', { includeInactive: true }),
      unpricedItems: [
        { title: 'Свет', dueDate: '2026-12-16' },
        { title: 'Вода', dueDate: '2026-11-01' },
      ],
      periodIncome: { totals: {} },
      nextIncome: null,
      lastIncome: null,
      onAddIncome: jest.fn(),
      onViewIncomes: jest.fn(),
      onOpenUnpriced,
    })));

    // Только окно: 5 000 + 5 000 (просроченный платёж окна остаётся здесь).
    expect(hasText(formatMoney(10000, 'RUB'))).toBe(true);
    expect(hasText(formatMoney(15000, 'RUB'))).toBe(false);
    // Строка просрочки считает только хвост: 2 000, а не 5 000 окна.
    expect(hasText('Просрочено')).toBe(true);
    expect(hasText(formatMoney(2000, 'RUB'))).toBe(true);
    expect(hasText(formatMoney(7000, 'RUB'))).toBe(false);
    expect(hasText('+ 2 без суммы')).toBe(true);
    const anchor = root.container.queryAll((node) =>
      typeof node.props.accessibilityLabel === 'string'
      && node.props.accessibilityLabel.startsWith('Просрочено'),
    )[0]!;
    expect(anchor.props.accessibilityLabel).toBe(
      `Просрочено ${formatMoney(2000, 'RUB')}. Показать 2 платежа без суммы`,
    );
    await act(() => anchor.props.onPress());
    expect(onOpenUnpriced).toHaveBeenCalledTimes(1);
  });
});
