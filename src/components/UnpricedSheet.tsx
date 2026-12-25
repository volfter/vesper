import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Theme } from '@/theme';
import {
  glassBackdropFilter,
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
import { SheetHeader } from './SheetHeader';

interface UnpricedSheetProps {
  /** Неоплаченные вхождения без суммы, уже отсортированные по сроку. */
  items: readonly UnpricedOccurrence[];
  onClose: () => void;
}

/**
 * Полный список за триггером «Ещё N» карточки периода (#52): каждое неоплаченное
 * вхождение без суммы, со своей датой и тихим «без суммы» вместо ложного «0 ₽».
 * Только для чтения — шторка отвечает лишь на «что и когда осталось»,
 * редактирование остаётся в ленте. Подписи живут в `periodSummary`, чтобы экран
 * статистики (#36) мог переиспользовать тот же список.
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

          <SheetHeader
            title={UNPRICED_TITLE}
            subtitle={unpricedCountLabel(items.length)}
            onClose={onClose}
          />

          <View style={styles.divider} />

          {/* Список забирает всё, что осталось от ограниченного по высоте шита:
              пятьдесят строк прокручиваются в той же рамке, а не растягивают её. */}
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
      /* Фирменная панель: лунно-белый блик основных карточек поверх сумеречного стекла. */
      ...(theme.sheetHighlight ? { borderTopColor: theme.sheetHighlight } : {}),
      overflow: 'hidden',
      ...glassBackdropFilter(theme, theme.sheetBackdropBlur),
      ...theme.shadows.card,
    },
    /** Разделитель, который держит заголовок подальше от прокручиваемых строк. */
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
    /** Заглушка суммы остаётся тихой: цена не известна, «0 ₽» не выдумываем. */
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
  });
