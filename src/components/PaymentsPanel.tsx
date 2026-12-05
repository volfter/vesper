import { LinearGradient } from 'expo-linear-gradient';
import { Info, LayoutGrid, Plus, Receipt, X } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment, PaymentOccurrence } from '@/types';
import type { ScheduledPayment } from '@/utils/dateEngine';
import { formatDayMonth } from '@/utils/format';

import { GlassCard } from './GlassCard';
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
  onAdd: () => void;
  onClearSelection: () => void;
  onOpenAllPayments: () => void;
  onClearDemo: () => void;
}

/**
 * Period list. The add button is a real finger target (#5), the day filter is
 * an explicit chip with "×" (#1), demo data carries a one-tap banner (#13)
 * and "Все" opens the full definition list (#16).
 */
export function PaymentsPanel({
  rows,
  today,
  selectedDate,
  isDemoData,
  onToggle,
  onEdit,
  onEditAmount,
  onAdd,
  onClearSelection,
  onOpenAllPayments,
  onClearDemo,
}: PaymentsPanelProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.root}>
      {isDemoData ? (
        <View style={styles.demoBanner}>
          <Info size={14} color={theme.colors.warning} strokeWidth={2.4} />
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

      <View style={styles.sectionHeader}>
        <View style={styles.headerText}>
          <Text style={styles.overline} numberOfLines={1}>
            ПЛАТЕЖИ ПЕРИОДА
          </Text>
          {selectedDate ? (
            <Pressable
              onPress={onClearSelection}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Показать весь период, сейчас выбран день ${formatDayMonth(selectedDate)}`}
              style={({ pressed }) => [styles.filterChip, pressed && styles.pressed]}
            >
              <LayoutGrid size={12} color={theme.colors.accent} strokeWidth={2.4} />
              <Text style={styles.filterChipText}>{formatDayMonth(selectedDate)}</Text>
              <View style={styles.filterClose}>
                <X size={11} color={theme.colors.accent} strokeWidth={3} />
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
            accessibilityLabel="Все платежи"
            style={({ pressed }) => [styles.allButton, pressed && styles.pressed]}
          >
            <Text style={styles.allButtonText}>Все</Text>
          </Pressable>
          <Pressable
            onPress={onAdd}
            accessibilityRole="button"
            accessibilityLabel="Добавить платёж"
            style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
          >
            <LinearGradient
              colors={theme.gradients.accent}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
            <View style={styles.addIcon} pointerEvents="none">
              <Plus size={22} color={theme.colors.textOnAccent} strokeWidth={2.8} />
            </View>
          </Pressable>
        </View>
      </View>

      <GlassCard contentStyle={styles.card}>
        {rows.length === 0 ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <Receipt size={18} color={theme.colors.textMuted} strokeWidth={2} />
            </View>
            <Text style={styles.emptyTitle}>
              {selectedDate ? 'На эту дату платежей нет' : 'На этот период платежей нет'}
            </Text>
            <Text style={styles.emptyText}>
              {selectedDate
                ? 'Нажмите на чип с датой, чтобы вернуться ко всему периоду'
                : 'Добавьте платёж кнопкой «+» в правом верхнем углу списка'}
            </Text>
          </View>
        ) : (
          rows.map((row, index) => (
            <PaymentRow
              key={row.occurrence.id}
              payment={row.payment}
              occurrence={row.occurrence}
              today={today}
              isLast={index === rows.length - 1}
              onToggle={onToggle}
              onEdit={onEdit}
              onEditAmount={onEditAmount}
            />
          ))
        )}
      </GlassCard>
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
    sectionHeader: {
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
      minHeight: 28,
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
      width: 20,
      height: 20,
      borderRadius: 10,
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
      minWidth: MIN_TOUCH,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: spacing.xxs,
      borderRadius: radius.pill,
    },
    allButtonText: {
      fontSize: 12,
      fontWeight: '700',
      color: theme.colors.accent,
    },
    addButton: {
      width: 48,
      height: 48,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      backgroundColor: theme.colors.accentSoft,
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
    },
    addIcon: {
      // The gradient is an absolutely positioned sibling; lifting the icon keeps
      // it above that layer on both native and web.
      zIndex: 2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pressed: {
      opacity: 0.7,
    },
    card: {
      paddingVertical: spacing.xxs,
    },
    empty: {
      alignItems: 'center',
      gap: spacing.xxs,
      paddingVertical: spacing.xxl,
      paddingHorizontal: spacing.lg,
    },
    emptyIcon: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.glass,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      marginBottom: spacing.xs,
    },
    emptyTitle: {
      ...typography.headline,
      fontSize: 15,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
    emptyText: {
      ...typography.caption,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
  });
