import { Check, X } from 'lucide-react-native';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { glassBackdropFilter, radius, sheetFrame, spacing, typography, useResponsive } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

import { AnimatedDialog } from './AnimatedSheet';
import { GlassBackdrop } from './GlassSurface';

interface CategoryPickerSheetProps {
  /** Categories offered in the grid, presets plus already used ones. */
  categories: readonly string[];
  /** Selected category; `null` means "Без категории". */
  value: string | null;
  onSelect: (value: string | null) => void;
  onClose: () => void;
}

/** One option of the grid: the empty category first, then the named ones. */
interface CategoryOption {
  value: string | null;
  label: string;
}

/**
 * Compact category chooser stacked over the payment form. A two-column grid
 * replaces the old horizontally scrolling chip strip: every category is one
 * tap away and the list never hides its tail off-screen.
 */
export function CategoryPickerSheet({
  categories,
  value,
  onSelect,
  onClose,
}: CategoryPickerSheetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();

  const options: readonly CategoryOption[] = [
    { value: null, label: 'Без категории' },
    ...categories.map((name) => ({ value: name, label: name })),
  ];

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.overlay, { padding: responsive.gutter }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть выбор категории"
        />
        <AnimatedDialog
          style={[sheetFrame(responsive, 400), styles.card, { maxHeight: responsive.sheetMaxHeight }]}
          accessibilityViewIsModal
        >
          <GlassBackdrop tone="sheet" radius={theme.cardRadius} corners="all" />
          <View style={styles.header}>
            <Text style={styles.title}>Категория</Text>
            <Pressable
              onPress={onClose}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Закрыть"
              style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
            >
              <X size={16} color={theme.colors.textSecondary} strokeWidth={2.4} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.list}
            contentContainerStyle={styles.grid}
            showsVerticalScrollIndicator={false}
          >
            {options.map((option) => {
              const isActive = option.value === value;
              return (
                <Pressable
                  key={option.value ?? '__none__'}
                  onPress={() => {
                    hapticSelection();
                    onSelect(option.value);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isActive }}
                  accessibilityLabel={option.label}
                  style={({ pressed }) => [
                    styles.option,
                    isActive && styles.optionActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[styles.optionLabel, isActive && styles.optionLabelActive]}
                    numberOfLines={1}
                  >
                    {option.label}
                  </Text>
                  {isActive ? (
                    <Check
                      size={14}
                      color={
                        theme.variant === 'mono'
                          ? theme.colors.monoTabActiveInk
                          : theme.colors.chipActiveText
                      }
                      strokeWidth={3}
                    />
                  ) : null}
                </Pressable>
              );
            })}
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
      backgroundColor: theme.colors.overlay,
    },
    card: {
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius:
        theme.variant === 'mono'
          ? theme.sheetRadius
          : theme.variant === 'glass'
            ? theme.cardRadius
            : radius.lg,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono'
          ? theme.colors.monoInputBorder
          : theme.variant === 'glass'
            ? theme.colors.glassBorderStrong
            : theme.colors.glassBorder,
      backgroundColor:
        theme.variant === 'mono'
          ? theme.colors.monoSheet
          : theme.variant === 'glass'
            ? 'transparent'
            : theme.colors.sheetSurface,
      overflow: 'hidden',
      ...glassBackdropFilter(theme, theme.sheetBackdropBlur),
      ...theme.shadows.card,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
    },
    title: {
      ...typography.label,
      fontSize: 15,
      color: theme.colors.textPrimary,
    },
    closeButton: {
      width: 36,
      height: 36,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    list: {
      flexShrink: 1,
    },
    /** Two columns: every category is one tap away, no sideways scrolling. */
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      gap: spacing.xs,
    },
    option: {
      width: '48.5%',
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: theme.colors.chipBorder,
      backgroundColor: theme.colors.chipSurface,
    },
    optionActive: {
      /* Monochrome themes invert the chip instead of tinting it. */
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.chipActiveBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.chipActiveSurface,
    },
    optionLabel: {
      flexShrink: 1,
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.chipText,
    },
    optionLabelActive: {
      color: theme.variant === 'mono' ? theme.colors.monoTabActiveInk : theme.colors.chipActiveText,
    },
    pressed: {
      opacity: 0.7,
    },
  });
