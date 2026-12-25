import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Animated, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { TextStyle } from 'react-native';

import type { Theme } from '@/theme';
import { useWebScrollEnhancements } from '@/hooks/useWebScrollEnhancements';
import {
  MOTION_DURATION,
  MOTION_EASING,
  MOTION_SCALE,
  glassBackdropFilter,
  radius,
  spacing,
} from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

import type { HintTarget } from './OnboardingTour';

export interface FeedTab {
  /** Название категории или `all` для вкладки без фильтра. */
  key: string;
  label: string;
}

interface CategoryTabsProps {
  tabs: readonly FeedTab[];
  value: string;
  onChange: (key: string) => void;
  /** Место подсказок: вся строка, а там, где у темы есть внешняя плашка, — она. */
  tabsRef?: HintTarget;
}

/**
 * Вкладки ленты: прокручиваемый ряд с тонким индикатором под активной подписью.
 * Ряд никогда не переносится, так что длинный список категорий остаётся в одном свайпе.
 * Монохромные темы убирают индикатор в пользу инверсных пилюль — белые на графите
 * для OLED-темы, чернильные на бумаге для швейцарской, — а vellum поднимает
 * пилюли цвета карточки вместо тонкого индикатора. Крафтовая бумага оборачивает
 * весь ряд в один открытый чернильный контур и жирнит только активную подпись.
 * BWR меняет залитую пилюлю на тихий контурный переключатель с карминовой точкой
 * рядом. Vesper оставляет пилюли, но сажает весь ряд в одну стеклянную капсулу,
 * а стеклянные темы поднимают матовые капсульные пилюли вместо подчёркивания.
 */
export function CategoryTabs({ tabs, value, onChange, tabsRef }: CategoryTabsProps) {
  const styles = useThemedStyles(createStyles);
  const theme = useTheme();
  const isMono = theme.variant === 'mono';
  const isVellum = theme.variant === 'vellum';
  const isGlass = theme.variant === 'glass';
  /** Vesper носит тот же ряд пилюль, что vellum, но залитый янтарным акцентом. */
  const isVesper = theme.id === 'vesper';
  /** Крафтовый блокнот: одна внешняя чернильная рамка и жирная только активная подпись. */
  const isLightMinimal = theme.id === 'light-minimal';
  const isPillRow = isVellum || isVesper || isGlass || isLightMinimal;
  const attachScroll = useWebScrollEnhancements('horizontal');

  const row = (
    <ScrollView
      ref={attachScroll}
      horizontal
      nestedScrollEnabled={true}
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        isMono
          ? styles.contentMono
          : isLightMinimal
            ? styles.contentPaper
            : isVesper
              ? styles.contentVesper
              : isPillRow
                ? styles.contentPill
                : null,
      ]}
      accessibilityRole="tablist"
    >
      {tabs.map((tab) => (
        <TabChip
          key={tab.key}
          tab={tab}
          isActive={tab.key === value}
          onSelect={onChange}
        />
      ))}
    </ScrollView>
  );

  if (!isVesper) {
    /* У обычных вариантов нет своей плашки: сама строка и есть плашка.
       Крафт обрамляет весь ряд одним внешним скруглённым чернильным контуром. */
    return (
      <View ref={tabsRef} style={isLightMinimal ? styles.paperStrip : undefined}>
        {row}
      </View>
    );
  }
  return (
    <View ref={tabsRef} style={styles.capsule}>
      {row}
    </View>
  );
}

interface TabChipProps {
  tab: FeedTab;
  isActive: boolean;
  onSelect: (key: string) => void;
}

/**
 * Одна вкладка. Варианты с пилюлей держат свою плашку и плавно её проявляют,
 * а вторая копия чернил гаснет вместе с ней — белое никогда не попадает на белую пилюлю.
 * Чип чуть проседает под пальцем. Все движения — только прозрачность или масштаб,
 * поэтому вкладка сохраняет точный бокс, а соседи не сдвигаются.
 */
function TabChip({ tab, isActive, onSelect }: TabChipProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  const isVellum = theme.variant === 'vellum';
  const isGlass = theme.variant === 'glass';
  /** Vesper: активная пилюля с золотой заливкой и тёмно-синими чернилами поверх. */
  const isVesper = theme.id === 'vesper';
  /** Тёплая бумага: голые подписи внутри одной внешней полосы; активная — жирная. */
  const isLightMinimal = theme.id === 'light-minimal';
  /** BWR: контурный переключатель вместо инверсной залитой пилюли. */
  const isBwr = theme.id === 'bwr';
  const isPill = isMono || isVellum || isVesper || isGlass || isLightMinimal;
  const indicatorColors = theme.gradients.accent;
  /** `1` для активной вкладки: по нему проявляются плашка и активные чернила. */
  const [active] = useState(() => new Animated.Value(isActive ? 1 : 0));
  /**
   * BWR: точка расширяет чип, поэтому это значение управляет `width` и margin
   * на JS-драйвере — нативные анимации не трогают layout.
   */
  const [dotReveal] = useState(() => new Animated.Value(isActive ? 1 : 0));
  /** `1` в покое, `0.97` под пальцем. */
  const [press] = useState(() => new Animated.Value(1));

  useEffect(() => {
    const animation = Animated.timing(active, {
      toValue: isActive ? 1 : 0,
      duration: MOTION_DURATION.reveal,
      easing: MOTION_EASING,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [active, isActive]);

  useEffect(() => {
    if (!isBwr) {
      return;
    }
    const animation = Animated.timing(dotReveal, {
      toValue: isActive ? 1 : 0,
      duration: MOTION_DURATION.reveal,
      easing: MOTION_EASING,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [dotReveal, isActive, isBwr]);

  const pressTo = (value: number) => {
    Animated.timing(press, {
      toValue: value,
      duration: MOTION_DURATION.reveal,
      easing: MOTION_EASING,
      useNativeDriver: true,
    }).start();
  };

  const idleInk = isLightMinimal
    ? styles.labelPaper
    : isMono
      ? styles.labelMono
      : isVesper || isVellum || isGlass
        ? styles.labelPill
        : null;
  /** Темы с пилюлями: обе копии чернил делят одну центрированную фиксированную строку. */
  const alignInk = isVesper || isGlass || isVellum || isLightMinimal
    ? styles.labelPillCenter
    : null;
  const activeInk = isBwr
    ? styles.labelBwrActive
    : isMono
      ? styles.labelMonoActive
      : isLightMinimal
        ? styles.labelPaperActive
        : isVesper || isVellum || isGlass
          ? styles.labelPillActive
          : styles.labelActive;
  /** Праздные чернила уходят ровно с той же скоростью, с какой входит активная. */
  const idleFade = active.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  /** BWR: точка раскрывает чип, поэтому подпись сдвигается, а не прыгает. */
  const dotWidth = dotReveal.interpolate({ inputRange: [0, 1], outputRange: [0, 5] });
  const dotGap = dotReveal.interpolate({ inputRange: [0, 1], outputRange: [0, 6] });

  return (
    <Pressable
      onPress={() => {
        if (isActive) {
          return;
        }
        hapticSelection();
        onSelect(tab.key);
      }}
      onPressIn={() => pressTo(MOTION_SCALE.press)}
      onPressOut={() => pressTo(1)}
      accessibilityRole="tab"
      accessibilityState={{ selected: isActive }}
      accessibilityLabel={tab.label}
      style={({ pressed }) => [
        styles.tab,
        isMono
          ? styles.tabMono
          : isGlass
            ? styles.tabPillGlass
            : isLightMinimal
              ? styles.tabPaperPill
              : isVesper || isVellum
                ? styles.tabPill
                : null,
        isVesper ? styles.tabPillVesper : null,
        isBwr ? styles.tabBwr : null,
        pressed && styles.pressed,
      ]}
    >
      {/* Покрывает весь бокс пилюли вместе с тонкой обводкой: праздная рамка
          гаснет только по мере появления активной. Крафт оставляет ряд пустым. */}
      {isPill && !isLightMinimal ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.plate,
            isBwr
              ? styles.plateBwr
              : isMono
                ? styles.plateMono
                : styles.platePill,
            { opacity: active, transform: [{ scale: press }] },
          ]}
        />
      ) : null}

      <Animated.View
        style={[
          styles.labelWrap,
          isLightMinimal && styles.labelWrapPaper,
          { transform: [{ scale: press }] },
        ]}
      >
        {isBwr ? (
          /* Контурный переключатель: праздный чип не резервирует точку, поэтому
             оба горизонтальных отступа остаются 14 px, а подпись стоит ровно по центру. */
          <View style={styles.tabSwitch}>
            <Animated.View
              style={[
                styles.tabDot,
                { width: dotWidth, marginRight: dotGap, opacity: dotReveal },
              ]}
            />
            <View>
              <Animated.Text
                style={[styles.label, idleInk, { opacity: idleFade }]}
              >
                {tab.label}
              </Animated.Text>
              <Animated.Text
                style={[
                  styles.label,
                  idleInk,
                  activeInk,
                  styles.labelOverlay,
                  { opacity: active },
                ]}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                {tab.label}
              </Animated.Text>
            </View>
          </View>
        ) : isLightMinimal ? (
          <>
            {/* Крафт считает бокс по жирной активной копии, поэтому активная вкладка
                всегда резервирует всю ширину своих чернил и не обрезается.
                Неактивная полужирная копия лежит по центру поверх и уступает
                место, когда входит активная. */}
            <Animated.Text
              style={[styles.label, idleInk, alignInk, activeInk, { opacity: active }]}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {tab.label}
            </Animated.Text>
            <Animated.Text
              style={[
                styles.label,
                idleInk,
                alignInk,
                styles.labelOverlayPaper,
                { opacity: idleFade },
              ]}
            >
              {tab.label}
            </Animated.Text>
          </>
        ) : isPill ? (
          <>
            {/* Жирная активная копия задаёт размер бокса, поэтому праздные и активные
                чернила делят самую широкую мерку и никогда не переносятся и не обрезаются.
                Праздная копия лежит сверху и уступает место, когда входит активная. */}
            <Animated.Text
              style={[styles.label, idleInk, alignInk, activeInk, { opacity: active }]}
            >
              {tab.label}
            </Animated.Text>
            <Animated.Text
              style={[
                styles.label,
                idleInk,
                alignInk,
                styles.labelOverlay,
                { opacity: idleFade },
              ]}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {tab.label}
            </Animated.Text>
          </>
        ) : (
          <Text
            style={[styles.label, isActive ? styles.labelActive : null]}
          >
            {tab.label}
          </Text>
        )}

        {/* Крафтовый блокнот: активная вкладка носит то же чёткое чернильное подчёркивание,
            что сегментированный контрол, но вне потока, чтобы подписи делили одну среднюю линию. */}
        {isLightMinimal ? (
          <Animated.View
            pointerEvents="none"
            style={[styles.underlinePaper, { opacity: active }]}
          />
        ) : null}
      </Animated.View>

      {/* Обычные варианты оставляют градиентную линию вместо пилюли. */}
      {isPill ? null : (
        <Animated.View style={{ opacity: active }}>
          <LinearGradient
            colors={indicatorColors}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.indicator}
          />
        </Animated.View>
      )}
    </Pressable>
  );
}

/**
 * Веб: без однострочного ограничения каждая вкладка сохраняет натуральную ширину
 * глифов, так что округление Chrome больше не превращает «Все» в «В…». Защита
 * от переполнения оставляет дробный выступ глифов видимым, а не обрезает последний глиф.
 */
const NO_ELLIPSIS: TextStyle =
  Platform.OS === 'web'
    ? ({ overflow: 'visible', textOverflow: 'clip' } as unknown as TextStyle)
    : {};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    /**
     * Размер по пилюлям. Горизонтальный ScrollView по умолчанию несёт `flexGrow: 1`;
     * в колонке это свободное место уходит на вертикальную ось, ряд растягивается
     * на всю ленту, а выровненные по низу пилюли оставляют фантомную полосу там,
     * где должна быть карточка периода.
     */
    scroll: {
      flexGrow: 0,
      flexShrink: 0,
    },
    content: {
      gap: spacing.md,
      paddingRight: spacing.lg,
      alignItems: 'flex-end',
    },
    contentMono: {
      gap: spacing.xxs,
      paddingRight: spacing.lg,
      paddingVertical: 2,
    },
    /** Крафтовый блокнот: одна контурная полоса держит весь ряд. */
    contentPaper: {
      gap: spacing.xxs,
      paddingHorizontal: spacing.xs,
      paddingRight: spacing.xs,
      paddingVertical: 2,
      alignItems: 'center',
    },
    contentPill: {
      gap: 8,
      paddingRight: spacing.lg,
      paddingVertical: 2,
    },
    /** Vesper: капсула даёт отступы симметрично с обеих сторон. */
    contentVesper: {
      gap: 6,
      paddingHorizontal: 0,
      paddingVertical: 0,
    },
    /**
     * Vesper: одна стеклянная капсула держит весь ряд вкладок, чтобы чипы читались
     * как один контрол, а не разрозненные плашки на ленте.
     */
    capsule: {
      alignSelf: 'stretch',
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderTopColor: theme.cardHighlight ?? theme.colors.border,
      backgroundColor: theme.colors.surface,
      paddingHorizontal: 5,
      paddingVertical: 3,
      ...glassBackdropFilter(theme, theme.cardBackdropBlur),
    },
    /** Крафтовый блокнот: один открытый скруглённый контур вокруг всего ряда вкладок. */
    paperStrip: {
      alignSelf: 'stretch',
      borderRadius: radius.pill,
      borderWidth: theme.borderWidth,
      borderColor: theme.colors.border,
      backgroundColor: 'transparent',
    },
    tab: {
      minHeight: 40,
      justifyContent: 'center',
      gap: 6,
      paddingTop: spacing.xxs,
      /** Чистая натуральная ширина: «Все» сохраняет каждый глиф. */
      flexGrow: 0,
      flexShrink: 0,
      flexBasis: 'auto',
    },
    /** Геометрия монохромной пилюли; линии-индикатора в этом варианте нет.
        Активная и покоевая делят один бокс, поэтому ряд не перестраивается при тапе. */
    tabMono: {
      height: 36,
      minHeight: 36,
      gap: 0,
      paddingTop: 0,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: 'transparent',
      backgroundColor: theme.colors.monoTabIdle,
    },
    tabBwr: {
      /** BWR: тихий чернильный контур на пустоте, без залитой плашки в покое. */
      backgroundColor: 'transparent',
      borderColor: theme.colors.border,
    },
    /**
     * Пилюли Vellum: в покое цвета карточки, активная залита акцентом. Покойные
     * пилюли несут ту же мягкую тень, что карточка периода.
     */
    tabPill: {
      height: 36,
      minHeight: 36,
      gap: 0,
      paddingTop: 0,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
      ...(theme.isDark ? {} : theme.shadows.pill),
    },
    /** Vesper: праздные чипы на ступень светлее капсулы, в которой живут. */
    tabPillVesper: {
      alignItems: 'center',
      borderColor: theme.colors.borderSubtle,
      backgroundColor: theme.colors.surfaceAlt,
    },
    /** Крафтовый блокнот: голые боксы вкладок внутри общего внешнего контура. */
    tabPaperPill: {
      height: 36,
      minHeight: 36,
      gap: 0,
      paddingTop: 0,
      paddingHorizontal: 14,
      /** Полосу не сжимаем: «Все» сохраняет подпись целиком. */
      flexGrow: 0,
      flexShrink: 0,
    },
    /**
     * Стеклянные темы: чистые матовые капсульные пилюли вместо подчёркивания.
     * Покойные пилюли используют тихую заливку контрола и её светлый край;
     * активная плашка берёт акцент.
     */
    tabPillGlass: {
      height: 36,
      minHeight: 36,
      gap: 0,
      paddingTop: 0,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.controlEdge,
      borderTopColor: theme.cardHighlight ?? theme.colors.controlEdge,
      backgroundColor: theme.colors.controlFill,
      ...glassBackdropFilter(theme, theme.cardBackdropBlur),
    },
    /**
     * Активная пилюля вариантов mono и vellum. Лежит поверх покоевого бокса
     * и собственной тонкой обводки, так что смена состояния — одна прозрачность,
     * и вкладка сохраняет точный размер.
     */
    plate: {
      position: 'absolute',
      top: -1,
      right: -1,
      bottom: -1,
      left: -1,
      borderRadius: radius.pill,
      borderWidth: 1,
    },
    plateMono: {
      borderColor: theme.colors.monoTabActive,
      backgroundColor: theme.colors.monoTabActive,
    },
    platePill: {
      borderColor: theme.colors.accent,
      backgroundColor: theme.colors.accent,
    },
    /** BWR: тёмно-графитовая плашка под матовой серебристой обводкой. */
    plateBwr: {
      borderColor: theme.colors.textPrimary,
      backgroundColor: theme.colors.surface,
    },
    pressed: {
      opacity: 0.6,
    },
    label: {
      flexShrink: 0,
      fontSize: 14.5,
      fontWeight: '600',
      letterSpacing: -0.1,
      color: theme.colors.textMuted,
      ...NO_ELLIPSIS,
    },
    labelMono: {
      fontSize: 13,
      fontWeight: '600',
      letterSpacing: 0.1,
      color: theme.colors.monoTabIdleInk,
    },
    labelMonoActive: {
      color: theme.colors.monoTabActiveInk,
      fontWeight: '600',
    },
    /** BWR: активный контур сохраняет ту же толщину, поднимаются только чернила. */
    labelBwrActive: {
      color: theme.colors.textPrimary,
      fontWeight: '600',
    },
    /** BWR: в покое слот не резервируется — поле самой точки и есть зазор. */
    tabSwitch: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    tabDot: {
      height: 5,
      borderRadius: 999,
      backgroundColor: theme.colors.accent,
    },
    labelPill: {
      fontSize: 13,
      fontWeight: '600',
      letterSpacing: 0.1,
      color: theme.colors.textSecondary,
    },
    labelPillActive: {
      color: theme.colors.textOnAccent,
      fontWeight: '700',
    },
    /**
     * Варианты с пилюлями: одна натуральная строка для обеих копий чернил —
     * праздная и активная копии тогда делят один оптический центр, и подпись
     * никогда не сидит низко в пилюле, какая бы высота строки ни была по умолчанию на платформе.
     */
    labelPillCenter: {
      textAlign: 'center',
      lineHeight: 18,
    },
    labelActive: {
      color: theme.colors.textPrimary,
      fontWeight: '800',
    },
    /**
     * Вкладки тёплой бумаги: полужирные голые подписи внутри одной внешней
     * чернильной полосы, которые никогда не сжимаются в многоточие, и жирные
     * чернила на активной вкладке.
     */
    labelPaper: {
      fontSize: 13,
      fontWeight: '500',
      letterSpacing: 0.1,
      color: theme.colors.textSecondary,
      flexShrink: 0,
    },
    labelPaperActive: {
      color: theme.colors.textPrimary,
      fontWeight: '800',
      flexShrink: 0,
    },
    /** Активные чернила лежат ровно поверх праздных, пока проявляются. */
    labelOverlay: {
      position: 'absolute',
      top: 0,
      right: 0,
      left: 0,
    },
    /** Праздные чернила крафта: центрированный оверлей на всю ширину под активной копией. */
    labelOverlayPaper: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
    },
    /** Обёртка подписи вкладки: чистая натуральная ширина, ряд её никогда не сжимает. */
    labelWrap: {
      flexShrink: 0,
    },
    /** Обёртка подписи крафта: ряд вкладок её никогда не сжимает. */
    labelWrapPaper: {
      flexShrink: 0,
      alignItems: 'center',
    },
    /** Активное подчёркивание крафта: чёткая чернильная полоса вне потока по размеру подписи. */
    underlinePaper: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: -4,
      height: 2,
      borderRadius: radius.pill,
      backgroundColor: theme.colors.textPrimary,
    },
    indicator: {
      height: 2.5,
      borderRadius: radius.pill,
      alignSelf: 'stretch',
    },
  });
