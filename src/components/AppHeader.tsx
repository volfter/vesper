import { Settings, UserRound } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { usePeriodPayments } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import { radius, spacing, typography } from '@/theme';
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
  /** Opens the account screen: sign-in, sync and sharing (#40). */
  onOpenAccount: () => void;
  /** Opens the app settings screen: themes, reminders, data (#40). */
  onOpenSettings: () => void;
}

/**
 * Feed-style header: the account on the left, the Vesper wordmark in the
 * middle and the settings gear on the right. The two sides are separate
 * destinations (#40) — the avatar never opens settings and the gear never
 * opens the account.
 */
export function AppHeader({ accountInitial, onOpenAccount, onOpenSettings }: AppHeaderProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { sync } = usePeriodPayments();
  const isMono = theme.variant === 'mono';

  // Green means the queue reached the cloud; monochrome settles for pure ink.
  const syncTone =
    sync.status === 'synced'
      ? isMono
        ? theme.colors.monoCheckFill
        : theme.colors.emerald
      : theme.colors.warning;
  const plateIcon = isMono ? theme.colors.monoPlateIcon : theme.colors.textSecondary;

  return (
    <View style={styles.root}>
      <Pressable
        onPress={onOpenAccount}
        accessibilityRole="button"
        accessibilityLabel={
          accountInitial ? 'Аккаунт и синхронизация' : 'Войти в аккаунт'
        }
        style={({ pressed }) => [styles.avatarHit, pressed && styles.pressed]}
      >
        <View style={[styles.avatar, isMono && styles.plateMono]}>
          {accountInitial ? (
            <Text style={styles.avatarText}>{accountInitial}</Text>
          ) : (
            <UserRound size={18} color={plateIcon} strokeWidth={2} />
          )}
        </View>
        {accountInitial ? (
          <View
            style={[
              styles.statusDot,
              { backgroundColor: syncTone },
              isMono && styles.statusDotMono,
            ]}
          />
        ) : null}
      </Pressable>

      <View style={styles.brand} pointerEvents="none">
        <View style={styles.wordmarkWrap}>
          <Text style={styles.wordmark} numberOfLines={1}>
            Vesper
          </Text>
          {/* Absolute, so the superscript pair never shifts the centred wordmark. */}
          <View style={styles.sparkles}>
            <Sparkle size={16} color={theme.colors.sparkle} glow={!isMono} />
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
        style={({ pressed }) => [
          styles.side,
          isMono && styles.plateMono,
          pressed && styles.pressed,
        ]}
      >
        <Settings size={18} color={plateIcon} strokeWidth={2} />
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
      minHeight: 44,
    },
    side: {
      width: 40,
      height: 40,
      /** Same circle as the avatar on every theme: the header reads symmetric. */
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
      /* Over the painted horizon sky the plates lift with a soft shadow. */
      ...(theme.variant === 'horizon' ? theme.shadows.pill : {}),
    },
    avatarHit: {
      width: 40,
      height: 40,
    },
    avatar: {
      width: 40,
      height: 40,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
      ...(theme.variant === 'horizon' ? theme.shadows.pill : {}),
    },
    avatarText: {
      fontSize: 16,
      fontWeight: '800',
      color: theme.colors.textPrimary,
      letterSpacing: -0.2,
    },
    /** Mono plates: dense graphite fill, crisp white ink, no glow. */
    plateMono: {
      borderColor: theme.colors.monoPlateBorder,
      backgroundColor: theme.colors.monoPlate,
    },
    /** Sync state of the signed-in account: green settled, amber anything else. */
    statusDot: {
      position: 'absolute',
      right: 0,
      bottom: 0,
      width: 10,
      height: 10,
      borderRadius: radius.pill,
      borderWidth: 2,
      borderColor: theme.colors.background,
    },
    statusDotMono: {
      borderColor: theme.colors.monoPlate,
    },
    pressed: {
      opacity: 0.7,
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
      fontSize: 17,
      fontWeight: '800',
      letterSpacing: 2.4,
      color: theme.colors.textPrimary,
    },
  });
