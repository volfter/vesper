import { LinearGradient } from 'expo-linear-gradient';
import { ChevronRight } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import type { NextIncome, PeriodIncome } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import {
  MOTION_DURATION,
  MOTION_EASING_PROGRESS,
  cardSurface,
  radius,
  spacing,
  typography,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment } from '@/types';
import { incomeWindowLabel } from '@/utils/calendar';
import type { OccurrenceSummary, UnpricedOccurrence } from '@/utils/dateEngine';
import { formatDayMonth, formatIncomeTotals, formatMoney } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';
import {
  describePeriodSummary,
  unpricedAccessibilityLabel,
  unpricedCountLabel,
} from '@/utils/periodSummary';

import { GlassBackdrop } from './GlassSurface';
import { IncomeDateAction } from './IncomeDateAction';
import { IncomeDatePickerSheet } from './IncomeDatePickerSheet';
import type { HintTarget } from './OnboardingTour';
import { PeriodSummaryBar } from './PeriodSummaryBar';

/** Матрица доли оплаченного в теме BWR: три ряда точек по 5 px. */
const DOT_ROWS = 3;
const DOT_SIZE = 5;
const DOT_GAP = 6;
/** Колонки до первого layout-прохода, который сообщит ширину плашки. */
const DOT_FALLBACK_COLUMNS = 24;
/** Самая узкая сетка, которая ещё читается как матрица на маленьком телефоне. */
const DOT_MIN_COLUMNS = 16;

/** Колонки точек, помещающиеся в плашку: точка 5 px + фиксированный шаг 6 px. */
function dotColumnsFor(width: number): number {
  return Math.max(DOT_MIN_COLUMNS, Math.floor((width + DOT_GAP) / (DOT_SIZE + DOT_GAP)));
}

/** Веленевая лоза-рейка: компактное ложе 14 px для тонкого стебля и крошечных листьев. */
const VINE_HEIGHT = 14;
const VINE_CENTER = VINE_HEIGHT / 2;
const VINE_STEM_WIDTH = 1.5;
const VINE_STEM_INSET = 2;
const VINE_LEAF_LENGTH = 8;
const VINE_LEAF_INSET = 14;
const VINE_LEAF_SPACING = 36;
const VINE_LEAF_TIP = 3.4;
const VINE_LEAF_LIFT = 4.2;

/** Крафтовый блокнот: один сплошной Z-образный росчерк-маркер под оставшейся суммой. */
const KRAFT_UNDERLINE_PATH = 'M2,7 Q60,3.5 118,2.5 L26,10.5 Q62,8.5 96,11';
/**
 * Крафтовый блокнот: точная пара звёзд вордмарка Vesper (главная + спутница),
 * в единицах арта логотипа и по центру кольца почтового штампа.
 */
const KRAFT_STAMP_STAR_MAIN_PATH =
  'M293.43,33.56c-3.64-7.86-9.53-11.35-17.94-13.31,3.1-.91,6.16-1.74,9-3.39,2.72-1.48,4.97-3.43,6.71-6,2.37-3.26,3.51-6.94,4.53-10.86,1.2,5.32,3.05,9.81,6.66,13.53,3.76,3.45,8.26,5.41,13.49,6.67-11.54,2.88-17.31,8.19-20.14,20.26L293.43,33.56Z';
const KRAFT_STAMP_STAR_SMALL_PATH =
  'M324.07,60.08c-.86-2.7-1.63-5.24-3.55-7.27-2.13-2.29-4.89-3.41-8.1-4.27,3.15-.74,6.15-1.89,8.32-4.37,1.78-1.96,2.5-4.34,3.36-7.04,1.76,7.01,5.03,9.68,11.65,11.46-3.31.76-6.11,1.97-8.26,4.34C325.64,54.87,324.97,57.24,324.07,60.08Z';
/** Масштабирует пару звёзд 60 x 60 к 0.29 и центрирует её в (15, 15) штампа. */
const KRAFT_STAMP_STAR_TRANSFORM = 'matrix(0.29 0 0 0.29 -73.63 6.29)';

/** Один минималистичный силуэт листа на стебле, наклонённый вверх или вниз. */
function vineLeafPath(x: number, up: boolean): string {
  const dir = up ? -1 : 1;
  const tipY = VINE_CENTER + dir * VINE_LEAF_TIP;
  const crestY = VINE_CENTER + dir * VINE_LEAF_LIFT;
  return (
    `M ${x} ${VINE_CENTER} ` +
    `Q ${x + 3} ${crestY} ${x + VINE_LEAF_LENGTH} ${tipY} ` +
    `Q ${x + 5} ${VINE_CENTER + dir * 0.8} ${x} ${VINE_CENTER} Z`
  );
}

/** Один плоский одноцветный проход лозы: стебель плюс равномерно расставленные листья. */
function VellumVineLayer({ width, color }: { width: number; color: string }) {
  const span = Math.max(0, width - VINE_LEAF_INSET * 2);
  const count = span > 0 ? Math.floor(span / VINE_LEAF_SPACING) + 1 : 0;
  const step = count > 1 ? span / (count - 1) : 0;
  const stemEnd = Math.max(VINE_STEM_INSET, width - VINE_STEM_INSET);
  return (
    <Svg width={width} height={VINE_HEIGHT} viewBox={`0 0 ${width} ${VINE_HEIGHT}`}>
      <Path
        d={`M ${VINE_STEM_INSET} ${VINE_CENTER} L ${stemEnd} ${VINE_CENTER}`}
        stroke={color}
        strokeWidth={VINE_STEM_WIDTH}
        strokeLinecap="round"
        fill="none"
      />
      {Array.from({ length: count }, (_, index) => (
        <Path
          key={`vine-leaf-${index}`}
          d={vineLeafPath(VINE_LEAF_INSET + index * step, index % 2 === 0)}
          fill={color}
        />
      ))}
    </Svg>
  );
}

/**
 * Холодная верхняя заливка полированных каменных плашек. Рисуется только когда
 * тема задаёт `cardGlow`, так что все остальные палитры держат свою плоскую
 * заливку карточки.
 */
function CardGlow({ colors, radius }: { colors: readonly [string, string]; radius: number }) {
  return (
    <LinearGradient
      colors={colors}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
    />
  );
}

interface PeriodStatsCardProps {
  startDate: string;
  endDate: string;
  /** Число дней периода включительно. */
  days: number;
  /** Фильтр по дню активен, поэтому кнопка календаря выглядит нажатой. */
  isDayFiltered: boolean;
  /** Открывает `PeriodSheet` — единственное место, где правится окно. */
  onEditPeriod: () => void;
  /** Открывает сетку месяца, которая фильтрует ленту по дню. */
  onOpenCalendar: () => void;
  /** Открывает `CalculatorSheet` поверх экрана. */
  onOpenCalculator: () => void;
  /** Открывает расширенный экран статистики окна. */
  onOpenStats: () => void;
  /** Траты только активного окна. */
  summary: OccurrenceSummary;
  /** Перенесённые долги до окна; если не передано — `summary`. */
  overdueSummary?: OccurrenceSummary;
  /** Полный список без цены у якоря карточки; если не передано — `summary.unpriced`. */
  unpricedItems?: readonly UnpricedOccurrence[];
  /** Деньги пришедшие за активный период, уже просуммированные хранилищем. */
  periodIncome: PeriodIncome;
  /** Ближайшее поступление впереди, посчитанное хранилищем от сегодня. */
  nextIncome: NextIncome | null;
  lastIncome: NextIncome | null;
  /** Открывает `IncomeFormSheet` с пустой плашки поступлений. */
  onAddIncome: () => void;
  onViewIncomes: () => void;
  /** Подтверждает точную дату поступления из компактного пикера окна. */
  onConfirmIncomeDate?: (payment: Payment, iso: string) => void;
  /** Открывает `UnpricedSheet`: все неоплаченные вхождения без суммы (#52). */
  onOpenUnpriced: () => void;
  /** Места бейджей подсказок: капсула даты, плашки-иконки, сводка. */
  periodRef?: HintTarget;
  statsRef?: HintTarget;
  calculatorRef?: HintTarget;
  calendarRef?: HintTarget;
  summaryRef?: HintTarget;
}

/**
 * Бенто блока периода: три отдельные плашки вместо одной коробки в рамке.
 * Первая карточка держит редактируемую шапку периода и строку «Всего за период»
 * во всю ширину со своей полосой оплаченного; две равные карточки под ней
 * закрывают блок — осталось и пришло. Каждая сумма держится в одну строку и
 * уменьшается, а не обрезается на экране 360 px.
 */
export function PeriodStatsCard({
  startDate,
  endDate,
  days,
  isDayFiltered,
  onEditPeriod,
  onOpenCalendar,
  onOpenCalculator,
  onOpenStats,
  summary,
  overdueSummary,
  unpricedItems,
  periodIncome,
  nextIncome,
  lastIncome,
  onAddIncome,
  onViewIncomes,
  onConfirmIncomeDate,
  onOpenUnpriced,
  periodRef,
  statsRef,
  calculatorRef,
  calendarRef,
  summaryRef,
}: PeriodStatsCardProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  /** BWR меняет сплошную полосу оплаченного на свою точечную шкалу. */
  const isBwr = theme.id === 'bwr';
  /** Обсидиан: плоская полоса прогресса читается как утопленная шкала прибора. */
  const isDarkMinimal = theme.id === 'dark-minimal';
  /** Веленевая: тонкая редакционная полоска-волосок вместо тяжёлой полосы прогресса. */
  const isVellum = theme.id === 'vellum';
  /** Крафтовый блокнот: открытая статистика прямо на крафтовой странице. */
  const isLightMinimal = theme.id === 'light-minimal';
  const labels = describePeriodSummary(summary);
  const overdueLabels = describePeriodSummary(overdueSummary ?? summary);
  const isMixed = summary.byCurrency.length > 1;

  // Полоса читает долю оплаченного от всего с ценой за период.
  const pricedTotal = (summary.paidTotal ?? 0) + (summary.remainingTotal ?? 0);
  const paidPercent = isMixed ? labels.paidProgress * 100
    : pricedTotal > 0 ? ((summary.paidTotal ?? 0) / pricedTotal) * 100 : 0;
  const paidShare = Math.max(0, Math.min(100, Math.round(paidPercent)));
  /** Измеренное число колонок матрицы BWR, плотное на любом экране. */
  const [dotColumns, setDotColumns] = useState(DOT_FALLBACK_COLUMNS);
  /** Измеренная ширина веленевой рейки-лозы, сообщается при первом layout. */
  const [vineWidth, setVineWidth] = useState(0);
  /** Залитые колонки: все три точки колонки делят одни чернила. */
  const filledColumns = Math.round((paidShare / 100) * dotColumns);
  /** Пустой период держит оставшиеся точки графитовыми, а не белыми. */
  const hasPricedTotal = pricedTotal > 0;

  // Заливка ездит только трансформом, поэтому меняющаяся доля никогда не вызывает
  // перерасчёт карточки. Она стартует в покое и двигается, только когда меняется сама доля.
  // Нативный scale и JS-интерполяция ширины для веленевой не должны
  // делить одно значение: привязанный к одному драйверу узел отвергает другой.
  const [paidBar] = useState(() => new Animated.Value(paidShare / 100));
  /** Значение только для веленевой на JS-драйвере: интерполяции ширины нужен JS-драйвер. */
  const [paidVineBar] = useState(() => new Animated.Value(paidShare / 100));
  /** Веленевая заполняет лозу обрезкой ширины; другие темы масштабируют заливку. */
  const paidVineWidth = paidVineBar.interpolate({
    inputRange: [0, 1],
    outputRange: [0, vineWidth],
  });

  useEffect(() => {
    const value = isVellum ? paidVineBar : paidBar;
    const animation = Animated.timing(value, {
      toValue: paidShare / 100,
      duration: MOTION_DURATION.progress,
      easing: MOTION_EASING_PROGRESS,
      useNativeDriver: !isVellum,
    });
    animation.start();
    return () => animation.stop();
  }, [isVellum, paidBar, paidVineBar, paidShare]);

  // Нижний якорь «Осталось»: одна строка факта, одна строка цифр. Просроченная сумма
  // существует только для трат с ценой: просроченные строки без цены живут в списке.
  const overdueAmount = overdueLabels.overdueAmountLabel !== ''
    ? overdueLabels.overdueAmountLabel
    : null;
  /** Вхождения, а не уникальные имена: шит перечисляет именно их (#52). */
  const unpricedOccurrences = (unpricedItems ?? summary.unpriced).length;
  const hasUnpriced = unpricedOccurrences > 0;
  const remainingSpoken = [
    `Осталось ${labels.remainingLabel}`,
    overdueAmount !== null ? `Просрочено ${overdueAmount}` : null,
    hasUnpriced ? `Без суммы ${unpricedCountLabel(unpricedOccurrences)}` : null,
  ]
    .filter((part): part is string => part !== null)
    .join(', ');

  const incomeValue = formatIncomeTotals(periodIncome.totals);
  // Один тихий якорь: побеждает ближайшее поступление, последнее — запасной вариант.
  const incomeNeighbor = nextIncome ?? lastIncome;
  const incomeWhenLabel = nextIncome ? 'Ближайшее' : lastIncome ? 'Последнее' : null;
  // Открытое окно даты показывает диапазон вместо жёсткого конца, а действие
  // «указать дату ›» рядом открывает лёгкий пикер.
  const incomeWindow = incomeNeighbor ? incomeWindowLabel(incomeNeighbor.payment) : null;
  const incomeWindowPayment =
    incomeNeighbor && Boolean(incomeNeighbor.payment.windowStartDate)
      ? incomeNeighbor.payment
      : null;
  // Дата живёт на своей строке: совмещённая подпись обрезается в
  // полуширинную плашку, а обрезанная дата хуже отсутствующей.
  const incomeDate = incomeNeighbor
    ? incomeWindow ?? formatDayMonth(incomeNeighbor.dueDate)
    : null;
  /** Компактный пикер открывается поверх карточки без полной формы дохода. */
  const [dateTarget, setDateTarget] = useState<Payment | null>(null);
  // Одинокое поступление, равное большой сумме выше, уже на экране: повторять
  // ту же сумму под датой — шум, поэтому остаётся только дата.
  const totalEntries = Object.entries(periodIncome.totals).filter(
    (entry): entry is [string, number] => typeof entry[1] === 'number',
  );
  const singleTotal = totalEntries.length === 1 ? (totalEntries[0] ?? null) : null;
  const isSingleReceipt =
    singleTotal !== null &&
    incomeNeighbor !== null &&
    incomeNeighbor.amount !== null &&
    incomeNeighbor.currency === singleTotal[0] &&
    incomeNeighbor.amount === singleTotal[1];
  const incomeAmount = incomeNeighbor
    ? incomeNeighbor.amount !== null
      ? `+${formatMoney(incomeNeighbor.amount, incomeNeighbor.currency)}`
      : 'Зачисление'
    : null;
  const showIncomeAmount = incomeAmount !== null && !isSingleReceipt;

  /** Вторая строка левой плашки открывает датированный список без цены (#52). */
  const openUnpriced = () => {
    hapticSelection();
    onOpenUnpriced();
  };

  const incomeHead = (
    <View style={styles.miniHead}>
      <View style={styles.incomeHeader}>
        <View style={styles.dotLabelRow}>
          {isBwr ? <View style={styles.headDot} /> : null}
          <Text style={styles.incomeHeaderText} numberOfLines={1}>
            Поступления
          </Text>
        </View>
        <ChevronRight size={typography.label.fontSize} color={theme.colors.textSecondary} />
      </View>
      <Text
        style={styles.miniValue}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
      >
        {incomeValue}
      </Text>
    </View>
  );

  const incomeFacts = incomeNeighbor ? (
    <View style={styles.bottomStack}>
      {/* Подпись и дата делят переносимую строку: дата переезжает на
          свою строку на узкой плашке, а не обрезается. */}
      <View style={styles.bottomLine}>
        <Text
          style={[styles.bottomKicker, nextIncome ? styles.kickerNext : styles.kickerLast]}
          numberOfLines={1}
        >
          {incomeWhenLabel}
        </Text>
        <Text style={styles.bottomDate} numberOfLines={1}>
          {incomeDate}
        </Text>
      </View>
      {showIncomeAmount ? (
        <Text
          style={styles.bottomValue}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {incomeAmount}
        </Text>
      ) : null}
    </View>
  ) : null;

  return (
    <View style={[styles.stack, isLightMinimal && styles.stackPaperStamp]}>
      {isLightMinimal ? (
        <>
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.stampInnerFrame}
          />
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.stampMark}
          >
            <Svg width="100%" height="100%" viewBox="0 0 30 30">
              <Circle
                cx={15}
                cy={15}
                r={13.2}
                stroke={theme.colors.textPrimary}
                strokeWidth={1}
                fill="none"
              />
              <Path
                d={KRAFT_STAMP_STAR_MAIN_PATH}
                transform={KRAFT_STAMP_STAR_TRANSFORM}
                stroke={theme.colors.textPrimary}
                strokeWidth={1}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
              <Path
                d={KRAFT_STAMP_STAR_SMALL_PATH}
                transform={KRAFT_STAMP_STAR_TRANSFORM}
                stroke={theme.colors.textPrimary}
                strokeWidth={1}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </Svg>
          </View>
        </>
      ) : null}
      {/* Карточка 1: редактируемый период и деньги, которые она суммирует.
          Вечерний цвет живёт в сцене фона и просвечивает сквозь это стекло. */}
      <View style={[styles.card, isLightMinimal && styles.cardPaper]}>
        <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
        {theme.cardGlow ? (
          <CardGlow colors={theme.cardGlow} radius={theme.cardRadius} />
        ) : null}
        <PeriodSummaryBar
          startDate={startDate}
          endDate={endDate}
          days={days}
          isDayFiltered={isDayFiltered}
          onEditPeriod={onEditPeriod}
          onOpenCalendar={onOpenCalendar}
          onOpenCalculator={onOpenCalculator}
          onOpenStats={onOpenStats}
          periodRef={periodRef}
          statsRef={statsRef}
          calculatorRef={calculatorRef}
          calendarRef={calendarRef}
        />

        <View style={[styles.rule, isLightMinimal && styles.rulePaper]}>
          {isLightMinimal ? (
            <Svg
              width="100%"
              height="100%"
              viewBox="0 0 100 1"
              preserveAspectRatio="none"
            >
              <Line
                x1={0}
                y1={0.5}
                x2={100}
                y2={0.5}
                stroke={theme.colors.border}
                strokeWidth={1}
                strokeDasharray="2,2"
                strokeOpacity={0.55}
              />
            </Svg>
          ) : null}
        </View>

        {/* Итог на всю ширину: единственная цифра, владеющая карточкой. */}
        <View
          style={styles.totalBlock}
          accessible
          accessibilityLabel={`Всего за период ${labels.totalLabel}, оплачено ${labels.paidTotalLabel}`}
        >
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel} numberOfLines={1}>
              Всего за период
            </Text>
            <Text
              style={styles.totalValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {labels.totalLabel}
            </Text>
          </View>
          {isBwr ? (
            /* BWR: плотная матрица 3 × N читает долю оплаченного вместо полосы. */
            <View
              style={styles.dotMatrix}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              onLayout={(event) => {
                const next = dotColumnsFor(event.nativeEvent.layout.width);
                setDotColumns((current) => (current === next ? current : next));
              }}
            >
              {Array.from({ length: DOT_ROWS }, (_, row) => (
                <View key={`dot-row-${row}`} style={styles.dotRow}>
                  {Array.from({ length: dotColumns }, (_, column) => {
                    const ink =
                      column < filledColumns
                        ? theme.colors.monoRingArc
                        : hasPricedTotal
                          ? theme.colors.textPrimary
                          : theme.colors.monoDotGrid;
                    return (
                      <View
                        key={`dot-${row}-${column}`}
                        style={[styles.dot, { backgroundColor: ink }]}
                      />
                    );
                  })}
                </View>
              ))}
            </View>
          ) : (
            <View
              style={[
                styles.progressTrack,
                isDarkMinimal && styles.progressTrackObsidian,
                isVellum && styles.progressTrackVellum,
                isLightMinimal && styles.progressTrackPaper,
                theme.progressRamp !== null ? styles.progressTrackVesper : null,
              ]}
              pointerEvents={isVellum ? 'none' : undefined}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              onLayout={
                isVellum
                  ? (event) => {
                      const next = Math.round(event.nativeEvent.layout.width);
                      setVineWidth((current) => (current === next ? current : next));
                    }
                  : undefined
              }
            >
              {isVellum ? (
                vineWidth > 0 ? (
                  <View style={styles.vineLayer} pointerEvents="none">
                    <VellumVineLayer width={vineWidth} color={theme.colors.divider} />
                    <Animated.View style={[styles.vineClip, { width: paidVineWidth }]}>
                      <VellumVineLayer width={vineWidth} color={theme.colors.accent} />
                    </Animated.View>
                  </View>
                ) : null
              ) : (
                <>
                  <Animated.View
                    style={[
                      styles.progressFill,
                      isDarkMinimal && styles.progressFillObsidian,
                      isLightMinimal && styles.progressFillPaper,
                      theme.progressRamp !== null ? styles.progressFillGlow : null,
                      { transform: [{ scaleX: paidBar }] },
                    ]}
                  >
                    {theme.progressRamp !== null ? (
                      /* Фирменная полоса: закатный коралл в янтарное золото под ореолом звезды. */
                      <LinearGradient
                        colors={theme.progressRamp}
                        start={{ x: 0, y: 0.5 }}
                        end={{ x: 1, y: 0.5 }}
                        style={styles.progressFillRamp}
                      />
                    ) : null}
                  </Animated.View>
                  {isDarkMinimal ? (
                    <>
                      {[25, 50, 75].map((mark) => (
                        <View
                          key={`progress-mark-${mark}`}
                          pointerEvents="none"
                          style={[styles.progressMark, { left: `${mark}%` }]}
                        />
                      ))}
                      <View pointerEvents="none" style={styles.progressTrackEdge} />
                      {paidShare > 0 && paidShare < 100 ? (
                        <View
                          pointerEvents="none"
                          style={[styles.progressCursor, { left: `${paidShare}%` }]}
                        />
                      ) : null}
                    </>
                  ) : null}
                </>
              )}
            </View>
          )}
          <Text
            style={[
              styles.paidNote,
              isMono && styles.paidNoteMono,
              isLightMinimal && styles.paidNotePaper,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
          >
            Оплачено {labels.paidTotalLabel}
          </Text>
        </View>
      </View>

      {/* Две самостоятельные плашки под ней: факты трат слева, пришедшие деньги справа. */}
      <View ref={summaryRef} style={[styles.miniRow, isLightMinimal && styles.miniRowPaper]}>
        <View
          style={[styles.miniCard, isLightMinimal && styles.miniCardPaper]}
          /* Раскрывашка ниже — своя кнопка: общая плашка проглотила бы её. */
          accessible={!hasUnpriced}
          accessibilityLabel={hasUnpriced ? undefined : remainingSpoken}
        >
          <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
          {theme.cardGlow ? (
            <CardGlow colors={theme.cardGlow} radius={theme.cardRadius} />
          ) : null}
          <View
            style={styles.miniHead}
            accessible={hasUnpriced}
            accessibilityLabel={hasUnpriced ? `Осталось ${labels.remainingLabel}` : undefined}
          >
            <View style={styles.dotLabelRow}>
              {isBwr ? <View style={styles.headDot} /> : null}
              <Text style={styles.miniLabel} numberOfLines={1}>
                Осталось
              </Text>
            </View>
            {isLightMinimal ? (
              <View style={styles.remainingValueWrap}>
                <Text
                  style={styles.miniValue}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {labels.remainingLabel}
                </Text>
                <View
                  pointerEvents="none"
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  style={styles.remainingUnderline}
                >
                  <Svg
                    width="100%"
                    height="100%"
                    viewBox="0 0 120 14"
                    preserveAspectRatio="none"
                  >
                    <Path
                      d={KRAFT_UNDERLINE_PATH}
                      stroke={theme.colors.textPrimary}
                      strokeWidth={2.4}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    />
                  </Svg>
                </View>
              </View>
            ) : (
              <Text
                style={styles.miniValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {labels.remainingLabel}
              </Text>
            )}
          </View>
          {/* Две строки, никогда четыре: сумма просрочки и хвост без цены делят
              одну кликабельную строку цифр, так что обе плашки держат один пол. */}
          <View style={styles.miniBottom}>
            {overdueAmount !== null ? (
              <>
                <Text style={styles.bottomKicker} numberOfLines={1}>
                  Просрочено
                </Text>
                {hasUnpriced ? (
                  <Pressable
                    onPress={openUnpriced}
                    accessibilityRole="button"
                    accessibilityLabel={`Просрочено ${overdueAmount}. ${unpricedAccessibilityLabel(unpricedOccurrences)}`}
                    accessibilityHint="Открыть полный список с датами"
                    hitSlop={spacing.xs}
                    style={({ pressed }) => [styles.anchorButton, pressed && styles.pressed]}
                  >
                    {/* Без запрета переноса: цифра переносится между суммой
                        и её хвостом, а не режется многоточием. */}
                    <View style={styles.anchorFigure}>
                      <Text style={[styles.anchorValue, styles.overdueValue]}>{overdueAmount}</Text>
                      <Text style={[styles.anchorValue, styles.unpricedTail]}>
                        {`+ ${unpricedOccurrences} без суммы`}
                      </Text>
                    </View>
                    <ChevronRight
                      size={12}
                      color={theme.colors.textSecondary}
                      strokeWidth={2.6}
                      style={styles.anchorChevron}
                    />
                  </Pressable>
                ) : (
                  <Text
                    style={[styles.bottomValue, styles.overdueValue]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {overdueAmount}
                  </Text>
                )}
              </>
            ) : hasUnpriced ? (
              <>
                <Text style={styles.bottomKicker} numberOfLines={1}>
                  Без суммы
                </Text>
                <Pressable
                  onPress={openUnpriced}
                  accessibilityRole="button"
                  accessibilityLabel={unpricedAccessibilityLabel(unpricedOccurrences)}
                  accessibilityHint="Открыть полный список с датами"
                  hitSlop={spacing.xs}
                  style={({ pressed }) => [styles.anchorButton, pressed && styles.pressed]}
                >
                  <Text
                    style={styles.anchorValue}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {unpricedCountLabel(unpricedOccurrences)}
                  </Text>
                  <ChevronRight
                    size={12}
                    color={theme.colors.textSecondary}
                    strokeWidth={2.6}
                  />
                </Pressable>
              </>
            ) : (
              <Text style={styles.miniCaption} numberOfLines={1}>
                к оплате
              </Text>
            )}
          </View>
        </View>

        {isLightMinimal ? (
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.miniDividerPaper}
          />
        ) : null}

        <View style={[styles.miniCard, isLightMinimal && styles.miniCardPaper]}>
          <GlassBackdrop tone="card" radius={theme.cardRadius} corners="all" />
          {theme.cardGlow ? (
            <CardGlow colors={theme.cardGlow} radius={theme.cardRadius} />
          ) : null}
          {incomeWindowPayment ? (
            <>
              {/* Окно даты: низ карточки вынесен из кликабельной шапки, чтобы
                  действие «указать дату ›» не стало кнопкой внутри кнопки. */}
              <Pressable
                onPress={onViewIncomes}
                accessibilityRole="button"
                accessibilityLabel="Поступления"
                accessibilityHint="Открыть список поступлений"
                style={({ pressed }) => [styles.incomeOpen, pressed && styles.pressed]}
              >
                {incomeHead}
              </Pressable>
              <View style={styles.miniBottom}>
                {incomeFacts}
                <IncomeDateAction
                  onPress={() => {
                    hapticSelection();
                    setDateTarget(incomeWindowPayment);
                  }}
                />
              </View>
            </>
          ) : (
            <Pressable
              onPress={onViewIncomes}
              accessibilityRole="button"
              accessibilityLabel="Поступления"
              accessibilityHint="Открыть список поступлений"
              style={({ pressed }) => [styles.incomeOpen, pressed && styles.pressed]}
            >
              {incomeHead}
              {incomeNeighbor ? <View style={styles.miniBottom}>{incomeFacts}</View> : null}
            </Pressable>
          )}
          {incomeNeighbor ? null : (
            <View style={styles.miniBottom}>
              <Pressable
                onPress={onAddIncome}
                accessibilityRole="button"
                accessibilityLabel="Добавить поступление"
                hitSlop={spacing.xs}
                style={({ pressed }) => [styles.addIncome, pressed && styles.pressed]}
              >
                <Text
                  style={[
                    styles.addIncomeText,
                    isMono && styles.addIncomeTextMono,
                    isLightMinimal && styles.addIncomeTextPaper,
                  ]}
                  numberOfLines={1}
                >
                  + Добавить
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      </View>

      <IncomeDatePickerSheet
        visible={dateTarget !== null}
        payment={dateTarget}
        onClose={() => setDateTarget(null)}
        onConfirm={(iso) => {
          const target = dateTarget;
          setDateTarget(null);
          if (target) {
            onConfirmIncomeDate?.(target, iso);
          }
        }}
      />
    </View>
  );
}

const createStyles = (theme: Theme) => {
  const isLightMinimal = theme.id === 'light-minimal';
  /** Одна заливка, разделитель, верхний скос и стеклянная оптика для всех трёх плашек. */
  const plateChrome = isLightMinimal
    ? { backgroundColor: 'transparent', borderWidth: 0, borderRadius: 0 }
    : {
        ...cardSurface(theme),
        ...(theme.id === 'dark-minimal'
          ? { borderTopColor: theme.colors.cardTopHighlight }
          : {}),
      };

  return StyleSheet.create({
    /** Карточка 1, затем две плашки нижнего ряда её соседи. */
    stack: {
      gap: 10,
      /** Зазор ленты 12 px плюс 4 здесь дают 16 px до заголовка секции. */
      marginBottom: spacing.xxs,
    },
    /** Крафтовый блокнот: непрозрачная рамка почтовой марки вокруг блока статистики. */
    stackPaperStamp: {
      position: 'relative',
      padding: spacing.md,
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
      borderRadius: radius.sm,
      backgroundColor: theme.colors.surface,
    },
    /** Крафтовый блокнот: внутренняя пунктирная линия, напоминающая печатную марку. */
    stampInnerFrame: {
      position: 'absolute',
      top: spacing.xxs,
      right: spacing.xxs,
      bottom: spacing.xxs,
      left: spacing.xxs,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: theme.colors.border,
      borderRadius: radius.xs,
      opacity: 0.4,
    },
    /** Крафтовый блокнот: полупрозрачное кольцо почтового штампа в нижнем правом углу. */
    stampMark: {
      position: 'absolute',
      right: spacing.xs,
      bottom: spacing.xs,
      width: 30,
      height: 30,
      opacity: 0.18,
    },
    /** Карточка 1: редактируемый период и итог, который она суммирует. */
    card: {
      padding: 18,
      ...plateChrome,
    },
    /** Крафтовый блокнот: рамка марки сама даёт внешний воздух вокруг блока. */
    cardPaper: {
      padding: spacing.xs,
    },
    /** Разделитель между шапкой периода и денежным блоком. */
    rule: {
      height: 1,
      marginTop: 14,
      marginBottom: 12,
      backgroundColor: theme.colors.border,
    },
    /** Крафтовый блокнот: разделитель рисуется пунктирной чернильной линией. */
    rulePaper: {
      backgroundColor: 'transparent',
    },
    totalBlock: {
      gap: 6,
    },
    totalRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: spacing.xs,
    },
    /** Подпись уступает первой: сумма никогда не переносится и не режется. */
    totalLabel: {
      flexShrink: 1,
      fontSize: typography.label.fontSize,
      lineHeight: typography.label.lineHeight,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    totalValue: {
      /* Сначала сумма: подпись уступает, копейки никогда не превращаются в многоточие. */
      flexShrink: 0,
      textAlign: 'right',
      fontSize: 20,
      fontWeight: '700',
      letterSpacing: -0.6,
      color: theme.colors.textPrimary,
    },
    progressTrack: {
      height: 4,
      borderRadius: radius.pill,
      overflow: 'hidden',
      backgroundColor: theme.colors.progressTrack,
    },
    /** Обсидиан: утопленная рейка 6 px с чётким холодным разделителем без свечения. */
    progressTrackObsidian: {
      height: 6,
      borderRadius: 3,
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    progressFill: {
      /** На всю ширину в покое: доля оплаченного только масштабирует её от левого края. */
      width: '100%',
      height: '100%',
      borderRadius: radius.pill,
      backgroundColor: theme.colors.progressFill,
      transformOrigin: 'left center',
    },
    progressFillObsidian: {
      borderRadius: 2,
      backgroundColor: theme.colors.accent,
    },
    /** Четвертные метки обсидиановой рейки: тихие гравированные деления поверх заливки. */
    progressMark: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      width: 1,
      height: '100%',
      backgroundColor: theme.colors.wellEdge,
      opacity: 0.75,
    },
    /** Тонкий внутренний блик вдоль нижней губы утопленного трека. */
    progressTrackEdge: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      height: 1,
      backgroundColor: theme.colors.wellEdge,
      opacity: 0.45,
    },
    /** Индикатор частичного прогресса у правого края: морозно-синяя метка прибора. */
    progressCursor: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      width: 2,
      height: '100%',
      marginLeft: -1,
      backgroundColor: theme.colors.sparkleSoft,
    },
    /**
     * Фирменная полоса: ореол янтарной звезды должен выходить за рейку 4 px,
     * поэтому её трек выпускает тень, а заливка держит скругления пилюли.
     */
    progressTrackVesper: {
      overflow: 'visible',
    },
    /** Веленевая: компактное ложе 14 px для ботанического индикатора-лозы. */
    progressTrackVellum: {
      height: VINE_HEIGHT,
      borderRadius: 0,
      backgroundColor: 'transparent',
    },
    /** Крафтовый блокнот: открытая рейка с контуром чернил на голой крафтовой странице. */
    progressTrackPaper: {
      height: 6,
      borderRadius: 3,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: 'transparent',
    },
    progressFillPaper: {
      borderRadius: 2,
      backgroundColor: theme.colors.progressFill,
    },
    /** Веленевая: холст на всю ширину для стебля и равномерных листьев. */
    vineLayer: {
      width: '100%',
      height: VINE_HEIGHT,
    },
    /** Веленевая: обрезка слева направо, заполняющая ту же лозу акцентными чернилами. */
    vineClip: {
      position: 'absolute',
      top: 0,
      left: 0,
      height: VINE_HEIGHT,
      overflow: 'hidden',
    },
    progressFillGlow: {
      /* Цвет свечения — акцент темы; веб получает CSS-ореол сверху. */
      shadowColor: theme.colors.progressFill,
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.55,
      shadowRadius: 8,
      ...(theme.accentGlow !== null ? { boxShadow: `0 0 12px ${theme.accentGlow}` } : {}),
    },
    progressFillRamp: {
      width: '100%',
      height: '100%',
      borderRadius: radius.pill,
    },
    /** BWR: плотная сетка 3 × N с фиксированным шагом 6 px по обеим осям. */
    dotMatrix: {
      rowGap: DOT_GAP,
      paddingVertical: 2,
      overflow: 'hidden',
    },
    dotRow: {
      flexDirection: 'row',
      columnGap: DOT_GAP,
    },
    dot: {
      width: DOT_SIZE,
      height: DOT_SIZE,
      borderRadius: 999,
    },
    paidNote: {
      fontSize: 11,
      fontWeight: '500',
      color: theme.colors.emerald,
    },
    paidNoteMono: {
      color: theme.colors.textSecondary,
      letterSpacing: 0.2,
    },
    /** Крафтовый блокнот: подпись «оплачено» остаётся чернильной, а не пастельно-мятной. */
    paidNotePaper: {
      color: theme.colors.textPrimary,
    },
    /** Две самостоятельные плашки под карточкой, по одному нижнему якорю в каждой. */
    miniRow: {
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: 10,
    },
    /** Крафтовый блокнот: уравновешенный воздух по обе стороны пунктирной линии колонки. */
    miniRowPaper: {
      gap: spacing.xs,
    },
    /** Крафтовый блокнот: мягкий пунктирный разделитель между колонками «осталось» и «приход». */
    miniDividerPaper: {
      alignSelf: 'stretch',
      borderLeftWidth: 1,
      borderStyle: 'dashed',
      borderColor: theme.colors.border,
      opacity: 0.55,
      marginVertical: spacing.xxs,
    },
    miniCard: {
      flex: 1,
      minWidth: 0,
      justifyContent: 'space-between',
      gap: spacing.xs,
      padding: 14,
      ...plateChrome,
    },
    /** Крафтовый блокнот: компактные поля внутри рамки марки держат суммы читаемыми. */
    miniCardPaper: {
      padding: spacing.xs,
    },
    miniHead: {
      gap: 4,
    },
    /** Заголовок плюс необязательный маркер BWR: точка никогда не съедает подпись. */
    dotLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minWidth: 0,
      flexShrink: 1,
    },
    /** BWR: маркер-кармин 5 px открывает две нижние плашки. */
    headDot: {
      width: 5,
      height: 5,
      borderRadius: 999,
      marginRight: 6,
      backgroundColor: theme.colors.accent,
    },
    miniLabel: {
      flexShrink: 1,
      fontSize: typography.label.fontSize,
      lineHeight: typography.label.lineHeight,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    miniValue: {
      flexShrink: 0,
      fontSize: 20,
      fontWeight: '700',
      letterSpacing: -0.5,
      color: theme.colors.textPrimary,
    },
    /** Крафтовый блокнот: обёртка по контенту, чтобы перо-росчерк прижималось к сумме. */
    remainingValueWrap: {
      alignSelf: 'flex-start',
      maxWidth: '100%',
      position: 'relative',
      paddingBottom: 5,
    },
    /** Крафтовый блокнот: сплошное Z-образное подчёркивание-маркер под оставшейся суммой. */
    remainingUnderline: {
      position: 'absolute',
      left: -4,
      right: -4,
      bottom: -6,
      height: 10,
    },
    /** Обе плашки привязывают свой якорь к одной нижней линии. */
    miniBottom: {
      justifyContent: 'flex-end',
      gap: 2,
    },
    miniCaption: {
      fontSize: 11,
      fontWeight: '500',
      color: theme.colors.textMuted,
    },
    /** Двухстрочный якорь: факт сверху, цифры прямо под ним. */
    bottomStack: {
      gap: 2,
    },
    bottomKicker: {
      fontSize: 11,
      fontWeight: '500',
      color: theme.colors.textMuted,
    },
    /** Дата ближайшего или последнего поступления: никогда не обрезается многоточием. */
    bottomLine: {
      flexDirection: 'row',
      alignItems: 'baseline',
      flexWrap: 'wrap',
      columnGap: 4,
    },
    bottomDate: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    bottomValue: {
      fontSize: 12,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    overdueValue: {
      color: theme.colors.overdueText,
    },
    /** Кликабельная строка цифр: значение, хвост без цены и один шеврон. */
    anchorButton: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      maxWidth: '100%',
      gap: 1,
      /** По ширине контента, чтобы её чернила сидели на одном полу с правой плашкой;
       *  тач-таргет берётся из hit slop, а не из лишней высоты. */
      paddingRight: 4,
      borderRadius: radius.xs,
    },
    anchorValue: {
      flexShrink: 1,
      minWidth: 0,
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    /** Цифра может ломаться между суммой и хвостом, но не внутри них. */
    anchorFigure: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'baseline',
      flexShrink: 1,
      minWidth: 0,
      columnGap: 4,
    },
    /** Стрелка идёт за последней перенесённой строкой, а не висит посреди блока. */
    anchorChevron: {
      alignSelf: 'flex-end',
      flexShrink: 0,
      marginBottom: 1,
    },
    /** «+ 5 без суммы»: спокойные чернила рядом с просроченной суммой. */
    unpricedTail: {
      color: theme.colors.textSecondary,
    },
    incomeHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xxs,
    },
    incomeHeaderText: {
      flexShrink: 1,
      fontSize: typography.label.fontSize,
      lineHeight: typography.label.lineHeight,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    /** Соседнее поступление: сначала ближайшее, последнее — запасной вариант. */
    kickerNext: {
      color: theme.colors.textSecondary,
    },
    kickerLast: {
      color: theme.colors.textMuted,
    },
    /** Открывает список поступлений; кнопка добавления — сосед, никогда не ребёнок. */
    incomeOpen: {
      flexGrow: 1,
      justifyContent: 'space-between',
      gap: spacing.xs,
    },
    addIncome: {
      justifyContent: 'flex-end',
    },
    addIncomeText: {
      fontSize: 11,
      fontWeight: '700',
      color: theme.colors.emerald,
    },
    addIncomeTextMono: {
      color: theme.colors.monoRingArc,
    },
    addIncomeTextPaper: {
      color: theme.colors.textPrimary,
    },
    pressed: {
      opacity: 0.65,
    },
  });
};
