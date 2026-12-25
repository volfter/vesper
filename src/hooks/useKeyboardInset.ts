import { useCallback, useEffect, useState } from 'react';
import { Dimensions, Keyboard, Platform, type LayoutChangeEvent } from 'react-native';

/** Доля высоты хоста, которую шит оставляет свободной над своим верхним краем. */
const TOP_GAP_RATIO = 0.14;

/**
 * Геометрия клавиатуры для нижних шитов (#32/#33). Футер должен сидеть прямо
 * над клавиатурой, а верхний край оставаться на месте, поэтому шит поднимается
 * ровно на `inset`, а не на сырую высоту клавиатуры:
 *
 * - на iOS клавиатура перекрывает окно, так что вся её высота уходит в паддинг;
 * - на Android стоит `softwareKeyboardLayoutMode: "resize"`: система сама
 *   отъедает высоту у хоста, поэтому то, что потерял layout, вычитается — и шит
 *   не поднимается дважды.
 *
 * `onLayout` вешается на хост шита: его высота сразу говорит, сколько места
 * реально съела клавиатура и какой максимальной высоты может быть сам шит.
 */
export function useKeyboardInset() {
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [hostHeight, setHostHeight] = useState(0);
  // Эталонная высота окна без клавиатуры; замеряем, а не предполагаем.
  const [baselineHeight, setBaselineHeight] = useState(() => Dimensions.get('window').height);

  useEffect(() => {
    // iOS отдаёт кадр до анимации, Android — только когда всё устоялось.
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
      // Базовую линию задаёт только проход без клавиатуры, поэтому поворот или
      // изменение размера окна во время набора не сдвигают шит.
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
