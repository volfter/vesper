import { X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

import { AppButton } from './AppButton';
import { AppIconButton } from './AppIconButton';

/** Достаточно долго, чтобы заметить изменение, и всё ещё можно передумать. */
const UNDO_TIMEOUT_MS = 5000;
/** Сдвиг чернильного дубликата, спрятанного за тост-карточкой крафтового блокнота. */
const PAPER_SHADOW_OFFSET = 4;

interface UndoSnackbarProps {
  message: string;
  actionLabel: string;
  onAction: () => void;
  /** Вызывается после действия и по истечении таймаута. */
  onDismiss: () => void;
}

/**
 * Нижний снекбар с одним действием отмены (#19). Живёт на экране, поэтому
 * переживает закрытие формы, породившей изменение. Пока курсор или фокус
 * клавиатуры на нём, отсчёт на паузе (#23).
 */
export function UndoSnackbar({ message, actionLabel, onAction, onDismiss }: UndoSnackbarProps) {
  const styles = useThemedStyles(createStyles);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [isPaused, setPaused] = useState(false);

  useEffect(() => {
    if (isPaused) {
      // Чтение или таб по полосе не должны гоняться с таймером (#23).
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
        />
        <AppIconButton
          variant="ghost"
          shape="rounded"
          size="md"
          onPress={() => {
            hapticSelection();
            onDismiss();
          }}
          hitSlop={spacing.xs}
          accessibilityLabel="Закрыть уведомление"
          icon={<X size={16} color={theme.colors.textMuted} strokeWidth={2.4} />}
        />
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
            /** Крафтовый блокнот: непрозрачный кремовый тост с чернильным дубликатом карточки платежа. */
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
  });
};
