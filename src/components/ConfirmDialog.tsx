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
import { MIN_TOUCH, radius, sheetFrame, spacing, typography, useResponsive } from '@/theme';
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
  /** Danger tone by default: every existing caller confirmed a data loss. */
  tone?: ConfirmTone;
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
  tone = 'destructive',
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

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onCancel}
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
            onPress={() => {
              hapticSelection();
              onCancel();
            }}
            accessibilityLabel={cancelLabel}
            legacyStyle={styles.safeAction}
            legacyTextStyle={styles.safeText}
            legacyPressedOpacity={0.75}
          />

          {tone === 'destructive' ? (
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
          ) : (
            <AppButton
              variant="primary"
              label={confirmLabel}
              onPress={() => {
                hapticImpactLight();
                onConfirm();
              }}
              accessibilityLabel={confirmLabel}
              legacyStyle={styles.neutralAction}
              legacyTextStyle={styles.neutralText}
              legacyPressedOpacity={0.75}
            />
          )}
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
    /** Neutral: the ordinary accent call-to-action of the sheet footers. */
    neutralAction: {
      minHeight: MIN_TOUCH + 4,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accent,
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.accent,
    },
    neutralText: {
      paddingHorizontal: spacing.sm,
      textAlign: 'center',
      fontSize: 14,
      fontWeight: '700',
      color: theme.variant === 'mono' ? theme.colors.monoPrimaryInk : theme.colors.textOnAccent,
    },
    pressed: {
      opacity: 0.75,
    },
  });
