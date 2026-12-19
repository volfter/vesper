import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Theme } from '@/theme';
import {
  MIN_TOUCH,
  glassBackdropFilter,
  radius,
  sheetShell,
  spacing,
  useResponsive,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

import { AnimatedSheet } from './AnimatedSheet';
import { AppButton } from './AppButton';
import { GlassBackdrop } from './GlassSurface';
import { SheetHeader } from './SheetHeader';

/** Payroll anchor days: 1..28 keeps every month represented. */
const CYCLE_DAYS = Array.from({ length: 28 }, (_, index) => index + 1);
const GRID_COLUMNS = 4;
const GRID_ROWS = Array.from({ length: 7 }, (_, row) =>
  CYCLE_DAYS.slice(row * GRID_COLUMNS, row * GRID_COLUMNS + GRID_COLUMNS),
);

interface CycleStartSheetProps {
  visible: boolean;
  /** Currently saved payroll start day (1..28). */
  value: number;
  /** Picks a day; the caller persists it, recalculates and closes the sheet. */
  onSelect: (day: number) => void;
  onClose: () => void;
}

/**
 * Compact picker of the payroll month anchor. Each number saves on tap, so
 * there is no confirmation step; the reset sits under the grid only while the
 * anchor differs from the calendar first of the month.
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
                  {row.map((day) => {
                    const isSelected = day === value;
                    return (
                      <Pressable
                        key={day}
                        onPress={() => pick(day)}
                        accessibilityRole="button"
                        accessibilityLabel={`${day} число`}
                        accessibilityState={{ selected: isSelected }}
                        style={({ pressed }) => [
                          styles.cell,
                          isSelected && styles.cellSelected,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.cellText,
                            isSelected && styles.cellTextSelected,
                          ]}
                          numberOfLines={1}
                        >
                          {day}
                        </Text>
                      </Pressable>
                    );
                  })}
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
                legacyStyle={styles.resetButton}
                legacyTextStyle={styles.resetText}
                legacyPressedOpacity={0.7}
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
    /** Wide screens turn the compact sheet into a centred card. */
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
      /* Brand pane: the moon-white sheen of the main cards over the dusk glass. */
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
    /** 4 × 7 grid: cells hold a comfortable 42 px tap height on a phone. */
    cell: {
      flex: 1,
      minWidth: 0,
      minHeight: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surfaceAlt,
    },
    cellSelected: {
      borderColor: theme.colors.accent,
      backgroundColor: theme.colors.accent,
    },
    cellText: {
      fontSize: 14,
      fontWeight: '600',
      fontVariant: ['tabular-nums'],
      color: theme.colors.textPrimary,
    },
    cellTextSelected: {
      color: theme.colors.textOnAccent,
      fontWeight: '700',
    },
    resetButton: {
      minHeight: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surfaceAlt,
    },
    resetText: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.accent,
    },
    pressed: {
      opacity: 0.7,
    },
  });
