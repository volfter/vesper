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

/** Минималистичный одноцветный ботанический лист для маркеров строк Vellum. */
const VELLUM_LEAF_PATH =
  'M13.2 2.6 C8.7 2.5 4.5 5.0 3.2 9.2 C2.6 11.4 3.0 12.8 3.8 13.6 ' +
  'C5.0 14.0 6.8 13.6 8.1 13.0 C11.2 11.5 13.3 7.8 13.3 4.0 ' +
  'C13.3 3.4 13.2 2.9 13.2 2.6 Z';
const VELLUM_LEAF_VEIN_PATH = 'M3.8 13.4 C5.7 10.4 8.1 7.6 11.4 5.1';

/** Неровный рукописный штрих-поправка: неравные гребни, впадины и интервалы. */
const OVERDUE_WAVE_PATH =
  'M0.5 2.8 C2.6 0.9 5.8 1.1 8.2 2.5 C10.5 4.2 13.9 4.0 16.8 2.7 ' +
  'C18.4 0.8 21.0 0.7 24.1 2.2 C26.8 4.2 30.1 4.1 33.4 2.9 ' +
  'C36.2 0.9 38.8 1.0 41.0 2.4 C43.9 4.1 47.3 3.9 50.6 2.8 ' +
  'C52.8 1.1 55.4 0.8 58.1 2.3 C61.2 4.3 64.1 4.2 67.4 2.9 ' +
  'C70.1 1.0 72.4 1.1 74.6 2.5 C77.3 4.2 80.8 4.0 84.0 2.7 ' +
  'C86.6 0.9 88.7 1.0 91.2 2.4 C94.1 4.1 96.6 3.9 99.3 2.7';

/** Сдвиг чернильного дубля, спрятанного за карточкой крафтового блокнота. */
const PAPER_SHADOW_OFFSET = 4;

interface PaymentRowProps {
  payment: Payment;
  occurrence: PaymentOccurrence;
  /** Сегодняшняя ISO-дата, нужна для отметок просроченных трат (#14). */
  today: string;
  onToggle: (occurrenceId: string) => void;
  /** Тап по строке: открыть полную форму платежа (#3). */
  onEdit: (payment: Payment) => void;
  /** Тап по сумме: редактировать только эту трату (#10). */
  onEditAmount: (payment: Payment, occurrence: PaymentOccurrence) => void;
  /** Свайп влево «Пауза» / «Возобновить»: переключает `isActive` (#31). */
  onTogglePause: (payment: Payment) => void;
  /** Свайп влево «Удалить»: удаляет запись после подтверждения (#31). */
  onDelete: (payment: Payment) => void;
  /** Только первая строка: разовое заглядывание, намекающее на скрытые действия (#31). */
  peekEdit?: boolean;
  /** Срабатывает, когда начинается заглядывание, чтобы подсказка не повторялась (#31). */
  onPeekEditShown?: () => void;
  /** Место тура: полоса первой строки ленты. */
  spotlightRef?: HintTarget;
}

/**
 * Один платёж периода в виде узкой полосы ленты: "Аренда · 10 дек" слева,
 * сумма и компактная галочка справа. Тактильные матовые плашки: открытые
 * траты сидят на графите с тонкой акцентной полосой, оплаченные оседают
 * на приглушённой изумрудной плашке. Поступления ("поступление") читаются
 * так же, но никогда не обрастают долгом: без отметки просрочки, с "+"
 * у суммы и "получено" как итоговым состоянием.
 *
 * Полоса свайпается (#31): вправо открывает «Изменить», влево держит две
 * компактные плашки — пауза/возобновление и удаление — закреплёнными открытыми.
 * Тап по заголовку всё равно открывает форму — это запасной путь для десктопа и веба.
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
  /** OLED-тема читает состояние по галочке, тону и бейджу. */
  const isOled = theme.id === 'dark-mono';
  /** BWR сохраняет красную заливку и рамку опоздавшей траты на своей плоской строке. */
  const isBwr = theme.id === 'bwr';
  /** Vesper: одна спокойная сапфировая плашка, индиго-маркер и приглушённые чернила закрытых. */
  const isVesper = theme.id === 'vesper';
  /** Obsidian: плоские плашки держат срезанный верхний край, который ловит свет. */
  const isDarkMinimal = theme.id === 'dark-minimal';
  /** Крафтовый блокнот: пастельные карточки в чернильном контуре с жёсткой сдвинутой тенью. */
  const isLightMinimal = theme.id === 'light-minimal';
  /** Крафт держит оплаченные карточки на полной силе чернил; остальные темы приглушают закрытые строки. */
  const settledOpacity = isPaid && !isLightMinimal ? MOTION_OPACITY.rowPaid : 1;
  /** Лист Vellum: сосновый, пока активна, терракота при опоздании, тихий после оплаты. */
  const vellumLeafColor = isPaid
    ? theme.colors.textMuted
    : isOverdue
      ? theme.colors.danger
      : theme.colors.accent;
  /**
   * BWR убирает тонкую полосу ради трёх круглых точек: опоздавшая трата горит
   * всеми тремя красным, открытая держит красную голову над двумя матово-серебристыми
   * точками, а закрытая строка гасит все три в графит.
   */
  const bwrDotInks: readonly (string | undefined)[] = isOverdue
    ? [theme.colors.accent, theme.colors.accent, theme.colors.accent]
    : isPaid
      ? [theme.colors.textMuted, theme.colors.textMuted, theme.colors.textMuted]
      : [theme.colors.accent, theme.colors.rowAccent, theme.colors.rowAccent];
  /**
   * Закрытая строка отступает чуть назад, чтобы открытые траты были впереди.
   * Переход идёт на UI-потоке и трогает только прозрачность, поэтому строка
   * не перестраивается и не мигает, когда лента переносит её в другую группу.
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
  /** Группировка ленты (#29); "Без категории" никогда не хранится, так что пустая означает отсутствие. */
  const rawCategory = payment.category?.trim();
  const category = rawCategory && rawCategory !== 'Без категории' ? rawCategory : null;
  const dayLabel = formatDayMonth(occurrence.dueDate);
  const overdueLabel = isOverdue ? `−${formatDaysShort(daysLate)}` : null;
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

  /** Галочка чуть проседает под пальцем; нажатие на свой круг держит сама строка. */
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
                    /* Полоса бренда открытой траты светится сама. */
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
              {/* Вторая строка остаётся тихой: день · категория, а у опоздавшей траты —
                  компактный бейдж просрочки вместо бордового чипа. */}
              <View style={styles.metaRow}>
                <Text
                  style={[
                    styles.meta,
                    isLightMinimal ? styles.metaPaper : null,
                    isMono ? styles.metaMono : null,
                    isMono && isPaid ? styles.metaPaidMono : null,
                  ]}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {dayLabel}
                  {category ? ` · ${category}` : ''}
                </Text>
                {isOverdue && overdueLabel !== null ? (
                  isLightMinimal ? (
                    <View style={styles.metaOverduePaperWrap}>
                      <Text style={styles.metaOverduePaperText} numberOfLines={1}>
                        {overdueLabel}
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
                      {overdueLabel}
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
            {/* Невидимая цель 64×34 поверх цифр, на 10 px в стороне от галочки. */}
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
                      /* Закрытый платёж теряет свой сигнал: сумма отходит назад вместе с заголовком. */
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
                /* Один тап открывает диалог суммы траты, даже если сумма ещё не задана. */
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
              /* Сам круг отвечает на палец, поэтому зона нажатия остаётся спокойной
                 и не заливается под ним. */
              style={styles.checkHit}
            >
              <PaidCheckbox checked={isPaid} pressed={checkPressed} />
            </Pressable>
          </View>
        </Animated.View>
      )}
    </SwipeableStrip>
  );

  /* Крафтовый блокнот: сплошная чернильная подложка лежит снаружи обрезки свайпа,
     чтобы сдвинутый дубль оставался чётким на Android, iOS и вебе. */
  if (isLightMinimal) {
    return (
      <View style={styles.rowPaperFrame}>
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.rowPaperBackplate}
        />
        {swipeRow}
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
     * Строки крафтового блокнота: компактные пастельные карточки в чернильном контуре
     * с местом справа и снизу под сплошную чернильную подложку.
     */
    rowPaperFrame: {
      position: 'relative',
      paddingRight: PAPER_SHADOW_OFFSET,
      paddingBottom: PAPER_SHADOW_OFFSET,
    },
    /** Сплошной чернильный дубль, сдвинутый вниз-вправо за свайп-карточкой. */
    rowPaperBackplate: {
      position: 'absolute',
      top: PAPER_SHADOW_OFFSET,
      left: PAPER_SHADOW_OFFSET,
      right: 0,
      bottom: 0,
      borderRadius: theme.controlRadius,
      backgroundColor: theme.colors.border,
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
    /** Obsidian: верхняя тонкая линия ловит свет как скошенный край камня. */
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
    /** Опоздавшие строки Vellum держат одну чёткую акцентную рамку со всех четырёх сторон. */
    rowVellumOverdue: {
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.accent,
      borderBottomColor: theme.colors.accent,
      backgroundColor: theme.colors.surface,
    },
    /** Vesper: одна вечерняя стеклянная плашка для любого состояния, с лунным блеском. */
    rowVesper: {
      borderColor: theme.colors.border,
      borderTopColor: theme.cardHighlight ?? theme.colors.border,
      backgroundColor: theme.colors.surface,
      ...glassBackdropFilter(theme, theme.cardBackdropBlur),
    },
    /** Стеклянные темы парят строку на матовой панели вместо тонированной плашки. */
    rowGlass: {
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
      ...glassBackdropFilter(theme, theme.cardBackdropBlur),
    },
    rowOverdue: {
      /* Мягкая красная заливка на цветных темах; контрастная плашка на монохромных. */
      borderColor: theme.colors.overdueBorder,
      backgroundColor: theme.colors.overdueSurface,
    },
    /* Монохром: двухтоновая тактильная капсула — текст на левой плашке,
       деньги и галочка на более глубокой правой плашке за тонкой линией. */
    rowMono: {
      gap: 0,
      paddingLeft: 0,
      paddingRight: 0,
      /** OLED держит капсулу 18px; швейцарская книга привязана к своей сетке 8px. */
      borderRadius: theme.isDark ? 18 : theme.controlRadius,
      borderColor: theme.colors.monoRowBorder,
      backgroundColor: theme.colors.monoRowLeft,
      overflow: 'hidden',
    },
    rowOverdueMono: {
      /** Та же тонкая обводка, что у всех карточек: долг отмечает только заливка. */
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
    /** У OLED нет акцентной полосы, поэтому текст держит свой отступ 18 px. */
    bodyMonoOled: {
      paddingLeft: 18,
      paddingRight: 14,
    },
    /** Просрочка: белая полоса вплотную к внутреннему краю карточки. */
    bodyOverdueMono: {
      paddingLeft: 0,
    },
    /** Правая плашка монохромной капсулы: деньги + круглая галочка. */
    trailing: {
      flexShrink: 0,
      flexDirection: 'row',
      alignItems: 'center',
    },
    /** Mono: одна ровная карточка, поэтому блок денег лишь прижат к правому краю. */
    trailingMono: {
      flexShrink: 0,
      alignSelf: 'stretch',
      justifyContent: 'center',
      gap: 0,
      paddingRight: 12,
    },
    /** OLED держит чуть более широкий правый отступ под стать текстовому 18 px. */
    trailingMonoOled: {
      paddingRight: 14,
    },
    /** Оплаченные строки утопают в более тёмной плашке и отступают от открытых. */
    rowPaidMono: {
      backgroundColor: theme.colors.monoRowPaid,
    },
    accent: {
      width: 3,
      height: 18,
      borderRadius: 2,
    },
    /** Vellum: тонкий контур листа стоит рядом с блоком заголовка. */
    vellumLeaf: {
      width: 14,
      height: 24,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** Закрытые строки оставляют лист тихим под стать приглушённым заголовку и сумме. */
    vellumLeafPaid: {
      opacity: 0.75,
    },
    /** Глиф ленты BWR: три круглые точки, поставленные там, где сидит тонкая полоса. */
    glyphDots: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
    },
    /** Закрытая строка отступает, поэтому её глиф гаснет вместе с ней. */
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
    /** Поступление держит изумрудную полосу в обоих состояниях. */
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
     * Полоса бренда: сам маркер светится, поэтому линия 3 px читается на
     * ночной плашке. Натив рисует одну тень, веб — два ореола: плотное ядро и
     * широкое свечение; других тем с ореолом здесь нет.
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
    /** Монохромные темы утолщают полосу: контраст заменяет красный оттенок. */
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
    /** Vellum: обрезанный заголовок держит видимый зазор перед суммой. */
    textVellum: {
      paddingRight: spacing.xs,
    },
    /** День и категория с бейджем просрочки следующим соседом. */
    metaRow: {
      flexDirection: 'row',
      flexWrap: 'nowrap',
      alignItems: 'center',
      columnGap: spacing.xs,
      minWidth: 0,
    },
    /** Тихая вторая строка: день · категория, красная только у опоздавшей траты. */
    meta: {
      flexShrink: 1,
      fontSize: 11.5,
      fontWeight: '500',
      letterSpacing: 0.1,
      color: theme.colors.textMuted,
    },
    /** Крафтовый блокнот: сепия мета-чернил остаётся чёткой на любой пастельной карточке. */
    metaPaper: {
      color: theme.colors.textSecondary,
    },
    metaMono: {
      color: theme.colors.textSecondary,
    },
    /** Закрытые строки приглушают и день, чтобы оплаченные карточки читались одним тихим блоком. */
    metaPaidMono: {
      color: theme.colors.monoRowDone,
    },
    /** Хвост опоздавшей траты: компактный бейдж с настоящим воздухом вокруг чернил. */
    metaOverdue: {
      flexShrink: 0,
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
    /** BWR: чип долга становится сплошным красным с белыми чернилами. */
    metaOverdueBwr: {
      overflow: 'hidden',
      color: theme.colors.dangerBadgeText,
      backgroundColor: theme.colors.dangerBadgeSurface,
    },
    /** Тёплая бумага: без плашки чипа, только волнистое терракотовое подчёркивание-поправка. */
    metaOverduePaperWrap: {
      flexShrink: 0,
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
    /** Vesper: закрытый заголовок уходит в тихий сумеречный серый. */
    titlePaidVesper: {
      color: theme.colors.textMuted,
    },
    /** Крафтовый блокнот: оплаченные чернила остаются полной силы под чётким зачёркиванием. */
    titlePaperPaid: {
      color: theme.colors.textPrimary,
    },
    /** Крафтовый блокнот: обёртка заголовка по своему размеру, чтобы зачёркивание шло вплотную к словам. */
    paperStrikeWrap: {
      alignSelf: 'flex-start',
      maxWidth: '100%',
      position: 'relative',
    },
    /** Крафтовый блокнот: чёткое кроссплатформенное зачёркивание, одинаковое на вебе и в нативе. */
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
     * Зона нажатия суммы: большая невидимая цель поверх цифр, на 10 px в стороне
     * от круглой галочки. Без заливки — тёмная ямка за суммой читалась бы дырой.
     */
    amountPill: {
      /** Место под "12 830,50 ₽": копейки никогда не должны свернуться в многоточие. */
      minWidth: 84,
      minHeight: MIN_TOUCH,
      flexShrink: 0,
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
    /** Крафтовый блокнот: суммы остаются чернилами #2A1C12 на любой пастельной карточке. */
    amountPaper: {
      color: theme.colors.textPrimary,
    },
    /** Крафтовый блокнот: обёртка для чёткого чернильного зачёркивания суммы. */
    amountPaperWrap: {
      maxWidth: '100%',
      position: 'relative',
    },
    /** Крафтовый блокнот: закрытая сумма зачёркнута чётким чернильным оверлеем. */
    amountPaperPaid: {
      color: theme.colors.textPrimary,
    },
    /** Суммы пока нет: тихое приглашение "+ Сумма", всё ещё полноразмерная зона нажатия. */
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
    /** Vesper: закрытая сумма отходит назад вместе с заголовком, без зелёного сигнала. */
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
    /** Монохромные плашки держат заливку; нажатие читается затемнением, а не заливкой поверх. */
    pressedMono: {
      opacity: 0.55,
    },
  });
