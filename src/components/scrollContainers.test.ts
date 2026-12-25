import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { act, createElement } from 'react';
import { Animated, Platform, StyleSheet } from 'react-native';
import { createRoot, type Root, type TestInstance } from 'test-renderer';

import { CalculatorSheet } from '@/components/CalculatorSheet';
import { CategoryManagerSheet } from '@/components/CategoryManagerSheet';
import { CategoryPickerSheet } from '@/components/CategoryPickerSheet';
import { CategoryTabs } from '@/components/CategoryTabs';
import { PeriodSheet } from '@/components/PeriodSheet';
import { SlidingChoiceChips } from '@/components/SegmentedControl';
import { summarizeOccurrences } from '@/utils/dateEngine';

jest.mock('react-native/Libraries/Components/Pressable/Pressable', () => ({
  __esModule: true, default: 'Pressable',
}));
jest.mock('lucide-react-native', () => {
  const Icon = () => null;
  return new Proxy({ __esModule: true } as Record<string, unknown>, {
    get: (target, prop) => (typeof prop === 'string' && prop in target ? target[prop] : Icon),
  });
});
jest.mock('@/theme/ThemeProvider', () => {
  const { buildTheme } = jest.requireActual<typeof import('@/theme')>('@/theme');
  return {
    useTheme: () => buildTheme('dark-minimal'),
    useThemedStyles: (factory: (value: unknown) => unknown) => factory(buildTheme('dark-minimal')),
  };
});
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  SafeAreaView: 'SafeAreaView',
}));
jest.mock('@/hooks/useKeyboardScroll', () => ({
  useKeyboardScroll: () => ({ ref: { current: null }, onInputFocus: jest.fn() }),
}));
jest.mock('@/utils/haptics', () => ({
  hapticImpactLight: jest.fn(), hapticSelection: jest.fn(), hapticWarning: jest.fn(),
  hapticSuccess: jest.fn(),
}));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'LinearGradient' }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));

let root: Root;
afterEach(async () => {
  if (root) {
    await act(() => root.unmount());
  }
});

const scrollViews = () => root.container.queryAll((node) => node.type === 'RCTScrollView');
const flatStyle = (node: TestInstance) => StyleSheet.flatten(node.props.style) ?? {};

/** Каждая горизонтальная полоса должна включать вложенный скролл внутри вертикальных родителей. */
function expectNestedHorizontalStrips() {
  const strips = scrollViews().filter((node) => node.props.horizontal === true);
  expect(strips.length).toBeGreaterThan(0);
  expect(strips.every((node) => node.props.nestedScrollEnabled === true)).toBe(true);
}

describe('scroll containers keep their geometry and nested scrolling', () => {
  it('PeriodSheet scroll view shrinks inside the capped sheet', async () => {
    root = createRoot();
    await act(() => root.render(createElement(PeriodSheet, {
      startDate: '2026-12-01', endDate: '2026-12-31', today: '2026-12-09',
      upcomingIncomeDates: [], onApply: jest.fn(), onClose: jest.fn(),
    })));
    const sheetScroll = scrollViews().find((node) => {
      const style = flatStyle(node);
      return style.flexShrink === 1 && style.minHeight === 0;
    });
    expect(sheetScroll).toBeDefined();
  });

  it('CategoryManagerSheet bounds its dialog card and shrinks the list', async () => {
    root = createRoot();
    await act(() => root.render(createElement(CategoryManagerSheet, {
      categories: ['Home', 'Food', 'Transport'], onAdd: () => null, onRename: () => null,
      onRemove: jest.fn(), onClose: jest.fn(),
    })));
    const boundedCard = root.container.queryAll((node) => {
      const style = flatStyle(node);
      return style.flexShrink === 1 && style.maxHeight === '100%';
    });
    expect(boundedCard.length).toBeGreaterThan(0);
    const list = scrollViews().find((node) => flatStyle(node).flexShrink === 1);
    expect(list).toBeDefined();
    expect(list!.props.automaticallyAdjustKeyboardInsets).toBe(Platform.OS === 'ios');
  });

  it('CategoryPickerSheet bounds its dialog card and keeps inline management scrollable', async () => {
    root = createRoot();
    await act(() => root.render(createElement(CategoryPickerSheet, {
      categories: ['Home', 'Food'], value: 'Food', onSelect: jest.fn(), onClose: jest.fn(),
      onAdd: () => null, onRename: () => null, onRemove: jest.fn(),
    })));
    const boundedCard = root.container.queryAll((node) => {
      const style = flatStyle(node);
      return style.flexShrink === 1 && style.maxHeight === '100%';
    });
    expect(boundedCard.length).toBeGreaterThan(0);
    const list = scrollViews().find((node) => flatStyle(node).flexShrink === 1);
    expect(list).toBeDefined();
    expect(list!.props.keyboardShouldPersistTaps).toBe('handled');
    expect(list!.props.automaticallyAdjustKeyboardInsets).toBe(Platform.OS === 'ios');
  });

  it('CategoryTabs sets nested scrolling on its horizontal strip', async () => {
    root = createRoot();
    await act(() => root.render(createElement(CategoryTabs, {
      tabs: [{ key: 'all', label: 'Все' }, { key: 'home', label: 'Дом' }],
      value: 'all', onChange: jest.fn(),
    })));
    expectNestedHorizontalStrips();
  });

  it('SlidingChoiceChips sets nested scrolling on its horizontal strip', async () => {
    root = createRoot();
    await act(() => root.render(createElement(SlidingChoiceChips, {
      open: true, progress: new Animated.Value(1), maxWidth: 300,
      options: [{ value: 'USD', label: 'USD' }], value: 'USD', onChange: jest.fn(),
      accessibilityLabel: 'Валюта',
    })));
    expectNestedHorizontalStrips();
  });

  it('CalculatorSheet display scroll sets nested scrolling on its horizontal strip', async () => {
    root = createRoot();
    await act(() => root.render(createElement(CalculatorSheet, {
      rows: [], summary: summarizeOccurrences([], '2026-12-09'), nextIncome: null, onClose: jest.fn(),
    })));
    expectNestedHorizontalStrips();
  });
});
