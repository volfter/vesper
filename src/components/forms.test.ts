import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'test-renderer';

import { AuthForm } from '@/components/AuthForm';
import { IncomeFormSheet } from '@/components/IncomeFormSheet';
import { PaymentFormSheet } from '@/components/PaymentFormSheet';
import type { Payment } from '@/types';

jest.mock('react-native/Libraries/Components/Pressable/Pressable', () => ({
  __esModule: true, default: 'Pressable',
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true, default: { getItem: async () => null, setItem: async () => undefined },
}));
jest.mock('lucide-react-native', () => ({
  Trash2: () => null, X: () => null, Pencil: () => null, Settings: () => null,
  Lock: () => null, Mail: () => null,
}));
jest.mock('@/theme/ThemeProvider', () => {
  const { buildTheme } = jest.requireActual<typeof import('@/theme')>('@/theme');
  const theme = buildTheme('dark-minimal');
  return { useTheme: () => theme, useThemedStyles: (factory: (value: unknown) => unknown) => factory(theme) };
});
jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ isConfigured: true, signIn: async () => undefined, signUp: async () => ({ needsConfirmation: false }) }),
}));
jest.mock('@/components/SegmentedControl', () => ({ SegmentedControl: 'SegmentedControl' }));
jest.mock('@/hooks/useSettings', () => ({
  useSettings: () => ({ settings: { remindDaysBefore: 3, reminderTime: '09:00' } }),
}));
jest.mock('@/hooks/useKeyboardScroll', () => ({
  useKeyboardScroll: () => ({ ref: { current: null }, onInputFocus: jest.fn() }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('@/components/DateField', () => ({ DateField: 'DateField' }));
jest.mock('@/components/RepeatStepFields', () => ({ RepeatStepFields: 'RepeatStepFields' }));
jest.mock('@/components/ConfirmDialog', () => ({ ConfirmDialog: 'ConfirmDialog' }));
jest.mock('@/components/CategoryManagerSheet', () => ({ CategoryManagerSheet: 'CategoryManagerSheet' }));
jest.mock('@/components/GlassSurface', () => ({ GlassBackdrop: () => null }));
jest.mock('@/utils/haptics', () => ({
  hapticImpactLight: jest.fn(), hapticSelection: jest.fn(), hapticWarning: jest.fn(),
  hapticSuccess: jest.fn(),
}));

const payment: Payment = {
  id: 'entry', workspaceId: 'workspace', userId: 'user', kind: 'income',
  title: 'Salary', amount: 1000, variance: null, isApproximate: false,
  scheduleType: 'monthly_date', intervalValue: 1, intervalUnit: 'month', dayOfMonth: 31,
  startDate: '2026-02-28', endDate: '2027-12-31', isActive: false,
  remindOnDate: true, remindEnabled: true, remindDaysBefore: 7,
  updatedAt: '2026-12-01T00:00:00.000Z',
};
let root: Root;
const byType = (type: string) => root.container.queryAll((node) => node.type === type)[0]!;
const byLabel = (label: string) => root.container.queryAll((node) => node.props.accessibilityLabel === label)[0]!;
afterEach(async () => { if (root) await act(() => root.unmount()); });

async function income(initialIncome: Payment | null = payment) {
  const onClose = jest.fn();
  const onSubmit = jest.fn();
  root = createRoot();
  await act(() => root.render(createElement(IncomeFormSheet, {
    initialIncome, defaultDate: '2026-12-09', onClose, onSubmit, onDelete: null,
  })));
  return { onClose, onSubmit };
}

describe('income editing and draft protection', () => {
  it('keeps hidden end date, pause, reminder settings and the monthly anchor on save', async () => {
    const { onSubmit } = await income();
    await act(() => byLabel('Название поступления').props.onChangeText('New title'));
    await act(() => byLabel('Сохранить поступление').props.onPress());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      title: 'New title', kind: 'income', endDate: payment.endDate, isActive: false,
      remindOnDate: true, remindEnabled: true, remindDaysBefore: 7, dayOfMonth: 31,
    }));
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
      isActive: false, endDate: payment.endDate, remindEnabled: true, remindDaysBefore: 7,
    }));
    const endField = () => root.container.queryAll((node) => node.type === 'DateField' && node.props.label === 'Дата окончания')[0]!;
    await act(() => endField().props.onDraftChange('31.12.'));
    await act(() => byLabel('Закрыть').props.onPress());
    expect(onClose).not.toHaveBeenCalled();
    await act(() => byType('ConfirmDialog').props.onCancel());
    expect(endField().props.draftValue).toBe('31.12.');
  });
});
