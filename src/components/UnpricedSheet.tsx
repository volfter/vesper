import { X } from 'lucide-react-native';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Theme } from '@/theme';
import {
  MIN_TOUCH,
  glassBackdropFilter,
  radius,
  sheetShell,
  spacing,
  typography,
  useResponsive,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { UnpricedOccurrence } from '@/utils/dateEngine';
import { formatDayMonthLong } from '@/utils/format';
import {
  UNPRICED_AMOUNT,
  UNPRICED_EMPTY,
  UNPRICED_TITLE,
  unpricedCountLabel,
} from '@/utils/periodSummary';

import { AnimatedSheet } from './AnimatedSheet';
import { GlassBackdrop } from './GlassSurface';

interface UnpricedSheetProps {
  /** Unpaid occurrences without an amount, already sorted by due date. */
  items: readonly UnpricedOccurrence[];
  onClose: () => void;
}

/**
 * Full list behind the «Ещё N» trigger of the period card (#52): every unpaid
 * occurrence without an amount, its own date and a quiet «без суммы» instead
 * of a false «0 ₽». Read-only by design — the sheet only answers «что и когда
 * осталось», editing stays in the feed. Labels live in `periodSummary` so the
 * stats screen (#36) can reuse the same list.
 */
export function UnpricedSheet({ items, onClose }: UnpricedSheetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible
      transparent
      animationType={responsive.isWide ? 'fade' : 'slide'}
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть список платежей без суммы"
        />

        <AnimatedSheet
          layout={responsive}
          style={[
            sheetShell(theme, responsive),
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, spacing.sm) },
          ]}
        >
          <GlassBackdrop
            tone="sheet"
            radius={theme.sheetRadius}
            corners={responsive.isWide ? 'all' : 'top'}
          />

          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={styles.title} numberOfLines={1}>
                {UNPRICED_TITLE}
              </Text>
              <Text style={styles.count} numberOfLines={1}>
                {unpricedCountLabel(items.length)}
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

          <View style={styles.divider} />

          {/* The list owns whatever is left of the capped sheet: fifty rows
              scroll inside the same frame instead of stretching it. */}
          <ScrollView
            style={styles.list}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
          >
            {items.length === 0 ? (
              <Text style={styles.empty}>{UNPRICED_EMPTY}</Text>
            ) : (
              items.map((item, index) => {
                const date = formatDayMonthLong(item.dueDate);
                return (
                  <View
                    key={`${item.dueDate}-${item.title}-${index}`}
                    style={styles.row}
                    accessible
                    accessibilityRole="text"
                    accessibilityLabel={`${item.title}, ${date}, ${UNPRICED_AMOUNT}`}
                  >
                    <View style={styles.rowText}>
                      <Text style={styles.rowTitle} numberOfLines={2}>
                        {item.title}
                      </Text>
                      <Text style={styles.rowDate} numberOfLines={1}>
                        {date}
                      </Text>
                    </View>
                    <Text style={styles.rowAmount} numberOfLines={1}>
                      {UNPRICED_AMOUNT}
                    </Text>
                  </View>
                );
              })
            )}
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
    sheet: {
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
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    headerText: {
      flex: 1,
      gap: 2,
    },
    title: {
      fontSize: 18,
      fontWeight: '600',
      letterSpacing: -0.2,
      color: theme.colors.textPrimary,
    },
    count: {
      fontSize: 12,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    close: {
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    /** Hairline that keeps the heading away from the scrolling rows. */
    divider: {
      height: 1,
      marginTop: spacing.sm,
      backgroundColor: theme.colors.border,
    },
    list: {
      flexShrink: 1,
    },
    listContent: {
      gap: 6,
      paddingTop: spacing.sm,
      paddingBottom: spacing.xxs,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 52,
      paddingLeft: spacing.sm,
      paddingRight: 14,
      paddingVertical: 8,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surfaceAlt,
    },
    rowText: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    rowTitle: {
      fontSize: 13.5,
      fontWeight: '600',
      letterSpacing: -0.1,
      color: theme.colors.textPrimary,
    },
    rowDate: {
      fontSize: 11.5,
      fontWeight: '500',
      color: theme.colors.textMuted,
    },
    /** The amount stand-in stays quiet: no price is known, no «0 ₽» invented. */
    rowAmount: {
      fontSize: 11.5,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    empty: {
      ...typography.caption,
      paddingVertical: spacing.md,
      fontSize: 12,
      color: theme.colors.textMuted,
    },
    pressed: {
      opacity: 0.7,
    },
  });
