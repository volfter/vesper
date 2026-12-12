import { X } from 'lucide-react-native';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

import { AnimatedDialog } from './AnimatedSheet';
import { DayGridPicker, type DayQuickPick } from './DayGridPicker';

interface ReminderDatePickerProps {
  visible: boolean;
  /** Picked day, ISO date; the grid opens on its month. */
  value: string;
  /** Earliest selectable day, ISO date. */
  minimumDate: string | null;
  /** Lead presets of the host form, drawn under the grid. */
  quickPicks: readonly DayQuickPick[];
  /** A preset means a lead, so the form sets it instead of pinning a day. */
  onQuickPick: (iso: string) => void;
  /** ISO day of the active preset; `null` while a concrete day is pinned. */
  activeQuickPick?: string | null;
  onClose: () => void;
  /** A tapped day pins an absolute moment. */
  onConfirm: (iso: string) => void;
}

/**
 * Custom reminder day (#9). The clock lives in its own sheet, so this card is
 * only the compact month grid plus the lead chips of the host form.
 */
export function ReminderDatePicker(props: ReminderDatePickerProps) {
  return props.visible ? <DateSheet {...props} /> : null;
}

function DateSheet({
  value, minimumDate, quickPicks, onQuickPick, activeQuickPick, onClose, onConfirm,
}: ReminderDatePickerProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть выбор даты"
        />
        <AnimatedDialog style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>Дата напоминания</Text>
            <Pressable
              onPress={onClose}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Закрыть"
              style={({ pressed }) => [styles.close, pressed && styles.pressed]}
            >
              <X size={16} color={theme.colors.textSecondary} strokeWidth={2.4} />
            </Pressable>
          </View>

          <DayGridPicker
            value={value}
            minimumDate={minimumDate}
            quickPicks={quickPicks}
            onQuickPick={onQuickPick}
            activeQuickPick={activeQuickPick}
            onSelect={onConfirm}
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
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.lg,
      backgroundColor: theme.colors.overlay,
    },
    card: {
      width: '100%',
      maxWidth: 340,
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: theme.cardRadius,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorderStrong,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoSheet : theme.colors.sheetSurface,
      ...theme.shadows.card,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
    },
    title: {
      flexShrink: 1,
      ...typography.headline,
      fontSize: 16,
      color: theme.colors.textPrimary,
    },
    close: {
      width: 32,
      height: 32,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.sm,
    },
    pressed: {
      opacity: 0.7,
    },
  });
