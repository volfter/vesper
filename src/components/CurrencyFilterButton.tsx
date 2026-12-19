import { Check, Coins } from 'lucide-react-native';
import { useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type PressableInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Theme } from '@/theme';
import { MIN_TOUCH, spacing } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import type { Currency } from '@/types';
import { currencySymbol } from '@/utils/format';
import { hapticSelection } from '@/utils/haptics';
import { SelectTrigger } from './SelectTrigger';

/** Smallest comfortable width of the dropdown card. */
const MENU_MIN_WIDTH = 150;

interface CurrencyFilterButtonProps {
  /** `null` lists every record, whatever its currency. */
  value: Currency | null;
  /** Currencies offered by the dropdown, in display order. */
  options: readonly Currency[];
  onChange: (value: Currency | null) => void;
}

/** Where the dropdown card sits, in window coordinates. */
interface MenuAnchor {
  top: number;
  right: number;
  minWidth: number;
  maxHeight: number;
}

interface MenuItem {
  key: string;
  label: string;
  /** `null` for the "all currencies" entry. */
  value: Currency | null;
  selected: boolean;
}

/**
 * Compact currency filter that sits in the search row. The dropdown opens as a
 * `Modal` overlay so the list underneath never shifts, and the card is placed
 * under the button from measured window coordinates, flush with its right edge.
 */
export function CurrencyFilterButton({ value, options, onChange }: CurrencyFilterButtonProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const trigger = useRef<PressableInstance>(null);
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);

  const label = value === null ? 'Валюта' : `${currencySymbol(value)} ${value}`;

  const items: MenuItem[] = [
    { key: 'all', label: 'Все валюты', value: null, selected: value === null },
    ...options.map((currency) => ({
      key: currency,
      label: `${currencySymbol(currency)} ${currency}`,
      value: currency,
      selected: value === currency,
    })),
  ];

  const openMenu = () => {
    const node = trigger.current;
    if (!node) {
      return;
    }
    hapticSelection();
    // Measure before opening: the card has to land on the button, and the
    // records below it must stay exactly where they are.
    node.measureInWindow((x, y, width, height) => {
      const menuHeight = (options.length + 1) * MIN_TOUCH + 2 * spacing.xxs;
      const topFloor = Math.max(insets.top, spacing.sm);
      const bottomGuard = Math.max(insets.bottom, spacing.sm);
      const belowTop = y + height + spacing.xxs;
      const spaceBelow = windowHeight - belowTop - bottomGuard;
      const maxTop = Math.max(topFloor, windowHeight - menuHeight - bottomGuard);
      const rawTop = spaceBelow < menuHeight ? y - menuHeight - spacing.xxs : belowTop;
      const top = Math.min(Math.max(rawTop, topFloor), maxTop);
      setAnchor({
        top,
        right: Math.max(spacing.sm, windowWidth - (x + width)),
        minWidth: Math.max(MENU_MIN_WIDTH, width),
        maxHeight: Math.max(MIN_TOUCH, windowHeight - top - bottomGuard),
      });
    });
  };

  const closeMenu = () => setAnchor(null);

  const select = (next: Currency | null) => {
    hapticSelection();
    onChange(next);
    closeMenu();
  };

  return (
    <>
      <SelectTrigger
        ref={trigger}
        label={label}
        onPress={openMenu}
        expanded={anchor !== null}
        leading={
          /* Idle state names the control: the page has no other currency cue. */
          value === null ? (
            <Coins size={15} color={theme.colors.textSecondary} strokeWidth={2.2} />
          ) : undefined
        }
        accessibilityLabel="Фильтр по валюте"
        accessibilityValue={{ text: value === null ? 'Все валюты' : value }}
      />

      <Modal
        visible={anchor !== null}
        transparent
        animationType="fade"
        onRequestClose={closeMenu}
        statusBarTranslucent
      >
        <Pressable
          style={styles.scrim}
          onPress={closeMenu}
          accessibilityRole="button"
          accessibilityLabel="Закрыть выбор валюты"
        />
        {anchor ? (
          <View
            style={[
              styles.menu,
              {
                top: anchor.top,
                right: anchor.right,
                minWidth: anchor.minWidth,
                maxHeight: anchor.maxHeight,
              },
            ]}
            accessibilityViewIsModal
          >
            <ScrollView
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
            >
              {items.map((item, index) => (
                <Pressable
                  key={item.key}
                  onPress={() => select(item.value)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: item.selected }}
                  accessibilityLabel={item.value === null ? item.label : `Только ${item.label}`}
                  style={({ pressed }) => [
                    styles.menuItem,
                    index === 1 ? styles.menuItemFirstGroup : null,
                    item.selected ? styles.menuItemSelected : null,
                    pressed ? styles.menuItemPressed : null,
                  ]}
                >
                  <Text
                    style={[styles.menuItemLabel, item.selected ? styles.menuItemLabelSelected : null]}
                  >
                    {item.label}
                  </Text>
                  {item.selected ? (
                    <Check
                      size={15}
                      color={
                        theme.id === 'light-minimal'
                          ? theme.colors.textPrimary
                          : theme.colors.accent
                      }
                      strokeWidth={2.6}
                    />
                  ) : null}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}
      </Modal>
    </>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    /** Same dense dim as every sheet: the feed never glares through the menu. */
    scrim: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: theme.colors.overlay,
    },
    menu: {
      position: 'absolute',
      padding: spacing.xxs,
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoInputBorder : theme.colors.glassBorder,
      backgroundColor: theme.variant === 'mono' ? theme.colors.monoSheet : theme.colors.sheetSurface,
      ...theme.shadows.card,
    },
    menuItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.xs + 2,
      borderRadius: theme.controlRadius - 4,
    },
    /** Hairline above the currency group, under "Все валюты". */
    menuItemFirstGroup: {
      marginTop: spacing.xxs,
      borderTopWidth: 1,
      borderTopColor: theme.colors.divider,
    },
    menuItemSelected: {
      backgroundColor: theme.colors.accentSoft,
    },
    menuItemPressed: {
      backgroundColor: theme.colors.surfaceAlt,
    },
    menuItemLabel: {
      fontSize: 13.5,
      fontWeight: '500',
      color: theme.colors.textPrimary,
    },
    menuItemLabelSelected: {
      fontWeight: '700',
    },
  });
