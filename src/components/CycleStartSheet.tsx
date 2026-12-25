import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Theme } from '@/theme';
import {
  glassBackdropFilter,
  sheetShell,
  spacing,
  useResponsive,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

import { AnimatedSheet } from './AnimatedSheet';
import { AppButton } from './AppButton';
import { GlassBackdrop } from './GlassSurface';
import { PickerCell } from './PickerCell';
import { SheetHeader } from './SheetHeader';

/** Дни привязки расчётного периода: 1..28, чтобы все месяцы были представлены. */
const CYCLE_DAYS = Array.from({ length: 28 }, (_, index) => index + 1);
const GRID_COLUMNS = 4;
const GRID_ROWS = Array.from({ length: 7 }, (_, row) =>
  CYCLE_DAYS.slice(row * GRID_COLUMNS, row * GRID_COLUMNS + GRID_COLUMNS),
);

interface CycleStartSheetProps {
  visible: boolean;
  /** Текущий сохранённый день старта расчётного периода (1..28). */
  value: number;
  /** Выбирает день; вызывающий сохраняет его, пересчитывает и закрывает шторку. */
  onSelect: (day: number) => void;
  onClose: () => void;
}

/**
 * Компактный выбор привязки расчётного месяца. Каждое число сохраняется по тапу,
 * без шага подтверждения; сброс стоит под сеткой, только пока привязка
 * отличается от календарного первого числа месяца.
 */
export function CycleStartSheet({ visible, value, onSelect, onClose }: CycleStartSheetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const insets = useSafeAreaInsets();

  if (!visible) {
    return null;
  }

  const pick = (day: number) => {
    hapticSelection();
    onSelect(day);
  };

  return (
    <Modal
      visible
      transparent
      animationType={responsive.isWide ? 'fade' : 'slide'}
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.overlay,
          responsive.isWide && styles.overlayWide,
          responsive.isWide && { paddingHorizontal: responsive.gutter },
        ]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть выбор начала расчётного месяца"
        />

        <AnimatedSheet
          layout={responsive}
          style={[
            sheetShell(theme, responsive, 380),
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, spacing.md) },
          ]}
        >
          <GlassBackdrop
            tone="sheet"
            radius={theme.sheetRadius}
            corners={responsive.isWide ? 'all' : 'top'}
          />

          <SheetHeader
            title="Начало расчётного месяца"
            subtitle="Сдвигает границы для вкладок «Месяц» и «2 недели»"
            onClose={onClose}
          />

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
          >
            <View style={styles.grid}>
              {GRID_ROWS.map((row, rowIndex) => (
                <View key={`cycle-row-${rowIndex}`} style={styles.gridRow}>
                  {row.map((day) => (
                    <PickerCell
                      key={day}
                      label={day}
                      onPress={() => pick(day)}
                      accessibilityLabel={`${day} число`}
                      selected={day === value}
                    />
                  ))}
                </View>
              ))}
            </View>

            {value > 1 ? (
              <AppButton
                variant="secondary"
                label="Сбросить на 1-е число"
                onPress={() => pick(1)}
                accessibilityLabel="Сбросить на 1-е число"
                numberOfLines={1}
              />
            ) : null}
          </ScrollView>
        </AnimatedSheet>
      </View>
    </Modal>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: theme.colors.overlay,
    },
    /** Широкие экраны превращают компактную шторку в центрированную карточку. */
    overlayWide: {
      justifyContent: 'center',
    },
    sheet: {
      gap: spacing.xs,
      paddingTop: spacing.md,
      paddingHorizontal: spacing.lg,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.sheetGlassBorder,
      backgroundColor:
        theme.variant === 'mono'
          ? theme.colors.monoSheet
          : theme.variant === 'glass'
            ? 'transparent'
            : theme.colors.sheetGlass,
      /* Панель бренда: лунно-белый блеск основных карточек поверх сумеречного стекла. */
      ...(theme.sheetHighlight ? { borderTopColor: theme.sheetHighlight } : {}),
      overflow: 'hidden',
      ...glassBackdropFilter(theme, theme.sheetBackdropBlur),
      ...theme.shadows.card,
    },
    body: {
      flexShrink: 1,
    },
    bodyContent: {
      gap: spacing.sm,
      paddingTop: spacing.xxs,
    },
    grid: {
      gap: 6,
    },
    gridRow: {
      flexDirection: 'row',
      gap: 6,
    },
  });
