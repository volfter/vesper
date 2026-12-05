import { LinearGradient } from 'expo-linear-gradient';
import { Settings } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

interface AppHeaderProps {
  /** "5 дек, сб" — the answer to "какое сегодня число" (#4). */
  todayLabel: string;
  /** "Привет, rajan" or "Привет". */
  greeting: string;
  /** Optional mood line; the user can turn it off in settings (#2). */
  quote: { text: string; author: string } | null;
  onOpenSettings: () => void;
}

/**
 * One compact row instead of brand + period pill (#2, #4): today's date and
 * a settings entry. The period lives in `SummaryCard`, its single editor (#8).
 */
export function AppHeader({ todayLabel, greeting, quote, onOpenSettings }: AppHeaderProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.root}>
      <View style={styles.row}>
        <View style={styles.orbs} pointerEvents="none">
          <LinearGradient
            colors={theme.gradients.accentRich}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.orb}
          />
        </View>
        <View style={styles.texts}>
          <Text style={styles.greeting} numberOfLines={1}>
            {greeting}
          </Text>
          <Text style={styles.today} numberOfLines={1}>
            {todayLabel}
          </Text>
        </View>
        <Pressable
          onPress={onOpenSettings}
          accessibilityRole="button"
          accessibilityLabel="Настройки"
          style={({ pressed }) => [styles.settings, pressed && styles.pressed]}
        >
          <Settings size={20} color={theme.colors.textSecondary} strokeWidth={2.1} />
        </Pressable>
      </View>

      {quote ? (
        <Text style={styles.quote} numberOfLines={2}>
          «{quote.text}» — {quote.author}
        </Text>
      ) : null}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: {
      gap: spacing.xs,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    orbs: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.accentSoft,
    },
    orb: {
      width: 14,
      height: 14,
      borderRadius: 7,
    },
    texts: {
      flex: 1,
      gap: 1,
    },
    greeting: {
      ...typography.caption,
      fontSize: 12.5,
      color: theme.colors.textSecondary,
      fontWeight: '600',
    },
    today: {
      ...typography.title,
      fontSize: 22,
      lineHeight: 27,
      color: theme.colors.textPrimary,
    },
    settings: {
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
    },
    pressed: {
      opacity: 0.7,
    },
    quote: {
      ...typography.caption,
      fontSize: 11.5,
      lineHeight: 16,
      color: theme.colors.textMuted,
      paddingLeft: 2,
    },
  });
