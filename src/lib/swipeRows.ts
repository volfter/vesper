/**
 * Координация свайпаемых строк платежей (#31). Открытой может оставаться
 * только одна строка ленты: начало перетаскивания другой сворачивает
 * предыдущую, лента закрывает открытую строку, как только начинает скроллиться,
 * и любой тап снаружи открытых действий тоже её сворачивает. Строки сами
 * регистрируют свой `close`, так что реестру не нужно знать внутренности жестов.
 */

type RowCloser = () => void;

/** Сколько времени нажатие на панель остаётся помеченным для закрытия снаружи (#31). */
const ACTION_TOUCH_WINDOW = 300;

const closers = new Map<string, RowCloser>();
let openRowId: string | null = null;
/** Когда кнопка действия в открытой панели начала своё нажатие. */
let actionTouchAt = 0;

/** DOM-id свайп-контейнера строки; веб-закрытие снаружи ищет его. */
export function swipeRowHostId(id: string): string {
  return `swipe-row-${id}`;
}

/** Строка, чья панель закреплена открытой; `null`, когда все полосы свёрнуты. */
export function getOpenSwipeRowId(): string | null {
  return openRowId;
}

/** Кнопка действия начала нажатие: закрытие снаружи не должно его съесть (#31). */
export function noteSwipeActionTouch(): void {
  actionTouchAt = Date.now();
}

/**
 * Читает и сбрасывает метку нажатия действия. Корневой обработчик срабатывает
 * сразу после touch start панели, так что короткого окна хватает; метка,
 * которая так и не дошла до корня, истекает сама, не проглатывая следующее нажатие.
 */
export function consumeSwipeActionTouch(): boolean {
  const hit = Date.now() - actionTouchAt < ACTION_TOUCH_WINDOW;
  actionTouchAt = 0;
  return hit;
}

/** Регистрирует строку; возвращённая функция снимает регистрацию при размонтировании. */
export function registerSwipeRow(id: string, close: RowCloser): () => void {
  closers.set(id, close);
  return () => {
    closers.delete(id);
    if (openRowId === id) {
      openRowId = null;
    }
  };
}

/** Сворачивает все остальные строки и запоминает эту как открытую. */
export function noteSwipeRowOpened(id: string): void {
  if (openRowId === id) {
    return;
  }
  closeOpenSwipeRow();
  openRowId = id;
}

/** Строка свернулась сама: ленте больше нечего закрывать. */
export function noteSwipeRowClosed(id: string): void {
  if (openRowId === id) {
    openRowId = null;
  }
}

/** Закрывает открытую строку, если она есть; используется, когда лента начинает скроллиться или нажатие пришлось снаружи открытых действий. */
export function closeOpenSwipeRow(): void {
  if (openRowId === null) {
    return;
  }
  const id = openRowId;
  openRowId = null;
  closers.get(id)?.();
}
