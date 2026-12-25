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
 * `destructive` окрашивает подтверждение в опасный тон темы; `neutral` использует
 * обычный акцентный призыв к действию для действий без потери данных (выход,
 * перенос записей в облако, замена при импорте).
 */
export type ConfirmTone = 'destructive' | 'neutral';

interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  /** Безопасное действие; сюда же в первую очередь попадает фокус скринридера. */
  cancelLabel: string;
  /** Необязательный третий выбор между безопасным и подтверждающим действием. */
  extraAction?: {
    label: string;
    onPress: () => void;
    /** Опасный тон для выбора, который выбрасывает локальные данные. */
    tone?: ConfirmTone;
  };
  /** По умолчанию опасный тон: все существующие вызовы подтверждали потерю данных. */
  tone?: ConfirmTone;
  /** Выключает все действия, пока идёт асинхронное разрешение. */
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Подтверждение внутри приложения для разрушительных и необратимых действий (#30, #57).
 * В отличие от системного `Alert`, следует тактильной теме, никогда не блокирует
 * поток веба и ставит безопасное действие первым для вспомогательных технологий.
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
    // `findNodeHandle` падает в react-native-web, да и API фокуса скринридера
    // всё равно нет.
    if (!visible || Platform.OS === 'web') {
      return;
    }
    // Переводим фокус скринридера на "продолжить редактирование", как только модалка смонтирована.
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
    /** Mono: диалог — матовая плашка с тонкими обводками, никогда не светящаяся карточка. */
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
