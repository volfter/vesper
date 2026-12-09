import { useCallback, useEffect, useState } from 'react';
import { Dimensions, Keyboard, Platform, type LayoutChangeEvent } from 'react-native';

/** Share of the host the sheet leaves free above its top edge. */
const TOP_GAP_RATIO = 0.14;

/**
 * Keyboard geometry for the bottom sheets (#32/#33). The footer must sit right
 * above the keyboard while the top edge stays put, so the sheet is lifted by
 * `inset` and never by the raw keyboard height alone:
 *
 * - iOS overlays the window, so the whole keyboard height is padding;
 * - Android runs with `softwareKeyboardLayoutMode: "resize"`, which already
 *   takes the keyboard away from the host, so whatever the layout lost is
 *   subtracted and the sheet is never lifted twice.
 *
 * `onLayout` is meant for the sheet host: its height tells both how much room
 * the keyboard actually ate and how tall the sheet may be.
 */
export function useKeyboardInset() {
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [hostHeight, setHostHeight] = useState(0);
  // Reference height of a keyboard-free window; measured, not assumed.
  const [baselineHeight, setBaselineHeight] = useState(() => Dimensions.get('window').height);

  useEffect(() => {
    // iOS reports the frame before it animates, Android only once it settled.
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (event) => {
      setKeyboardHeight(event.endCoordinates.height);
    });
    const hide = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { height } = event.nativeEvent.layout;
      setHostHeight(height);
      // Only a keyboard-free pass redefines the baseline, so rotation or a
      // resized window during typing never makes the sheet drift.
      if (keyboardHeight === 0) {
        setBaselineHeight(height);
      }
    },
    [keyboardHeight],
  );

  const heightLost =
    keyboardHeight === 0 ? 0 : Math.max(0, baselineHeight - hostHeight);
  const inset = keyboardHeight === 0 ? 0 : Math.max(0, keyboardHeight - heightLost);
  const topGap = Math.round(baselineHeight * TOP_GAP_RATIO);

  return { inset, topGap, onLayout };
}
