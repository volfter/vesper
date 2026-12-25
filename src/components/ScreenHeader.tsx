import { ChevronLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { spacing, typography, useResponsive } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

import { AppIconButton } from './AppIconButton';

interface ScreenHeaderProps {
  title: string;
  onBack: () => void;
  /** Наполнение правой плашки: иконка или короткая начальная буква. Не указывайте для простого заголовка. */
  right?: ReactNode;
  onOpenRight?: () => void;
  rightLabel?: string;
}

/**
 * Шапка вторичного экрана: кнопка назад, центрированный заголовок и необязательная
 * правая плашка. Точно повторяет геометрию шапки ленты — круги 40 px, боковой
 * отступ 20 px и 4 px воздуха сверху, — чтобы кнопки не прыгали между экранами.
 */
export function ScreenHeader({
  title,
  onBack,
  right,
  onOpenRight,
  rightLabel,
}: ScreenHeaderProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();

  return (
    <View style={responsive.screen}>
      <View style={[styles.row, { paddingHorizontal: responsive.gutter }]}>
        <AppIconButton
          onPress={onBack}
          hitSlop={2}
          accessibilityLabel="Назад"
          size={40}
          shape="circle"
          variant="default"
          icon={<ChevronLeft size={18} color={theme.colors.headerIcon} strokeWidth={2} />}
        />
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {right !== undefined && onOpenRight !== undefined ? (
          <AppIconButton
            onPress={onOpenRight}
            hitSlop={2}
            accessibilityLabel={rightLabel}
            size={40}
            shape="circle"
            variant="default"
            icon={right}
          />
        ) : (
          <View style={styles.spacer} />
        )}
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingTop: spacing.xs,
      paddingBottom: spacing.xs,
    },
    title: {
      ...typography.headline,
      flex: 1,
      textAlign: 'center',
      fontSize: 17,
      color: theme.colors.textPrimary,
    },
    /** Балансирует кнопку назад, чтобы заголовок остался по центру. */
    spacer: {
      width: 40,
      height: 40,
    },
  });
