import { LinearGradient } from 'expo-linear-gradient';
import { Sparkles } from 'lucide-react-native';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH, radius, sheetFrame, spacing, typography, useResponsive } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticImpactLight, hapticSelection } from '@/utils/haptics';

import { AnimatedDialog } from './AnimatedSheet';

interface OnboardingSheetProps {
  onChooseDemo: () => void;
  onChooseEmpty: () => void;
}

/**
 * First launch instead of silently seeding demo payments (#13). Both choices
 * are explicit, and demo data stays identifiable afterwards.
 */
export function OnboardingSheet({ onChooseDemo, onChooseEmpty }: OnboardingSheetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  const isMono = theme.variant === 'mono';

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent>
      <View style={[styles.overlay, { paddingHorizontal: responsive.gutter }]}>
        <AnimatedDialog
          style={[sheetFrame(responsive), styles.card, isMono ? styles.cardMono : null]}
        >
          <View style={[styles.icon, isMono ? styles.iconMono : null]}>
            <Sparkles
              size={20}
              color={isMono ? theme.colors.monoPlateIcon : theme.colors.accent}
              strokeWidth={2.2}
            />
          </View>
          <Text style={styles.title}>Как начнём?</Text>
          <Text style={styles.text}>
            Можно посмотреть, как всё устроено, на примерах — или сразу начать со своего
            пустого списка. Примеры можно очистить одним нажатием в любой момент.
          </Text>

          <Pressable
            onPress={() => {
              hapticImpactLight();
              onChooseDemo();
            }}
            accessibilityRole="button"
            style={({ pressed }) => [styles.primaryWrap, pressed && styles.pressed]}
          >
            {isMono ? (
              <View style={[styles.primary, styles.primaryMono]}>
                <Text style={styles.primaryText}>Посмотреть на примере</Text>
              </View>
            ) : (
              <LinearGradient
                colors={theme.gradients.accent}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.primary}
              >
                <Text style={styles.primaryText}>Посмотреть на примере</Text>
              </LinearGradient>
            )}
          </Pressable>

          <Pressable
            onPress={() => {
              hapticSelection();
              onChooseEmpty();
            }}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.secondary,
              isMono ? styles.secondaryMono : null,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.secondaryText}>Начать с чистого листа</Text>
          </Pressable>
        </AnimatedDialog>
      </View>
    </Modal>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'center',
      backgroundColor: theme.colors.overlay,
    },
    card: {
      gap: spacing.sm,
      padding: spacing.xl,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: theme.colors.glassBorderStrong,
      backgroundColor: theme.colors.sheetSurface,
      ...theme.shadows.card,
    },
    /** Mono: matte dialog plate with a crisp hairline, no light halo. */
    cardMono: {
      borderRadius: theme.cardRadius,
      borderColor: theme.colors.monoInputBorder,
      backgroundColor: theme.colors.monoSheet,
    },
    icon: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.accentSoft,
      borderWidth: 1,
      borderColor: theme.colors.accentBorder,
    },
    iconMono: {
      borderColor: theme.colors.monoPlateBorder,
      backgroundColor: theme.colors.monoPlate,
    },
    title: {
      ...typography.title,
      fontSize: 22,
      color: theme.colors.textPrimary,
    },
    text: {
      ...typography.body,
      fontSize: 14,
      color: theme.colors.textSecondary,
      marginBottom: spacing.xxs,
    },
    primaryWrap: {
      borderRadius: radius.pill,
      overflow: 'hidden',
      ...theme.shadows.pill,
    },
    primary: {
      minHeight: MIN_TOUCH + 2,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
    },
    /** Mono: solid inverse primary instead of the accent ramp. */
    primaryMono: {
      borderRadius: radius.pill,
      backgroundColor: theme.colors.monoPrimary,
    },
    primaryText: {
      fontSize: 14.5,
      fontWeight: '800',
      color: theme.variant === 'mono' ? theme.colors.monoPrimaryInk : theme.colors.textOnAccent,
    },
    secondary: {
      minHeight: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.colors.glassBorder,
      backgroundColor: theme.colors.inputFill,
    },
    secondaryMono: {
      borderColor: theme.colors.monoInputBorder,
      backgroundColor: theme.colors.monoInput,
    },
    secondaryText: {
      fontSize: 13.5,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    pressed: {
      opacity: 0.75,
    },
  });
