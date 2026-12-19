# React Native: Web vs iOS vs Android Gotchas

Check this file when working on modals, gestures, scrolling, blur, switches, shadows, or keyboard handling.

## Modals & Overlays
- **iOS double-modal drop:** Presenting a second `<Modal>` while another is closing silently drops the second one. Unmount/wait for the closing animation (e.g., `ADD_MENU_EXIT_MS`) before mounting the next modal.
- **Stacking overlays inside sheets:** On iOS and Android, native `<Modal>` opens in a separate native window/dialog. Render in-sheet overlays (hints, tours, pickers) *inside* the active sheet's modal tree so they stay on top on all three platforms.
- **Scrollable sheet height chain:** Always maintain `maxHeight` on the sheet card and `flexShrink: 1` (plus `minHeight: 0` where needed) on its `ScrollView` so footers remain reachable on short screens, landscape, and with an open keyboard.

## Gestures, Scrolling & Web Drag
- **RN Web `ScrollView` & horizontal wheels:** Vertical dragging with a mouse does not scroll `ScrollView` on RN Web, and horizontal strips do not respond to vertical mouse wheel events without explicit handling.
- **Android initial `scrollToEnd`:** Calling `scrollToEnd({ animated: false })` on mount can fire before layout completes on Android. Trigger it inside `onContentSizeChange` for initial mount / scale changes.
- **Swipes on Web:** `ReanimatedSwipeable` / RNGH can fire a synthetic trailing click on Web after a swipe and conflict with page scroll. Keep `touchAction: 'pan-y'` and guard tap handlers from firing right after a swipe gesture.
- **Nested scrolls:** Enable `nestedScrollEnabled` on horizontal/inner `ScrollView`s nested inside vertical scroll containers.

## Styling & Native Controls
- **Shadows:** On Web, `boxShadow` works directly; on iOS/Android, use `shadowColor` / `shadowOpacity` / `shadowRadius` (plus `elevation` on Android where appropriate). Always pull values from theme shadow tokens.
- **Web `<Switch>`:** Default `<Switch>` on RN Web can ignore `trackColor` and fall back to system teal. Use the project's custom switch component (`AppSwitch`) for themed/monochrome fidelity.
- **Keyboard handling:** Wrap forms/modals with text inputs in the project's keyboard-aware helpers (`useKeyboardScroll` / `useKeyboardInset` / `KeyboardAvoidingView` on iOS) so inputs and save buttons stay visible.
- **Decimals on Web vs Mobile:** Use `keyboardType="decimal-pad"` on mobile and normalize both `.` and `,` in input handlers so Web and mobile behave identically.

## Dependencies & Worklets
- **Worklets/Reanimated version mismatch:** After installing gesture/animation packages, clear Metro cache with `npx expo start -c`. If the Babel plugin mismatch persists, run `npx expo install --fix`.
