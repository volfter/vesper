import { Settings, UserRound } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

/** Four-point star: concave flares, the classic "sparkle" glyph. */
const SPARKLE_PATH =
  'M12 2c.5 5 4.5 9 9.5 9.5-5 .5-9 4.5-9.5 9.5-.5-5-4.5-9-9.5-9.5C7.5 11 11.5 7 12 2Z';

interface SparkleProps {
  size: number;
  color: string;
  /** Adds a translucent halo so the star reads as glowing on dark glass. */
  glow?: boolean;
}

function Sparkle({ size, color, glow = false }: SparkleProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {glow ? (
        <Path
          d={SPARKLE_PATH}
          fill="none"
          stroke={color}
          strokeOpacity={0.2}
          strokeWidth={4.5}
          strokeLinejoin="round"
        />
      ) : null}
      <Path d={SPARKLE_PATH} fill={color} />
    </Svg>
  );
}

interface AppHeaderProps {
  /** First letter of the signed-in account, `null` for a guest. */
  accountInitial: string | null;
  /** Opens the account / sync / sharing sheet. */
  onOpenAccount: () => void;
  /** Opens the app settings screen (theme, reminders). */
  onOpenSettings: () => void;
}

/**
 * Feed-style header: the account on the left, the Vesper wordmark in the
 * middle and the settings gear on the right. Both sides keep the same width,
 * so the wordmark stays optically centred on every screen size.
 */
export function AppHeader({ accountInitial, onOpenAccount, onOpenSettings }: AppHeaderProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.root}>
      <Pressable
        onPress={onOpenAccount}
        accessibilityRole="button"
        accessibilityLabel={
          accountInitial ? 'Аккаунт, синхронизация и экспорт' : 'Войти в аккаунт'
        }
        style={({ pressed }) => [styles.side, pressed && styles.pressed]}
      >
        <View style={styles.avatar}>
          {accountInitial ? (
            <Text style={styles.avatarText}>{accountInitial}</Text>
          ) : (
            <UserRound size={18} color={theme.colors.textSecondary} strokeWidth={2.2} />
          )}
        </View>
      </Pressable>

      <View style={styles.brand} pointerEvents="none">
        <View style={styles.wordmarkWrap}>
          <Text style={styles.wordmark} numberOfLines={1}>
            Vesper
          </Text>
          {/* Absolute, so the superscript pair never shifts the centred wordmark. */}
          <View style={styles.sparkles}>
            <Sparkle size={16} color={theme.colors.sparkle} glow />
            <View style={styles.sparkleSmall}>
              <Sparkle size={9} color={theme.colors.sparkleSoft} />
            </View>
          </View>
        </View>
      </View>

      <Pressable
        onPress={onOpenSettings}
        accessibilityRole="button"
        accessibilityLabel="Настройки"
        style={({ pressed }) => [styles.side, pressed && styles.pressed]}
      >
        <Settings size={19} color={theme.colors.textSecondary} strokeWidth={2.1} />
      </Pressable>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: MIN_TOUCH,
    },
    side: {
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
      overflow: 'hidden',
    },
    pressed: {
      backgroundColor: theme.colors.glassStrong,
    },
    avatar: {
      flex: 1,
      alignSelf: 'stretch',
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    avatarText: {
      fontSize: 17,
      fontWeight: '800',
      color: theme.colors.textPrimary,
      letterSpacing: -0.2,
    },
    brand: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
    },
    wordmarkWrap: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    sparkles: {
      position: 'absolute',
      top: -4,
      right: -22,
      flexDirection: 'row',
      alignItems: 'flex-start',
    },
    sparkleSmall: {
      top: 12,
      right: 4,
    },
    wordmark: {
      ...typography.headline,
      fontSize: 18,
      fontWeight: '800',
      letterSpacing: 2.6,
      color: theme.colors.textPrimary,
    },
  });
