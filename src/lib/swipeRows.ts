/**
 * Coordination of the swipeable payment rows (#31). Only one row of the feed
 * may stay open: starting a drag on another row folds the previous one, and
 * the feed closes the open row as soon as it starts scrolling. Rows register
 * their own `close` so the registry never has to know about gesture internals.
 */

type RowCloser = () => void;

const closers = new Map<string, RowCloser>();
let openRowId: string | null = null;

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

/** Closes the open row, if any; used when the feed starts scrolling. */
export function closeOpenSwipeRow(): void {
  if (openRowId === null) {
    return;
  }
  const id = openRowId;
  openRowId = null;
  closers.get(id)?.();
}
