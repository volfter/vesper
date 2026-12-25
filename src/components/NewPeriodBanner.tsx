import { ArrowRight, CalendarArrowUp, CalendarClock, RefreshCw } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { formatDayMonth } from '@/utils/format';
import type { NewPeriodPlan } from '@/utils/periodTransition';

interface NewPeriodBannerProps {
  plan: NewPeriodPlan;
  onPress: () => void;
}

const ICONS = {
  start: CalendarClock,
  extend: CalendarArrowUp,
  fresh: RefreshCw,
} as const;

/** Одна тихая строка текста на каждый сценарий: смысл несёт дата. */
function describe(plan: NewPeriodPlan): { title: string; hint: string | null } {
  switch (plan.mode) {
    case 'start':
      return {
        title: `Начать новый период с ${formatDayMonth(plan.incomeDate)}`,
        hint:
          plan.followingIncomeDate === null
            ? null
            : `до ${formatDayMonth(plan.followingIncomeDate)}`,
      };
    case 'extend':
      return {
        title: `Продлить период до ${formatDayMonth(plan.followingIncomeDate)}`,
        hint: null,
      };
    default:
      return { title: 'Новый период от сегодня', hint: null };
  }
}

/**
 * Одна тактильная строка под блоком статистики: текущее окно своё отслужило,
 * до следующего — один тап. Саму карточку она не трогает — плашка просто
 * закрывает блок периода перед заголовком ленты.
 */
export function NewPeriodBanner({ plan, onPress }: NewPeriodBannerProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const Icon = ICONS[plan.mode];
  const { title, hint } = describe(plan);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={hint === null ? title : `${title}, ${hint}`}
      style={({ pressed }) => [styles.plate, pressed && styles.pressed]}
    >
      <View style={styles.lead}>
        <Icon
          size={15}
          color={theme.id === 'light-minimal' ? theme.colors.textPrimary : theme.colors.accent}
          strokeWidth={2.2}
        />
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
      </View>
      <View style={styles.trail}>
        {hint !== null ? (
          <Text style={styles.hint} numberOfLines={1}>
            {hint}
          </Text>
        ) : null}
        <ArrowRight size={14} color={theme.colors.textSecondary} strokeWidth={2.6} />
      </View>
    </Pressable>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    /** Компактная плашка: читается как кнопка, а не как четвёртая карточка статистики. */
    plate: {
      height: 44,
      marginTop: 10,
      marginBottom: 4,
      paddingHorizontal: 14,
      borderRadius: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
      backgroundColor: theme.colors.surface,
    },
    lead: {
      flexShrink: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    title: {
      flexShrink: 1,
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    trail: {
      flexShrink: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    hint: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    pressed: {
      opacity: 0.7,
    },
  });
