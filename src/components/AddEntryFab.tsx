import { ArrowDownLeft, CalendarSync, Plus, Receipt, Repeat } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Theme } from '@/theme';
import { MIN_TOUCH, MOTION_DURATION, MOTION_EASING, radius, spacing, useResponsive } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { PaymentKind, RepeatMode } from '@/types';
import { hapticImpactLight, hapticSelection } from '@/utils/haptics';

import type { HintTarget } from './OnboardingTour';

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
  /** Spot of the «?» badge: the floating «+» disc itself. */
  fabRef?: HintTarget;
}

/**
 * Speed dial in the bottom-right corner: the "+" turns 45° into a cross and
 * four mini circles rise above it, each with a compact dark label on its left.
 * The same dense scrim as every sheet dims the screen — tapping it or any
 * option folds the dial.
 */
export function AddEntryFab({ onSelect, fabRef }: AddEntryFabProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const responsive = useResponsive();
  const isMono = theme.variant === 'mono';
  /** Kraft notebook: dark ink icons over the cream circles. */
  const isLightMinimal = theme.id === 'light-minimal';
  /** Vesper: the amber-gold disc with the deep night cross on top. */
  const isVesper = theme.id === 'vesper';

  const [isOpen, setOpen] = useState(false);
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: isOpen ? 1 : 0,
      duration: MOTION_DURATION.reveal,
      easing: MOTION_EASING,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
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
        accessibilityElementsHidden={!isOpen}
        importantForAccessibility={isOpen ? 'auto' : 'no-hide-descendants'}
      >
        <Pressable
          style={[StyleSheet.absoluteFill, styles.scrim]}
          onPress={() => setOpen(false)}
          accessibilityRole="button"
          accessibilityLabel="Закрыть меню добавления"
        />
      </Animated.View>

      <View
        style={[
          styles.dial,
          {
            right: responsive.columnInset + responsive.gutter,
            bottom: Math.max(insets.bottom, spacing.md) + spacing.sm,
          },
        ]}
        pointerEvents="box-none"
      >
        <Animated.View
          style={[styles.stack, { opacity: progress }]}
          pointerEvents={isOpen ? 'auto' : 'none'}
          accessibilityElementsHidden={!isOpen}
          importantForAccessibility={isOpen ? 'auto' : 'no-hide-descendants'}
        >
          {OPTIONS.map((option, index) => {
            const isIncome = option.kind === 'income';
            const Icon = option.icon;
            // The top option rises the farthest, so the fan unfolds upwards.
            const offset = 16 + (OPTIONS.length - 1 - index) * 6;
            return (
              <Animated.View
                key={`${option.kind}-${option.repeat}`}
                style={{
                  transform: [
                    {
                      translateY: progress.interpolate({
                        inputRange: [0, 1],
                        outputRange: [offset, 0],
                      }),
                    },
                  ],
                }}
              >
                <Pressable
                  onPress={() => pick(option)}
                  accessibilityRole="button"
                  accessibilityLabel={option.title}
                  style={({ pressed }) => [styles.optionRow, pressed && styles.optionRowPressed]}
                >
                  {({ pressed }) => (
                    <>
                      <View
                        style={[
                          styles.labelPill,
                          isMono ? styles.labelPillMono : null,
                          pressed && styles.labelPillPressed,
                        ]}
                      >
                        <Text style={styles.labelText} numberOfLines={1}>
                          {option.title}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.optionButton,
                          isMono ? styles.optionButtonMono : null,
                          pressed && styles.optionPressed,
                        ]}
                      >
                        <Icon
                          size={18}
                          color={
                            isMono
                              ? theme.colors.monoPlateIcon
                              : isLightMinimal
                                ? theme.colors.textPrimary
                                : isIncome
                                  ? theme.colors.emerald
                                  : theme.colors.accent
                          }
                          strokeWidth={isMono ? 2 : 2.2}
                        />
                      </View>
                    </>
                  )}
                </Pressable>
              </Animated.View>
            );
          })}
        </Animated.View>

        <Animated.View style={{ transform: [{ rotate: rotation }] }}>
          <Pressable
            ref={fabRef}
            onPress={toggle}
            accessibilityRole="button"
            accessibilityState={{ expanded: isOpen }}
            accessibilityLabel={isOpen ? 'Закрыть меню добавления' : 'Добавить запись'}
            accessibilityHint="Платёж или поступление"
            style={({ pressed }) => [
              styles.fab,
              isMono ? styles.fabMono : null,
              isVesper ? styles.fabVesper : null,
              pressed && (isMono || isVesper ? styles.fabPressedMono : styles.fabPressed),
            ]}
          >
            <Plus
              size={24}
              color={
                isMono
                  ? theme.colors.monoPrimaryInk
                  : isVesper
                    ? theme.colors.textOnAccent
                    : theme.colors.textPrimary
              }
              strokeWidth={isMono ? 2.4 : 2.6}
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
      backgroundColor: theme.colors.overlay,
    },
    dial: {
      position: 'absolute',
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
      minHeight: MIN_TOUCH,
    },
    optionRowPressed: {
      opacity: 0.92,
    },
    /** Dark compact caption; the circle on the right carries the icon. */
    labelPill: {
      maxWidth: 220,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.glass,
    },
    labelPillPressed: {
      borderColor: theme.colors.glassBorderStrong,
      backgroundColor: theme.colors.glassStrong,
    },
    /** Mono: the caption is a graphite plate with a crisp hairline. */
    labelPillMono: {
      borderColor: theme.colors.monoPlateBorder,
      backgroundColor: theme.colors.monoPlate,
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
    optionButtonMono: {
      borderColor: theme.colors.monoPlateBorder,
      backgroundColor: theme.colors.monoPlate,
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
    /** Mono: the dial anchor is the inverse primary — white on OLED black. */
    fabMono: {
      borderColor: theme.colors.monoPrimary,
      backgroundColor: theme.colors.monoPrimary,
      shadowOpacity: 0,
      elevation: 0,
    },
    fabPressedMono: {
      opacity: 0.78,
    },
    /** Vesper: the one amber-gold control of the screen, wrapped in its halo. */
    fabVesper: {
      borderColor: theme.colors.accent,
      backgroundColor: theme.colors.accent,
      shadowColor: theme.colors.accent,
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.5,
      shadowRadius: 16,
      ...(theme.accentGlow !== null ? { boxShadow: `0 6px 22px ${theme.accentGlow}` } : {}),
    },
  });
