#!/usr/bin/env node
/**
 * Регрессионные проверки RLS для #24: «любой вошедший пользователь может
 * добавить себя владельцем в чужой бюджет».
 *
 * Запускать после каждого изменения `supabase/schema.sql` на реальном проекте:
 *
 *   SUPABASE_URL=https://<ref>.supabase.co \
 *   SUPABASE_ANON_KEY=<anon key> \
 *   SUPABASE_SERVICE_ROLE_KEY=<service role key> \
 *   node supabase/tests/rls.mjs
 *
 * Ключ service role создаёт два подтверждённых одноразовых аккаунта и читает
 * состояние, которое защищают политики; сами проверки идут через anon-клиент,
 * как и в приложении. В конце оба аккаунта удаляются, а тестовые данные
 * уходят вместе с ними по каскаду.
 */
import { randomUUID } from 'node:crypto';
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

/** Защищённая строка — читаем в обход RLS намеренно. */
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

/** Строка участника — читаем в обход RLS намеренно. */
async function readMembership(workspaceId, userId) {
  const { data, error } = await admin
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspaceId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    throw new Error(`Не удалось прочитать участника: ${error.message}`);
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

async function expectOccurrence(name, id, expected) {
  const { data, error } = await admin.from('payment_occurrences').select('*').eq('id', id).single();
  if (error || !Object.entries(expected).every(([key, value]) => data[key] === value)) {
    bad(name, error?.message ?? JSON.stringify(data));
  } else {
    ok(name);
  }
}

async function checkOccurrenceMerge(a, b, workspaceA, workspaceB, paymentA, paymentB) {
  const id = randomUUID();
  const base = { id, workspace_id: workspaceA, payment_id: paymentA, due_date: '2026-12-02' };
  const t1 = '2026-12-01T09:00:00.000Z';
  const t2 = '2026-12-02T09:00:00.000Z';
  const t3 = '2026-12-03T09:00:00.000Z';
  const t4 = '2026-12-04T09:00:00.000Z';
  const merge = (client, changes) => client.rpc('merge_occurrence_changes', { changes });

  await expectAllowed('Paid edit creates only its own field', merge(a.client, [
    { ...base, is_paid: true, paid_at: t1, paid_updated_at: t1, actual_amount: 999 },
  ]));
  await expectOccurrence('Untouched amount is not inserted', id, { is_paid: true, actual_amount: null });
  await expectAllowed('Partner independently edits actual amount', merge(b.client, [
    { ...base, is_paid: false, actual_amount: 250, amount_updated_at: t3 },
  ]));
  await expectOccurrence('Amount edit preserves the paid fact', id, { is_paid: true, actual_amount: 250 });
  await expectAllowed('Offline paid clear merges after the newer amount edit', merge(a.client, [
    { ...base, is_paid: false, paid_at: null, paid_updated_at: t2, actual_amount: 10 },
  ]));
  await expectOccurrence('Paid clear does not overwrite a newer amount', id, { is_paid: false, paid_at: null, actual_amount: 250 });
  await expectAllowed('Stale retry is idempotent', merge(a.client, [
    { ...base, is_paid: true, paid_at: t1, paid_updated_at: t1, actual_amount: 10, amount_updated_at: t2 },
  ]));
  await expectOccurrence('Older field revisions do not win by uploading later', id, { is_paid: false, actual_amount: 250 });
  await expectAllowed('Explicit amount clear', merge(b.client, [
    { ...base, actual_amount: null, amount_updated_at: t4 },
  ]));
  await expectAllowed('Equal timestamp retry cannot resurrect the amount', merge(a.client, [
    { ...base, actual_amount: 250, amount_updated_at: t4 },
  ]));
  await expectOccurrence('Amount clear survives an equal-time retry', id, { is_paid: false, actual_amount: null });

  const unrelated = randomUUID();
  await expectAllowed('Another occurrence gets its own fact', merge(b.client, [
    { ...base, id: unrelated, due_date: '2026-12-03', actual_amount: 0, amount_updated_at: t1 },
  ]));
  await expectAllowed('One occurrence update does not clear the registry', merge(a.client, [
    { ...base, is_paid: true, paid_at: t4, paid_updated_at: t4 },
  ]));
  await expectOccurrence('Unrelated occurrence and zero amount survive', unrelated, { actual_amount: 0 });
  await expectDenied('Identity mismatch must fail instead of acknowledging a skipped write', merge(a.client, [
    { ...base, due_date: '2026-12-04', paid_updated_at: t4 },
  ]));
  await expectDenied('RPC preserves the parent-workspace RLS restriction', merge(b.client, [
    { ...base, id: randomUUID(), payment_id: paymentB, paid_updated_at: t1 },
  ]));

  const transferred = randomUUID();
  const transfer = { id: transferred, workspace_id: workspaceB, payment_id: paymentB, due_date: '2026-12-02' };
  await expectAllowed('Seed a fact before an explicit workspace transfer', merge(b.client, [
    { ...transfer, is_paid: true, paid_at: t1, paid_updated_at: t1, actual_amount: 99, amount_updated_at: t1 },
  ]));
  await expectAllowed('Explicit transfer moves the parent definition',
    b.client.from('payments').update({ workspace_id: workspaceA }).eq('id', paymentB));
  await expectAllowed('Fact follows its explicitly transferred parent', merge(b.client, [
    { ...transfer, workspace_id: workspaceA, actual_amount: 100, amount_updated_at: t2 },
  ]));
  await expectOccurrence('Transfer preserves the unedited paid fact', transferred,
    { workspace_id: workspaceA, is_paid: true, actual_amount: 100 });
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
    // Вставка, которую блокирует WITH CHECK, отдаёт 42501, но строка всё равно могла бы
    // просочиться, если будущая политика её пропустит: читаем таблицу в обход RLS.
    const sneakPeek = await readMembership(workspaceA.workspace_id, b.id);
    if (sneakPeek === null) {
      ok('в чужом бюджете не появилось строки участника B');
    } else {
      bad('в чужом бюджете не появилось строки участника B', JSON.stringify(sneakPeek));
    }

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

    const preferred = await b.client.rpc('ensure_workspace', { preferred_workspace: workspaceA.workspace_id });
    if (!preferred.error && firstRow(preferred.data).workspace_id === workspaceA.workspace_id) {
      ok('Restored shared selection wins over an existing owned workspace');
    } else {
      bad('Restored shared selection wins over an existing owned workspace', preferred.error?.message);
    }

    console.log('Роль участника нельзя изменить самому');
    const { error: promoteError } = await b.client
      .from('workspace_members')
      .update({ role: 'owner' })
      .eq('workspace_id', workspaceA.workspace_id)
      .eq('user_id', b.id);
    // UPDATE, отфильтрованный RLS, проходит с нулём строк, поэтому роль перечитываем.
    const afterPromote = await readMembership(workspaceA.workspace_id, b.id);
    if (afterPromote?.role === 'member') {
      ok('B (member) не повышает себя до owner');
    } else {
      bad(
        'B (member) не повышает себя до owner',
        promoteError?.message ?? JSON.stringify(afterPromote),
      );
    }
    const { error: kickError } = await b.client
      .from('workspace_members')
      .delete()
      .eq('workspace_id', workspaceA.workspace_id)
      .eq('user_id', a.id);
    const ownerRow = await readMembership(workspaceA.workspace_id, a.id);
    if (ownerRow?.role === 'owner') {
      ok('B (member) не исключает владельца');
    } else {
      bad('B (member) не исключает владельца', kickError?.message ?? JSON.stringify(ownerRow));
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
      'An inaccessible preferred workspace never falls back to the owned workspace',
      b.client.rpc('ensure_workspace', { preferred_workspace: workspaceA.workspace_id }),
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
    await checkOccurrenceMerge(a, b, workspaceA.workspace_id, workspaceB.workspace_id, paymentA, paymentB);
  } finally {
    // Удаление аккаунтов каскадом чистит workspaces → payments → occurrences.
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
