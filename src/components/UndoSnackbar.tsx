import { X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

import { AppButton } from './AppButton';

/** Long enough to notice the change and still change your mind. */
const UNDO_TIMEOUT_MS = 5000;
/** Shift of the ink duplicate tucked behind a Kraft notebook toast card. */
const PAPER_SHADOW_OFFSET = 4;

interface UndoSnackbarProps {
  message: string;
  actionLabel: string;
  onAction: () => void;
  /** Called after the action and when the timeout elapses. */
  onDismiss: () => void;
}

/**
 * Bottom snackbar with a single undo action (#19). Lives on the screen, so it
 * survives closing the form that produced the change. While the pointer or
 * keyboard focus sits on it the countdown pauses (#23).
 */
export function UndoSnackbar({ message, actionLabel, onAction, onDismiss }: UndoSnackbarProps) {
  const styles = useThemedStyles(createStyles);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [isPaused, setPaused] = useState(false);

  useEffect(() => {
    if (isPaused) {
      // Reading or tabbing through the bar must not race the timer (#23).
      return;
    }
    const timer = setTimeout(onDismiss, UNDO_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [onDismiss, isPaused]);

  return (
    <View
      style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}
      pointerEvents="box-none"
    >
      <View
        style={styles.bar}
        accessibilityLiveRegion="polite"
        onPointerEnter={() => setPaused(true)}
        onPointerLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
      >
        <Text style={styles.message} numberOfLines={2}>
          {message}
        </Text>
        <AppButton
          variant="link"
          label={actionLabel}
          onPress={() => {
            onAction();
            onDismiss();
          }}
          accessibilityLabel={actionLabel}
          legacyStyle={styles.action}
          legacyTextStyle={styles.actionText}
          legacyPressedOpacity={0.7}
        />
        <Pressable
          onPress={() => {
            hapticSelection();
            onDismiss();
          }}
          hitSlop={spacing.xs}
          accessibilityRole="button"
          accessibilityLabel="Закрыть уведомление"
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}
        >
          <X size={16} color={theme.colors.textMuted} strokeWidth={2.4} />
        </Pressable>
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) => {
  const isLightMinimal = theme.id === 'light-minimal';
  return StyleSheet.create({
    wrap: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      paddingHorizontal: spacing.md,
    },
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: MIN_TOUCH + 8,
      paddingLeft: spacing.md,
      paddingRight: spacing.xs,
      borderRadius: radius.lg,
      ...(isLightMinimal
        ? {
            /** Kraft notebook: opaque cream toast with the payment-card ink duplicate. */
            borderWidth: theme.borderWidth,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface,
            ...(Platform.OS === 'web'
              ? {
                  boxShadow: `${PAPER_SHADOW_OFFSET}px ${PAPER_SHADOW_OFFSET}px 0 ${theme.colors.border}`,
                }
              : {
                  shadowColor: theme.colors.border,
                  shadowOffset: { width: PAPER_SHADOW_OFFSET, height: PAPER_SHADOW_OFFSET },
                  shadowOpacity: 1,
                  shadowRadius: 0,
                }),
          }
        : {
            borderWidth: 1,
            borderColor: theme.colors.glassBorderStrong,
            backgroundColor: theme.colors.backgroundElevated,
            ...theme.shadows.card,
          }),
    },
    message: {
      ...typography.body,
      flex: 1,
      fontSize: 13.5,
      color: theme.colors.textPrimary,
    },
    action: {
      minHeight: MIN_TOUCH,
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
      borderRadius: radius.md,
    },
    actionText: {
      fontSize: 13,
      fontWeight: '800',
      color: isLightMinimal ? theme.colors.textPrimary : theme.colors.accent,
    },
    close: {
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.md,
    },
    pressed: {
      opacity: 0.7,
    },
  });
};
