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
 * One keyboard strategy for every host (#32/#33): iOS lifts the content with
 * padding, Android resizes it. Bottom sheets keep their footer inside, so the
 * save button stays above the keyboard on both platforms.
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
