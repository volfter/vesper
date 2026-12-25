# Project Guidelines (AGENTS.md)

## 1. Stack & Project Map
- **Stack:** Expo (`~58.1.4`) / React Native (`0.88.2`) / TypeScript (iOS, Android, Web) + **Supabase**.
- **Structure:**
  - `app/` — Expo Router routes only (`_layout.tsx`, `+html.tsx`, `index.tsx`, `payments.tsx`, `settings.tsx`, `account.tsx`, `stats.tsx`, `sign-in.tsx`).
  - `src/` — `components/`, `data/`, `hooks/`, `lib/`, `storage/`, `theme/`, `types/`, `utils/` (pure logic only, no UI/RN/DOM/network imports).
  - `supabase/` — migrations, `schema.sql`, `tests/rls.mjs`, and `functions/`.
- **Local Docs:** check `.docs/` (`project-invariants.md`, `supabase-and-sync.md`) before searching the web.
- **Native dirs:** do not create or edit `ios/` or `android/` by hand (configure via `app.json` and config plugins).
- Ignore `node_modules`, `dist`, `build`, `.git`, `supabase/.temp`, and lock files unless asked.

## 2. Expo Docs & APIs
Before touching Expo, EAS, or React Native APIs, check `expo` version in `package.json` (`~58.1.4`) and verify against `https://docs.expo.dev/versions/v58.0.0/` or `https://docs.expo.dev/llms.txt` instead of relying on memory.
- Use `expo-router` for navigation and `npx eas-cli@latest` for EAS commands.

## 3. Scope, Cross-Platform & Dependencies
- Search (`grep`/`rg`) before reading/editing; modify only files directly related to the task.
- If a task touches >3 files, is ambiguous, or has a simpler native alternative — stop, show a short plan (**Option A / Option B**), and wait for confirmation.
- If a fix fails after 2–3 attempts or introduces new errors — stop, briefly summarize what you tried, and ask how to proceed.
- Guard browser-only APIs (`window`, `document`, `localStorage`) with `Platform.OS === 'web'` or `.web.ts`/`.web.tsx`.
- Do not install packages without approval. Always use `npx expo install <package>` (npm project).
- Never hardcode secrets/keys (use `.env` / `EXPO_PUBLIC_*`).
- Never use `@ts-ignore`, `eslint-disable`, or delete failing tests.
- Name branches as `<type>/<short-english-description>` (e.g., `feat/add-timer`, `fix/calc-rounding`).

## 4. Verification
- Pure UI / styling tweaks: `npm run typecheck` (`tsc --noEmit`).
- Logic, state, sync, data models, dependencies, or pre-merge: `npm run typecheck`, `npm run lint`, and `npm test` (plus `npx expo export -p web` for dependency/platform changes).
- `npm run test:rls` for Supabase RLS changes.
- For pure logic in `src/utils/`, follow TDD (write a failing test first, then implement). Not required for UI.

## 5. Project Gotchas
- `supabase/functions/*` are excluded from the root `tsconfig.json` (`npm run typecheck` does not check them).
- Never commit `supabase/.temp`.
- 
## 6. Lessons Learned Log (`.docs/lessons-learned.md`)
Do NOT read this file on every task. Append a single 1-line entry ONLY when we fix a **reusable** issue that would likely happen in other projects on this stack:
- Platform/library gotcha (Expo, RN Web vs Native, Supabase/PostgREST, TS, EAS, Metro).
- A bug that took >2 attempts to diagnose or caused silent data/build breakage.
Skip typos, missing imports, one-off visual tweaks, and Vesper-specific business logic.
Format: `- [YYYY-MM-DD] [tag] Symptom -> Root cause -> Rule to prevent`
