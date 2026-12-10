import { useCallback, useEffect } from 'react';
import { Platform } from 'react-native';

import {
  closeOpenSwipeRow,
  consumeSwipeActionTouch,
  getOpenSwipeRowId,
  swipeRowHostId,
} from '@/lib/swipeRows';

/**
 * Folds an opened swipe row the moment a press starts outside its actions
 * (#31). A row only closes on its own tap, on scroll and on another row's
 * drag, which leaves the empty margins beside the centred column, the header
 * and the stats cards unable to fold it back.
 *
 * Web listens on the document in the capture phase, so a click in the empty
 * fields beside the column counts too, and the row's own container is looked
 * up by id to keep the action pills working. Native bubbles the touch through
 * the screen root and relies on the panels marking their own press.
 */
export function useSwipeRowOutsideClose(): () => void {
  useEffect(() => {
    if (Platform.OS !== 'web') {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      const openRowId = getOpenSwipeRowId();
      if (openRowId === null) {
        return;
      }
      const target = event.target;
      const host = document.getElementById(swipeRowHostId(openRowId));
      /* A press inside the opened row belongs to the row: its panels act and
         its strip folds itself. Anything else is an outside press. */
      if (host !== null && target instanceof Node && host.contains(target)) {
        return;
      }
      closeOpenSwipeRow();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, []);

  return useCallback(() => {
    if (Platform.OS === 'web') {
      /* The document listener above already covers web. */
      return;
    }
    if (consumeSwipeActionTouch()) {
      return;
    }
    closeOpenSwipeRow();
  }, []);
}
