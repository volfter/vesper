import { useCallback, useEffect, useState } from 'react';
import { Platform, type ScrollViewInstance } from 'react-native';

/** Axis the container scrolls along; the wheel mapping only applies horizontally. */
export type WebScrollEnhancementMode = 'horizontal' | 'vertical';

/** Movement before a mouse press becomes a drag, so taps and clicks still land. */
const DRAG_THRESHOLD = 5;

interface DomScrollable extends HTMLElement {
  scrollLeft: number;
  scrollTop: number;
  scrollWidth: number;
  scrollHeight: number;
  clientWidth: number;
  clientHeight: number;
}

interface ScrollViewDomHandle {
  getScrollableNode?: () => unknown;
  getNativeScrollRef?: () => unknown;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Resolves the DOM node that actually scrolls behind a react-native-web
 * ScrollView ref. Native nodes and test renderers have no DOM counterpart.
 */
function resolveScrollableNode(instance: unknown): DomScrollable | null {
  if (instance === null || instance === undefined || typeof HTMLElement === 'undefined') {
    return null;
  }
  if (instance instanceof HTMLElement) {
    return instance as DomScrollable;
  }
  const handle = instance as ScrollViewDomHandle;
  try {
    const node =
      (typeof handle.getScrollableNode === 'function' ? handle.getScrollableNode() : null) ??
      (typeof handle.getNativeScrollRef === 'function' ? handle.getNativeScrollRef() : null);
    return node instanceof HTMLElement ? (node as DomScrollable) : null;
  } catch {
    return null;
  }
}

/**
 * Desktop-web scrolling helpers (no-op on iOS/Android): horizontal strips map
 * the vertical mouse wheel to `scrollLeft`, and any scrollable container can be
 * dragged with the mouse. A 5 px threshold keeps clicks and taps intact, and a
 * drag only suppresses the click it actually produced.
 */
export function useWebScrollEnhancements(
  mode: WebScrollEnhancementMode,
): (instance: ScrollViewInstance | null) => void {
  const [node, setNode] = useState<DomScrollable | null>(null);

  const setRef = useCallback((instance: ScrollViewInstance | null) => {
    if (Platform.OS !== 'web') {
      return;
    }
    setNode(instance === null ? null : resolveScrollableNode(instance));
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || node === null || typeof window === 'undefined') {
      return;
    }
    const element = node;
    const horizontal = mode === 'horizontal';

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.deltaX !== 0 || event.deltaY === 0) {
        return;
      }
      const maxScroll = element.scrollWidth - element.clientWidth;
      if (maxScroll <= 0) {
        return;
      }
      const unit =
        event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientWidth : 1;
      const delta = event.deltaY * unit;
      // Only take the wheel when the strip can still move that way.
      if (delta > 0 ? element.scrollLeft >= maxScroll - 0.5 : element.scrollLeft <= 0.5) {
        return;
      }
      event.preventDefault();
      element.scrollLeft = clamp(element.scrollLeft + delta, 0, maxScroll);
    };

    let dragging = false;
    let startX = 0;
    let startY = 0;
    let startLeft = 0;
    let startTop = 0;
    let previousUserSelect = '';
    let previousCursor = '';
    let suppressClick: ((event: MouseEvent) => void) | null = null;
    let suppressTimer: ReturnType<typeof setTimeout> | null = null;

    const onMouseMove = (event: MouseEvent) => {
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;
      if (!dragging) {
        if (Math.hypot(dx, dy) <= DRAG_THRESHOLD) {
          return;
        }
        dragging = true;
        previousUserSelect = document.body.style.userSelect;
        previousCursor = element.style.cursor;
        document.body.style.userSelect = 'none';
        element.style.userSelect = 'none';
        element.style.cursor = 'grabbing';
      }
      event.preventDefault();
      if (horizontal) {
        const maxScroll = element.scrollWidth - element.clientWidth;
        element.scrollLeft = clamp(startLeft - dx, 0, maxScroll);
      } else {
        const maxScroll = element.scrollHeight - element.clientHeight;
        element.scrollTop = clamp(startTop - dy, 0, maxScroll);
      }
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      if (!dragging) {
        return;
      }
      dragging = false;
      document.body.style.userSelect = previousUserSelect;
      element.style.userSelect = '';
      element.style.cursor = previousCursor;
      // A drag that ends over a Pressable should not activate it as a click.
      const clickHandler = (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
      };
      suppressClick = clickHandler;
      window.addEventListener('click', clickHandler, true);
      if (suppressTimer !== null) {
        clearTimeout(suppressTimer);
      }
      suppressTimer = setTimeout(() => {
        window.removeEventListener('click', clickHandler, true);
        if (suppressClick === clickHandler) {
          suppressClick = null;
        }
        suppressTimer = null;
      }, 0);
    };

    const onMouseDown = (event: MouseEvent) => {
      if (event.button !== 0) {
        return;
      }
      const maxScroll = horizontal
        ? element.scrollWidth - element.clientWidth
        : element.scrollHeight - element.clientHeight;
      if (maxScroll <= 0) {
        return;
      }
      startX = event.clientX;
      startY = event.clientY;
      startLeft = element.scrollLeft;
      startTop = element.scrollTop;
      dragging = false;
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    };

    if (horizontal) {
      element.addEventListener('wheel', onWheel, { passive: false });
    }
    element.addEventListener('mousedown', onMouseDown);

    return () => {
      if (horizontal) {
        element.removeEventListener('wheel', onWheel);
      }
      element.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      if (suppressClick !== null) {
        window.removeEventListener('click', suppressClick, true);
      }
      if (suppressTimer !== null) {
        clearTimeout(suppressTimer);
      }
      if (dragging) {
        document.body.style.userSelect = previousUserSelect;
        element.style.userSelect = '';
        element.style.cursor = previousCursor;
      }
    };
  }, [mode, node]);

  return setRef;
}
