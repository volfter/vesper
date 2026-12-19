import { Pressable, StyleSheet, View } from 'react-native';

import type { Theme } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

interface AppSwitchProps {
  value: boolean;
  onValueChange: (value: boolean) => void;
  accessibilityLabel?: string;
  disabled?: boolean;
  /** `warning` paints the paused state instead of the usual accent. */
  tone?: 'accent' | 'warning';
}

const TRACK_WIDTH = 46;
const TRACK_HEIGHT = 26;
const THUMB_SIZE = 20;
/** Track inset around the knob, so both states share one geometry. */
const TRACK_PADDING = 3;

/**
 * Hand-drawn replacement for the platform `Switch` (#mono). React Native Web
 * ignores `trackColor` and paints the system teal, so the app owns the whole
 * control: one 46×26 track, one 20px knob and the colours of the active theme.
 */
export function AppSwitch({
  value,
  onValueChange,
  accessibilityLabel,
  disabled = false,
  tone = 'accent',
}: AppSwitchProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMono = theme.variant === 'mono';
  const isLightMinimal = theme.id === 'light-minimal';

  const trackOn =
    tone === 'warning'
      ? theme.colors.warning
      : isMono
        ? theme.colors.monoSwitchOn
        : isLightMinimal
          ? theme.colors.textPrimary
          : theme.colors.switchTrackOn;
  const trackColor = value
    ? trackOn
    : isMono
      ? theme.colors.monoSwitchOff
      : theme.colors.switchTrackOff;
  const thumbColor = isMono
    ? value
      ? theme.colors.monoSwitchThumbOn
      : theme.colors.monoSwitchThumbOff
    : isLightMinimal
      ? value
        ? theme.colors.surface
        : theme.colors.switchThumbOff
      : value
        ? theme.colors.switchThumbOn
        : theme.colors.switchThumbOff;

  return (
    <Pressable
      onPress={() => {
        if (disabled) {
          return;
        }
        onValueChange(!value);
      }}
      hitSlop={10}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.hit,
        pressed && !disabled && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <View style={[styles.track, { backgroundColor: trackColor }, value && styles.trackOn]}>
        <View style={[styles.thumb, { backgroundColor: thumbColor }]} />
      </View>
    </Pressable>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    hit: {
      minWidth: TRACK_WIDTH,
      justifyContent: 'center',
    },
    track: {
      width: TRACK_WIDTH,
      height: TRACK_HEIGHT,
      borderRadius: 999,
      padding: TRACK_PADDING,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-start',
    },
    trackOn: {
      justifyContent: 'flex-end',
    },
    thumb: {
      width: THUMB_SIZE,
      height: THUMB_SIZE,
      borderRadius: 999,
      shadowColor: theme.colors.shadow,
      shadowOpacity: theme.variant === 'mono' ? 0 : 0.2,
      shadowRadius: 3,
      shadowOffset: { width: 0, height: 1 },
      elevation: theme.variant === 'mono' ? 0 : 2,
    },
    pressed: {
      opacity: 0.8,
    },
    disabled: {
      opacity: 0.45,
    },
  });
