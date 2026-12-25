import { useCallback, useEffect, useState } from 'react';
import { Platform, type ScrollViewInstance } from 'react-native';

/** Ось, по которой скроллится контейнер; маппинг колеса работает только по горизонтали. */
export type WebScrollEnhancementMode = 'horizontal' | 'vertical';

/** Сдвиг до того, как нажатие мыши станет драгом, чтобы тапы и клики всё ещё срабатывали. */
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
 * Находит DOM-узел, который реально скроллится за рефом ScrollView из
 * react-native-web. У нативных узлов и тестовых рендереров DOM-двойника нет.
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
 * Помощники скролла для десктопного веба (на iOS/Android — пустышка):
 * горизонтальные ленты переводят вертикальное колесо мыши в `scrollLeft`, а
 * любой скроллящийся контейнер можно тащить мышью. Порог в 5 px сохраняет
 * клики и тапы, а драг подавляет только тот клик, который сам же и породил.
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
      // Берём колесо только тогда, когда лента ещё может двигаться в эту сторону.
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
      // Драг, закончившийся над Pressable, не должен активировать его как клик.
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
