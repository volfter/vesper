/**
 * Coordination of the swipeable payment rows (#31). Only one row of the feed
 * may stay open: starting a drag on another row folds the previous one, the
 * feed closes the open row as soon as it starts scrolling, and any press that
 * starts outside the opened actions folds it too. Rows register their own
 * `close` so the registry never has to know about gesture internals.
 */

type RowCloser = () => void;

/** How long a panel press stays marked for the outside close (#31). */
const ACTION_TOUCH_WINDOW = 300;

const closers = new Map<string, RowCloser>();
let openRowId: string | null = null;
/** When an action pill of an opened panel started its own press. */
let actionTouchAt = 0;

/** DOM id of a row's swipe container; the web outside-close looks it up. */
export function swipeRowHostId(id: string): string {
  return `swipe-row-${id}`;
}

/** The row whose panel is pinned open, `null` when every strip is folded. */
export function getOpenSwipeRowId(): string | null {
  return openRowId;
}

/** An action pill started a press: the outside close must not eat it (#31). */
export function noteSwipeActionTouch(): void {
  actionTouchAt = Date.now();
}

/**
 * Reads and clears the action-press mark. The root handler runs right after
 * the panel's own touch start, so a short window is enough; a mark that never
 * reaches the root expires on its own instead of swallowing a later press.
 */
export function consumeSwipeActionTouch(): boolean {
  const hit = Date.now() - actionTouchAt < ACTION_TOUCH_WINDOW;
  actionTouchAt = 0;
  return hit;
}

/** Registers a row; the returned function unregisters it on unmount. */
export function registerSwipeRow(id: string, close: RowCloser): () => void {
  closers.set(id, close);
  return () => {
    closers.delete(id);
    if (openRowId === id) {
      openRowId = null;
    }
  };
}

/** Folds every other row and remembers this one as the open row. */
export function noteSwipeRowOpened(id: string): void {
  if (openRowId === id) {
    return;
  }
  closeOpenSwipeRow();
  openRowId = id;
}

/** The row folded itself: the feed no longer needs to close anything. */
export function noteSwipeRowClosed(id: string): void {
  if (openRowId === id) {
    openRowId = null;
  }
}

/** Closes the open row, if any; used when the feed starts scrolling or a press
 * lands outside the opened actions. */
export function closeOpenSwipeRow(): void {
  if (openRowId === null) {
    return;
  }
  const id = openRowId;
  openRowId = null;
  closers.get(id)?.();
}
