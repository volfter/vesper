import { useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  findNodeHandle,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type PressableInstance,
} from 'react-native';

import type { Theme } from '@/theme';
import { radius, sheetFrame, spacing, typography, useResponsive } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';
import { hapticImpactLight, hapticSelection } from '@/utils/haptics';

import { AnimatedDialog } from './AnimatedSheet';
import { AppButton } from './AppButton';

/**
 * `destructive` paints the confirmation in the danger tone of the theme;
 * `neutral` uses the ordinary accent call-to-action for actions that are not a
 * data loss (signing out, moving records to the cloud, replacing them on import).
 */
export type ConfirmTone = 'destructive' | 'neutral';

interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  /** Safe action; also where the screen reader lands first. */
  cancelLabel: string;
  /** Optional third choice rendered between the safe and the confirm action. */
  extraAction?: {
    label: string;
    onPress: () => void;
    /** Danger tone for a choice that discards local data. */
    tone?: ConfirmTone;
  };
  /** Danger tone by default: every existing caller confirmed a data loss. */
  tone?: ConfirmTone;
  /** Disables every action while an async resolution is in flight. */
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * In-app confirmation for destructive and irreversible actions (#30, #57).
 * Unlike the system `Alert`, it follows the tactile theme, never blocks the
 * web thread and keeps the safe action first for assistive technology.
 */
export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel,
  extraAction,
  tone = 'destructive',
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const safeAction = useRef<PressableInstance>(null);

  useEffect(() => {
    // `findNodeHandle` throws on react-native-web, and there is no screen
    // reader focus API to call anyway.
    if (!visible || Platform.OS === 'web') {
      return;
    }
    // Move the screen-reader focus to "continue editing" once the modal mounts.
    const timer = setTimeout(() => {
      const handle = findNodeHandle(safeAction.current);
      if (handle !== undefined) {
        AccessibilityInfo.setAccessibilityFocus(handle);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [visible]);

  if (!visible) {
    return null;
  }

  const handleCancel = () => {
    if (busy) return;
    hapticSelection();
    onCancel();
  };
  const handleConfirm = () => {
    if (busy) return;
    hapticImpactLight();
    onConfirm();
  };
  const handleExtra = () => {
    if (busy || !extraAction) return;
    if (extraAction.tone === 'destructive') {
      hapticImpactLight();
    } else {
      hapticSelection();
    }
    extraAction.onPress();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={handleCancel}>
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleCancel}
          accessibilityRole="button"
          accessibilityLabel="Закрыть окно"
        />
        <AnimatedDialog
          style={[sheetFrame(responsive, 420), styles.card, { maxHeight: responsive.sheetMaxHeight }]}
          accessibilityViewIsModal
        >
          <Text style={styles.title}>{title}</Text>
          {message ? (
            <ScrollView style={styles.messageScroll} showsVerticalScrollIndicator={false}>
              <Text style={styles.message} accessibilityLiveRegion="polite">
                {message}
              </Text>
            </ScrollView>
          ) : null}

          <AppButton
            variant="secondary"
            buttonRef={safeAction}
            label={cancelLabel}
            disabled={busy}
            onPress={handleCancel}
            accessibilityLabel={cancelLabel}
          />

          {extraAction ? (
            <AppButton
              variant={extraAction.tone === 'destructive' ? 'destructive' : 'secondary'}
              label={extraAction.label}
              disabled={busy}
              onPress={handleExtra}
              accessibilityLabel={extraAction.label}
            />
          ) : null}

          <AppButton
            variant={tone === 'destructive' ? 'destructive' : 'primary'}
            label={confirmLabel}
            disabled={busy}
            onPress={handleConfirm}
            accessibilityLabel={confirmLabel}
          />
        </AnimatedDialog>
      </View>
    </Modal>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
      backgroundColor: theme.colors.overlay,
    },
    /** Mono: the dialog is a matte plate with hairlines, never a lit card. */
    card: {
      gap: spacing.sm,
      minHeight: 0,
      padding: spacing.lg,
      borderRadius: theme.variant === 'mono' ? theme.cardRadius : radius.xl,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorderStrong,
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoSheet : theme.colors.sheetSurface,
      ...theme.shadows.card,
    },
    messageScroll: {
      flexShrink: 1,
      minHeight: 0,
    },
    title: {
      ...typography.headline,
      fontSize: 18,
      color: theme.colors.textPrimary,
    },
    message: {
      ...typography.body,
      fontSize: 13.5,
      lineHeight: 19,
      color: theme.colors.textSecondary,
    },
  });
