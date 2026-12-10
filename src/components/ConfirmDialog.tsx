import { useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  findNodeHandle,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableInstance,
} from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';
import { hapticImpactLight, hapticSelection } from '@/utils/haptics';

import { AnimatedDialog } from './AnimatedSheet';

interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message?: string;
  /** Destructive action, drawn in the danger tone. */
  confirmLabel: string;
  /** Safe action; also where the screen reader lands first. */
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * In-app confirmation for form closing (#30). Unlike the system `Alert`, it
 * follows the tactile theme, never blocks the web thread and keeps the safe
 * action first for assistive technology.
 */
export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const styles = useThemedStyles(createStyles);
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

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onCancel}
          accessibilityRole="button"
          accessibilityLabel="Продолжить редактирование"
        />
        <AnimatedDialog style={styles.card} accessibilityViewIsModal>
          <Text style={styles.title}>{title}</Text>
          {message ? (
            <Text style={styles.message} accessibilityLiveRegion="polite">
              {message}
            </Text>
          ) : null}

          <Pressable
            ref={safeAction}
            onPress={() => {
              hapticSelection();
              onCancel();
            }}
            accessibilityRole="button"
            accessibilityLabel={cancelLabel}
            style={({ pressed }) => [styles.safeAction, pressed && styles.pressed]}
          >
            <Text style={styles.safeText}>{cancelLabel}</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              hapticImpactLight();
              onConfirm();
            }}
            accessibilityRole="button"
            accessibilityLabel={confirmLabel}
            style={({ pressed }) => [styles.dangerAction, pressed && styles.pressed]}
          >
            <Text style={styles.dangerText}>{confirmLabel}</Text>
          </Pressable>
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
      padding: spacing.lg,
      borderRadius: theme.variant === 'mono' ? theme.cardRadius : radius.xl,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorderStrong,
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoSheet : theme.colors.sheetSurface,
      ...theme.shadows.card,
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
    safeAction: {
      minHeight: MIN_TOUCH + 4,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: spacing.xs,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoInput : theme.colors.inputFill,
    },
    safeText: {
      paddingHorizontal: spacing.sm,
      textAlign: 'center',
      fontSize: 14,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    /** Mono: the destructive action is the inverse primary, ink on white. */
    dangerAction: {
      minHeight: MIN_TOUCH + 4,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.dangerBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.dangerSoft,
    },
    dangerText: {
      paddingHorizontal: spacing.sm,
      textAlign: 'center',
      fontSize: 14,
      fontWeight: '700',
      color: theme.variant === 'mono' ? theme.colors.monoPrimaryInk : theme.colors.danger,
    },
    pressed: {
      opacity: 0.75,
    },
  });
