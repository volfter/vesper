import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import type { Theme } from '@/theme';
import { sheetFrame, spacing, useResponsive } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';

import { AnimatedDialog } from './AnimatedSheet';
import { DayGridPicker, type DayQuickPick } from './DayGridPicker';
import { SheetHeader } from './SheetHeader';

interface ReminderDatePickerProps {
  visible: boolean;
  /** Выбранный день, ISO-дата; сетка открывается на его месяце. */
  value: string;
  /** Самый ранний доступный день, ISO-дата. */
  minimumDate: string | null;
  /** Пресеты запаса формы-хоста, рисуются под сеткой. */
  quickPicks: readonly DayQuickPick[];
  /** Пресет означает запас, поэтому форма задаёт его, а не закрепляет день. */
  onQuickPick: (iso: string) => void;
  /** ISO-день активного пресета; `null`, пока закреплён конкретный день. */
  activeQuickPick?: string | null;
  onClose: () => void;
  /** Тап по дню закрепляет абсолютный момент. */
  onConfirm: (iso: string) => void;
}

/**
 * Свой день напоминания (#9). Часы живут в своём шите, поэтому эта карточка —
 * только компактная сетка месяца плюс чипы запаса формы-хоста.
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
