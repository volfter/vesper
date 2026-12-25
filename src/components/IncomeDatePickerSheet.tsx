import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import type { Theme } from '@/theme';
import { sheetFrame, spacing, useResponsive } from '@/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment } from '@/types';
import { hapticImpactLight } from '@/utils/haptics';

import { AnimatedDialog } from './AnimatedSheet';
import { AppButton } from './AppButton';
import { DayGridPicker } from './DayGridPicker';

interface IncomeDatePickerSheetProps {
  visible: boolean;
  payment: Payment | null;
  onClose: () => void;
  onConfirm: (iso: string) => void;
}

/**
 * Лёгкий пикер точной даты для поступления с окном («вилкой»): только
 * переключатель месяца, сетка дней и «Отмена» / «Сохранить». Полную форму
 * поступления ради одной даты не открываем.
 */
export function IncomeDatePickerSheet(props: IncomeDatePickerSheetProps) {
  return props.visible && props.payment !== null ? <DateSheet {...props} payment={props.payment} /> : null;
}

function DateSheet({
  payment,
  onClose,
  onConfirm,
}: IncomeDatePickerSheetProps & { payment: Payment }) {
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  // Сетка открывается на месяце окна: его начало лежит внутри диапазона.
  const [draft, setDraft] = useState(() => payment.windowStartDate ?? payment.startDate);

  const confirm = () => {
    hapticImpactLight();
    onConfirm(draft);
  };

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
          <ScrollView
            style={styles.body}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
          >
            <DayGridPicker value={draft} minimumDate={null} onSelect={setDraft} />
          </ScrollView>

          <View style={styles.footer}>
            <AppButton label="Отмена" variant="secondary" onPress={onClose} flex />
            <AppButton label="Сохранить" variant="primary" onPress={confirm} flex />
          </View>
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
    footer: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
  });
