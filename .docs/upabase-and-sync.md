# Supabase, Schema & Sync Gotchas

Check this file when editing data models, sync queues, `supabase/schema.sql`, Edge Functions, or environment variables.

## Schema, Migrations & PostgREST
- **Idempotent schema changes:** Keep `supabase/schema.sql` safe to re-run (`add column if not exists`). After adding or altering columns in Supabase SQL Editor, run `notify pgrst, 'reload schema';` so PostgREST picks them up immediately.
- **Missing optional column fallback (`PGRST204` / `42703`):** When a client field (e.g., `remind_at`, `remind_time`) is missing in an outdated schema cache, retry pushing optional columns stripped so the sync queue does not permanently block. Do not silently swallow errors on required columns.
- **Explicit table qualification:** Qualify columns like `workspace_id` with table names/aliases in SQL queries and RPC functions to avoid ambiguous column errors.

## RLS & Workspaces
- **Atomic workspace creation:** Because RLS hides a newly created `workspaces` row before the creator exists in `workspace_members`, create workspaces via an atomic RPC function instead of sequential client inserts.
- **Per-account workspace selection:** Persist the selected `workspace_id` per authenticated user account. On sign-in, restore that account's saved workspace instead of blindly switching to an owned workspace or rebinding cached records across workspaces.

## Client Sync & Merging
- **Per-field occurrence merging:** Merge and upload occurrence edits (paid dates, actual amounts, explicit clears) per field with timestamps rather than treating the whole local registry as authoritative. This prevents offline edits on one device from wiping unrelated facts from another device.
- **Dirty-state discipline:** Do not mark occurrence sync dirty when only changing local view filters or the active period window.
- **Reconnect & JSON import:** Re-run pending push/pull when connectivity returns. When JSON import promises full replacement, tombstone omitted cloud records so the next merge does not resurrect them.

## Environment, Edge Functions & Builds
- **Keep secrets out of Git and SQL tabs:** Never put Telegram bot tokens or `service_role` / `sb_secret_...` keys into client `.env` files or committed code. Store server secrets in Supabase Vault / Edge Function secrets (`npx supabase secrets set`).
- **Cron & Edge Function auth:** `pg_cron` jobs calling `dispatch-telegram-reminders` must send the Supabase secret key (`vesper_secret_key` from Vault) in the `apikey` header—never the Telegram bot token.
- **Environment variables for builds:** `EXPO_PUBLIC_*` variables are not bundled from `.gitignore`d `.env` files during cloud builds:
  - Web (Vercel): add them in **Settings -> Environment Variables** and redeploy.
  - Android/iOS (EAS): configure them in `eas.json` / EAS secrets before running `eas build`.
