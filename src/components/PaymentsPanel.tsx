import { LinearGradient } from 'expo-linear-gradient';
import { LayoutGrid, Plus, Receipt } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, gradients, radius, spacing, typography } from '@/theme';
import type { Payment, PaymentOccurrence } from '@/types';
import type { ScheduledPayment } from '@/utils/dateEngine';
import { formatDayMonth } from '@/utils/format';

import { GlassCard } from './GlassCard';
import { PaymentRow } from './PaymentRow';

interface PaymentsPanelProps {
  rows: readonly ScheduledPayment[];
  /** Day filter picked in the calendar, `null` for the whole period. */
  selectedDate: string | null;
  onToggle: (occurrenceId: string) => void;
  onEdit: (payment: Payment, occurrence: PaymentOccurrence) => void;
  onAdd: () => void;
  onClearSelection: () => void;
}

export function PaymentsPanel({
  rows,
  selectedDate,
  onToggle,
  onEdit,
  onAdd,
  onClearSelection,
}: PaymentsPanelProps) {
  const overline = selectedDate
    ? `ПЛАТЕЖИ НА ${formatDayMonth(selectedDate).toUpperCase()}`
    : 'ПЛАТЕЖИ ПЕРИОДА';

  return (
    <View style={styles.root}>
      <View style={styles.sectionHeader}>
        <View style={styles.headerText}>
          <Text style={styles.overline} numberOfLines={1}>
            {overline}
          </Text>
          {selectedDate ? (
            <Pressable
              onPress={onClearSelection}
              accessibilityRole="button"
              accessibilityLabel="Показать платежи за весь период"
              style={({ pressed }) => [styles.allChip, pressed && styles.pressed]}
            >
              <LayoutGrid size={10} color={colors.accent} strokeWidth={2.4} />
              <Text style={styles.allChipText}>Весь период</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.headerActions}>
          <View style={styles.countPill}>
            <Text style={styles.countText}>{rows.length}</Text>
          </View>
          <Pressable
            onPress={onAdd}
            accessibilityRole="button"
            accessibilityLabel="Добавить платёж"
            hitSlop={6}
            style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
          >
            <LinearGradient
              colors={gradients.accent}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
            <View style={styles.addIcon} pointerEvents="none">
              <Plus size={16} color={colors.textOnAccent} strokeWidth={2.8} />
            </View>
          </Pressable>
        </View>
      </View>

      <GlassCard contentStyle={styles.card}>
        {rows.length === 0 ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <Receipt size={18} color={colors.textMuted} strokeWidth={2} />
            </View>
            <Text style={styles.emptyTitle}>
              {selectedDate ? 'На эту дату платежей нет' : 'На этот период платежей нет'}
            </Text>
            <Text style={styles.emptyText}>
              {selectedDate
                ? 'Нажмите «Весь период», чтобы увидеть все платежи'
                : 'Добавьте платёж кнопкой «+» или измените период'}
            </Text>
          </View>
        ) : (
          rows.map((row, index) => (
            <PaymentRow
              key={row.occurrence.id}
              payment={row.payment}
              occurrence={row.occurrence}
              isLast={index === rows.length - 1}
              onToggle={onToggle}
              onEdit={onEdit}
            />
          ))
        )}
      </GlassCard>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.xs,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.xxs,
    minHeight: 32,
  },
  headerText: {
    flex: 1,
    gap: 5,
  },
  overline: {
    ...typography.overline,
    fontSize: 10.5,
    letterSpacing: 1.2,
  },
  allChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.xs,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  allChipText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.accent,
    letterSpacing: 0.2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  countPill: {
    minWidth: 22,
    height: 20,
    paddingHorizontal: 7,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSoft,
  },
  countText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.accent,
  },
  addButton: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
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
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    marginBottom: spacing.xs,
  },
  emptyTitle: {
    ...typography.headline,
    fontSize: 15,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  emptyText: {
    ...typography.caption,
    textAlign: 'center',
  },
});
