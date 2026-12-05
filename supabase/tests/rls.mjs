#!/usr/bin/env node
/**
 * RLS regression checks for #24: "any signed-in user can add themselves as
 * owner to a foreign budget".
 *
 * Run after every change of `supabase/schema.sql`, against the real project:
 *
 *   SUPABASE_URL=https://<ref>.supabase.co \
 *   SUPABASE_ANON_KEY=<anon key> \
 *   SUPABASE_SERVICE_ROLE_KEY=<service role key> \
 *   node supabase/tests/rls.mjs
 *
 * The service role key creates two confirmed throwaway accounts and reads the
 * state the policies protect; every assertion itself is sent through the anon
 * client, exactly like the app would. Both accounts are deleted at the end, and
 * the test data cascades with them.
 */
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL ?? process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY ?? process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.error('Нужны SUPABASE_URL, SUPABASE_ANON_KEY и SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
let failures = 0;

function ok(name) {
  console.log(`  ok    ${name}`);
}

function bad(name, detail) {
  failures += 1;
  console.error(`  FAIL  ${name}${detail === undefined ? '' : ` — ${detail}`}`);
}

async function expectDenied(name, thenable) {
  const { error } = await thenable;
  if (error) {
    ok(name);
  } else {
    bad(name, 'запрос прошёл, хотя RLS должна была отказать');
  }
}

async function expectAllowed(name, thenable) {
  const { error } = await thenable;
  if (error) {
    bad(name, error.message);
  } else {
    ok(name);
  }
}

async function createUser(tag) {
  const email = `vesper-rls-${tag}-${Date.now()}@example.com`;
  const password = `Vesper-${Math.random().toString(36).slice(2)}-9a`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) {
    throw new Error(`Не удалось создать тестового пользователя: ${error.message}`);
  }
  const client = createClient(url, anonKey, { auth: { persistSession: false } });
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) {
    throw new Error(`Не удалось войти тестовым пользователем: ${signIn.error.message}`);
  }
  return { id: data.user.id, client };
}

/** The protected row, read past RLS on purpose. */
async function readWorkspace(workspaceId) {
  const { data, error } = await admin
    .from('workspaces')
    .select('id, name, invite_code, created_by')
    .eq('id', workspaceId)
    .single();
  if (error) {
    throw new Error(`Не удалось прочитать бюджет: ${error.message}`);
  }
  return data;
}

function firstRow(data) {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row.workspace_id !== 'string') {
    throw new Error('RPC вернул пустой результат');
  }
  return row;
}

async function personalWorkspace(user) {
  const { data, error } = await user.client.rpc('ensure_workspace');
  if (error) {
    throw new Error(`ensure_workspace(): ${error.message}`);
  }
  return firstRow(data);
}

async function createPayment(client, workspaceId, title) {
  const { data, error } = await client
    .from('payments')
    .insert({
      workspace_id: workspaceId,
      title,
      schedule_type: 'once',
      start_date: '2026-12-01',
    })
    .select('id')
    .single();
  if (error) {
    throw new Error(`Не удалось создать платёж: ${error.message}`);
  }
  return data.id;
}

async function main() {
  const a = await createUser('a');
  const b = await createUser('b');
  try {
    const workspaceA = await personalWorkspace(a);
    const workspaceB = await personalWorkspace(b);

    console.log('Бюджет создаётся только через ensure_workspace()');
    if (workspaceA.role === 'owner' && workspaceA.invite_code.length === 8) {
      ok('A получил личный бюджет с ролью owner');
    } else {
      bad('A получил личный бюджет с ролью owner', JSON.stringify(workspaceA));
    }

    console.log('Прямая вставка в workspace_members отклоняется');
    await expectDenied(
      'B не может добавить себя участником в чужой бюджет',
      b.client.from('workspace_members').insert({
        workspace_id: workspaceA.workspace_id,
        user_id: b.id,
        role: 'member',
      }),
    );
    await expectDenied(
      'B не может добавить себя владельцем в чужой бюджет',
      b.client.from('workspace_members').insert({
        workspace_id: workspaceA.workspace_id,
        user_id: b.id,
        role: 'owner',
      }),
    );

    console.log('Вступление — только по коду приглашения');
    await expectDenied(
      'B не вступает с неверным кодом',
      b.client.rpc('join_workspace_by_code', { code: 'ZZZZZZZZ' }),
    );
    const { data: joinData, error: joinError } = await b.client.rpc('join_workspace_by_code', {
      code: workspaceA.invite_code,
    });
    if (!joinError && firstRow(joinData).role === 'member') {
      ok('B вступает по верному коду с ролью member');
    } else {
      bad('B вступает по верному коду с ролью member', joinError?.message ?? JSON.stringify(joinData));
    }

    console.log('Код приглашения меняет только владелец');
    const hijackedCode = 'HIJACK01';
    const { error: memberUpdateError } = await b.client
      .from('workspaces')
      .update({ invite_code: hijackedCode })
      .eq('id', workspaceA.workspace_id);
    if (memberUpdateError) {
      ok('B (member) не меняет код приглашения');
    } else if ((await readWorkspace(workspaceA.workspace_id)).invite_code === hijackedCode) {
      bad('B (member) не меняет код приглашения', 'код действительно изменился');
    } else {
      ok('B (member) не меняет код приглашения');
    }
    await expectAllowed(
      'A (owner) переименовывает бюджет',
      a.client.from('workspaces').update({ name: 'Общий бюджет' }).eq('id', workspaceA.workspace_id),
    );
    await expectDenied(
      'A (owner) не может переписать created_by',
      a.client
        .from('workspaces')
        .update({ created_by: b.id })
        .eq('id', workspaceA.workspace_id),
    );

    console.log('Исключённый участник возвращается только по новому коду');
    const newCode = `R${Math.random().toString(36).slice(2, 9).toUpperCase()}`;
    await expectAllowed(
      'A (owner) меняет код приглашения',
      a.client
        .from('workspaces')
        .update({ invite_code: newCode })
        .eq('id', workspaceA.workspace_id),
    );
    await expectAllowed(
      'A (owner) исключает B',
      a.client
        .from('workspace_members')
        .delete()
        .eq('workspace_id', workspaceA.workspace_id)
        .eq('user_id', b.id),
    );
    await expectDenied(
      'B не возвращается по старому коду',
      b.client.rpc('join_workspace_by_code', { code: workspaceA.invite_code }),
    );
    await expectDenied(
      'B не возвращается прямой вставкой в workspace_members',
      b.client.from('workspace_members').insert({
        workspace_id: workspaceA.workspace_id,
        user_id: b.id,
        role: 'owner',
      }),
    );
    const { data: rejoinData, error: rejoinError } = await b.client.rpc('join_workspace_by_code', {
      code: newCode,
    });
    if (!rejoinError && firstRow(rejoinData).role === 'member') {
      ok('B возвращается по новому коду с ролью member');
    } else {
      bad('B возвращается по новому коду с ролью member', rejoinError?.message ?? JSON.stringify(rejoinData));
    }

    console.log('Отметка платежа принадлежит платежу того же бюджета');
    const paymentA = await createPayment(a.client, workspaceA.workspace_id, 'Платёж A');
    const paymentB = await createPayment(b.client, workspaceB.workspace_id, 'Платёж B');
    await expectDenied(
      'B не вставляет отметку чужого платежа в бюджет A',
      b.client.from('payment_occurrences').insert({
        workspace_id: workspaceA.workspace_id,
        payment_id: paymentB,
        due_date: '2026-12-01',
      }),
    );
    await expectAllowed(
      'B вставляет отметку платежа бюджета A',
      b.client.from('payment_occurrences').insert({
        workspace_id: workspaceA.workspace_id,
        payment_id: paymentA,
        due_date: '2026-12-01',
      }),
    );
  } finally {
    // Deleting the accounts cascades through workspaces → payments → occurrences.
    await admin.auth.admin.deleteUser(a.id);
    await admin.auth.admin.deleteUser(b.id);
  }
}

main()
  .then(() => {
    if (failures === 0) {
      console.log('\nВсе проверки RLS прошли.');
    } else {
      console.error(`\nПровалено проверок: ${failures}.`);
      process.exitCode = 1;
    }
  })
  .catch((error) => {
    console.error(`\nПроверка прервана: ${error.message}`);
    process.exitCode = 1;
  });
