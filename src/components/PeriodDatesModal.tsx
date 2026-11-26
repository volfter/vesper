import { LinearGradient } from 'expo-linear-gradient';
import { CalendarRange } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, gradients, radius, shadows, spacing, typography } from '@/theme';

import { DateField } from './DateField';

interface PeriodDatesModalProps {
  startDate: string;
  endDate: string;
  onApply: (start: string, end: string) => void;
  onClose: () => void;
}

/** Manual entry for both period bounds, used from the edit-mode panel. */
export function PeriodDatesModal({ startDate, endDate, onApply, onClose }: PeriodDatesModalProps) {
  const [start, setStart] = useState(startDate);
  const [end, setEnd] = useState(endDate);
  const [isStartValid, setStartValid] = useState(true);
  const [isEndValid, setEndValid] = useState(true);

  const isOrderValid = start <= end;
  const canApply = isStartValid && isEndValid && isOrderValid;

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть ввод дат"
        />
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.headerIcon}>
              <CalendarRange size={15} color={colors.accent} strokeWidth={2.2} />
            </View>
            <Text style={styles.title}>Даты периода</Text>
          </View>

          <DateField label="Начало" value={start} onChange={setStart} onValidityChange={setStartValid} />
          <DateField label="Конец" value={end} onChange={setEnd} onValidityChange={setEndValid} />

          {isOrderValid ? null : (
            <Text style={styles.error}>Начало должно быть не позже конца</Text>
          )}

          <View style={styles.actions}>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
            >
              <Text style={styles.cancelText}>Отмена</Text>
            </Pressable>
            <Pressable
              onPress={() => onApply(start, end)}
              disabled={!canApply}
              accessibilityRole="button"
              accessibilityState={{ disabled: !canApply }}
              style={({ pressed }) => [
                styles.applyWrap,
                !canApply && styles.disabled,
                pressed && canApply && styles.pressed,
              ]}
            >
              <LinearGradient
                colors={gradients.accent}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.apply}
              >
                <Text style={styles.applyText}>Применить</Text>
              </LinearGradient>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    backgroundColor: 'rgba(5, 7, 12, 0.72)',
  },
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.glassBorderStrong,
    backgroundColor: 'rgba(15, 19, 33, 0.98)',
    ...shadows.card,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  headerIcon: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  title: {
    ...typography.headline,
    fontSize: 17,
  },
  error: {
    ...typography.caption,
    color: colors.danger,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xxs,
  },
  cancel: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  cancelText: {
    ...typography.label,
    fontSize: 12.5,
    color: colors.textSecondary,
  },
  applyWrap: {
    flex: 1,
    borderRadius: radius.pill,
    overflow: 'hidden',
    ...shadows.pill,
  },
  apply: {
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyText: {
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: 0.2,
    color: colors.textOnAccent,
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.75,
  },
});
