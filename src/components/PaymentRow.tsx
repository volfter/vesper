import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import type { Theme } from '@/theme';
import {
  MIN_TOUCH,
  MOTION_DURATION,
  MOTION_EASING,
  MOTION_OPACITY,
  glassBackdropFilter,
  radius,
  spacing,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/colors';
import type { Payment, PaymentOccurrence } from '@/types';
import { overdueDays } from '@/utils/dateEngine';
import { formatDayMonth, formatDaysShort, formatMoney } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

import { PaidCheckbox } from './PaidCheckbox';
import type { HintTarget } from './OnboardingTour';
import { SwipeableStrip } from './SwipeableStrip';

/** Minimalist single-colour botanical leaf used by Vellum row markers. */
const VELLUM_LEAF_PATH =
  'M13.2 2.6 C8.7 2.5 4.5 5.0 3.2 9.2 C2.6 11.4 3.0 12.8 3.8 13.6 ' +
  'C5.0 14.0 6.8 13.6 8.1 13.0 C11.2 11.5 13.3 7.8 13.3 4.0 ' +
  'C13.3 3.4 13.2 2.9 13.2 2.6 Z';
const VELLUM_LEAF_VEIN_PATH = 'M3.8 13.4 C5.7 10.4 8.1 7.6 11.4 5.1';

/** Irregular hand-drawn correction stroke: uneven crests, troughs and spacing. */
const OVERDUE_WAVE_PATH =
  'M0.5 2.8 C2.6 0.9 5.8 1.1 8.2 2.5 C10.5 4.2 13.9 4.0 16.8 2.7 ' +
  'C18.4 0.8 21.0 0.7 24.1 2.2 C26.8 4.2 30.1 4.1 33.4 2.9 ' +
  'C36.2 0.9 38.8 1.0 41.0 2.4 C43.9 4.1 47.3 3.9 50.6 2.8 ' +
  'C52.8 1.1 55.4 0.8 58.1 2.3 C61.2 4.3 64.1 4.2 67.4 2.9 ' +
  'C70.1 1.0 72.4 1.1 74.6 2.5 C77.3 4.2 80.8 4.0 84.0 2.7 ' +
  'C86.6 0.9 88.7 1.0 91.2 2.4 C94.1 4.1 96.6 3.9 99.3 2.7';

/** Shift of the ink duplicate tucked behind a Kraft notebook card. */
const PAPER_SHADOW_OFFSET = 4;

interface PaymentRowProps {
  payment: Payment;
  occurrence: PaymentOccurrence;
  /** Today's ISO date, used to mark overdue charges (#14). */
  today: string;
  onToggle: (occurrenceId: string) => void;
  /** Row tap: open the full payment form (#3). */
  onEdit: (payment: Payment) => void;
  /** Amount tap: edit this charge only (#10). */
  onEditAmount: (payment: Payment, occurrence: PaymentOccurrence) => void;
  /** Left swipe «Пауза» / «Возобновить»: flips `isActive` (#31). */
  onTogglePause: (payment: Payment) => void;
  /** Left swipe «Удалить»: drops the record after a confirmation (#31). */
  onDelete: (payment: Payment) => void;
  /** First row only: a one-time peek that hints at the hidden actions (#31). */
  peekEdit?: boolean;
  /** Fires as the peek starts, so the hint is never replayed (#31). */
  onPeekEditShown?: () => void;
  /** Spot of the tour: the strip of the first row of the feed. */
  spotlightRef?: HintTarget;
}

/**
 * One occurrence of the period as a narrow feed strip: "Аренда · 10 дек" on the
 * left, the sum and a compact check on the right. Tactile matte plates: open
 * charges sit on graphite with a slim accent bar, paid ones settle into a
 * muted emerald plate. Receipts ("поступление") read the same way but never
 * grow a debt: no overdue mark, a "+" on the sum and "получено" as the
 * closing state.
 *
 * The strip swipes (#31): right reveals «Изменить», left keeps two compact
 * plates — pause/resume and delete — pinned open. A tap on the title still
 * opens the form, which is the desktop / web fallback.
 */
export function PaymentRow({
  payment,
  occurrence,
  today,
  onToggle,
  onEdit,
  onEditAmount,
  onTogglePause,
  onDelete,
  peekEdit = false,
  onPeekEditShown,
  spotlightRef,
}: PaymentRowProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  const isPaid = occurrence.isPaid;
  const isIncome = payment.kind === 'income';
  const effectiveAmount = occurrence.actualAmount ?? payment.amount;
  const isOverdue = !isIncome && !isPaid && occurrence.dueDate < today;
  const daysLate = isOverdue ? overdueDays(occurrence.dueDate, today) : 0;
  const isPaused = !payment.isActive;
  const isGlass = theme.variant === 'glass';
  const isMono = theme.variant === 'mono';
  const isVellum = theme.variant === 'vellum';
  /** The OLED theme reads the state from the check, the tone and the badge. */
  const isOled = theme.id === 'dark-mono';
  /** BWR keeps the red wash and frame of a late charge on its flat row. */
  const isBwr = theme.id === 'bwr';
  /** Vesper: one calm sapphire plate, an indigo marker and muted settled ink. */
  const isVesper = theme.id === 'vesper';
  /** Obsidian: the flat plates keep a cut top edge that catches the light. */
  const isDarkMinimal = theme.id === 'dark-minimal';
  /** Kraft notebook: ink-outlined pastel cards with an offset hard shadow. */
  const isLightMinimal = theme.id === 'light-minimal';
  /** Kraft keeps paid cards at full ink strength; other themes fade settled rows. */
  const settledOpacity = isPaid && !isLightMinimal ? MOTION_OPACITY.rowPaid : 1;
  /** Vellum leaf: pine while active, terracotta when late, quiet once paid. */
  const vellumLeafColor = isPaid
    ? theme.colors.textMuted
    : isOverdue
      ? theme.colors.danger
      : theme.colors.accent;
  /**
   * BWR drops the slim bar for three round dots: a late charge burns all three
   * red, an open one keeps a red head over two matte-silver dots, and a settled
   * row fades all three into graphite.
   */
  const bwrDotInks: readonly (string | undefined)[] = isOverdue
    ? [theme.colors.accent, theme.colors.accent, theme.colors.accent]
    : isPaid
      ? [theme.colors.textMuted, theme.colors.textMuted, theme.colors.textMuted]
      : [theme.colors.accent, theme.colors.rowAccent, theme.colors.rowAccent];
  /**
   * A settled row steps back a touch so the open charges stay in front. The
   * walk runs on the UI thread and only touches opacity, so the row never
   * re-lays out and never blinks when the feed moves it to another group.
   */
  const rowInk = useSharedValue(settledOpacity);
  const rowFade = useAnimatedStyle(() => ({ opacity: rowInk.value }));

  useEffect(() => {
    rowInk.set(
      withTiming(settledOpacity, {
        duration: MOTION_DURATION.normal,
        easing: MOTION_EASING,
      }),
    );
  }, [rowInk, settledOpacity]);

  const showAccentBar = !isOled && !isLightMinimal;
  /** Feed grouping (#29); "Без категории" is never stored, so empty means none. */
  const rawCategory = payment.category?.trim();
  const category = rawCategory && rawCategory !== 'Без категории' ? rawCategory : null;
  const dayLabel = formatDayMonth(occurrence.dueDate);
  const statusLabel = isIncome
    ? isPaid
      ? 'Получено'
      : null
    : isPaid
      ? 'Оплачено'
      : isOverdue
        ? `Просрочено ${formatDaysShort(daysLate)}`
        : null;
  const stateLabel = isIncome
    ? isPaid
      ? 'Получено'
      : 'Не получено'
    : isPaid
      ? 'Оплачено'
      : 'Не оплачено';

  const editRule = () => {
    hapticSelection();
    onEdit(payment);
  };

  /** The check dips under the finger; the row owns the press of its circle. */
  const [checkPressed, setCheckPressed] = useState(false);

  const entryLabel = isIncome ? 'поступление' : 'платёж';

  const swipeRow = (
    <SwipeableStrip
      id={occurrence.id}
      payment={payment}
      entryLabel={entryLabel}
      peekEdit={peekEdit}
      onPeekEditShown={onPeekEditShown}
      spotlightRef={spotlightRef}
      onEdit={onEdit}
      onTogglePause={onTogglePause}
      onDelete={onDelete}
    >
      {({ takePress, tap }) => (
        <Animated.View
          style={[
            styles.row,
            isLightMinimal
              ? styles.rowPaperCard
              : isMono
                ? styles.rowMono
                : isGlass
                  ? styles.rowGlass
                  : isVesper
                    ? styles.rowVesper
                    : isPaid
                      ? styles.rowPaid
                      : styles.rowUnpaid,
            isMono && isPaid ? styles.rowPaidMono : null,
            isVellum ? styles.rowVellum : null,
            isVellum && isOverdue ? styles.rowVellumOverdue : null,
            !isLightMinimal && !isVellum && isOverdue
              ? isMono && !isBwr
                ? styles.rowOverdueMono
                : styles.rowOverdue
              : null,
            !isLightMinimal && !isVellum && isOverdue
              ? { borderWidth: theme.overdueBorderWidth }
              : null,
            isLightMinimal && isOverdue ? styles.rowPaperOverdue : null,
            isLightMinimal && !isOverdue && isPaid ? styles.rowPaperPaid : null,
            isLightMinimal && !isOverdue && !isPaid ? styles.rowPaperUnpaid : null,
            isDarkMinimal ? styles.rowDarkMinimal : null,
            rowFade,
          ]}
        >
          <Pressable
            onPressIn={takePress}
            onPress={tap(editRule)}
            accessibilityRole="button"
            accessibilityLabel={[
              payment.title,
              category,
              isIncome ? 'Поступление' : null,
              dayLabel,
              effectiveAmount === null ? 'без суммы' : formatMoney(effectiveAmount, payment.currency),
              statusLabel,
              isPaused ? 'на паузе' : null,
            ]
              .filter((part): part is string => Boolean(part))
              .join(', ')}
            accessibilityHint={isIncome ? 'Открыть форму поступления' : 'Открыть форму платежа'}
            style={({ pressed }) => [
              styles.body,
              isMono ? styles.bodyMono : null,
              isOled ? styles.bodyMonoOled : null,
              isMono && isOverdue && showAccentBar && !isBwr
                ? styles.bodyOverdueMono
                : null,
              pressed && (isMono ? styles.pressedMono : styles.bodyPressed),
            ]}
          >
            {showAccentBar ? (
              isVellum ? (
                <View
                  pointerEvents="none"
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  style={[styles.vellumLeaf, isPaid ? styles.vellumLeafPaid : null]}
                >
                  <Svg width={14} height={14} viewBox="0 0 16 16">
                    <Path
                      d={VELLUM_LEAF_PATH}
                      stroke={vellumLeafColor}
                      strokeWidth={1.25}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    />
                    <Path
                      d={VELLUM_LEAF_VEIN_PATH}
                      stroke={vellumLeafColor}
                      strokeWidth={1.05}
                      strokeLinecap="round"
                      fill="none"
                    />
                  </Svg>
                </View>
              ) : isBwr ? (
                <View style={[styles.glyphDots, isPaid ? styles.glyphDotsPaid : null]}>
                  <View style={[styles.glyphDot, { backgroundColor: bwrDotInks[0] }]} />
                  <View style={[styles.glyphDot, { backgroundColor: bwrDotInks[1] }]} />
                  <View style={[styles.glyphDot, { backgroundColor: bwrDotInks[2] }]} />
                </View>
              ) : (
                <View
                  style={[
                    styles.accent,
                    isIncome ? styles.accentIncome : isPaid ? styles.accentPaid : styles.accentUnpaid,
                    isOverdue ? styles.accentOverdue : null,
                    isMono && isOverdue ? styles.accentOverdueMono : null,
                    /* The brand rail of an open charge carries its own light. */
                    isVesper && !isPaid && !isIncome
                      ? isOverdue
                        ? styles.accentGlowOverdue
                        : styles.accentGlowUpcoming
                      : null,
                  ]}
                />
              )
            ) : null}
            <View style={[
              styles.text,
              isVellum ? styles.textVellum : null,
            ]}>
              {isLightMinimal && isPaid ? (
                <View style={styles.paperStrikeWrap}>
                  <Text
                    style={[styles.title, styles.titlePaperPaid]}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {payment.title}
                  </Text>
                  <View pointerEvents="none" style={styles.paperStrike} />
                </View>
              ) : (
                <Text
                  style={[
                    styles.title,
                    isPaid && !isLightMinimal ? styles.titlePaid : null,
                    isMono && isPaid ? styles.titlePaidMono : null,
                    isVesper && isPaid ? styles.titlePaidVesper : null,
                  ]}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {payment.title}
                </Text>
              )}
              {/* Second line stays quiet: day · category, and on a late charge a
                  compact overdue badge instead of a burgundy chip. */}
              <View style={styles.metaRow}>
                <Text
                  style={[
                    styles.meta,
                    isLightMinimal ? styles.metaPaper : null,
                    isMono ? styles.metaMono : null,
                    isMono && isPaid ? styles.metaPaidMono : null,
                  ]}
                  numberOfLines={1}
                >
                  {dayLabel}
                  {category ? ` · ${category}` : ''}
                </Text>
                {isOverdue && statusLabel !== null ? (
                  isLightMinimal ? (
                    <View style={styles.metaOverduePaperWrap}>
                      <Text style={styles.metaOverduePaperText} numberOfLines={1}>
                        {statusLabel}
                      </Text>
                      <View pointerEvents="none" style={styles.metaOverdueWave}>
                        <Svg
                          width="100%"
                          height={5}
                          viewBox="0 0 100 5"
                          preserveAspectRatio="none"
                        >
                          <Path
                            d={OVERDUE_WAVE_PATH}
                            stroke={theme.colors.danger}
                            strokeWidth={1.3}
                            fill="none"
                            strokeLinecap="round"
                          />
                        </Svg>
                      </View>
                    </View>
                  ) : (
                    <Text
                      style={[styles.metaOverdue, isBwr ? styles.metaOverdueBwr : null]}
                      numberOfLines={1}
                    >
                      {statusLabel}
                    </Text>
                  )
                ) : null}
              </View>
            </View>
          </Pressable>

          <View
            style={[
              styles.trailing,
              isMono ? styles.trailingMono : null,
              isOled ? styles.trailingMonoOled : null,
            ]}
          >
            {/* Silent 64×34 target over the digits, 10 px clear of the check. */}
            <Pressable
              onPressIn={takePress}
              onPress={tap(() => {
                hapticSelection();
                onEditAmount(payment, occurrence);
              })}
              accessibilityRole="button"
              accessibilityLabel={
                effectiveAmount !== null
                  ? `Изменить сумму этого ${isIncome ? 'поступления' : 'платежа'}: ${formatMoney(effectiveAmount, payment.currency)}`
                  : `Указать сумму этого ${isIncome ? 'поступления' : 'платежа'}`
              }
              accessibilityHint={isIncome ? 'Фактическая сумма этого поступления' : 'Фактическая сумма этой оплаты'}
              style={({ pressed }) => [
                styles.amountPill,
                pressed && (isMono ? styles.pressedMono : styles.pressed),
              ]}
            >
              {effectiveAmount !== null ? (
                isLightMinimal && isPaid ? (
                  <View style={styles.amountPaperWrap}>
                    <Text
                      style={[styles.amount, styles.amountPaper, styles.amountPaperPaid]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                    >
                      {isIncome ? '+' : ''}
                      {payment.isApproximate && occurrence.actualAmount === null ? '≈\u00A0' : ''}
                      {formatMoney(effectiveAmount, payment.currency)}
                    </Text>
                    <View pointerEvents="none" style={styles.paperStrike} />
                  </View>
                ) : (
                  <Text
                    style={[
                      styles.amount,
                      isLightMinimal
                        ? styles.amountPaper
                        : isIncome
                          ? styles.amountIncome
                          : isPaid
                            ? styles.amountPaid
                            : null,
                      /* A settled payment loses its cue: the sum steps back with the title. */
                      isMono ? styles.amountMono : null,
                      isMono && isPaid ? styles.amountMonoPaid : null,
                      isVellum && isPaid ? styles.amountVellumPaid : null,
                      isVesper && isPaid ? styles.amountVesperPaid : null,
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {isIncome ? '+' : ''}
                    {payment.isApproximate && occurrence.actualAmount === null ? '≈\u00A0' : ''}
                    {formatMoney(effectiveAmount, payment.currency)}
                  </Text>
                )
              ) : (
                /* One tap opens the charge sum dialog, even when nothing is priced. */
                <Text style={styles.amountPlaceholder}>
                  + Сумма
                </Text>
              )}
            </Pressable>

            <Pressable
              onPressIn={(event) => {
                takePress(event);
                setCheckPressed(true);
              }}
              onPressOut={() => setCheckPressed(false)}
              onPress={tap(() => onToggle(occurrence.id))}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isPaid }}
              accessibilityLabel={`${payment.title}: ${stateLabel}`}
              accessibilityHint={
                isIncome
                  ? isPaid
                    ? 'Снять отметку о получении'
                    : 'Отметить как получено'
                  : isPaid
                    ? 'Снять отметку об оплате'
                    : 'Отметить как оплаченный'
              }
              /* The circle itself answers the finger, so the hit area stays calm
                 instead of washing out under it. */
              style={styles.checkHit}
            >
              <PaidCheckbox checked={isPaid} pressed={checkPressed} />
            </Pressable>
          </View>
        </Animated.View>
      )}
    </SwipeableStrip>
  );

  /* Kraft notebook: the ink duplicate and its offset need room outside the
     swipe clip, so the shadow frame lives around the rounded card wrapper. */
  if (isLightMinimal) {
    return (
      <View style={styles.rowPaperFrame}>
        <View
          style={[
            styles.rowPaperShadow,
            isOverdue
              ? styles.rowPaperShadowOverdue
              : isPaid
                ? styles.rowPaperShadowPaid
                : styles.rowPaperShadowUnpaid,
          ]}
        >
          {swipeRow}
        </View>
      </View>
    );
  }
  return swipeRow;
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      minHeight: 46,
      paddingLeft: spacing.xs,
      paddingRight: spacing.xxs,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
    },
    rowUnpaid: {
      borderColor: theme.colors.pendingBorder,
      backgroundColor: theme.colors.pendingSurface,
    },
    /**
     * Kraft notebook rows: compact ink-outlined pastel cards with room on the
     * right and bottom for the offset hard shadow duplicate.
     */
    rowPaperFrame: {
      paddingRight: PAPER_SHADOW_OFFSET,
      paddingBottom: PAPER_SHADOW_OFFSET,
    },
    rowPaperShadow: {
      borderRadius: theme.controlRadius,
      ...(Platform.OS === 'web'
        ? {
            boxShadow: `${PAPER_SHADOW_OFFSET}px ${PAPER_SHADOW_OFFSET}px 0 ${theme.colors.border}`,
          }
        : {
            shadowColor: theme.colors.border,
            shadowOffset: { width: PAPER_SHADOW_OFFSET, height: PAPER_SHADOW_OFFSET },
            shadowOpacity: 1,
            shadowRadius: 0,
          }),
    },
    rowPaperShadowUnpaid: {
      backgroundColor: theme.colors.surface,
    },
    rowPaperShadowPaid: {
      backgroundColor: theme.colors.paid,
    },
    rowPaperShadowOverdue: {
      backgroundColor: theme.colors.overdueSurface,
    },
    rowPaperCard: {
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
      borderRadius: theme.controlRadius,
      paddingLeft: spacing.sm,
    },
    rowPaperUnpaid: {
      backgroundColor: theme.colors.surface,
    },
    rowPaperPaid: {
      backgroundColor: theme.colors.paid,
    },
    rowPaperOverdue: {
      backgroundColor: theme.colors.overdueSurface,
    },
    /** Obsidian: the top hairline catches light like a bevelled stone edge. */
    rowDarkMinimal: {
      borderTopColor: theme.colors.cardTopHighlight,
    },
    rowPaid: {
      borderColor: theme.colors.paidBorder,
      backgroundColor: theme.colors.paidSurface,
    },
    rowVellum: {
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
      borderBottomColor: theme.colors.divider,
      backgroundColor: theme.colors.surface,
    },
    /** Late Vellum rows keep one crisp accent frame on all four sides. */
    rowVellumOverdue: {
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.accent,
      borderBottomColor: theme.colors.accent,
      backgroundColor: theme.colors.surface,
    },
    /** Vesper: one evening glass plate for every state, with a moon sheen. */
    rowVesper: {
      borderColor: theme.colors.border,
      borderTopColor: theme.cardHighlight ?? theme.colors.border,
      backgroundColor: theme.colors.surface,
      ...glassBackdropFilter(theme, theme.cardBackdropBlur),
    },
    /** Glass themes float the row on a frosted pane instead of a tinted plate. */
    rowGlass: {
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
      ...glassBackdropFilter(theme, theme.cardBackdropBlur),
    },
    rowOverdue: {
      /* Soft red wash on hued themes; contrast plate on monochrome ones. */
      borderColor: theme.colors.overdueBorder,
      backgroundColor: theme.colors.overdueSurface,
    },
    /* Monochrome: a two-tone tactile capsule — text on the left plate,
       money and the check on a deeper right plate behind a hairline. */
    rowMono: {
      gap: 0,
      paddingLeft: 0,
      paddingRight: 0,
      /** OLED keeps the 18px capsule; the Swiss ledger snaps to its 8px grid. */
      borderRadius: theme.isDark ? 18 : theme.controlRadius,
      borderColor: theme.colors.monoRowBorder,
      backgroundColor: theme.colors.monoRowLeft,
      overflow: 'hidden',
    },
    rowOverdueMono: {
      /** Same hairline as every card: the fill alone marks the debt. */
      borderColor: theme.colors.monoRowBorder,
      backgroundColor: theme.colors.overdueSurface,
    },
    body: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: MIN_TOUCH,
      paddingRight: spacing.xxs,
      borderRadius: radius.sm,
    },
    bodyPressed: {
      backgroundColor: theme.colors.glassStrong,
    },
    bodyMono: {
      flex: 1,
      paddingLeft: spacing.xs,
      minHeight: 56,
    },
    /** OLED has no accent bar, so the text keeps its own 18 px inset. */
    bodyMonoOled: {
      paddingLeft: 18,
      paddingRight: 14,
    },
    /** Overdue: the white bar sits flush on the card's inner edge. */
    bodyOverdueMono: {
      paddingLeft: 0,
    },
    /** Right plate of the monochrome capsule: money + round check. */
    trailing: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    /** Mono: one even card, so the money cluster only hugs the right edge. */
    trailingMono: {
      flexShrink: 0,
      alignSelf: 'stretch',
      justifyContent: 'center',
      gap: 0,
      paddingRight: 12,
    },
    /** OLED keeps a slightly wider right inset to match the 18 px text side. */
    trailingMonoOled: {
      paddingRight: 14,
    },
    /** Paid rows sink into a darker plate and step back from the open ones. */
    rowPaidMono: {
      backgroundColor: theme.colors.monoRowPaid,
    },
    accent: {
      width: 3,
      height: 18,
      borderRadius: 2,
    },
    /** Vellum: delicate leaf outline stands beside the title block. */
    vellumLeaf: {
      width: 14,
      height: 24,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** Settled rows keep the leaf quiet, matching the muted title and sum. */
    vellumLeafPaid: {
      opacity: 0.75,
    },
    /** BWR feed glyph: three round dots stacked where the slim bar sits. */
    glyphDots: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
    },
    /** A settled row steps back, so its glyph fades with it. */
    glyphDotsPaid: {
      opacity: 0.45,
    },
    glyphDot: {
      width: 3,
      height: 3,
      borderRadius: 999,
    },
    accentUnpaid: {
      backgroundColor:
        theme.variant === 'vellum'
          ? theme.colors.accent
          : theme.variant === 'mono'
            ? theme.colors.rowAccent
            : theme.id === 'vesper'
              ? theme.colors.rowAccentBright
              : theme.colors.rowAccent,
    },
    /** Money in keeps the emerald bar in both states. */
    accentIncome: {
      backgroundColor: theme.colors.paid,
    },
    accentPaid: {
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.rowSettledAccent : theme.colors.paid,
    },
    accentOverdue: {
      backgroundColor:
        theme.id === 'vesper' ? theme.colors.overdueAccentBright : theme.colors.overdueAccent,
    },
    /**
     * Brand rail: the marker itself glows, so a 3 px line still reads on the
     * night plate. Native paints one shadow, web two halos — a tight core and
     * a wide bloom; no other theme carries a halo here.
     */
    accentGlowUpcoming: {
      ...(Platform.OS === 'web'
        ? {
            boxShadow:
              `0 0 5px ${withAlpha(theme.colors.rowAccentBright, 0.9)}, ` +
              `0 0 14px ${withAlpha(theme.colors.rowAccentDeep, 0.75)}`,
          }
        : {
            shadowColor: theme.colors.rowAccentDeep,
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 0.95,
            shadowRadius: 8,
          }),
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
    /** Monochrome themes thicken the bar: contrast replaces the red hue. */
    accentOverdueMono: {
      width: 4,
      height: 40,
      borderRadius: 0,
      backgroundColor: theme.colors.monoRingArc,
    },
    text: {
      flex: 1,
      minWidth: 0,
      gap: 2,
      paddingVertical: spacing.xs,
    },
    /** Vellum: a truncated title keeps a visible gap before the sum. */
    textVellum: {
      paddingRight: spacing.xs,
    },
    /** Day and category with the overdue badge as its trailing sibling. */
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minWidth: 0,
    },
    /** Quiet second line: day · category, red only on a late charge. */
    meta: {
      flexShrink: 1,
      fontSize: 11.5,
      fontWeight: '500',
      letterSpacing: 0.1,
      color: theme.colors.textMuted,
    },
    /** Kraft notebook: sepia meta ink stays crisp on every pastel card. */
    metaPaper: {
      color: theme.colors.textSecondary,
    },
    metaMono: {
      color: theme.colors.textSecondary,
    },
    /** Settled rows mute the day too, so paid cards read as one quiet block. */
    metaPaidMono: {
      color: theme.colors.monoRowDone,
    },
    /** Late charge tail: a compact badge with real air around its ink. */
    metaOverdue: {
      marginLeft: 6,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 6,
      fontSize: 11,
      fontWeight: '600',
      color: theme.variant === 'vellum' ? theme.colors.dangerBadgeText : theme.colors.overdueText,
      ...(theme.variant === 'vellum' ? {
        overflow: 'hidden',
        backgroundColor: theme.colors.dangerBadgeSurface,
      } : {}),
    },
    /** BWR: the debt chip turns solid red with white ink. */
    metaOverdueBwr: {
      overflow: 'hidden',
      color: theme.colors.dangerBadgeText,
      backgroundColor: theme.colors.dangerBadgeSurface,
    },
    /** Warm paper: no chip plate, only a wavy terracotta correction underline. */
    metaOverduePaperWrap: {
      marginLeft: 6,
      paddingHorizontal: 7,
      paddingVertical: 2,
    },
    metaOverduePaperText: {
      fontSize: 11,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    metaOverdueWave: {
      position: 'absolute',
      left: 7,
      right: 7,
      bottom: -2.5,
    },
    title: {
      fontSize: 13.5,
      fontWeight: '700',
      letterSpacing: -0.1,
      color: theme.colors.textPrimary,
    },
    titlePaid: {
      color: theme.colors.textSecondary,
    },
    titlePaidMono: {
      color: theme.colors.monoRowDone,
    },
    /** Vesper: a settled title sinks to the quiet twilight grey. */
    titlePaidVesper: {
      color: theme.colors.textMuted,
    },
    /** Kraft notebook: paid ink stays full strength under a crisp struck line. */
    titlePaperPaid: {
      color: theme.colors.textPrimary,
    },
    /** Kraft notebook: self-sized title wrapper so the strike hugs the words. */
    paperStrikeWrap: {
      alignSelf: 'flex-start',
      maxWidth: '100%',
      position: 'relative',
    },
    /** Kraft notebook: crisp cross-platform strike, identical on web and native. */
    paperStrike: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: '50%',
      height: 1.5,
      marginTop: -0.75,
      borderRadius: 1,
      backgroundColor: theme.colors.textPrimary,
    },
    /**
     * Amount tap zone: a big invisible target over the digits, 10 px clear of
     * the round check. No fill — a dark well behind the sum read as a hole.
     */
    amountPill: {
      /** Room for "12 830,50 ₽": kopecks must never fold into an ellipsis. */
      minWidth: 84,
      minHeight: MIN_TOUCH,
      flexShrink: 1,
      marginRight: 10,
      paddingHorizontal: 8,
      borderRadius: 8,
      justifyContent: 'center',
      alignItems: 'flex-end',
    },
    amount: {
      flexShrink: 0,
      fontSize: 15,
      fontWeight: '700',
      letterSpacing: -0.2,
      color: theme.colors.textPrimary,
    },
    /** Kraft notebook: sums stay in #2A1C12 ink on every pastel card. */
    amountPaper: {
      color: theme.colors.textPrimary,
    },
    /** Kraft notebook: wrapper for the crisp ink strike across the sum. */
    amountPaperWrap: {
      maxWidth: '100%',
      position: 'relative',
    },
    /** Kraft notebook: the settled sum is struck by a crisp ink overlay. */
    amountPaperPaid: {
      color: theme.colors.textPrimary,
    },
    /** No price yet: a quiet "+ Сумма" invite, still a full-size tap zone. */
    amountPlaceholder: {
      fontSize: 12,
      fontWeight: '500',
      letterSpacing: 0.1,
      color: theme.colors.textMuted,
    },
    amountPaid: {
      color: theme.colors.paid,
    },
    amountVellumPaid: {
      color: theme.colors.textSecondary,
      fontWeight: '600',
    },
    /** Vesper: the settled sum steps back with the title, no green cue. */
    amountVesperPaid: {
      color: theme.colors.textMuted,
      fontWeight: '600',
    },
    amountIncome: {
      color: theme.colors.paid,
    },
    amountMono: {
      color: theme.colors.textPrimary,
      fontWeight: '800',
      letterSpacing: -0.2,
    },
    amountMonoPaid: {
      color: theme.colors.monoRowDone,
      fontWeight: '600',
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
    /** Mono plates keep their fill; press reads as a dim instead of a wash. */
    pressedMono: {
      opacity: 0.55,
    },
  });
