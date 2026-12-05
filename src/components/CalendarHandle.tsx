import { ChevronDown } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Theme } from '@/theme';
import { MIN_TOUCH } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

import { DashedDivider } from './DashedDivider';

interface CalendarHandleProps {
  expanded: boolean;
  onToggle: () => void;
}

/**
 * Drawer handle drawn straight on the screen: a dotted rule whose dashes fade
 * into the middle, with the chevron resting exactly on the centre of the line.
 */
export function CalendarHandle({ expanded, onToggle }: CalendarHandleProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <Pressable
      onPress={() => {
        hapticSelection();
        onToggle();
      }}
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      accessibilityLabel={expanded ? 'Свернуть календарь' : 'Развернуть календарь месяца'}
      accessibilityHint="Нажмите, чтобы показать или скрыть месяц"
      style={({ pressed }) => [styles.hit, pressed && styles.pressed]}
    >
      <View style={styles.line}>
        <DashedDivider fade />
      </View>
      <View style={styles.chevronRow} pointerEvents="none">
        <View style={[styles.chevronBadge, expanded && styles.chevronOpen]}>
          <ChevronDown
            size={15}
            color={expanded ? theme.colors.accent : theme.colors.textSecondary}
            strokeWidth={2.8}
          />
        </View>
      </View>
    </Pressable>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    hit: {
      minHeight: MIN_TOUCH,
      justifyContent: 'center',
    },
    pressed: {
      opacity: 0.65,
    },
    line: {
      justifyContent: 'center',
    },
    chevronRow: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /** Masks the fading dashes under the glyph — same tone as the screen. */
    chevronBadge: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
      paddingVertical: 1,
      backgroundColor: theme.colors.background,
    },
    chevronOpen: {
      transform: [{ rotate: '180deg' }],
    },
  });
