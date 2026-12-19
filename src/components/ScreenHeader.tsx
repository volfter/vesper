import { ChevronLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { radius, spacing, typography, useResponsive } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

import { AppIconButton } from './AppIconButton';

interface ScreenHeaderProps {
  title: string;
  onBack: () => void;
  /** Right plate content: an icon or a short initial. Omit for a plain title. */
  right?: ReactNode;
  onOpenRight?: () => void;
  rightLabel?: string;
}

/**
 * Secondary-screen header: back plate, centred title and an optional right
 * plate. It repeats the feed header geometry exactly — 40 px circles, 20 px
 * side inset and 4 px top air — so the buttons never jump between screens.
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
          legacyStyle={styles.plate}
          legacyPressedOpacity={0.7}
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
            legacyStyle={styles.plate}
            legacyPressedOpacity={0.7}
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
    /** Same circle as the feed header on every theme. */
    plate: {
      width: 40,
      height: 40,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: theme.borderWidth,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoPlateBorder : theme.colors.glassBorder,
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoPlate : theme.colors.glass,
    },
    title: {
      ...typography.headline,
      flex: 1,
      textAlign: 'center',
      fontSize: 17,
      color: theme.colors.textPrimary,
    },
    /** Balances the back plate so the title stays centred. */
    spacer: {
      width: 40,
      height: 40,
    },
  });
