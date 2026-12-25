import { useCallback, useEffect } from 'react';
import { Platform } from 'react-native';

import {
  closeOpenSwipeRow,
  consumeSwipeActionTouch,
  getOpenSwipeRowId,
  swipeRowHostId,
} from '@/lib/swipeRows';

/**
 * Сворачивает открытую свайп-строку в момент нажатия за пределами её кнопок
 * (#31). Строка сама закрывается только по своему тапу, при скролле и при
 * драге другой строки — поэтому пустые поля рядом с колонкой, шапка и карточки
 * статистики не могли её свернуть.
 *
 * Веб слушает document в фазе capture, так что клик по пустым полям рядом с
 * колонкой тоже считается, а контейнер строки ищется по id, чтобы кнопки
 * действий продолжали работать. Натив пробрасывает касание через корень
 * экрана и полагается на то, что панели сами помечают своё нажатие.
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
      /* Нажатие внутри открытой строки принадлежит самой строке: панели
         действуют, а полоса сворачивается сама. Всё остальное — нажатие снаружи. */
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
      /* Веб уже покрыт слушателем на document выше. */
      return;
    }
    if (consumeSwipeActionTouch()) {
      return;
    }
    closeOpenSwipeRow();
  }, []);
}
