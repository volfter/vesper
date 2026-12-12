-- Vesper · Supabase schema, policies and Realtime wiring.
--
-- Run this file once in the Supabase SQL Editor (Dashboard > SQL Editor > New query).
-- It is idempotent: safe to run again after later changes.
--
-- Why it is required: the deployed project already has the four tables, but the
-- row-level-security policies on `workspace_members` reference the same table,
-- so every request fails with `42P17 infinite recursion detected in policy`.
-- This script drops the existing policies, replaces them with policies built on
-- a SECURITY DEFINER helper, adds the "join by invite code" RPC and publishes
-- `payments` / `payment_occurrences` to Realtime. Memberships are written only
-- by the SECURITY DEFINER functions below: clients get no INSERT on
-- `workspace_members` and no way to rewrite `created_by` (#24).

create extension if not exists pgcrypto;

-- --------------------------------------------------------------------------
-- Tables (guarded: the linked project already has them)
-- --------------------------------------------------------------------------
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Личный бюджет',
  invite_code text not null,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member',
  primary key (workspace_id, user_id)
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid,
  kind text not null default 'expense',
  title text not null,
  category text,
  amount numeric,
  currency text not null default 'RUB',
  variance numeric,
  is_approximate boolean not null default false,
  schedule_type text not null,
  interval_value integer not null default 1,
  interval_unit text not null default 'month',
  day_of_month integer,
  start_date text not null,
  end_date text,
  is_active boolean not null default true,
  remind_on_date boolean not null default false,
  remind_enabled boolean not null default false,
  remind_days_before integer default 3,
  remind_time text,
  remind_at text,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.payment_occurrences (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  due_date text not null,
  is_paid boolean not null default false,
  paid_at timestamptz,
  actual_amount numeric,
  updated_at timestamptz not null default now()
);

-- Telegram delivery: one row per account. The app writes the reminder
-- settings, the device time zone and the one-time link code; the bot webhook
-- writes the chat id after `/start <code>`.
create table if not exists public.user_notification_channels (
  user_id uuid primary key references auth.users (id) on delete cascade,
  telegram_chat_id bigint,
  telegram_username text,
  link_code text unique,
  link_code_expires_at timestamptz,
  timezone text not null default 'Europe/Moscow',
  global_reminders_enabled boolean not null default true,
  global_reminder_time text not null default '09:00',
  global_days_before integer not null default 1,
  updated_at timestamptz not null default now()
);

-- Every delivered nudge, so a re-run of the cron function never sends the
-- same reminder twice. Written and read only by the service role.
create table if not exists public.sent_reminder_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  payment_id uuid not null references public.payments (id) on delete cascade,
  due_date text not null,
  trigger_key text not null,
  sent_at timestamptz not null default now(),
  unique (user_id, payment_id, due_date, trigger_key)
);

create unique index if not exists workspaces_invite_code_key on public.workspaces (invite_code);
create unique index if not exists user_notification_channels_chat_key
  on public.user_notification_channels (telegram_chat_id)
  where telegram_chat_id is not null;
create index if not exists sent_reminder_logs_user_idx
  on public.sent_reminder_logs (user_id, due_date);
create index if not exists payments_workspace_idx on public.payments (workspace_id);
create index if not exists payment_occurrences_workspace_idx on public.payment_occurrences (workspace_id);
create index if not exists payment_occurrences_payment_idx on public.payment_occurrences (payment_id);
create index if not exists workspace_members_user_idx on public.workspace_members (user_id);

-- Columns that arrived after the first release. `create table if not exists`
-- above is a no-op on an existing project, so they are added here as well.
alter table public.payments add column if not exists kind text not null default 'expense';
alter table public.payments add column if not exists currency text not null default 'RUB';
alter table public.payments alter column currency set default 'RUB';
update public.payments set currency = 'RUB'
  where currency is null or currency not in ('RUB', 'USD', 'EUR', 'KZT');
alter table public.payments alter column currency set not null;
alter table public.payments add column if not exists remind_on_date boolean not null default false;
-- Per-payment reminders (#41): off unless the user turns one on for a charge.
alter table public.payments add column if not exists remind_enabled boolean not null default false;
alter table public.payments add column if not exists remind_days_before integer default 3;
alter table public.payments alter column remind_days_before set default 3;
-- Per-record reminder clock ("HH:mm") and an absolute "YYYY-MM-DDTHH:mm" nudge.
-- Both stay nullable: rows without them fall back to the settings time.
alter table public.payments add column if not exists remind_time text;
alter table public.payments add column if not exists remind_at text;
alter table public.payments add column if not exists end_date text;
alter table public.payments add column if not exists is_active boolean not null default true;
alter table public.payments add column if not exists updated_at timestamptz not null default now();
alter table public.payments add column if not exists deleted_at timestamptz;
alter table public.payment_occurrences add column if not exists paid_updated_at timestamptz;
alter table public.payment_occurrences add column if not exists amount_updated_at timestamptz;

-- `remind_time` is the per-record clock the Telegram dispatcher reads; a row
-- without it falls back to the channel's global time.

-- The channel table is created above; these lines keep an older deployment in
-- step when only part of the columns arrived.
alter table public.user_notification_channels add column if not exists telegram_chat_id bigint;
alter table public.user_notification_channels add column if not exists telegram_username text;
alter table public.user_notification_channels add column if not exists link_code text;
alter table public.user_notification_channels add column if not exists link_code_expires_at timestamptz;
alter table public.user_notification_channels
  add column if not exists timezone text not null default 'Europe/Moscow';
alter table public.user_notification_channels
  add column if not exists global_reminders_enabled boolean not null default true;
alter table public.user_notification_channels
  add column if not exists global_reminder_time text not null default '09:00';
alter table public.user_notification_channels
  add column if not exists global_days_before integer not null default 1;
alter table public.user_notification_channels
  add column if not exists updated_at timestamptz not null default now();

-- Legacy rows keep loading; new writes obey the same domains as the client.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.payments'::regclass and conname = 'payments_currency_check'
  ) then
    alter table public.payments add constraint payments_currency_check
      check (currency in ('RUB', 'USD', 'EUR', 'KZT'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.payments'::regclass and conname = 'payments_kind_check'
  ) then
    alter table public.payments add constraint payments_kind_check
      check (kind in ('expense', 'income')) not valid;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.payments'::regclass and conname = 'payments_remind_days_check'
  ) then
    alter table public.payments add constraint payments_remind_days_check
      check (remind_days_before between 1 and 30) not valid;
  end if;
  -- The channel mirrors the settings rules: "HH:mm" and 0–30 days.
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.user_notification_channels'::regclass
      and conname = 'channels_reminder_time_check'
  ) then
    alter table public.user_notification_channels add constraint channels_reminder_time_check
      check (global_reminder_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') not valid;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.user_notification_channels'::regclass
      and conname = 'channels_days_check'
  ) then
    alter table public.user_notification_channels add constraint channels_days_check
      check (global_days_before between 0 and 30) not valid;
  end if;
end $$;

-- --------------------------------------------------------------------------
-- Membership helpers (SECURITY DEFINER: breaks the policy recursion)
-- --------------------------------------------------------------------------
create or replace function public.is_workspace_member(target_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = target_workspace
      and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_workspace_owner(target_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = target_workspace
      and m.user_id = auth.uid()
      and m.role = 'owner'
  );
$$;

revoke all on function public.is_workspace_member(uuid) from public;
revoke all on function public.is_workspace_owner(uuid) from public;
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.is_workspace_owner(uuid) to authenticated;

-- A row's `payment_id` must point at a payment of the same budget (#24). The
-- policy below only saw the row's own `workspace_id`, so an occurrence could
-- be attached to a foreign payment.
create or replace function public.is_payment_in_workspace(target_payment uuid, target_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.payments p
    where p.id = target_payment
      and p.workspace_id = target_workspace
  );
$$;

revoke all on function public.is_payment_in_workspace(uuid, uuid) from public;
grant execute on function public.is_payment_in_workspace(uuid, uuid) to authenticated;

-- --------------------------------------------------------------------------
-- Replace every policy on the four tables
-- --------------------------------------------------------------------------
do $$
declare
  existing record;
begin
  for existing in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('workspaces', 'workspace_members', 'payments', 'payment_occurrences')
  loop
    execute format('drop policy if exists %I on %I.%I',
      existing.policyname, existing.schemaname, existing.tablename);
  end loop;
end $$;

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.payments enable row level security;
alter table public.payment_occurrences enable row level security;

-- workspaces
create policy workspaces_select_member on public.workspaces
  for select to authenticated
  using (public.is_workspace_member(workspaces.id));

create policy workspaces_insert_own on public.workspaces
  for insert to authenticated
  with check (workspaces.created_by = auth.uid());

-- Owner only (#24): a plain member could rotate the invite code. `created_by`
-- and `id` are additionally kept out of every update by the column grants
-- further down.
create policy workspaces_update_owner on public.workspaces
  for update to authenticated
  using (public.is_workspace_owner(workspaces.id))
  with check (public.is_workspace_owner(workspaces.id));

create policy workspaces_delete_owner on public.workspaces
  for delete to authenticated
  using (public.is_workspace_owner(workspaces.id));

-- workspace_members
create policy workspace_members_select on public.workspace_members
  for select to authenticated
  using (
    workspace_members.user_id = auth.uid()
    or public.is_workspace_member(workspace_members.workspace_id)
  );

-- No INSERT policy on purpose (#24): it only checked that the row was about
-- the caller, so any signed-in user could join a foreign budget directly with
-- `role: 'owner'`, skipping the invite code. Memberships are created solely by
-- the SECURITY DEFINER functions `ensure_workspace()` / `join_workspace_by_code()
-- (both bypass RLS and grant nothing to the caller).
--
-- Roles are equally frozen for plain members: the UPDATE policy below admits
-- only `is_workspace_owner(workspace_id)`, so nobody can promote themselves,
-- and INSERT is revoked from every client role further down.

create policy workspace_members_update_owner on public.workspace_members
  for update to authenticated
  using (public.is_workspace_owner(workspace_members.workspace_id))
  with check (public.is_workspace_owner(workspace_members.workspace_id));

create policy workspace_members_delete on public.workspace_members
  for delete to authenticated
  using (
    workspace_members.user_id = auth.uid()
    or public.is_workspace_owner(workspace_members.workspace_id)
  );

-- payments
create policy payments_select_member on public.payments
  for select to authenticated
  using (public.is_workspace_member(payments.workspace_id));

create policy payments_insert_member on public.payments
  for insert to authenticated
  with check (public.is_workspace_member(payments.workspace_id));

create policy payments_update_member on public.payments
  for update to authenticated
  using (public.is_workspace_member(payments.workspace_id))
  with check (public.is_workspace_member(payments.workspace_id));

create policy payments_delete_member on public.payments
  for delete to authenticated
  using (public.is_workspace_member(payments.workspace_id));

-- payment_occurrences
create policy payment_occurrences_select_member on public.payment_occurrences
  for select to authenticated
  using (public.is_workspace_member(payment_occurrences.workspace_id));

create policy payment_occurrences_insert_member on public.payment_occurrences
  for insert to authenticated
  with check (
    public.is_workspace_member(payment_occurrences.workspace_id)
    and public.is_payment_in_workspace(
      payment_occurrences.payment_id,
      payment_occurrences.workspace_id
    )
  );

create policy payment_occurrences_update_member on public.payment_occurrences
  for update to authenticated
  using (public.is_workspace_member(payment_occurrences.workspace_id))
  with check (
    public.is_workspace_member(payment_occurrences.workspace_id)
    and public.is_payment_in_workspace(
      payment_occurrences.payment_id,
      payment_occurrences.workspace_id
    )
  );

create policy payment_occurrences_delete_member on public.payment_occurrences
  for delete to authenticated
  using (public.is_workspace_member(payment_occurrences.workspace_id));

grant select, insert, update, delete on public.payments to authenticated;
grant select, insert, update, delete on public.payment_occurrences to authenticated;

-- --------------------------------------------------------------------------
-- Telegram channel: the owner is the only one who may touch the row
-- --------------------------------------------------------------------------
alter table public.user_notification_channels enable row level security;
alter table public.sent_reminder_logs enable row level security;

drop policy if exists user_notification_channels_select_own on public.user_notification_channels;
drop policy if exists user_notification_channels_insert_own on public.user_notification_channels;
drop policy if exists user_notification_channels_update_own on public.user_notification_channels;

create policy user_notification_channels_select_own on public.user_notification_channels
  for select to authenticated
  using (user_id = auth.uid());

create policy user_notification_channels_insert_own on public.user_notification_channels
  for insert to authenticated
  with check (user_id = auth.uid());

-- Both `using` and `with check` pin the row to the caller: a rewritten
-- `user_id` would move the row to somebody else, so it is rejected.
create policy user_notification_channels_update_own on public.user_notification_channels
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- No DELETE policy on purpose: unlinking clears `telegram_chat_id`, and the
-- row itself disappears with the account (cascade on auth.users).
grant select, insert, update on public.user_notification_channels to authenticated;

-- The delivery log stays server-only: RLS without policies denies every
-- client, and the service role used by the cron function bypasses it.
revoke all on public.sent_reminder_logs from anon, authenticated;

-- Memberships: read, plus leaving / owner-removal. INSERT is deliberately not
-- granted (#24); the SECURITY DEFINER functions write as their owner, so they
-- are unaffected by the revoke. `anon` is revoked as well: the `workspace_members_insert_self`
-- policy of the first release is gone, and no client role may recreate a row.
revoke insert on public.workspace_members from authenticated, anon;
grant select, update, delete on public.workspace_members to authenticated;

-- `id` and `created_by` are never editable, not even by the owner (#24).
revoke update on public.workspaces from authenticated;
grant select, insert, delete on public.workspaces to authenticated;
grant update (name, invite_code) on public.workspaces to authenticated;

-- --------------------------------------------------------------------------
-- Join a shared budget by invite code
-- Reading a foreign workspace is impossible under RLS before membership, and
-- inserting a membership for a workspace you cannot read is equally blocked;
-- this SECURITY DEFINER function performs the lookup + join atomically.
-- --------------------------------------------------------------------------
create or replace function public.join_workspace_by_code(code text)
returns table (workspace_id uuid, invite_code text, role text, name text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
-- The OUT columns above also exist as real column names: on any unqualified
-- reference the column wins, and every column below is qualified with an alias
-- as well. `ON CONFLICT` is avoided because its index list is ambiguous too.
declare
  v_uid uuid := auth.uid();
  v_target public.workspaces%rowtype;
  v_role text;
begin
  if v_uid is null then
    raise exception 'Требуется вход в аккаунт' using errcode = '28000';
  end if;

  select w.*
    into v_target
  from public.workspaces w
  where upper(w.invite_code) = upper(btrim(join_workspace_by_code.code))
  limit 1;

  if v_target.id is null then
    raise exception 'Код приглашения не найден' using errcode = 'P0002';
  end if;

  -- No ON CONFLICT here: its index list would be ambiguous with the OUT column
  -- `workspace_id`, so the membership is checked and inserted explicitly.
  if not exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = v_target.id
      and wm.user_id = v_uid
  ) then
    begin
      insert into public.workspace_members (workspace_id, user_id, role)
      values (v_target.id, v_uid, 'member');
    exception
      when unique_violation then null;
    end;
  end if;

  select wm.role
    into v_role
  from public.workspace_members wm
  where wm.workspace_id = v_target.id
    and wm.user_id = v_uid;

  workspace_id := v_target.id;
  invite_code := v_target.invite_code;
  role := coalesce(v_role, 'member');
  name := v_target.name;
  return next;
end;
$$;

revoke all on function public.join_workspace_by_code(text) from public;
grant execute on function public.join_workspace_by_code(text) to authenticated;

-- --------------------------------------------------------------------------
-- Personal workspace bootstrap
-- A plain client-side insert cannot read its own new workspace through RLS
-- (the membership row that grants visibility does not exist yet), so the
-- workspace and its owner membership are created atomically here.
-- --------------------------------------------------------------------------
create or replace function public.generate_invite_code()
returns text
language plpgsql
volatile
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text := '';
  step integer;
begin
  for step in 1..8 loop
    code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
  end loop;
  return code;
end;
$$;

create or replace function public.ensure_workspace()
returns table (workspace_id uuid, invite_code text, role text, name text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
-- Same guard as join_workspace_by_code(): the returned column names also exist
-- on the tables below, and an unqualified reference would be ambiguous.
declare
  v_uid uuid := auth.uid();
  v_workspace uuid;
  v_role text;
  v_created public.workspaces%rowtype;
  v_attempts integer := 0;
begin
  if v_uid is null then
    raise exception 'Требуется вход в аккаунт' using errcode = '28000';
  end if;

  select wm.workspace_id, wm.role
    into v_workspace, v_role
  from public.workspace_members wm
  where wm.user_id = v_uid
  order by (wm.role = 'owner') desc, wm.workspace_id
  limit 1;

  if v_workspace is not null then
    return query
      select w.id, w.invite_code, coalesce(v_role, 'member'), w.name
      from public.workspaces w
      where w.id = v_workspace;
    return;
  end if;

  loop
    v_attempts := v_attempts + 1;
    begin
      insert into public.workspaces (name, invite_code, created_by)
      values ('Личный бюджет', public.generate_invite_code(), v_uid)
      returning * into v_created;
      exit;
    exception
      when unique_violation then
        if v_attempts >= 5 then
          raise;
        end if;
    end;
  end loop;

  begin
    insert into public.workspace_members (workspace_id, user_id, role)
    values (v_created.id, v_uid, 'owner');
  exception
    when unique_violation then null;
  end;

  workspace_id := v_created.id;
  invite_code := v_created.invite_code;
  role := 'owner';
  name := v_created.name;
  return next;
end;
$$;

revoke all on function public.ensure_workspace() from public;
grant execute on function public.ensure_workspace() to authenticated;

-- An explicitly restored selection must never fall back to a different budget.
-- Keep the no-argument bootstrap available for new clients without a selection.
create or replace function public.ensure_workspace(preferred_workspace uuid)
returns table (workspace_id uuid, invite_code text, role text, name text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if preferred_workspace is null then
    return query select e.workspace_id, e.invite_code, e.role, e.name
      from public.ensure_workspace() e;
    return;
  end if;
  return query
    select w.id, w.invite_code, wm.role, w.name
    from public.workspaces w
    join public.workspace_members wm on wm.workspace_id = w.id
    where w.id = preferred_workspace and wm.user_id = auth.uid();
  if not found then
    raise exception 'The selected workspace is no longer accessible' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.ensure_workspace(uuid) from public;
grant execute on function public.ensure_workspace(uuid) to authenticated;

-- Per-field LWW under the row lock taken by ON CONFLICT. A client sends only
-- clocks for fields it actually edited; omission is not a deletion. The RPC
-- runs as the caller so all existing membership/parent-workspace RLS applies.
create or replace function public.merge_occurrence_changes(changes jsonb)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  change record;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  for change in
    select r.* from jsonb_to_recordset(changes) as r(
      id uuid, payment_id uuid, workspace_id uuid, due_date text,
      is_paid boolean, paid_at timestamptz, actual_amount numeric,
      paid_updated_at timestamptz, amount_updated_at timestamptz
    ) order by r.id
  loop
    if change.paid_updated_at is null and change.amount_updated_at is null then
      continue;
    end if;
    insert into public.payment_occurrences as current_row (
      id, payment_id, workspace_id, due_date, is_paid, paid_at, actual_amount,
      paid_updated_at, amount_updated_at, updated_at
    ) values (
      change.id, change.payment_id, change.workspace_id, change.due_date,
      case when change.paid_updated_at is not null then coalesce(change.is_paid, false) else false end,
      case when change.paid_updated_at is not null then change.paid_at else null end,
      case when change.amount_updated_at is not null then change.actual_amount else null end,
      coalesce(change.paid_updated_at, 'epoch'::timestamptz),
      coalesce(change.amount_updated_at, 'epoch'::timestamptz),
      greatest(coalesce(change.paid_updated_at, 'epoch'::timestamptz),
               coalesce(change.amount_updated_at, 'epoch'::timestamptz))
    )
    on conflict (id) do update set
      workspace_id = excluded.workspace_id,
      is_paid = case
        when excluded.paid_updated_at > coalesce(current_row.paid_updated_at, current_row.updated_at)
        then excluded.is_paid else current_row.is_paid end,
      paid_at = case
        when excluded.paid_updated_at > coalesce(current_row.paid_updated_at, current_row.updated_at)
        then excluded.paid_at else current_row.paid_at end,
      actual_amount = case
        when excluded.amount_updated_at > coalesce(current_row.amount_updated_at, current_row.updated_at)
        then excluded.actual_amount else current_row.actual_amount end,
      paid_updated_at = greatest(excluded.paid_updated_at,
        coalesce(current_row.paid_updated_at, current_row.updated_at)),
      amount_updated_at = greatest(excluded.amount_updated_at,
        coalesce(current_row.amount_updated_at, current_row.updated_at)),
      updated_at = greatest(current_row.updated_at, excluded.updated_at)
    where current_row.payment_id = excluded.payment_id
      and current_row.due_date = excluded.due_date;
    if not found then
      raise exception 'Occurrence identity mismatch' using errcode = '23514';
    end if;
  end loop;
end;
$$;
revoke all on function public.merge_occurrence_changes(jsonb) from public;
grant execute on function public.merge_occurrence_changes(jsonb) to authenticated;

-- --------------------------------------------------------------------------
-- Realtime: push partner edits to every device
-- --------------------------------------------------------------------------
do $$
begin
  begin
    alter publication supabase_realtime add table public.payments;
  exception
    when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.payment_occurrences;
  exception
    when duplicate_object then null;
  end;
end $$;

alter table public.payments replica identity full;
alter table public.payment_occurrences replica identity full;
