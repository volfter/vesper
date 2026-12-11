import { LinearGradient } from 'expo-linear-gradient';
import { X } from 'lucide-react-native';
import { useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMoneyInput } from '@/hooks/useMoneyInput';
import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, sheetFrame, spacing, typography, useResponsive } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment, PaymentOccurrence } from '@/types';
import { currencySymbol, formatMoney, formatMoneyInput, parseMoneyInput } from '@/utils/format';
import { hapticImpactLight } from '@/utils/haptics';

import { AnimatedDialog } from './AnimatedSheet';
import { ConfirmDialog } from './ConfirmDialog';

interface OccurrenceAmountModalProps {
  payment: Payment;
  occurrence: PaymentOccurrence;
  /** Stored confirmed sum, `null` falls back to the payment amount. */
  actualAmount: number | null;
  onSave: (amount: number | null) => void;
  onClose: () => void;
}

/**
 * Micro-window for the confirmed sum of one charge (#10). Editing the actual
 * bill no longer overwrites the payment definition.
 */
export function OccurrenceAmountModal({
  payment,
  actualAmount,
  onSave,
  onClose,
}: OccurrenceAmountModalProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const insets = useSafeAreaInsets();
  const isMono = theme.variant === 'mono';

  const amount = useMoneyInput(
    actualAmount !== null ? formatMoneyInput(actualAmount) : '',
    { maxIntegerDigits: 9 },
  );
  const [error, setError] = useState<string | null>(null);
  /** «Сбросить» and an empty sum both drop the confirmed amount (#57). */
  const [isResetConfirmOpen, setResetConfirmOpen] = useState(false);

  const value = parseMoneyInput(amount.value);
  const fallback = payment.amount;

  /** Writes the cleared sum only after the user has seen what it resets. */
  const applyEmptyAmount = () => {
    setResetConfirmOpen(false);
    hapticImpactLight();
    onSave(null);
  };

  const handleSave = () => {
    if (amount.value.trim() !== '' && (value === null || value <= 0)) {
      setError('Сумма должна быть больше нуля');
      return;
    }
    if (amount.value.trim() === '' && actualAmount !== null) {
      // Clearing a stored sum is a deletion, so it asks first.
      Keyboard.dismiss();
      setResetConfirmOpen(true);
      return;
    }
    hapticImpactLight();
    onSave(amount.value.trim() === '' ? null : value);
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть окно суммы"
        />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[styles.center, { paddingHorizontal: responsive.gutter }]}
          pointerEvents="box-none"
        >
          <AnimatedDialog
            style={[
              sheetFrame(responsive, 400),
              styles.card,
              isMono ? styles.cardMono : null,
              { marginBottom: insets.bottom },
            ]}
          >
            <View style={styles.header}>
              <View style={styles.headerText}>
                <Text style={styles.overline}>СУММА ОПЛАТЫ</Text>
                <Text style={styles.title} numberOfLines={2}>
                  {payment.title}
                </Text>
              </View>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Закрыть"
                style={({ pressed }) => [styles.close, pressed && styles.pressed]}
              >
                <X size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />
              </Pressable>
            </View>

            <View style={styles.inputShell}>
              <TextInput
                value={amount.value}
                selection={amount.selection}
                onSelectionChange={amount.onSelectionChange}
                onChangeText={(next) => {
                  amount.onChangeText(next);
                  setError(null);
                }}
                placeholder={fallback !== null ? formatMoneyInput(fallback) : '0'}
                placeholderTextColor={theme.colors.textMuted}
                keyboardType="decimal-pad"
                autoFocus
                accessibilityLabel="Фактическая сумма этой оплаты"
                style={styles.input}
              />
              <Text style={styles.suffix}>{currencySymbol(payment.currency)}</Text>
            </View>
            {error ? (
              <Text style={styles.error}>{error}</Text>
            ) : (
              <Text style={styles.hint}>
                {fallback !== null
                  ? `Пустое поле — используем сумму платежа ${formatMoney(fallback, payment.currency)}`
                  : 'Пустое поле — сумма платежа не задана'}
              </Text>
            )}

            <View style={styles.actions}>
              <Pressable
                onPress={() => {
                  hapticImpactLight();
                  Keyboard.dismiss();
                  setResetConfirmOpen(true);
                }}
                accessibilityRole="button"
                style={({ pressed }) => [styles.reset, pressed && styles.pressed]}
              >
                <Text style={styles.resetText}>Сбросить</Text>
              </Pressable>
              <Pressable
                onPress={handleSave}
                accessibilityRole="button"
                style={({ pressed }) => [styles.saveWrap, pressed && styles.pressed]}
              >
                {isMono ? (
                  <View style={[styles.save, styles.saveMono]}>
                    <Text style={styles.saveText}>Сохранить</Text>
                  </View>
                ) : (
                  <LinearGradient
                    colors={theme.gradients.accent}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.save}
                  >
                    <Text style={styles.saveText}>Сохранить</Text>
                  </LinearGradient>
                )}
              </Pressable>
            </View>
          </AnimatedDialog>
        </KeyboardAvoidingView>

        <ConfirmDialog
          visible={isResetConfirmOpen}
          title="Сбросить фактическую сумму?"
          message={
            fallback !== null
              ? `Оплата снова будет считаться по сумме платежа ${formatMoney(fallback, payment.currency)}.`
              : 'Фактическая сумма будет очищена. Своя сумма у платежа не задана.'
          }
          cancelLabel="Оставить"
          confirmLabel="Сбросить"
          onCancel={() => setResetConfirmOpen(false)}
          onConfirm={applyEmptyAmount}
        />
      </View>
    </Modal>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: theme.colors.overlay,
    },
    center: {
      flex: 1,
      justifyContent: 'center',
    },
    card: {
      gap: spacing.sm,
      padding: spacing.lg,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: theme.colors.glassBorderStrong,
      backgroundColor: theme.colors.sheetSurface,
      ...theme.shadows.card,
    },
    /** Mono: matte plate, crisp hairline, no elevation halo. */
    cardMono: {
      borderRadius: theme.cardRadius,
      borderColor: theme.colors.monoInputBorder,
      backgroundColor: theme.colors.monoSheet,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
    },
    headerText: {
      flex: 1,
      gap: 2,
    },
    overline: {
      ...typography.overline,
      fontSize: 10,
      letterSpacing: 1.2,
      color: theme.colors.textMuted,
    },
    title: {
      ...typography.headline,
      fontSize: 18,
      color: theme.colors.textPrimary,
    },
    close: {
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      marginTop: -spacing.xs,
      marginRight: -spacing.xs,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoInput : theme.colors.inputFill,
    },
    inputShell: {
      minHeight: MIN_TOUCH + 4,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.sm,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoInput : theme.colors.inputFill,
    },
    input: {
      flex: 1,
      minWidth: 0,
      minHeight: MIN_TOUCH,
      fontSize: 22,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    suffix: {
      fontSize: 15,
      fontWeight: '600',
      color: theme.colors.textMuted,
      marginLeft: 2,
    },
    hint: {
      ...typography.caption,
      fontSize: 11.5,
      color: theme.colors.textSecondary,
    },
    error: {
      ...typography.caption,
      fontSize: 11.5,
      fontWeight: '600',
      color: theme.colors.danger,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginTop: spacing.xxs,
    },
    reset: {
      minHeight: MIN_TOUCH,
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoInput : theme.colors.inputFill,
    },
    resetText: {
      ...typography.label,
      fontSize: 12.5,
      color: theme.colors.textSecondary,
    },
    saveWrap: {
      flex: 1,
      borderRadius: radius.pill,
      overflow: 'hidden',
      ...theme.shadows.pill,
    },
    save: {
      minHeight: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** Mono: a solid inverse primary instead of the accent ramp. */
    saveMono: {
      borderRadius: radius.pill,
      backgroundColor: theme.colors.monoPrimary,
    },
    saveText: {
      fontSize: 14,
      fontWeight: '800',
      letterSpacing: 0.2,
      color: theme.variant === 'mono' ? theme.colors.monoPrimaryInk : theme.colors.textOnAccent,
    },
    pressed: {
      opacity: 0.75,
    },
  });
