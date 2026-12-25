import { Cloud, CloudOff, LogIn, Settings } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { HintTarget } from '@/components/OnboardingTour';
import { VesperLogo } from '@/components/VesperLogo';
import type { SyncStatus } from '@/hooks/usePaymentSync';
import type { Theme } from '@/theme';
import { spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

import { AppIconButton } from './AppIconButton';

/** Длительность однократного подмигивания при тапе по вордмарку. */
const WINK_MS = 1300;

interface AppHeaderProps {
  /** Гостевые плашки показывают стрелку входа, вошедшие — состояние облака. */
  isSignedIn: boolean;
  /** Состояние облака вошедшего аккаунта (#7); для гостя игнорируется. */
  syncStatus?: SyncStatus;
  /** Открывает экран аккаунта: вход, синхронизация и общий доступ (#40). */
  onOpenAccount: () => void;
  /** Открывает экран настроек приложения: темы, напоминания, данные (#40). */
  onOpenSettings: () => void;
  /** Место подсказок: плашка аккаунта слева. */
  accountRef?: HintTarget;
  /** Место подсказок: шестерёнка настроек справа. */
  settingsRef?: HintTarget;
}

/**
 * Шапка в стиле ленты: аккаунт слева, вордмарк Vesper посередине и
 * шестерёнка настроек справа. Две стороны — отдельные пункты назначения (#40):
 * плашка аккаунта никогда не открывает настройки, а шестерёнка — аккаунт.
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
  /** Крафтовый блокнот: кремовой плашке нужны чернила, а не бледно-синий, для облака. */
  const isLightMinimal = theme.id === 'light-minimal';

  // Вордмарк остаётся на месте; тап лишь запускает одно короткое подмигивание звёзд.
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
   * Значок облака на плашке вошедшего: форма называет состояние, чернила
   * следуют теме. Обычная синхронизация держит простой контур — галочка внутри
   * облака 18 px размазывается по его нижнему краю. Моно-хром держит это
   * облако простыми чернилами: его акцент — фирменный красный (BWR) или
   * чистый чёрный (швейцарская), никогда «всё хорошо». Крафт держит чёткие
   * чернила на кремовой плашке, где бледно-синий акцент почти не читается.
   */
  const syncedColor =
    isMono || isLightMinimal ? theme.colors.textPrimary : theme.colors.accent;
  const syncMark =
    syncStatus === 'error'
      ? { Icon: CloudOff, color: theme.colors.danger, opacity: 1 }
      : syncStatus === 'synced' || syncStatus === 'syncing'
        ? { Icon: Cloud, color: syncedColor, opacity: 1 }
        : // Офлайн, синхронизация выключена или воркспейс только для этого устройства: приглушено и
          // отступает назад, чтобы отсутствие облака никогда не кричало.
          { Icon: CloudOff, color: theme.colors.textMuted, opacity: 0.65 };
  const { Icon: SyncMark, color: syncColor, opacity: syncOpacity } = syncMark;

  return (
    <View style={styles.root}>
      <AppIconButton
        ref={accountRef}
        onPress={onOpenAccount}
        accessibilityLabel={isSignedIn ? 'Аккаунт и синхронизация' : 'Войти в аккаунт'}
        size={40}
        shape="circle"
        icon={
          isSignedIn ? (
            <SyncMark size={18} color={syncColor} strokeWidth={2} opacity={syncOpacity} />
          ) : (
            <LogIn size={18} color={theme.colors.textSecondary} strokeWidth={2} />
          )
        }
      />

      <Pressable
        onPress={wink}
        accessibilityRole="image"
        accessibilityLabel="Vesper"
        style={styles.brand}
      >
        <VesperLogo variant="wordmark" twinkle={isWinking} />
      </Pressable>

      <AppIconButton
        ref={settingsRef}
        onPress={onOpenSettings}
        accessibilityLabel="Настройки"
        size={40}
        shape="circle"
        icon={<Settings size={18} color={plateIcon} strokeWidth={2} />}
      />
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
    brand: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
    },
  });
