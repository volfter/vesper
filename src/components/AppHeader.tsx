import { Settings, UserRound } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { VesperLogo } from '@/components/VesperLogo';
import { usePeriodPayments } from '@/hooks/usePeriodPayments';
import type { Theme } from '@/theme';
import { radius, glassBackdropFilter, spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

/** Length of the one-off wink a tap on the wordmark triggers. */
const WINK_MS = 1300;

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
  /** BWR: the plates sink into the void, leaving a quiet contour only. */
  const isBwr = theme.id === 'bwr';
  /** Vesper: matte sapphire discs under a thin twilight hairline. */
  const isVesper = theme.id === 'vesper';

  // The wordmark stays still; a tap only starts one short wink of the stars.
  const [isWinking, setWinking] = useState(false);
  const winkTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (winkTimer.current !== null) {
        clearTimeout(winkTimer.current);
      }
    },
    [],
  );

  const wink = () => {
    if (winkTimer.current !== null) {
      clearTimeout(winkTimer.current);
    }
    setWinking(true);
    winkTimer.current = setTimeout(() => {
      winkTimer.current = null;
      setWinking(false);
    }, WINK_MS);
  };

  // Green means the queue reached the cloud; monochrome settles for pure ink.
  const syncTone =
    sync.status === 'synced'
      ? isMono
        ? theme.colors.monoCheckFill
        : theme.colors.emerald
      : theme.colors.warning;
  const plateIcon = theme.colors.headerIcon;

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
        <View
          style={[
            styles.avatar,
            isMono && styles.plateMono,
            isBwr && styles.plateBwr,
            isVesper && styles.plateVesper,
          ]}
        >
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
              isMono && !isBwr && styles.statusDotMono,
            ]}
          />
        ) : null}
      </Pressable>

      <Pressable
        onPress={wink}
        accessibilityRole="image"
        accessibilityLabel="Vesper"
        style={styles.brand}
      >
        <VesperLogo variant="wordmark" twinkle={isWinking} />
      </Pressable>

      <Pressable
        onPress={onOpenSettings}
        accessibilityRole="button"
        accessibilityLabel="Настройки"
        style={({ pressed }) => [
          styles.side,
          isMono && styles.plateMono,
          isBwr && styles.plateBwr,
          isVesper && styles.plateVesper,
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
      minHeight: 40,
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
    /**
     * BWR: the header plates read as pure outlined icons on the black
     * page — only the translucent hairline separates them from the glass.
     */
    plateBwr: {
      borderColor: theme.colors.borderSubtle,
      backgroundColor: theme.colors.background,
    },
    /** Vesper: evening glass with the moon-milk sheen along the top edge. */
    plateVesper: {
      borderColor: theme.colors.headerPlateBorder,
      borderTopColor: theme.cardHighlight ?? theme.colors.headerPlateBorder,
      backgroundColor: theme.colors.headerPlate,
      ...glassBackdropFilter(theme, theme.cardBackdropBlur),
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
  });
