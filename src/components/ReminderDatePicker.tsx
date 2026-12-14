import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import type { Theme } from '@/theme';
import { sheetFrame, spacing, useResponsive } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';

import { AnimatedDialog } from './AnimatedSheet';
import { DayGridPicker, type DayQuickPick } from './DayGridPicker';
import { SheetHeader } from './SheetHeader';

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
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть выбор даты"
        />
        <AnimatedDialog
          style={[
            sheetFrame(responsive, 340),
            styles.card,
            { maxHeight: responsive.sheetMaxHeight },
          ]}
        >
          <SheetHeader title="Дата напоминания" onClose={onClose} />

          <ScrollView
            style={styles.body}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
          >
            <DayGridPicker
              value={value}
              minimumDate={minimumDate}
              quickPicks={quickPicks}
              onQuickPick={onQuickPick}
              activeQuickPick={activeQuickPick}
              onSelect={onConfirm}
            />
          </ScrollView>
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
      gap: spacing.sm,
      minHeight: 0,
      padding: spacing.md,
      borderRadius: theme.cardRadius,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorderStrong,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoSheet : theme.colors.sheetSurface,
      ...theme.shadows.card,
    },
    body: {
      flexShrink: 1,
      minHeight: 0,
    },
  });
