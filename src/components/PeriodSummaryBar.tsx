import { BarChart2, CalendarDays, Calculator, Pencil } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import type { Theme } from '@/theme';
import { radius, glassBackdropFilter, spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { formatDayMonth, formatDaysShort } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

import type { HintTarget } from './OnboardingTour';
import { AppIconButton } from './AppIconButton';

/**
 * From this window width on the three icon plates keep their 8 px step. A
 * narrower phone tightens it to 6 px, so the date line keeps its room.
 */
const NARROW_WIDTH = 390;

interface PeriodSummaryBarProps {
  startDate: string;
  endDate: string;
  /** Inclusive day count of the period. */
  days: number;
  /** Opens `PeriodSheet` — the only place the window is edited. */
  onEditPeriod: () => void;
  /** Opens the month grid that filters the feed by day. */
  onOpenCalendar: () => void;
  /** Opens `CalculatorSheet` over the screen. */
  onOpenCalculator: () => void;
  /** Opens the extended statistics of the window. */
  onOpenStats: () => void;
  /** A day filter is active, so the calendar button reads as pressed. */
  isDayFiltered: boolean;
  /** Spots of the hint badges: the date capsule and the three icon plates. */
  periodRef?: HintTarget;
  statsRef?: HintTarget;
  calculatorRef?: HintTarget;
  calendarRef?: HintTarget;
}

/**
 * Header of the period plate: the tappable window title with its day count
 * and the three 38×38 icon plates that open the statistics, the calculator
 * and the month grid.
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
  /** BWR keeps every round control of the plate actually round. */
  const isBwr = theme.id === 'bwr';
  /** Kraft notebook: the toolbar backplates narrow the left column. */
  const isLightMinimal = theme.id === 'light-minimal';
  /** Vesper and Obsidian: the icon plates read the dedicated header plate tokens. */
  const hasPlateChrome = theme.id === 'vesper' || theme.id === 'dark-minimal';
  const plateIcon = theme.colors.headerIcon;
  const activeIcon = isMono
    ? theme.colors.monoPlateIcon
    : isLightMinimal
      ? theme.colors.textPrimary
      : theme.colors.accent;
  /** Three plates next to the date: a 360 px phone needs the tighter step. */
  const isNarrow = useWindowDimensions().width < NARROW_WIDTH;

  const periodSpoken = `Период ${formatDayMonth(startDate)} — ${formatDayMonth(
    endDate,
  )}, ${formatDaysShort(days)}`;
  const plateStyle = [
    styles.iconButton,
    isMono && styles.iconButtonMono,
    isBwr && styles.iconButtonRound,
    isBwr && styles.iconButtonBwr,
    hasPlateChrome && styles.iconButtonFramed,
  ];
  const calendarPlateStyle = [
    ...plateStyle,
    isDayFiltered &&
      (isBwr
        ? styles.iconButtonBwrActive
        : isMono
          ? styles.iconButtonMonoActive
          : styles.iconButtonActive),
  ];

  return (
    // Date and meta share the left column; the two compact plates hug the
    // right edge on the axis of the date line.
    <View style={[styles.headRow, isLightMinimal && styles.headRowPaper]}>
      <View style={styles.headLeft}>
        {/* Only the text block is tappable: the press area ends with the
            subtitle instead of stretching over the empty space on the right. */}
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

          {/* Two lines instead of one ellipsized line: the label never eats
              the day count on a narrow phone. */}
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
          legacyStyle={plateStyle}
          legacyPressedStyle={styles.iconButtonPressed}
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
          legacyStyle={plateStyle}
          legacyPressedStyle={styles.iconButtonPressed}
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
          legacyStyle={calendarPlateStyle}
          legacyPressedStyle={styles.iconButtonPressed}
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
    /** Kraft notebook: tighter gutter so the full meta label fits beside the toolbar. */
    headRowPaper: {
      gap: spacing.xxs,
    },
    /** Content-sized hit area: date line plus the two subtitle lines only. */
    periodZone: {
      alignSelf: 'flex-start',
      maxWidth: '100%',
      paddingVertical: 4,
      paddingRight: 8,
      borderRadius: radius.md,
    },
    /** Kraft notebook: keeps the press area but yields the spare inset to the label. */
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
    /** The marker sits on the label's line; other themes keep a lone label. */
    metaLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 2,
    },
    /** BWR: a 5 px carmine marker opens the period label. */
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
    /** Narrow phone: a 6 px step buys the date line its room back. */
    actionsNarrow: {
      gap: 6,
    },
    /** Kraft notebook: the paper frames already add 3 px each. */
    actionsNarrowPaper: {
      gap: spacing.xxs,
    },
    /** 38×38: a compact geometric plate, never a pill or a wide plate. */
    iconButton: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.controlBorder,
      backgroundColor: theme.colors.controlSurface,
    },
    iconButtonActive: {
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.accentSoft,
    },
    /** Mono: dense graphite plate with white ink, exactly like the header. */
    iconButtonMono: {
      borderColor: theme.colors.monoPlateBorder,
      backgroundColor: theme.colors.monoPlate,
    },
    /** BWR: the same round plate as the header icons. */
    iconButtonRound: {
      borderRadius: radius.pill,
    },
    /** BWR: the plate melts into the card, only the contour remains. */
    iconButtonBwr: {
      borderColor: theme.colors.borderSubtle,
      backgroundColor: theme.colors.surface,
    },
    /** Vesper and Obsidian: dedicated plate fill on a crisp hairline. */
    iconButtonFramed: {
      borderColor: theme.colors.headerPlateBorder,
      borderTopColor: theme.cardHighlight ?? theme.colors.headerPlateBorder,
      backgroundColor: theme.colors.headerPlate,
      ...glassBackdropFilter(theme, theme.cardBackdropBlur),
    },
    /** A day filter lights the plate with a crisp matte-silver edge. */
    iconButtonBwrActive: {
      borderColor: theme.colors.textPrimary,
    },
    /** A day filter lights the plate with a crisp white edge. */
    iconButtonMonoActive: {
      borderColor: theme.colors.monoRingArc,
    },
    iconButtonPressed: {
      backgroundColor: theme.colors.glassStrong,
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
