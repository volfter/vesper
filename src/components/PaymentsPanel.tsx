import { ChevronDown, ChevronRight, ChevronUp, Info, Plus, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';

import type { Theme } from '@/theme';
import {
  MIN_TOUCH,
  MOTION_DURATION,
  MOTION_EASING,
  MOTION_OPACITY,
  MOTION_SHIFT,
  radius,
  spacing,
  typography,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Payment, PaymentOccurrence } from '@/types';
import type { OccurrenceSummary, ScheduledPayment } from '@/utils/dateEngine';
import { describePeriodSummary } from '@/utils/periodSummary';
import { groupRowsByPayment, sortFeedRows, type PaymentRowGroup } from '@/utils/feed';
import { formatDayMonth } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';

import { AppBadge } from './AppBadge';
import { AppButton } from './AppButton';
import { ChoiceChip } from './ChoiceChip';
import { ConfirmDialog } from './ConfirmDialog';
import type { HintTarget } from './OnboardingTour';
import { OverdueGroupRow } from './OverdueGroupRow';
import { PaymentRow } from './PaymentRow';

/** Точечный фон пустого состояния в монохромных темах. */
const DOT_STEP = 16;
const DOT_RADIUS = 1.5;
/** BWR: более мелкое поле микро-точек в пустом состоянии. */
const ARC_RINGS = 4;
const ARC_DOT_STEP = 10;
const ARC_DOT_RADIUS = 1;
/** Первый кадр до того, как layout сообщит реальный размер блока. */
const FIELD_FALLBACK_WIDTH = 320;
const FIELD_FALLBACK_HEIGHT = 168;
/** Сплошной чернильный сдвиг, спрятанный за крафтовой полосой-закладкой просрочки. */
const PAPER_PRIOR_OFFSET = 4;
/** Ход нажатой крафтовой наклейки к её сдвинутой подложке. */
const PAPER_PRIOR_PRESS_SHIFT = 1.5;

/** Локальные итоги выбранной вкладки категории (#47). */
export interface CategorySummary {
  category: string;
  /** Итоги и счётчики категорий, суммы разделены по валютам. */
  summary: OccurrenceSummary;
}

interface PaymentsPanelProps {
  rows: readonly ScheduledPayment[];
  /** Первый день активного окна; строки до него — перенесённые долги. */
  periodStart: string;
  /** Сегодняшняя ISO-дата, передаётся строкам для отметок просрочки (#14). */
  today: string;
  /** Фильтр по дню из календаря, `null` — весь период. */
  selectedDate: string | null;
  /** Ставится, когда лента сужена до одной вкладки категории (#47). */
  categorySummary: CategorySummary | null;
  /** Демо-примеры всё ещё в хранилище (#13). */
  isDemoData: boolean;
  onToggle: (occurrenceId: string) => void;
  onEdit: (payment: Payment) => void;
  onEditAmount: (payment: Payment, occurrence: PaymentOccurrence) => void;
  /** Свайп строки влево: пауза или возобновление записи (#31). */
  onTogglePause: (payment: Payment) => void;
  /** Свайп строки влево: удаление записи после подтверждения (#31). */
  onDelete: (payment: Payment) => void;
  /** Свайп ещё не показан: первая строка заглядывает один раз (#31). */
  peekEditHint: boolean;
  onPeekEditHintShown: () => void;
  onClearSelection: () => void;
  onOpenAllPayments: () => void;
  /** Пустое состояние: открывает форму платежа для активного периода. */
  onAddPayment: (category?: string) => void;
  /** Пустое состояние: открывает форму поступления для активного периода. */
  onAddIncome: () => void;
  onClearDemo: () => void;
  /** Завершающая строка под лентой: фраза дня, когда она включена. */
  footer?: ReactNode;
  /** Место тура: первая полоса ленты или пустой блок. */
  firstRowRef?: HintTarget;
  /** Место тура: ссылка «Все записи» над лентой. */
  allPaymentsRef?: HintTarget;
}

/**
 * Декоративный фон пустого состояния в монохромных темах. Сетка точек (темы
 * `mono`) несёт две яркие акцентные точки; `bwr` меняет её на более мелкое
 * поле микро-точек с фирменной точкой в центре. Слой растягивается на весь
 * пустой блок, измеренный по его layout, так что на планшетах получается фон
 * на всю ширину, а не маленький штамп. Чисто декоративный: без pointer events и подписей.
 */
function EmptyField({ arcs = false }: { arcs?: boolean }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isBwr = theme.id === 'bwr';
  const [size, setSize] = useState({ width: 0, height: 0 });
  const width = size.width > 0 ? size.width : FIELD_FALLBACK_WIDTH;
  const height = size.height > 0 ? size.height : FIELD_FALLBACK_HEIGHT;
  const dotStep = arcs ? ARC_DOT_STEP : DOT_STEP;
  const dotRadius = arcs ? ARC_DOT_RADIUS : DOT_RADIUS;
  const fieldInk = arcs ? theme.colors.textPrimary : theme.colors.monoDotGrid;
  const patternId = arcs ? 'vesper-empty-arcs' : 'vesper-empty-dots';

  return (
    <View
      style={styles.dotMatrix}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(event) => {
        const { width: nextWidth, height: nextHeight } = event.nativeEvent.layout;
        setSize((current) =>
          current.width === nextWidth && current.height === nextHeight
            ? current
            : { width: nextWidth, height: nextHeight },
        );
      }}
    >
      {/* Поле точек держит тихие 14 % прозрачности; фирменная точка лежит поверх него. */}
      <Svg width={width} height={height} style={styles.arcField}>
        <Defs>
          <Pattern
            id={patternId}
            x={0}
            y={0}
            width={dotStep}
            height={dotStep}
            patternUnits="userSpaceOnUse"
          >
            <Circle cx={dotStep / 2} cy={dotStep / 2} r={dotRadius} fill={fieldInk} />
          </Pattern>
        </Defs>
        <Rect x={0} y={0} width={width} height={height} fill={`url(#${patternId})`} />
      </Svg>
      {arcs && isBwr ? <View style={styles.brandDot} /> : null}
    </View>
  );
}

/**
 * Лента периода: узкие матовые графитовые полосы, открытые траты сверху с
 * тонкой акцентной полосой, оплаченные ниже на приглушённой изумрудной плашке.
 * Атмосферные темы меняют полосы на открытые строки на сплошной вечерней панели.
 * Сортировка живёт в `sortFeedRows`, так что экран лишь решает, какие строки
 * относятся к активной вкладке.
 *
 * Лента держит два разных списка: траты самого окна и перенесённые долги датами
 * раньше `periodStart`. На вкладке «Все» долги складываются в один компактный
 * блок над лентой периода, а счётчик не учитывает хвост. Суженная вкладка
 * категории показывает свои просроченные долги прямо сверху полными карточками,
 * и счётчик, и строка категории включают их.
 *
 * Просроченные строки одного платежа складываются в одну раскрываемую карточку:
 * в шапке — количество и общая сумма долга, тап раскрывает каждую дату платежа
 * со своей суммой и галочкой.
 */
export function PaymentsPanel({
  rows,
  periodStart,
  today,
  selectedDate,
  categorySummary,
  isDemoData,
  onToggle,
  onEdit,
  onEditAmount,
  onTogglePause,
  onDelete,
  peekEditHint,
  onPeekEditHintShown,
  onClearSelection,
  onOpenAllPayments,
  onAddPayment,
  onAddIncome,
  onClearDemo,
  footer,
  firstRowRef,
  allPaymentsRef,
}: PaymentsPanelProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  /** BWR меняет поле точек на более мелкое поле микро-точек в пустом состоянии. */
  const isBwr = theme.id === 'bwr';
  /** Vesper сворачивает опоздавшие траты в один компактный терракотовый бейдж. */
  const isVesper = theme.id === 'vesper';
  /** Тёплая бумага: строки делят один матовый лист, разделённый тонкими линиями. */
  const isLightMinimal = theme.id === 'light-minimal';
  /** Шевроны берут чернила просрочки сложенной плашки. */
  const overdueToggleInk = theme.colors.overdueText;
  const [isPriorOpen, setPriorOpen] = useState(false);
  /** Демо-баннер очищает демо-примеры только после подтверждения. */
  const [isClearDemoOpen, setClearDemoOpen] = useState(false);

  /**
   * Смена вкладки или дня заменяет всю ленту. Она гаснет и поднимается обратно
   * один раз — прозрачность и один transform, — поэтому шапка не двигается,
   * а остальной экран ничего не перемеряет.
   */
  const feedKey = `${selectedDate ?? ''}|${categorySummary?.category ?? ''}`;
  const [feedFade] = useState(() => new Animated.Value(1));
  const feedMotion = {
    opacity: feedFade,
    transform: [
      {
        translateY: feedFade.interpolate({
          inputRange: [MOTION_OPACITY.listRestart, 1],
          outputRange: [MOTION_SHIFT.list, 0],
        }),
      },
    ],
  };

  /** Первый кадр уже несёт нужный список, поэтому он пропускает появление. */
  const feedSettled = useRef(false);

  useEffect(() => {
    if (!feedSettled.current) {
      feedSettled.current = true;
      return;
    }
    feedFade.setValue(MOTION_OPACITY.listRestart);
    const animation = Animated.timing(feedFade, {
      toValue: 1,
      duration: MOTION_DURATION.swap,
      easing: MOTION_EASING,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [feedFade, feedKey]);

  const sorted = useMemo(() => sortFeedRows(rows), [rows]);
  /** Перенесённые долги датами раньше окна. */
  const priorRows = useMemo(
    () => sorted.filter((row) => row.occurrence.dueDate < periodStart),
    [sorted, periodStart],
  );
  /** Одна карточка на платёж: несколько просроченных месяцев никогда не затапливают ленту. */
  const priorGroups = useMemo(() => groupRowsByPayment(priorRows), [priorRows]);
  /** Траты внутри окна, сразу под просроченными долгами. */
  const periodRows = useMemo(
    () => sorted.filter((row) => row.occurrence.dueDate >= periodStart),
    [sorted, periodStart],
  );
  /** Суженная лента получает свой пустой текст и пропускает действие поступления. */
  const isCategoryFeed = categorySummary !== null;
  /**
   * «Все» держит просроченные долги за сгибом и говорит только про окно;
   * вкладка категории показывает их прямо как полные карточки, поэтому её
   * счётчик и локальная сводка совпадают с видимым списком.
   */
  const listRows = isCategoryFeed ? [...priorRows, ...periodRows] : periodRows;

  const togglePrior = () => {
    hapticSelection();
    setPriorOpen((current) => !current);
  };

  /** Одинокая просроченная строка остаётся обычной полосой; две и больше образуют одну карточку. */
  const renderPriorGroup = (
    group: PaymentRowGroup,
    options: { peekEdit?: boolean; spotlightRef?: HintTarget } = {},
  ) => {
    if (group.rows.length === 1) {
      const row = group.rows[0];
      if (!row) {
        return null;
      }
      return (
        <PaymentRow
          key={row.occurrence.id}
          payment={row.payment}
          occurrence={row.occurrence}
          today={today}
          onToggle={onToggle}
          onEdit={onEdit}
          onEditAmount={onEditAmount}
          onTogglePause={onTogglePause}
          onDelete={onDelete}
          peekEdit={options.peekEdit ?? false}
          onPeekEditShown={onPeekEditHintShown}
          spotlightRef={options.spotlightRef}
        />
      );
    }
    return (
      <OverdueGroupRow
        key={`overdue-group-${group.payment.id}`}
        payment={group.payment}
        rows={group.rows}
        today={today}
        onToggle={onToggle}
        onEdit={onEdit}
        onEditAmount={onEditAmount}
        onTogglePause={onTogglePause}
        onDelete={onDelete}
        peekEdit={options.peekEdit ?? false}
        onPeekEditShown={onPeekEditHintShown}
        spotlightRef={options.spotlightRef}
      />
    );
  };

  // Локальная сводка вкладки: что ещё открыто внутри этой категории (#47).
  const categoryLabels = categorySummary ? describePeriodSummary(categorySummary.summary) : null;
  const categoryLine = categorySummary && categoryLabels
    ? categoryLabels.totalLabel !== '—'
      ? `Осталось ${categoryLabels.remainingLabel} из ${categoryLabels.totalLabel}`
      : `Оплачено ${categorySummary.summary.paidCount} из ${categorySummary.summary.totalCount}`
    : null;
  const emptyTitle = selectedDate
    ? 'На эту дату платежей нет'
    : isCategoryFeed
      ? 'В этой категории пока нет платежей'
      : 'Платежей в этом периоде нет';
  const emptyHint = selectedDate
    ? 'Нажми на дату ещё раз, чтобы вернуться ко всему периоду.'
    : isCategoryFeed
      ? 'Добавь первый счёт в эту категорию или переключись на «Все»'
      : 'Добавь ближайший платёж или укажи дату следующего поступления';

  /** Стабильные элементы строк, чтобы лист тёплой бумаги мог обернуть каждую строку линией. */
  const feedEntries: { key: string; node: ReactNode }[] = [];
  if (isCategoryFeed) {
    priorGroups.forEach((group, index) => {
      const node = renderPriorGroup(group, {
        peekEdit: index === 0 && peekEditHint,
        spotlightRef: index === 0 ? firstRowRef : undefined,
      });
      const single = group.rows[0];
      if (node !== null) {
        feedEntries.push({
          key: group.rows.length === 1 && single
            ? single.occurrence.id
            : `overdue-group-${group.payment.id}`,
          node,
        });
      }
    });
  }
  periodRows.forEach((row, index) => {
    const isFirstVisual = isCategoryFeed
      ? priorGroups.length === 0 && index === 0
      : index === 0;
    feedEntries.push({
      key: row.occurrence.id,
      node: (
        <PaymentRow
          key={row.occurrence.id}
          payment={row.payment}
          occurrence={row.occurrence}
          today={today}
          onToggle={onToggle}
          onEdit={onEdit}
          onEditAmount={onEditAmount}
          onTogglePause={onTogglePause}
          onDelete={onDelete}
          /* Подсказка живёт на первой полосе ленты, один раз (#31). */
          peekEdit={isFirstVisual && peekEditHint}
          onPeekEditShown={onPeekEditHintShown}
          spotlightRef={isFirstVisual ? firstRowRef : undefined}
        />
      ),
    });
  });

  const priorEntries = priorGroups.flatMap((group) => {
    const node = renderPriorGroup(group);
    const single = group.rows[0];
    if (node === null) {
      return [];
    }
    return [{
      key: group.rows.length === 1 && single
        ? single.occurrence.id
        : `overdue-group-${group.payment.id}`,
      node,
    }];
  });

  return (
    <View style={styles.root}>
      {isDemoData ? (
        <View style={styles.demoBanner}>
          <Info size={13} color={theme.colors.warning} strokeWidth={2.4} />
          <Text style={styles.demoText}>Это примеры данных</Text>
          <AppButton
            variant="link"
            label="Очистить"
            onPress={() => {
              hapticSelection();
              setClearDemoOpen(true);
            }}
            accessibilityLabel="Очистить примеры данных"
          />
        </View>
      ) : null}

      <View style={styles.header}>
        <View style={styles.headerText}>
          <View style={[styles.headerTitleRow, isVesper && styles.headerTitleRowVesper]}>
            <Text style={styles.overline} numberOfLines={1}>
              {selectedDate ? 'ДЕНЬ' : 'ПЛАТЕЖИ ПЕРИОДА'}
            </Text>
            <AppBadge label={listRows.length} />
          </View>
          {categorySummary !== null && categoryLine !== null ? (
            <Text style={styles.categoryLine}>
              <Text style={styles.categoryName}>{categorySummary.category}</Text>
              {` · ${categoryLine}`}
            </Text>
          ) : null}
          {selectedDate ? (
            <ChoiceChip
              label={formatDayMonth(selectedDate)}
              selected
              size="sm"
              haptic={false}
              onPress={onClearSelection}
              accessibilityLabel={`Показать весь период, сейчас выбран день ${formatDayMonth(
                selectedDate,
              )}`}
              style={[styles.dateFilter, isLightMinimal && styles.dateFilterPaper]}
              trailing={
                <View style={styles.filterClose}>
                  <X
                    size={10}
                    color={
                      isMono
                        ? theme.colors.monoTabActiveInk
                        : theme.colors.chipActiveText
                    }
                    strokeWidth={3}
                  />
                </View>
              }
            />
          ) : null}
        </View>

        <View style={styles.headerActions}>
          <AppButton
            variant="link"
            buttonRef={allPaymentsRef}
            label="Все записи"
            onPress={onOpenAllPayments}
            accessibilityLabel="Все записи"
            iconRight={(color) => (
              <ChevronRight size={14} color={color} strokeWidth={2.2} />
            )}
          />
        </View>
      </View>

      {/* «Все»: перенесённые долги прошлых дат складываются в одну компактную
          плашку над лентой периода, чтобы даты разных окон не смешивались. */}
      {!isCategoryFeed && priorRows.length > 0 ? (
        <View
          style={[
            styles.priorBlock,
            isBwr && styles.priorBlockBwr,
            isVesper && styles.priorBlockVesper,
            isLightMinimal && styles.priorBlockPaper,
          ]}
        >
          <View style={isLightMinimal ? styles.priorBarFrame : undefined}>
            {isLightMinimal ? (
              <View
                pointerEvents="none"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={styles.priorBarBackplate}
              />
            ) : null}
            <Pressable
              onPress={togglePrior}
              accessibilityRole="button"
              accessibilityLabel={`Просрочено ранее: ${priorRows.length}. ${
                isPriorOpen ? 'Скрыть платежи до начала периода' : 'Показать платежи до начала периода'
              }`}
              accessibilityState={{ expanded: isPriorOpen }}
              hitSlop={8}
              style={({ pressed }) => [
                styles.priorToggle,
                isVesper && styles.priorToggleVesper,
                isLightMinimal && styles.priorTogglePaper,
                pressed && !isLightMinimal && styles.pressed,
                pressed && isLightMinimal && styles.priorTogglePaperPressed,
              ]}
            >
              <Text style={[styles.priorLabel, isLightMinimal && styles.priorLabelPaper]}>
                Просрочено ранее: {priorRows.length}
              </Text>
              <View style={styles.priorChevron}>
                {isPriorOpen ? (
                  <ChevronUp
                    size={12}
                    color={isLightMinimal ? theme.colors.textPrimary : overdueToggleInk}
                    strokeWidth={2.6}
                  />
                ) : (
                  <ChevronDown
                    size={12}
                    color={isLightMinimal ? theme.colors.textPrimary : overdueToggleInk}
                    strokeWidth={2.6}
                  />
                )}
              </View>
            </Pressable>
          </View>
          {isPriorOpen ? (
            <View style={[styles.priorList, isLightMinimal && styles.priorListPaper]}>
              {priorEntries.map((entry) => entry.node)}
            </View>
          ) : null}
        </View>
      ) : null}

      {listRows.length === 0 ? (
        <>
          {/* Пустая плашка не несёт бейдж «?»: подсказке строки нужна строка. */}
          <Animated.View style={[styles.empty, feedMotion]}>
            {isMono ? <EmptyField arcs={isBwr} /> : null}
            <View style={styles.emptyBody}>
              <Text style={styles.emptyTitle}>{emptyTitle}</Text>
              <Text style={styles.emptyHint}>{emptyHint}</Text>
              <View style={styles.emptyActions}>
                <AppButton
                  label="Добавить платёж"
                  onPress={() => onAddPayment(categorySummary?.category)}
                  accessibilityLabel="Добавить платёж"
                  icon={(color) => (
                    <Plus size={14} color={color} strokeWidth={2.8} />
                  )}
                />
                {isCategoryFeed ? null : (
                  <AppButton
                    variant="secondary"
                    label="Добавить поступление"
                    onPress={onAddIncome}
                    accessibilityLabel="Добавить поступление"
                    icon={(color) => (
                      <Plus size={14} color={color} strokeWidth={2.8} />
                    )}
                  />
                )}
              </View>
            </View>
          </Animated.View>
          {footer}
        </>
      ) : (
        <Animated.View style={[styles.list, feedMotion]}>
          {isLightMinimal ? (
            <View style={styles.paperSheet}>
              {feedEntries.map((entry) => entry.node)}
            </View>
          ) : (
            feedEntries.map((entry) => entry.node)
          )}
          {footer}
        </Animated.View>
      )}

      <ConfirmDialog
        visible={isClearDemoOpen}
        title="Очистить примеры данных?"
        message="Примеры исчезнут из ленты. Свои записи останутся на месте."
        cancelLabel="Оставить"
        confirmLabel="Очистить"
        onCancel={() => setClearDemoOpen(false)}
        onConfirm={() => {
          setClearDemoOpen(false);
          onClearDemo();
        }}
      />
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
      minWidth: 0,
      gap: spacing.xxs,
      paddingVertical: spacing.xxs,
    },
    /** Заголовок и его счётчик читаются одним блоком слева в шапке. */
    headerTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    /** Vesper: чуть больше воздуха между надзаголовком и его круглым счётчиком. */
    headerTitleRowVesper: {
      gap: 8,
    },
    overline: {
      ...typography.overline,
      flexShrink: 1,
      fontSize: 10.5,
      letterSpacing: 0.6,
      color: theme.colors.textSecondary,
    },
    /** Компактная локальная сводка сразу под надзаголовком «ПЛАТЕЖИ ПЕРИОДА». */
    categoryLine: {
      fontSize: 11.5,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    categoryName: {
      color: theme.colors.textPrimary,
      fontWeight: '700',
    },
    /** Место фильтра по дате: чип по размеру содержимого, парящий под заголовком шапки. */
    dateFilter: {
      alignSelf: 'flex-start',
      marginBottom: spacing.sm,
      paddingRight: spacing.xxs,
    },
    /** Крафтовый блокнот: фильтр дня становится синей наклейкой с чернильной копией. */
    dateFilterPaper: {
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.accent,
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
      gap: 6,
    },
    /** Перенесённые долги: одна тихая плашка, сложенная над лентой периода. */
    priorBlock: {
      gap: spacing.xs,
      paddingHorizontal: spacing.xs,
      paddingVertical: spacing.xxs,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.surfaceAlt,
    },
    /** Вся подпись сгиба — переключатель: шеврон стоит справа от счётчика. */
    priorToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minHeight: 28,
      paddingHorizontal: spacing.xxs,
    },
    /** Длинная подпись переносится внутри плашки; шеврон держит свою ширину. */
    priorChevron: {
      flexShrink: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** BWR: спокойный графитовый сгиб — только его подпись сохраняет приглушённые красные чернила. */
    priorBlockBwr: {
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    /** Vesper: полоса несёт свою заливку, поэтому обёртка остаётся пустой. */
    priorBlockVesper: {
      paddingHorizontal: 0,
      paddingVertical: 0,
      borderWidth: 0,
      backgroundColor: 'transparent',
    },
    /**
     * Тёплая бумага: перенесённые строки лежат прямо на кремовой странице под
     * одной компактной терракотовой полосой-закладкой со сплошной чернильной подложкой.
     */
    priorBlockPaper: {
      gap: spacing.sm,
      paddingHorizontal: 0,
      paddingVertical: 0,
      borderRadius: 0,
      borderWidth: 0,
      borderColor: 'transparent',
      backgroundColor: theme.colors.background,
      overflow: 'visible',
    },
    /** Крафтовый блокнот: место под 4 px чернильную подложку за полосой-закладкой. */
    priorBarFrame: {
      position: 'relative',
      alignSelf: 'stretch',
      paddingRight: PAPER_PRIOR_OFFSET,
      paddingBottom: PAPER_PRIOR_OFFSET,
      overflow: 'visible',
    },
    /** Крафтовый блокнот: сплошной чернильный дубль, сдвинутый вниз-вправо за полосой. */
    priorBarBackplate: {
      position: 'absolute',
      top: PAPER_PRIOR_OFFSET,
      left: PAPER_PRIOR_OFFSET,
      right: 0,
      bottom: 0,
      borderRadius: radius.sm,
      backgroundColor: theme.colors.border,
    },
    priorTogglePaper: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.sm,
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.overdueSurface,
    },
    /** Крафтовый блокнот: при нажатии опускается к подложке, не затемняя полосу. */
    priorTogglePaperPressed: {
      backgroundColor: theme.colors.overdueSurface,
      transform: [
        { translateX: PAPER_PRIOR_PRESS_SHIFT },
        { translateY: PAPER_PRIOR_PRESS_SHIFT },
      ],
    },
    /** Крафтовый блокнот: чернильная копия держит сильный контраст на терракотовой полосе. */
    priorLabelPaper: {
      color: theme.colors.textPrimary,
    },
    /**
     * Vesper: подпись сгиба становится полосой на всю ширину. Одинокая пилюля
     * слева оставляла правую половину строки пустой, а бейдж внутри шапки не мог
     * ужиться в одной строке с заголовком, счётчиком и ссылкой ленты на экране
     * 320–390 — полоса сохраняет всё это целым.
     */
    priorToggleVesper: {
      alignSelf: 'stretch',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.overdueBorder,
      backgroundColor: theme.colors.overdueBadgeSurface,
    },
    priorLabel: {
      flexShrink: 1,
      fontSize: 11.5,
      fontWeight: '700',
      letterSpacing: 0.1,
      color: theme.colors.overdueText,
    },
    priorList: {
      gap: spacing.xs,
    },
    priorListPaper: {
      gap: spacing.sm,
    },
    list: {
      gap: spacing.xs,
      /* Освобождает место для плавающей «+», чтобы закрывающая цитата оставалась кликабельной. */
      paddingBottom: 104,
    },
    /**
     * Лента тёплой бумаги: строки лежат прямо на крафтовой странице как независимые
     * карточки с явным вертикальным воздухом под сдвинутые жёсткие тени.
     */
    paperSheet: {
      gap: spacing.sm,
      backgroundColor: theme.colors.background,
    },
    /** Пустое состояние лежит прямо на фоне ленты: ни карточки, ни шума. */
    empty: {
      position: 'relative',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.lg,
      paddingHorizontal: spacing.md,
    },
    /** Монохромное поле, растянутое за текстом и кнопками. */
    dotMatrix: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** BWR: поле микро-точек остаётся едва заметным слоем 14 % на чёрной странице. */
    arcField: {
      opacity: 0.14,
    },
    /** BWR: одна сплошная фирменная точка отмечает центр поля точек. */
    brandDot: {
      position: 'absolute',
      top: '50%',
      left: '50%',
      width: 6,
      height: 6,
      marginTop: -3,
      marginLeft: -3,
      borderRadius: 3,
      backgroundColor: theme.colors.accent,
    },
    emptyBody: {
      alignItems: 'center',
      gap: 6,
      maxWidth: 320,
    },
    emptyTitle: {
      ...typography.label,
      fontSize: 14,
      textAlign: 'center',
      color: theme.colors.textSecondary,
    },
    emptyHint: {
      ...typography.caption,
      fontSize: 11.5,
      textAlign: 'center',
      color: theme.colors.textMuted,
    },
    emptyActions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: spacing.xs,
      marginTop: spacing.xs,
    },
    pressed: {
      opacity: 0.65,
    },
  });
