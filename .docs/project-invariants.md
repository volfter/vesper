# Vesper Project Invariants

Check this file before adding UI components, touching theme files, editing forms/modals, or modifying date/reminder/sync logic.

## 1. Existing UI Atoms & Layout Helpers (Reuse — Do Not Duplicate)
- **Shared atoms:** `SegmentedControl` (incl. `ChoiceChips`, `SlidingChoiceChips`), `AppSwitch`, `SheetTitle`, `DayGridPicker`, `DateField`, `GlassSurface`.
- **Headers & triggers:** Keep modal/sheet headers, close buttons, `?` help buttons, selector triggers, and chips consistent across sheets instead of creating local one-off variants.
- **Responsive grid & shells:**
  - `src/theme/layout.ts`: `BREAKPOINT_WIDE = 768`, `CONTENT_MAX_WIDE = 760`, `SHEET_MAX_WIDE = 560`, `SHORT_WINDOW_HEIGHT = 640`, `getResponsiveLayout(width)`, `useResponsive()`.
  - `src/theme/index.ts`: `sheetShell(theme, layout, maxWidth?)` for bottom sheets (`corners={isWide ? 'all' : 'top'}`), `sheetFrame(layout, maxWidth?)` for centered dialogs.
  - Floating `+` button (`AddEntryFab`): anchored to the active column via `right: columnInset + gutter`.
  - Use `MIN_TOUCH` (44 px) for interactive touch targets such as row checkboxes and amount pills.

## 2. Theme Tokens & Backdrop Consistency
- **Never hardcode raw colors/glows inside components:** Use theme tokens (`wellFill`, `wellEdge`, `chipSurface`, `chipBorder`, `chipActiveSurface`, `headerPlate`, `headerPlateBorder`, `checkInk`, `shadows.controlGlow`, `theme.colors.overlay`, `theme.sheetRadius`).
- **Backdrop & glass layers:** `AmbientBackdrop` must always stay an absolute background layer (`StyleSheet.absoluteFill`, `pointerEvents="none"`), never in normal scroll flow. Keep card surface/transparency behavior consistent across `/`, `/stats`, `/settings`, and `/account` for glass/vesper themes.

## 3. Domain & Reminder Invariants
- **Midnight & falsy numbers:** Parse time values with `??` / `Number.isNaN` instead of `||` so `00:XX` is never coerced to `09:XX`.
- **Reminder kinds & pause:** Handle `remindOnDate` for `kind === 'income'` and `remindDaysBefore` for `kind === 'expense'`. Skip scheduling when `isActive === false`.
- **iOS notification limit:** Sort future notifications nearest-first and respect the ~64-notification limit on iOS so distant repeats do not evict upcoming reminders.
- **Date & period math:** Handle days `29–31` rollover in short months and leap years; keep period length calculations inclusive (`startDate..endDate`); exclude paused payments from debt calculations.

## 4. Safe Defaults & Confirmations
- **Destructive actions:** Route irreversible deletes/resets through the themed confirmation dialog rather than native `Alert.alert` / `window.confirm`.
- **Per-account workspace:** Never blindly overwrite or rebind cached records across workspaces when switching accounts; keep `workspace_id` scoped to the authenticated user.
- **Occurrence merging:** Preserve pause state, reminders, end dates, and unrelated occurrence facts during legacy default hydration and cloud merging.

## 5. Verification by Stage
- **UI / styling / layout tweaks:** Run fast typecheck only (`npx tsc --noEmit`).
- **Logic, state, sync, data models, or pre-merge:** Run full check (`npx tsc --noEmit`, `npx expo lint`, `npm test`).
