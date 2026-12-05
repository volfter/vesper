import { Info, Receipt, X } from 'lucide-react-native';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment, PaymentOccurrence } from '@/types';
import type { ScheduledPayment } from '@/utils/dateEngine';
import { sortFeedRows } from '@/utils/feed';
import { formatDayMonth } from '@/utils/format';

import { PaymentRow } from './PaymentRow';

interface PaymentsPanelProps {
  rows: readonly ScheduledPayment[];
  /** Today's ISO date, forwarded to the rows for overdue marks (#14). */
  today: string;
  /** Day filter picked in the calendar, `null` for the whole period. */
  selectedDate: string | null;
  /** Seeded examples still in storage (#13). */
  isDemoData: boolean;
  onToggle: (occurrenceId: string) => void;
  onEdit: (payment: Payment, occurrence: PaymentOccurrence) => void;
  onEditAmount: (payment: Payment, occurrence: PaymentOccurrence) => void;
  onClearSelection: () => void;
  onOpenAllPayments: () => void;
  onClearDemo: () => void;
}

/**
 * Feed of the period: narrow matte graphite strips, open charges on top with
 * a slim accent bar, paid ones below on a muted emerald plate. Sorting lives
 * in `sortFeedRows` so the screen only decides which rows belong to the
 * active tab.
 */
export function PaymentsPanel({
  rows,
  today,
  selectedDate,
  isDemoData,
  onToggle,
  onEdit,
  onEditAmount,
  onClearSelection,
  onOpenAllPayments,
  onClearDemo,
}: PaymentsPanelProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  const sorted = useMemo(() => sortFeedRows(rows), [rows]);

  return (
    <View style={styles.root}>
      {isDemoData ? (
        <View style={styles.demoBanner}>
          <Info size={13} color={theme.colors.warning} strokeWidth={2.4} />
          <Text style={styles.demoText}>Это примеры данных</Text>
          <Pressable
            onPress={onClearDemo}
            accessibilityRole="button"
            accessibilityLabel="Очистить примеры данных"
            style={({ pressed }) => [styles.demoAction, pressed && styles.pressed]}
          >
            <Text style={styles.demoActionText}>Очистить</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.overline} numberOfLines={1}>
            {selectedDate ? 'ДЕНЬ' : 'ПЛАТЕЖИ ПЕРИОДА'}
          </Text>
          {selectedDate ? (
            <Pressable
              onPress={onClearSelection}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Показать весь период, сейчас выбран день ${formatDayMonth(
                selectedDate,
              )}`}
              style={({ pressed }) => [styles.filterChip, pressed && styles.pressed]}
            >
              <Text style={styles.filterChipText}>{formatDayMonth(selectedDate)}</Text>
              <View style={styles.filterClose}>
                <X size={10} color={theme.colors.accent} strokeWidth={3} />
              </View>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.headerActions}>
          <View style={styles.countPill}>
            <Text style={styles.countText}>{rows.length}</Text>
          </View>
          <Pressable
            onPress={onOpenAllPayments}
            accessibilityRole="button"
            accessibilityLabel="Все записи"
            style={({ pressed }) => [styles.allButton, pressed && styles.pressed]}
          >
            <Text style={styles.allButtonText}>Все записи</Text>
          </Pressable>
        </View>
      </View>

      {sorted.length === 0 ? (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <Receipt size={16} color={theme.colors.textMuted} strokeWidth={2} />
          </View>
          <View style={styles.emptyText}>
            <Text style={styles.emptyTitle}>
              {selectedDate ? 'На эту дату платежей нет' : 'В этом периоде платежей нет'}
            </Text>
            <Text style={styles.emptyHint}>
              {selectedDate
                ? 'Нажмите на дату ещё раз, чтобы вернуться ко всему периоду'
                : 'Добавьте платёж кнопкой «+» в правом нижнем углу'}
            </Text>
          </View>
        </View>
      ) : (
        <View style={styles.list}>
          {sorted.map((row) => (
            <PaymentRow
              key={row.occurrence.id}
              payment={row.payment}
              occurrence={row.occurrence}
              today={today}
              onToggle={onToggle}
              onEdit={onEdit}
              onEditAmount={onEditAmount}
            />
          ))}
        </View>
      )}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: {
      gap: spacing.xs,
    },
    demoBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: MIN_TOUCH,
      paddingLeft: spacing.sm,
      paddingRight: spacing.xxs,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    demoText: {
      ...typography.caption,
      flex: 1,
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    demoAction: {
      justifyContent: 'center',
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.sm,
    },
    demoActionText: {
      fontSize: 12.5,
      fontWeight: '800',
      color: theme.colors.warning,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
      paddingHorizontal: spacing.xxs,
      minHeight: MIN_TOUCH,
    },
    headerText: {
      flex: 1,
      gap: spacing.xxs,
      paddingVertical: spacing.xxs,
    },
    overline: {
      ...typography.overline,
      fontSize: 10.5,
      letterSpacing: 1.2,
      color: theme.colors.textSecondary,
    },
    filterChip: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      minHeight: 26,
      marginBottom: spacing.sm,
      paddingLeft: spacing.xs,
      paddingRight: 4,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    filterChipText: {
      fontSize: 11,
      fontWeight: '700',
      color: theme.colors.accent,
      letterSpacing: 0.2,
    },
    filterClose: {
      width: 18,
      height: 18,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.inputFill,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    countPill: {
      minWidth: 24,
      minHeight: 24,
      paddingHorizontal: 7,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.accentSoft,
    },
    countText: {
      fontSize: 11.5,
      fontWeight: '700',
      color: theme.colors.accent,
    },
    allButton: {
      minHeight: MIN_TOUCH,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: spacing.xs,
      borderRadius: radius.pill,
    },
    allButtonText: {
      fontSize: 12,
      fontWeight: '700',
      color: theme.colors.accent,
    },
    list: {
      gap: spacing.xs,
    },
    empty: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.md,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
    },
    emptyIcon: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.inputFill,
    },
    emptyText: {
      flex: 1,
      gap: 2,
    },
    emptyTitle: {
      ...typography.label,
      fontSize: 13,
      color: theme.colors.textSecondary,
    },
    emptyHint: {
      ...typography.caption,
      fontSize: 11.5,
      color: theme.colors.textMuted,
    },
    pressed: {
      opacity: 0.65,
    },
  });
