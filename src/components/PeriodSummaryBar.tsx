import { BarChart2, CalendarDays, Calculator, Pencil } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import type { Theme } from '@/theme';
import { radius, spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { formatDayMonth, formatDaysShort } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

import type { HintTarget } from './OnboardingTour';
import { AppIconButton } from './AppIconButton';

/**
 * Начиная с этой ширины окна три плашки-иконки держат шаг 8 px. Более узкий
 * телефон сжимает его до 6 px, чтобы у строки даты осталось место.
 */
const NARROW_WIDTH = 390;

interface PeriodSummaryBarProps {
  startDate: string;
  endDate: string;
  /** Число дней периода включительно. */
  days: number;
  /** Открывает `PeriodSheet` — единственное место, где правится окно. */
  onEditPeriod: () => void;
  /** Открывает сетку месяца, которая фильтрует ленту по дню. */
  onOpenCalendar: () => void;
  /** Открывает `CalculatorSheet` поверх экрана. */
  onOpenCalculator: () => void;
  /** Открывает расширенную статистику окна. */
  onOpenStats: () => void;
  /** Фильтр по дню активен, поэтому кнопка календаря выглядит нажатой. */
  isDayFiltered: boolean;
  /** Места бейджей подсказок: капсула даты и три плашки-иконки. */
  periodRef?: HintTarget;
  statsRef?: HintTarget;
  calculatorRef?: HintTarget;
  calendarRef?: HintTarget;
}

/**
 * Шапка плашки периода: нажимаемый заголовок окна с числом дней и три
 * плашки-иконки 38×38, открывающие статистику, калькулятор и сетку месяца.
 */
export function PeriodSummaryBar({
  startDate,
  endDate,
  days,
  onEditPeriod,
  onOpenCalendar,
  onOpenCalculator,
  onOpenStats,
  isDayFiltered,
  periodRef,
  statsRef,
  calculatorRef,
  calendarRef,
}: PeriodSummaryBarProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  /** BWR держит все круглые контролы плашки действительно круглыми. */
  const isBwr = theme.id === 'bwr';
  /** Крафтовый блокнот: подложки панели сужают левую колонку. */
  const isLightMinimal = theme.id === 'light-minimal';
  const plateIcon = theme.colors.headerIcon;
  const activeIcon = isMono
    ? theme.colors.monoPlateIcon
    : isLightMinimal
      ? theme.colors.textPrimary
      : theme.colors.accent;
  /** Три плашки рядом с датой: телефону 360 px нужен более тесный шаг. */
  const isNarrow = useWindowDimensions().width < NARROW_WIDTH;

  const periodSpoken = `Период ${formatDayMonth(startDate)} — ${formatDayMonth(
    endDate,
  )}, ${formatDaysShort(days)}`;

  return (
    // Дата и мета делят левую колонку; две компактные плашки прижаты к
    // правому краю на оси строки даты.
    <View style={[styles.headRow, isLightMinimal && styles.headRowPaper]}>
      <View style={styles.headLeft}>
        {/* Нажимается только текстовый блок: зона нажатия заканчивается на
            подзаголовке, а не растягивается по пустому месту справа. */}
        <Pressable
          ref={periodRef}
          onPress={() => {
            hapticSelection();
            onEditPeriod();
          }}
          accessibilityRole="button"
          accessibilityLabel={`${periodSpoken}. Изменить период`}
          accessibilityHint="Открыть выбор границ периода"
          hitSlop={{ top: spacing.xs, bottom: spacing.xs }}
          style={({ pressed }) => [
            styles.periodZone,
            isLightMinimal && styles.periodZonePaper,
            pressed && styles.periodZonePressed,
          ]}
        >
          <View style={styles.periodTitleRow}>
            <Text
              style={styles.periodTitle}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {formatDayMonth(startDate)} — {formatDayMonth(endDate)}
            </Text>
            <Pencil size={11} color={theme.colors.textMuted} strokeWidth={2.4} />
          </View>

          {/* Две строки вместо одной обрезанной: подпись никогда не съедает
              число дней на узком телефоне. */}
          <View style={styles.metaLabelRow}>
            {isBwr ? <View style={styles.metaDot} /> : null}
            <Text style={styles.periodMetaLabel} numberOfLines={isLightMinimal ? undefined : 1}>
              АКТИВНЫЙ ПЕРИОД
            </Text>
          </View>
          <Text style={styles.periodMetaDays} numberOfLines={1}>
            {formatDaysShort(days).toUpperCase()}
          </Text>
        </Pressable>
      </View>

      <View
        style={[
          styles.actions,
          isNarrow && styles.actionsNarrow,
          isLightMinimal && isNarrow && styles.actionsNarrowPaper,
        ]}
      >
        <AppIconButton
          ref={statsRef}
          onPress={() => {
            hapticSelection();
            onOpenStats();
          }}
          accessibilityLabel="Статистика периода"
          accessibilityHint="Открыть статистику по периодам и категориям"
          hitSlop={3}
          size={38}
          shape="rounded"
          icon={<BarChart2 size={18} color={plateIcon} strokeWidth={2} />}
        />

        <AppIconButton
          ref={calculatorRef}
          onPress={() => {
            hapticSelection();
            onOpenCalculator();
          }}
          accessibilityLabel="Калькулятор периода"
          accessibilityHint="Открыть калькулятор с суммами периода"
          hitSlop={3}
          size={38}
          shape="rounded"
          icon={<Calculator size={18} color={plateIcon} strokeWidth={2} />}
        />

        <AppIconButton
          ref={calendarRef}
          onPress={() => {
            hapticSelection();
            onOpenCalendar();
          }}
          accessibilityLabel={
            isDayFiltered ? 'Календарь, есть фильтр по дню' : 'Календарь периода'
          }
          accessibilityHint="Открыть сетку месяца и выбрать день"
          hitSlop={3}
          size={38}
          shape="rounded"
          active={isDayFiltered}
          icon={
            <>
              <CalendarDays
                size={18}
                color={isDayFiltered ? activeIcon : plateIcon}
                strokeWidth={2}
              />
              {isDayFiltered ? <View style={styles.filterDot} /> : null}
            </>
          }
        />
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    headRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.xs,
    },
    headLeft: {
      flex: 1,
      minWidth: 0,
    },
    /** Крафтовый блокнот: более тесное поле, чтобы полная мета-подпись влезла рядом с панелью. */
    headRowPaper: {
      gap: spacing.xxs,
    },
    /** Зона нажатия по контенту: только строка даты плюс две строки подзаголовка. */
    periodZone: {
      alignSelf: 'flex-start',
      maxWidth: '100%',
      paddingVertical: 4,
      paddingRight: 8,
      borderRadius: radius.md,
    },
    /** Крафтовый блокнот: сохраняет зону нажатия, но отдаёт лишний отступ подписи. */
    periodZonePaper: {
      paddingRight: spacing.xxs,
    },
    periodZonePressed: {
      opacity: 0.66,
    },
    periodTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minWidth: 0,
    },
    periodTitle: {
      flexShrink: 1,
      fontSize: 18,
      fontWeight: '700',
      letterSpacing: -0.3,
      color: theme.colors.textPrimary,
    },
    /** Маркер стоит на строке подписи; другие темы держат одинокую подпись. */
    metaLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 2,
    },
    /** BWR: маркер-кармин 5 px открывает подпись периода. */
    metaDot: {
      width: 5,
      height: 5,
      borderRadius: 999,
      marginRight: 6,
      backgroundColor: theme.colors.accent,
    },
    periodMetaLabel: {
      flexShrink: 1,
      fontSize: 11,
      fontWeight: '500',
      letterSpacing: 0.6,
      color: theme.colors.textMuted,
    },
    periodMetaDays: {
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 0.6,
      color: theme.colors.textSecondary,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    /** Узкий телефон: шаг 6 px возвращает строке даты её место. */
    actionsNarrow: {
      gap: 6,
    },
    /** Крафтовый блокнот: бумажные рамки уже добавляют по 3 px. */
    actionsNarrowPaper: {
      gap: spacing.xxs,
    },
    filterDot: {
      position: 'absolute',
      top: 7,
      right: 7,
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: theme.colors.accent,
    },
  });
