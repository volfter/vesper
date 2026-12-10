/**
 * One vocabulary of motion for the whole app. Every reveal, status flip and
 * list swap reads its timing, curve and travel from here, so the same gesture
 * looks identical on every screen and in every theme.
 *
 * Only GPU-friendly properties are animated — `opacity` and `transform`
 * (`translateY`, `scale`, `scaleX`, `rotate`) with `useNativeDriver: true`.
 * Nothing here animates geometry, and nothing loops on its own: a screen at
 * rest costs no frames.
 */
export const MOTION_DURATION = {
  /** Chips and the smallest state flips. */
  fast: 150,
  /** A bottom sheet entering or a row changing status. */
  normal: 220,
  /** Reserved for modals that take over their own exit. */
  exit: 160,
  /** A sheet pane that became a centred card on a wide screen. */
  pane: 200,
  /** A centred confirmation dialog. */
  dialog: 180,
  /** A rotating arrow, the block it opens, the speed dial. */
  reveal: 180,
  /** The paid bar of the period card. */
  progress: 300,
  /** The feed after a tab or day swap: dimmer and a little lower. */
  swap: 200,
  /** A check dipping under the finger and settling back: one length both ways. */
  touch: 120,
} as const;

/*
 * The curves are hand-written worklets instead of RN's `Easing` helpers:
 * Reanimated runs the curve on the UI thread, and a function that is not a
 * worklet cannot be called from there. Written this way, one token serves the
 * `Animated` driver and the Reanimated worklets alike.
 */

/** The one curve of the app: everything leaves its start quickly and settles. */
export const MOTION_EASING = (t: number) => {
  'worklet';
  return 1 - (1 - t) ** 3;
};

/** The paid bar eases a touch wider: a long value change stays quiet. */
export const MOTION_EASING_PROGRESS = (t: number) => {
  'worklet';
  return 1 - (1 - t) ** 2;
};

/** Travel of the transforms, in points. */
export const MOTION_SHIFT = {
  /** Bottom sheet on a phone: a short lift under the native slide. */
  sheet: 28,
  /** A block that opens under its own trigger. */
  reveal: 6,
  /** The feed list after a tab or day switch. */
  list: 8,
} as const;

/** Scale targets; `1` always means rest. */
export const MOTION_SCALE = {
  /** Centred sheet pane on a wide screen. */
  pane: 0.96,
  /** Centred confirmation dialog. */
  dialog: 0.94,
  /** A tab chip dipping under the finger. */
  press: 0.97,
  /** The paid check sinking under the finger. */
  check: 0.94,
} as const;

/** Opacity targets of a settled state. */
export const MOTION_OPACITY = {
  /** The feed starts dim before it comes back in after a tab or day switch. */
  listRestart: 0.15,
  /** A paid row steps back without losing its legibility. */
  rowPaid: 0.72,
} as const;
