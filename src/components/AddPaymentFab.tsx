import { Plus } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Theme } from '@/theme';
import { radius, spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticImpactLight } from '@/utils/haptics';

interface AddPaymentFabProps {
  /** Short press: a one-off charge. */
  onPress: () => void;
  /** Long press: a recurring payment. */
  onLongPress: () => void;
}

/**
 * Floating tactile "+" pinned to the bottom-right corner: a graphite disc
 * (`#181A1F`) with a hairline outline and a plain white glyph. A tap starts a
 * one-off payment, holding the button starts a recurring one.
 */
export function AddPaymentFab({ onPress, onLongPress }: AddPaymentFabProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[styles.wrap, { bottom: Math.max(insets.bottom, spacing.md) + spacing.sm }]}
      pointerEvents="box-none"
    >
      <Pressable
        onPress={() => {
          hapticImpactLight();
          onPress();
        }}
        onLongPress={() => {
          hapticImpactLight();
          onLongPress();
        }}
        delayLongPress={320}
        accessibilityRole="button"
        accessibilityLabel="Добавить платёж"
        accessibilityHint="Нажмите для разового платежа, удерживайте для повторяющегося"
        style={({ pressed }) => [styles.fab, pressed && styles.pressed]}
      >
        <Plus
          size={24}
          color={theme.isDark ? '#FFFFFF' : theme.colors.textPrimary}
          strokeWidth={2.6}
        />
      </Pressable>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    wrap: {
      position: 'absolute',
      right: spacing.lg,
      alignItems: 'flex-end',
    },
    fab: {
      width: 56,
      height: 56,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.fabBorder,
      backgroundColor: theme.colors.fabSurface,
      shadowColor: theme.colors.shadow,
      shadowOpacity: 0.45,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 8 },
      elevation: 8,
    },
    pressed: {
      backgroundColor: theme.colors.glassStrong,
    },
  });
