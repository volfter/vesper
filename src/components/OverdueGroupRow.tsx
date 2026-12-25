import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, glassBackdropFilter, radius, spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/colors';
import type { Payment, PaymentOccurrence } from '@/types';
import type { ScheduledPayment } from '@/utils/dateEngine';
import { summarizeGroupAmounts } from '@/utils/feed';
import { formatDayMonth, formatMoney, pluralRu } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

import { PaidCheckbox } from './PaidCheckbox';
import type { HintTarget } from './OnboardingTour';
import { SwipeableStrip } from './SwipeableStrip';

interface OverdueGroupRowProps {
  payment: Payment;
  /** Повторы этого платежа, от старых к новым. */
  rows: readonly ScheduledPayment[];
  today: string;
  onToggle: (occurrenceId: string) => void;
  onEdit: (payment: Payment) => void;
  onEditAmount: (payment: Payment, occurrence: PaymentOccurrence) => void;
  onTogglePause: (payment: Payment) => void;
  onDelete: (payment: Payment) => void;
  /** Только первая строка: одноразовый подгляд, намекающий на скрытые действия (#31). */
  peekEdit?: boolean;
  /** Срабатывает в начале подгляда, чтобы подсказка не повторялась (#31). */
  onPeekEditShown?: () => void;
  /** Точка тура: полоска первой строки ленты. */
  spotlightRef?: HintTarget;
}

/** «15 авг» в текущем году, «15 авг 2025», когда год другой. */
function dueDateLabel(iso: string, today: string): string {
  const day = formatDayMonth(iso);
  const year = iso.slice(0, 4);
  return year === today.slice(0, 4) ? day : `${day} ${year}`;
}

/**
 * Несколько просроченных месяцев одного платежа одной карточкой. В шапке —
 * общий долг и число платежей; тап раскрывает все даты с их суммами и
 * галочками, без массовой кнопки «отметить всё оплаченным». Свайп по-прежнему
 * редактирует, ставит на паузу или удаляет сам платёж.
 */
export function OverdueGroupRow({
  payment,
  rows,
  today,
  onToggle,
  onEdit,
  onEditAmount,
  onTogglePause,
  onDelete,
  peekEdit = false,
  onPeekEditShown,
  spotlightRef,
}: OverdueGroupRowProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [isExpanded, setExpanded] = useState(false);
  const [pressedCheckId, setPressedCheckId] = useState<string | null>(null);

  const isGlass = theme.variant === 'glass';
  const isMono = theme.variant === 'mono';
  const isVellum = theme.variant === 'vellum';
  const isOled = theme.id === 'dark-mono';
  const isBwr = theme.id === 'bwr';
  const isVesper = theme.id === 'vesper';
  const isDarkMinimal = theme.id === 'dark-minimal';
  const showAccentBar = !isOled;

  const isPaused = !payment.isActive;
  const firstRow = rows[0];
  if (!firstRow) {
    return null;
  }
  const firstDayLabel = dueDateLabel(firstRow.occurrence.dueDate, today);
  const countLabel = `${rows.length} ${pluralRu(rows.length, [
    'платёж',
    'платежа',
    'платежей',
  ])}`;
  const rawCategory = payment.category?.trim();
  const category = rawCategory && rawCategory !== 'Без категории' ? rawCategory : null;

  const summary = summarizeGroupAmounts(payment, rows);
  const unpricedRule = pluralRu(summary.unpricedCount, [
    'платёж',
    'платежа',
    'платежей',
  ]);
  const totalText =
    summary.knownTotal !== null
      ? `${summary.isApproximate ? '≈\u00A0' : ''}${formatMoney(
          summary.knownTotal,
          payment.currency,
        )}`
      : null;
  const unpricedNote =
    summary.unpricedCount > 0 ? `+ ${summary.unpricedCount} без суммы` : null;
  const spokenTotal =
    totalText !== null
      ? `${totalText}${
          summary.unpricedCount > 0
            ? `, ещё ${summary.unpricedCount} ${unpricedRule} без суммы`
            : ''
        }`
      : `${summary.unpricedCount} ${unpricedRule} без суммы`;

  const toggleExpanded = () => {
    hapticSelection();
    setExpanded((open) => !open);
  };

  const toggleLabel = isExpanded
    ? 'Свернуть просроченные платежи'
    : 'Показать просроченные платежи';

  return (
    <SwipeableStrip
      id={`overdue-group-${payment.id}`}
      payment={payment}
      entryLabel="платёж"
      peekEdit={peekEdit}
      onPeekEditShown={onPeekEditShown}
      spotlightRef={spotlightRef}
      onEdit={onEdit}
      onTogglePause={onTogglePause}
      onDelete={onDelete}
    >
      {({ takePress, tap }) => (
        <View
          style={[
            styles.card,
            isMono
              ? styles.cardMono
              : isGlass
                ? styles.cardGlass
                : isVesper
                  ? styles.cardVesper
                  : styles.cardUnpaid,
            isVellum ? styles.cardVellum : null,
            isMono && !isBwr ? styles.cardOverdueMono : styles.cardOverdue,
            { borderWidth: theme.overdueBorderWidth },
            isDarkMinimal ? styles.cardDarkMinimal : null,
          ]}
        >
          <Pressable
            onPressIn={takePress}
            onPress={tap(toggleExpanded)}
            accessibilityRole="button"
            accessibilityLabel={[
              payment.title,
              category,
              firstDayLabel,
              countLabel,
              spokenTotal,
              'Просрочено',
              isPaused ? 'на паузе' : null,
            ]
              .filter((part): part is string => Boolean(part))
              .join(', ')}
            accessibilityHint={toggleLabel}
            accessibilityState={{ expanded: isExpanded }}
            style={({ pressed }) => [
              styles.header,
              isMono ? styles.headerMono : null,
              isOled ? styles.headerMonoOled : null,
              isMono && showAccentBar && !isBwr ? styles.headerOverdueMono : null,
              pressed ? (isMono ? styles.pressedMono : styles.headerPressed) : null,
            ]}
          >
            {showAccentBar ? (
              isBwr ? (
                <View style={styles.glyphDots}>
                  <View
                    style={[styles.glyphDot, { backgroundColor: theme.colors.accent }]}
                  />
                  <View
                    style={[styles.glyphDot, { backgroundColor: theme.colors.accent }]}
                  />
                  <View
                    style={[styles.glyphDot, { backgroundColor: theme.colors.accent }]}
                  />
                </View>
              ) : (
                <View
                  style={[
                    styles.accent,
                    styles.accentOverdue,
                    isMono ? styles.accentOverdueMono : null,
                    isVesper ? styles.accentGlowOverdue : null,
                  ]}
                />
              )
            ) : null}
            <View style={styles.text}>
              <Text
                style={styles.title}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {payment.title}
              </Text>
              <Text
                style={[styles.meta, isMono ? styles.metaMono : null]}
                numberOfLines={2}
              >
                {firstDayLabel}
                {category ? ` · ${category}` : ''}
                {` · ${countLabel}`}
              </Text>
            </View>
            <View style={styles.trailing}>
              <View style={styles.totalBlock}>
                {totalText !== null ? (
                  <Text
                    style={[styles.total, isMono ? styles.totalMono : null]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {totalText}
                  </Text>
                ) : (
                  <Text style={styles.totalPlaceholder}>без суммы</Text>
                )}
                {unpricedNote !== null ? (
                  <Text style={styles.totalNote} numberOfLines={1}>
                    {unpricedNote}
                  </Text>
                ) : null}
              </View>
              <View style={styles.chevron}>
                {isExpanded ? (
                  <ChevronUp size={14} color={theme.colors.overdueText} strokeWidth={2.6} />
                ) : (
                  <ChevronDown size={14} color={theme.colors.overdueText} strokeWidth={2.6} />
                )}
              </View>
            </View>
          </Pressable>

          {isExpanded ? (
            <View style={[styles.subList, isMono ? styles.subListMono : null]}>
              {rows.map((row, index) => {
                const { occurrence } = row;
                const dateLabel = dueDateLabel(occurrence.dueDate, today);
                const effectiveAmount = occurrence.actualAmount ?? payment.amount;
                const stateLabel = occurrence.isPaid ? 'Оплачено' : 'Не оплачено';
                return (
                  <View
                    key={occurrence.id}
                    style={[
                      styles.subRow,
                      index > 0 ? styles.subRowDivider : null,
                      isMono && index > 0 ? styles.subRowDividerMono : null,
                    ]}
                  >
                    <Text style={styles.subDate} numberOfLines={1}>
                      {dateLabel}
                    </Text>
                    <Pressable
                      onPressIn={takePress}
                      onPress={tap(() => {
                        hapticSelection();
                        onEditAmount(payment, occurrence);
                      })}
                      accessibilityRole="button"
                      accessibilityLabel={
                        effectiveAmount !== null
                          ? `Изменить сумму платежа за ${dateLabel}: ${formatMoney(
                              effectiveAmount,
                              payment.currency,
                            )}`
                          : `Указать сумму платежа за ${dateLabel}`
                      }
                      accessibilityHint="Фактическая сумма этой оплаты"
                      style={({ pressed }) => [
                        styles.subAmountPill,
                        pressed ? (isMono ? styles.pressedMono : styles.pressed) : null,
                      ]}
                    >
                      {effectiveAmount !== null ? (
                        <Text
                          style={[
                            styles.subAmount,
                            isMono ? styles.subAmountMono : null,
                          ]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.75}
                        >
                          {payment.isApproximate && occurrence.actualAmount === null
                            ? '≈\u00A0'
                            : ''}
                          {formatMoney(effectiveAmount, payment.currency)}
                        </Text>
                      ) : (
                        <Text style={styles.subAmountPlaceholder}>+ Сумма</Text>
                      )}
                    </Pressable>
                    <Pressable
                      onPressIn={(event) => {
                        takePress(event);
                        setPressedCheckId(occurrence.id);
                      }}
                      onPressOut={() =>
                        setPressedCheckId((current) =>
                          current === occurrence.id ? null : current,
                        )
                      }
                      onPress={tap(() => onToggle(occurrence.id))}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: occurrence.isPaid }}
                      accessibilityLabel={`${payment.title}, ${dateLabel}: ${stateLabel}`}
                      accessibilityHint={
                        occurrence.isPaid
                          ? 'Снять отметку об оплате'
                          : 'Отметить как оплаченный'
                      }
                      style={styles.checkHit}
                    >
                      <PaidCheckbox
                        checked={occurrence.isPaid}
                        pressed={pressedCheckId === occurrence.id}
                      />
                    </Pressable>
                  </View>
                );
              })}
            </View>
          ) : null}
        </View>
      )}
    </SwipeableStrip>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      flexDirection: 'column',
      alignItems: 'stretch',
      minHeight: 46,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      overflow: 'hidden',
    },
    cardUnpaid: {
      borderColor: theme.colors.pendingBorder,
      backgroundColor: theme.colors.pendingSurface,
    },
    /** Obsidian: верхняя тонкая линия ловит свет, как фаска каменного края. */
    cardDarkMinimal: {
      borderTopColor: theme.colors.cardTopHighlight,
    },
    cardVellum: {
      borderColor: theme.colors.border,
      borderBottomColor: theme.colors.divider,
      backgroundColor: theme.colors.surface,
    },
    /** Vesper: одна вечерняя стеклянная плашка для любого состояния, с лунным бликом. */
    cardVesper: {
      borderColor: theme.colors.border,
      borderTopColor: theme.cardHighlight ?? theme.colors.border,
      backgroundColor: theme.colors.surface,
      ...glassBackdropFilter(theme, theme.cardBackdropBlur),
    },
    /** Стеклянные темы кладут карточку на матовую панель вместо тонированной плашки. */
    cardGlass: {
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
      ...glassBackdropFilter(theme, theme.cardBackdropBlur),
    },
    cardMono: {
      borderRadius: theme.isDark ? 18 : theme.controlRadius,
      borderColor: theme.colors.monoRowBorder,
      backgroundColor: theme.colors.monoRowLeft,
    },
    cardOverdueMono: {
      borderColor: theme.colors.monoRowBorder,
      backgroundColor: theme.colors.overdueSurface,
    },
    cardOverdue: {
      borderColor: theme.colors.overdueBorder,
      backgroundColor: theme.colors.overdueSurface,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: 46,
      paddingLeft: spacing.xs,
      paddingRight: spacing.xxs,
    },
    headerMono: {
      minHeight: 56,
    },
    /** В OLED нет акцентной полосы, поэтому текст сохраняет свой отступ 18 px. */
    headerMonoOled: {
      paddingLeft: 18,
      paddingRight: 14,
    },
    /** Просрочка: белая полоса вплотную к внутреннему краю карточки. */
    headerOverdueMono: {
      paddingLeft: 0,
    },
    accent: {
      width: 3,
      height: 18,
      borderRadius: 2,
    },
    accentOverdue: {
      backgroundColor:
        theme.id === 'vesper' ? theme.colors.overdueAccentBright : theme.colors.overdueAccent,
    },
    accentGlowOverdue: {
      ...(Platform.OS === 'web'
        ? {
            boxShadow: `0 0 8px ${withAlpha(theme.colors.overdueAccentBright, 0.65)}`,
          }
        : {
            shadowColor: theme.colors.overdueAccentBright,
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 0.65,
            shadowRadius: 6,
          }),
    },
    accentOverdueMono: {
      width: 4,
      height: 40,
      borderRadius: 0,
      backgroundColor: theme.colors.monoRingArc,
    },
    /** Значок BWR в ленте: три круглые точки столбиком там, где у остальных тонкая полоса. */
    glyphDots: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
    },
    glyphDot: {
      width: 3,
      height: 3,
      borderRadius: 999,
    },
    text: {
      flex: 1,
      minWidth: 0,
      gap: 2,
      paddingVertical: spacing.xs,
    },
    title: {
      fontSize: 13.5,
      fontWeight: '700',
      letterSpacing: -0.1,
      color: theme.colors.textPrimary,
    },
    meta: {
      fontSize: 11.5,
      fontWeight: '500',
      letterSpacing: 0.1,
      color: theme.colors.textMuted,
    },
    metaMono: {
      color: theme.colors.textSecondary,
    },
    trailing: {
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 0,
      gap: 2,
    },
    totalBlock: {
      alignItems: 'flex-end',
      justifyContent: 'center',
      paddingVertical: spacing.xs,
    },
    total: {
      fontSize: 15,
      fontWeight: '700',
      letterSpacing: -0.2,
      color: theme.colors.textPrimary,
    },
    totalMono: {
      fontWeight: '800',
    },
    totalNote: {
      fontSize: 10.5,
      fontWeight: '600',
      color: theme.colors.textMuted,
    },
    totalPlaceholder: {
      fontSize: 12,
      fontWeight: '500',
      letterSpacing: 0.1,
      color: theme.colors.textMuted,
    },
    chevron: {
      width: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerPressed: {
      backgroundColor: theme.colors.glassStrong,
    },
    subList: {
      borderTopWidth: 1,
      borderTopColor: theme.colors.divider,
    },
    subListMono: {
      borderTopColor: theme.colors.monoRowDivider,
    },
    subRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: MIN_TOUCH,
      paddingLeft: spacing.md,
      paddingRight: spacing.xxs,
    },
    subRowDivider: {
      borderTopWidth: 1,
      borderTopColor: theme.colors.divider,
    },
    subRowDividerMono: {
      borderTopColor: theme.colors.monoRowDivider,
    },
    subDate: {
      flex: 1,
      minWidth: 0,
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    subAmountPill: {
      minWidth: 84,
      minHeight: MIN_TOUCH,
      flexShrink: 1,
      marginRight: 10,
      paddingHorizontal: spacing.xs,
      borderRadius: radius.xs,
      justifyContent: 'center',
      alignItems: 'flex-end',
    },
    subAmount: {
      flexShrink: 0,
      fontSize: 13.5,
      fontWeight: '700',
      letterSpacing: -0.1,
      color: theme.colors.textPrimary,
    },
    subAmountMono: {
      fontWeight: '800',
    },
    subAmountPlaceholder: {
      fontSize: 11.5,
      fontWeight: '500',
      letterSpacing: 0.1,
      color: theme.colors.textMuted,
    },
    checkHit: {
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
    },
    pressed: {
      backgroundColor: theme.colors.glassStrong,
    },
    pressedMono: {
      opacity: 0.55,
    },
  });
