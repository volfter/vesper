import {
  buildOccurrenceRows,
  occurrenceLocalIds,
  registriesFromRows,
  rowToPayment,
  type OccurrenceRow,
  type PaymentRow,
} from '@/lib/cloudModel';
import { describeError, errorCode } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { AmountRegistry, PaidRegistry } from '@/storage/localStore';
import type { Payment } from '@/types';
import { randomUUID, isUUID } from '@/utils/uuid';

/** Workspace the signed-in user reads and writes. */
export interface WorkspaceInfo {
  workspaceId: string;
  inviteCode: string;
  role: string;
  name: string | null;
}

export interface WorkspaceSnapshot {
  payments: Payment[];
  paid: PaidRegistry;
  amounts: AmountRegistry;
  /** Local ids of the occurrence rows the cloud holds right now. */
  occurrenceIds: string[];
}

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const INVITE_LENGTH = 8;

function randomInviteCode(): string {
  let code = '';
  for (let index = 0; index < INVITE_LENGTH; index += 1) {
    code += INVITE_ALPHABET.charAt(Math.floor(Math.random() * INVITE_ALPHABET.length));
  }
  return code;
}

async function fetchMembership(userId: string): Promise<{ workspaceId: string; role: string } | null> {
  const { data, error } = await supabase
    .from('workspace_members')
    .select('workspace_id, role')
    .eq('user_id', userId)
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(describeError(error));
  }
  if (!data || typeof data.workspace_id !== 'string') {
    return null;
  }
  return { workspaceId: data.workspace_id, role: String(data.role ?? 'member') };
}

async function fetchWorkspaceInfo(
  workspaceId: string,
  role: string,
): Promise<WorkspaceInfo> {
  const { data, error } = await supabase
    .from('workspaces')
    .select('id, name, invite_code')
    .eq('id', workspaceId)
    .maybeSingle();

  if (error) {
    throw new Error(describeError(error));
  }
  return {
    workspaceId,
    role,
    inviteCode: typeof data?.invite_code === 'string' ? data.invite_code : '',
    name: typeof data?.name === 'string' ? data.name : null,
  };
}

export async function fetchWorkspace(userId: string): Promise<WorkspaceInfo | null> {
  const membership = await fetchMembership(userId);
  if (membership === null) {
    return null;
  }
  return fetchWorkspaceInfo(membership.workspaceId, membership.role);
}

async function createWorkspace(userId: string): Promise<WorkspaceInfo> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    // The id is generated here: `insert().select()` returns nothing until the
    // membership row makes the workspace visible through RLS.
    const workspaceId = randomUUID();
    const inviteCode = randomInviteCode();
    const name = 'Личный бюджет';
    const { error } = await supabase.from('workspaces').insert({
      id: workspaceId,
      name,
      invite_code: inviteCode,
      created_by: userId,
    });

    if (error) {
      // `23505` = invite code collision: try another code.
      if (errorCode(error) === '23505') {
        continue;
      }
      throw new Error(describeError(error));
    }

    const { error: memberError } = await supabase
      .from('workspace_members')
      .insert({ workspace_id: workspaceId, user_id: userId, role: 'owner' });

    if (memberError && errorCode(memberError) !== '23505') {
      throw new Error(describeError(memberError));
    }

    return { workspaceId, role: 'owner', inviteCode, name };
  }

  throw new Error('Не удалось создать рабочее пространство: коды заняты');
}

/** `ensure_workspace()` from schema.sql: workspace + owner membership atomically. */
async function ensureWorkspaceWithRpc(): Promise<WorkspaceInfo | null> {
  const { data, error } = await supabase.rpc('ensure_workspace');
  if (error) {
    const code = errorCode(error);
    if (code === 'PGRST202' || code === '42883') {
      // The migration has not been applied yet: fall back to plain writes.
      return null;
    }
    throw new Error(describeError(error));
  }

  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  if (!row || typeof row.workspace_id !== 'string') {
    return null;
  }
  return {
    workspaceId: row.workspace_id,
    role: typeof row.role === 'string' ? row.role : 'owner',
    inviteCode: typeof row.invite_code === 'string' ? row.invite_code : '',
    name: typeof row.name === 'string' ? row.name : null,
  };
}

/** Personal workspace of the user, created on first sign-in. */
export async function ensureWorkspace(userId: string): Promise<WorkspaceInfo> {
  const viaRpc = await ensureWorkspaceWithRpc();
  if (viaRpc !== null) {
    return viaRpc;
  }
  const existing = await fetchWorkspace(userId);
  if (existing !== null) {
    return existing;
  }
  return createWorkspace(userId);
}

export async function joinWorkspaceByCode(code: string): Promise<WorkspaceInfo> {
  const trimmed = code.trim().toUpperCase();
  if (trimmed.length < 4) {
    throw new Error('Код приглашения слишком короткий');
  }

  const { data, error } = await supabase.rpc('join_workspace_by_code', { code: trimmed });
  if (error) {
    throw new Error(describeError(error));
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row.workspace_id !== 'string') {
    throw new Error('Код приглашения не найден. Проверьте его у партнёра.');
  }

  return {
    workspaceId: row.workspace_id,
    role: typeof row.role === 'string' ? row.role : 'member',
    inviteCode: typeof row.invite_code === 'string' ? row.invite_code : trimmed,
    name: typeof row.name === 'string' ? row.name : null,
  };
}

export async function fetchWorkspaceSnapshot(workspaceId: string): Promise<WorkspaceSnapshot> {
  const [paymentsResult, occurrencesResult] = await Promise.all([
    supabase
      .from('payments')
      .select('*')
      .eq('workspace_id', workspaceId)
      .is('deleted_at', null),
    supabase.from('payment_occurrences').select('*').eq('workspace_id', workspaceId),
  ]);

  if (paymentsResult.error) {
    throw new Error(describeError(paymentsResult.error));
  }
  if (occurrencesResult.error) {
    throw new Error(describeError(occurrencesResult.error));
  }

  const payments: Payment[] = [];
  for (const row of (paymentsResult.data ?? []) as PaymentRow[]) {
    const payment = rowToPayment(row);
    if (payment !== null) {
      payments.push(payment);
    }
  }

  const paymentIds = new Set(payments.map((payment) => payment.id));
  const occurrenceRows = (occurrencesResult.data ?? []) as OccurrenceRow[];
  const { paid, amounts } = registriesFromRows(occurrenceRows, paymentIds);

  return { payments, paid, amounts, occurrenceIds: occurrenceLocalIds(occurrenceRows, paymentIds) };
}

export async function pushPayments(rows: readonly PaymentRow[]): Promise<void> {
  // Guard rail: a single non-uuid id fails the whole upsert with 22P02, and the
  // queue would then never drain. Callers re-key ids first; anything left over
  // is skipped here instead of blocking every other payment.
  const valid = rows.filter((row) => isUUID(row.id));
  if (valid.length === 0) {
    return;
  }
  const { error } = await supabase.from('payments').upsert([...valid], { onConflict: 'id' });
  if (error) {
    throw new Error(describeError(error));
  }
}

export async function softDeletePayments(
  ids: readonly string[],
  workspaceId: string,
): Promise<void> {
  const valid = ids.filter((id) => isUUID(id));
  if (valid.length === 0) {
    return;
  }
  const { error } = await supabase
    .from('payments')
    .update({ deleted_at: new Date().toISOString() })
    .in('id', [...valid])
    .eq('workspace_id', workspaceId);
  if (error) {
    throw new Error(describeError(error));
  }
}

export async function pushOccurrences(
  paid: PaidRegistry,
  amounts: AmountRegistry,
  payments: ReadonlyMap<string, Payment>,
  workspaceId: string,
  clearedIds: readonly string[] = [],
): Promise<void> {
  const rows = buildOccurrenceRows(paid, amounts, payments, workspaceId, clearedIds);
  if (rows.length === 0) {
    return;
  }
  const { error } = await supabase.from('payment_occurrences').upsert(rows, { onConflict: 'id' });
  if (error) {
    throw new Error(describeError(error));
  }
}

/** Postgres Changes for this workspace: partner edits land here as they happen. */
export function subscribeToWorkspace(
  workspaceId: string,
  onChange: (scope: 'payments' | 'occurrences') => void,
): () => void {
  const channel = supabase
    .channel(`vesper:workspace:${workspaceId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'payments',
        filter: `workspace_id=eq.${workspaceId}`,
      },
      () => onChange('payments'),
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'payment_occurrences',
        filter: `workspace_id=eq.${workspaceId}`,
      },
      () => onChange('occurrences'),
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

