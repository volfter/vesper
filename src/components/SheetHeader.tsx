import { X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import type { Theme } from '@/theme';
import { radius, spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

import { SheetTitle } from './SheetTitle';

interface SheetHeaderProps {
  title: string;
  /** Optional quiet line under the heading. */
  subtitle?: string;
  /** Optional small line above the heading. */
  overline?: string;
  onClose: () => void;
  /** Extra actions rendered left of the close plate, e.g. `<SheetHelpButton />`. */
  actions?: ReactNode;
  /** Accessible name of the close plate; "Закрыть" by default. */
  closeLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * One header for every sheet: auto-shrinking title, optional subtitle, any
 * extra action plates and the shared 36×36 pill close button.
 */
export function SheetHeader({
  title,
  subtitle,
  overline,
  onClose,
  actions,
  closeLabel = 'Закрыть',
  style,
}: SheetHeaderProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <View style={[styles.header, style]}>
      <SheetTitle text={title} subtitle={subtitle} overline={overline} />
      {actions ? <View style={styles.actions}>{actions}</View> : null}
      <Pressable
        onPress={onClose}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={closeLabel}
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}
      >
        <X size={18} color={theme.colors.textSecondary} strokeWidth={2.4} />
      </Pressable>
    </View>
  );
}

interface SheetHelpButtonProps {
  onPress: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

/** Round «?» next to a sheet's close plate: same 36×36 plate, quiet chrome. */
export function SheetHelpButton({
  onPress,
  accessibilityLabel = 'Справка',
  accessibilityHint,
}: SheetHelpButtonProps) {
  const styles = useThemedStyles(createStyles);

  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [styles.help, pressed && styles.pressed]}
    >
      <Text style={styles.helpText}>?</Text>
    </Pressable>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexShrink: 0,
    },
    close: {
      width: 36,
      height: 36,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
      flexShrink: 0,
    },
    help: {
      width: 36,
      height: 36,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
      flexShrink: 0,
    },
    helpText: {
      fontSize: 15,
      fontWeight: '800',
      lineHeight: 18,
      color: theme.colors.textSecondary,
    },
    pressed: {
      opacity: 0.7,
    },
  });
