import { Cloud, CloudOff, LogIn, Settings } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { HintTarget } from '@/components/OnboardingTour';
import { VesperLogo } from '@/components/VesperLogo';
import type { SyncStatus } from '@/hooks/usePaymentSync';
import type { Theme } from '@/theme';
import { radius, glassBackdropFilter, spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

/** Length of the one-off wink a tap on the wordmark triggers. */
const WINK_MS = 1300;
/** Kraft header plates carry a tighter ink backplate than the payment cards. */
const PAPER_PLATE_OFFSET = 2;

interface AppHeaderProps {
  /** Guest plates show the sign-in arrow, signed-in ones the cloud state. */
  isSignedIn: boolean;
  /** Cloud state of the signed-in account (#7); ignored for a guest. */
  syncStatus?: SyncStatus;
  /** Opens the account screen: sign-in, sync and sharing (#40). */
  onOpenAccount: () => void;
  /** Opens the app settings screen: themes, reminders, data (#40). */
  onOpenSettings: () => void;
  /** Spot of the hints: the account plate on the left. */
  accountRef?: HintTarget;
  /** Spot of the hints: the settings gear on the right. */
  settingsRef?: HintTarget;
}

/**
 * Feed-style header: the account on the left, the Vesper wordmark in the
 * middle and the settings gear on the right. The two sides are separate
 * destinations (#40) — the account plate never opens settings and the gear
 * never opens the account.
 */
export function AppHeader({
  isSignedIn,
  syncStatus,
  onOpenAccount,
  onOpenSettings,
  accountRef,
  settingsRef,
}: AppHeaderProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  /** Kraft notebook: ink plates with a subtle solid offset backplate. */
  const isLightMinimal = theme.id === 'light-minimal';
  /** BWR: the plates sink into the void, leaving a quiet contour only. */
  const isBwr = theme.id === 'bwr';
  /** Vesper and Obsidian: round discs that read the dedicated plate tokens. */
  const hasPlateChrome = theme.id === 'vesper' || theme.id === 'dark-minimal';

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

  const plateIcon = theme.colors.headerIcon;

  /**
   * Cloud mark of the signed-in plate: the shape names the state, the ink
   * follows the theme. Normal sync keeps the plain outline — a tick inside
   * the 18 px cloud smears into its own lower edge. Mono chrome keeps that
   * cloud in plain ink: its accent is the brand red (BWR) or pure black
   * (Swiss), never "all good".
   */
  const syncedColor = isMono ? theme.colors.textPrimary : theme.colors.accent;
  const syncMark =
    syncStatus === 'error'
      ? { Icon: CloudOff, color: theme.colors.danger, opacity: 1 }
      : syncStatus === 'synced' || syncStatus === 'syncing'
        ? { Icon: Cloud, color: syncedColor, opacity: 1 }
        : // Offline, sync switched off or a device-only workspace: muted and
          // stepped back, so a missing cloud never shouts.
          { Icon: CloudOff, color: theme.colors.textMuted, opacity: 0.65 };
  const { Icon: SyncMark, color: syncColor, opacity: syncOpacity } = syncMark;

  return (
    <View style={styles.root}>
      <View style={isLightMinimal ? styles.platePaperFrame : undefined}>
        {isLightMinimal ? (
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.platePaperBackplate}
          />
        ) : null}
        <Pressable
          ref={accountRef}
          onPress={onOpenAccount}
          accessibilityRole="button"
          accessibilityLabel={isSignedIn ? 'Аккаунт и синхронизация' : 'Войти в аккаунт'}
          style={({ pressed }) => [
            styles.side,
            isMono && styles.plateMono,
            isBwr && styles.plateBwr,
            hasPlateChrome && styles.plateFramed,
            pressed && styles.pressed,
          ]}
        >
          {isSignedIn ? (
            <SyncMark size={18} color={syncColor} strokeWidth={2} opacity={syncOpacity} />
          ) : (
            <LogIn size={18} color={theme.colors.textSecondary} strokeWidth={2} />
          )}
        </Pressable>
      </View>

      <Pressable
        onPress={wink}
        accessibilityRole="image"
        accessibilityLabel="Vesper"
        style={styles.brand}
      >
        <VesperLogo variant="wordmark" twinkle={isWinking} />
      </Pressable>

      <View style={isLightMinimal ? styles.platePaperFrame : undefined}>
        {isLightMinimal ? (
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.platePaperBackplate}
          />
        ) : null}
        <Pressable
          ref={settingsRef}
          onPress={onOpenSettings}
          accessibilityRole="button"
          accessibilityLabel="Настройки"
          style={({ pressed }) => [
            styles.side,
            isMono && styles.plateMono,
            isBwr && styles.plateBwr,
            hasPlateChrome && styles.plateFramed,
            pressed && styles.pressed,
          ]}
        >
          <Settings size={18} color={plateIcon} strokeWidth={2} />
        </Pressable>
      </View>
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
    /** Both header plates share one circle, so the header reads symmetric. */
    side: {
      width: 40,
      height: 40,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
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
    /** Vesper and Obsidian: dedicated plate fill with its crisp hairline. */
    plateFramed: {
      borderColor: theme.colors.headerPlateBorder,
      borderTopColor: theme.cardHighlight ?? theme.colors.headerPlateBorder,
      backgroundColor: theme.colors.headerPlate,
      ...glassBackdropFilter(theme, theme.cardBackdropBlur),
    },
    /** Kraft notebook: room for the 2 px solid ink backplate behind a plate. */
    platePaperFrame: {
      position: 'relative',
      paddingRight: PAPER_PLATE_OFFSET,
      paddingBottom: PAPER_PLATE_OFFSET,
    },
    /** Kraft notebook: solid ink duplicate shifted down-right behind a plate. */
    platePaperBackplate: {
      position: 'absolute',
      top: PAPER_PLATE_OFFSET,
      left: PAPER_PLATE_OFFSET,
      right: 0,
      bottom: 0,
      borderRadius: radius.pill,
      backgroundColor: theme.colors.border,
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
