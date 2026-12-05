import { ArrowDownLeft, CalendarSync, Plus, Receipt, Repeat } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Theme } from '@/theme';
import { radius, spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { PaymentKind, RepeatMode } from '@/types';
import { hapticImpactLight, hapticSelection } from '@/utils/haptics';

/** What the dial picked: the form and its starting schedule. */
export interface AddEntryChoice {
  kind: PaymentKind;
  repeat: RepeatMode;
}

type EntryIcon = typeof Receipt;

interface EntryOption extends AddEntryChoice {
  title: string;
  icon: EntryIcon;
}

const OPTIONS: readonly EntryOption[] = [
  { kind: 'expense', repeat: 'once', title: 'Разовый платёж', icon: Receipt },
  { kind: 'expense', repeat: 'recurring', title: 'Повторяющийся платёж', icon: Repeat },
  { kind: 'income', repeat: 'once', title: 'Разовое поступление', icon: ArrowDownLeft },
  { kind: 'income', repeat: 'recurring', title: 'Повторяющееся поступление', icon: CalendarSync },
];

interface AddEntryFabProps {
  onSelect: (choice: AddEntryChoice) => void;
}

/**
 * Speed dial in the bottom-right corner: the "+" turns 45° into a cross and
 * four mini circles rise above it, each with a compact dark label on its left.
 * The scrim only dims the screen — tapping it or any option folds the dial.
 */
export function AddEntryFab({ onSelect }: AddEntryFabProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();

  const [isOpen, setOpen] = useState(false);
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(progress, {
      toValue: isOpen ? 1 : 0,
      duration: 190,
      useNativeDriver: true,
    }).start();
  }, [isOpen, progress]);

  const rotation = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '45deg'],
  });

  const toggle = () => {
    hapticImpactLight();
    setOpen((current) => !current);
  };

  const pick = (option: EntryOption) => {
    hapticSelection();
    setOpen(false);
    onSelect({ kind: option.kind, repeat: option.repeat });
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View
        style={[StyleSheet.absoluteFill, { opacity: progress }]}
        pointerEvents={isOpen ? 'auto' : 'none'}
      >
        <Pressable
          style={[StyleSheet.absoluteFill, styles.scrim]}
          onPress={() => setOpen(false)}
          accessibilityRole="button"
          accessibilityLabel="Закрыть меню добавления"
        />
      </Animated.View>

      <View
        style={[styles.dial, { bottom: Math.max(insets.bottom, spacing.md) + spacing.sm }]}
        pointerEvents="box-none"
      >
        <Animated.View
          style={[styles.stack, { opacity: progress }]}
          pointerEvents={isOpen ? 'auto' : 'none'}
        >
          {OPTIONS.map((option, index) => {
            const isIncome = option.kind === 'income';
            const Icon = option.icon;
            // The top option rises the farthest, so the fan unfolds upwards.
            const offset = 16 + (OPTIONS.length - 1 - index) * 6;
            return (
              <Animated.View
                key={`${option.kind}-${option.repeat}`}
                style={[
                  styles.optionRow,
                  {
                    transform: [
                      {
                        translateY: progress.interpolate({
                          inputRange: [0, 1],
                          outputRange: [offset, 0],
                        }),
                      },
                    ],
                  },
                ]}
              >
                <View style={styles.labelPill}>
                  <Text style={styles.labelText} numberOfLines={1}>
                    {option.title}
                  </Text>
                </View>
                <Pressable
                  onPress={() => pick(option)}
                  accessibilityRole="button"
                  accessibilityLabel={option.title}
                  style={({ pressed }) => [styles.optionButton, pressed && styles.optionPressed]}
                >
                  <Icon
                    size={18}
                    color={isIncome ? theme.colors.emerald : theme.colors.accent}
                    strokeWidth={2.2}
                  />
                </Pressable>
              </Animated.View>
            );
          })}
        </Animated.View>

        <Animated.View style={{ transform: [{ rotate: rotation }] }}>
          <Pressable
            onPress={toggle}
            accessibilityRole="button"
            accessibilityState={{ expanded: isOpen }}
            accessibilityLabel={isOpen ? 'Закрыть меню добавления' : 'Добавить запись'}
            accessibilityHint="Платёж или поступление"
            style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
          >
            <Plus
              size={24}
              color={theme.isDark ? '#FFFFFF' : theme.colors.textPrimary}
              strokeWidth={2.6}
            />
          </Pressable>
        </Animated.View>
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    scrim: {
      backgroundColor: theme.isDark ? 'rgba(5, 6, 8, 0.45)' : 'rgba(18, 20, 26, 0.18)',
    },
    dial: {
      position: 'absolute',
      right: spacing.lg,
      alignItems: 'flex-end',
    },
    stack: {
      alignItems: 'flex-end',
      gap: 10,
      paddingBottom: spacing.sm,
    },
    optionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    /** Dark compact caption; the circle on the right carries the icon. */
    labelPill: {
      maxWidth: 220,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.isDark ? '#0F1013' : theme.colors.glass,
    },
    labelText: {
      fontSize: 11.5,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    optionButton: {
      width: 44,
      height: 44,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
      shadowColor: theme.colors.shadow,
      shadowOpacity: 0.3,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
      elevation: 4,
    },
    optionPressed: {
      backgroundColor: theme.colors.glassStrong,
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
    fabPressed: {
      backgroundColor: theme.colors.glassStrong,
    },
  });
