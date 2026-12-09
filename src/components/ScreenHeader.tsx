import { ChevronLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { SCREEN_MAX_WIDTH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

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

  return (
    <View style={styles.band}>
      <View style={styles.row}>
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Назад"
          style={({ pressed }) => [styles.plate, pressed && styles.pressed]}
        >
          <ChevronLeft size={18} color={theme.colors.headerIcon} strokeWidth={2} />
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {right !== undefined && onOpenRight !== undefined ? (
          <Pressable
            onPress={onOpenRight}
            accessibilityRole="button"
            accessibilityLabel={rightLabel}
            style={({ pressed }) => [styles.plate, pressed && styles.pressed]}
          >
            {right}
          </Pressable>
        ) : (
          <View style={styles.spacer} />
        )}
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    band: {
      width: '100%',
      maxWidth: SCREEN_MAX_WIDTH,
      alignSelf: 'center',
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.lg,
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
    pressed: {
      opacity: 0.7,
    },
  });
