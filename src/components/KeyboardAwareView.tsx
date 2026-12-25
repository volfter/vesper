import type { PropsWithChildren } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

interface KeyboardAwareViewProps {
  style?: StyleProp<ViewStyle>;
  pointerEvents?: 'auto' | 'none' | 'box-none' | 'box-only';
}

/**
 * Одна стратегия клавиатуры для всех экранов (#32/#33): iOS поднимает контент
 * отступом, Android меняет размер. Нижние шторки держат футер внутри, так что
 * кнопка сохранения остаётся над клавиатурой на обеих платформах.
 */
export function KeyboardAwareView({
  style,
  pointerEvents,
  children,
}: PropsWithChildren<KeyboardAwareViewProps>) {
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={style}
      pointerEvents={pointerEvents}
    >
      {children}
    </KeyboardAvoidingView>
  );
}
