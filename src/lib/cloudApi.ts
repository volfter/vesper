import {
  buildOccurrenceRows,
  occurrenceLocalIds,
  registriesFromRows,
  rowToPayment,
  type OccurrenceRow,
  type PaymentRow,
} from '@/lib/cloudModel';
import { describeError, errorCode, missingColumnName } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { AmountRegistry, PaidRegistry } from '@/storage/localStore';
import type { OccurrenceVersions } from '@/storage/syncStore';
import type { CompatiblePayment, Payment } from '@/types';
import { isUUID } from '@/utils/uuid';

/**
 * Columns the app can push without: older deployments may not have them yet,
 * and losing the reminder fields is always better than blocking the queue.
 */
const OPTIONAL_PAYMENT_COLUMNS = new Set(['remind_at', 'remind_time']);

/** Workspace the signed-in user reads and writes. */
export interface WorkspaceInfo {
  workspaceId: string;
  inviteCode: string;
  role: string;
  name: string | null;
}

export interface WorkspaceSnapshot {
  payments: CompatiblePayment[];
  paid: PaidRegistry;
  amounts: AmountRegistry;
  /** Local ids of the occurrence rows the cloud holds right now. */
  occurrenceIds: string[];
  occurrenceVersions?: OccurrenceVersions;
}

async function fetchMembership(userId: string, preferredWorkspaceId?: string): Promise<{ workspaceId: string; role: string } | null> {
  let query = supabase.from('workspace_members').select('workspace_id, role').eq('user_id', userId);
  if (preferredWorkspaceId) query = query.eq('workspace_id', preferredWorkspaceId);
  const { data, error } = await query.order('workspace_id').limit(1).maybeSingle();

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
  if (!data) throw new Error('The selected workspace is no longer accessible.');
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

/** `ensure_workspace()` from schema.sql: workspace + owner membership atomically. */
async function ensureWorkspaceWithRpc(preferredWorkspaceId?: string): Promise<WorkspaceInfo | null> {
  const { data, error } = preferredWorkspaceId
    ? await supabase.rpc('ensure_workspace', { preferred_workspace: preferredWorkspaceId })
    : await supabase.rpc('ensure_workspace');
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
export async function ensureWorkspace(userId: string, preferredWorkspaceId?: string): Promise<WorkspaceInfo> {
  const viaRpc = await ensureWorkspaceWithRpc(preferredWorkspaceId);
  if (viaRpc !== null) {
    return viaRpc;
  }
  if (preferredWorkspaceId) {
    const membership = await fetchMembership(userId, preferredWorkspaceId);
    if (!membership) throw new Error('The selected workspace is no longer accessible.');
    return fetchWorkspaceInfo(membership.workspaceId, membership.role);
  }
  const existing = await fetchWorkspace(userId);
  if (existing !== null) {
    return existing;
  }
  // #24: the client may not insert into `workspace_members` any more — the only
  // creation path is the SECURITY DEFINER function above. Without it a fresh
  // account has no budget, which means the SQL was never applied.
  throw new Error(
    'Не удалось создать бюджет: примените supabase/schema.sql в проекте Supabase',
  );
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

  const payments: CompatiblePayment[] = [];
  for (const row of (paymentsResult.data ?? []) as PaymentRow[]) {
    const payment = rowToPayment(row);
    if (payment !== null) {
      payments.push(payment);
    }
  }

  const paymentIds = new Set(payments.map((payment) => payment.id));
  const occurrenceRows = (occurrencesResult.data ?? []) as OccurrenceRow[];
  const { paid, amounts, occurrenceVersions } = registriesFromRows(occurrenceRows, paymentIds);

  return { payments, paid, amounts, occurrenceVersions, occurrenceIds: occurrenceLocalIds(occurrenceRows, paymentIds) };
}

export async function pushPayments(rows: readonly PaymentRow[]): Promise<void> {
  // Guard rail: a single non-uuid id fails the whole upsert with 22P02, and the
  // queue would then never drain. Callers re-key ids first; anything left over
  // is skipped here instead of blocking every other payment.
  const valid = rows.filter((row) => isUUID(row.id));
  if (valid.length === 0) {
    return;
  }

  // Reminder fields are new optional columns. A PostgREST schema cache that has
  // not reloaded yet answers with PGRST204; dropping the column and retrying
  // keeps the queue draining instead of blocking it forever.
  let payload = valid.map((row) => ({ ...row }) as Record<string, unknown>);
  for (;;) {
    const { error } = await supabase.from('payments').upsert(payload, { onConflict: 'id' });
    if (!error) {
      return;
    }
    const column = missingColumnName(error);
    // A required column is a real schema gap: keep the queue blocked and show
    // the actionable message instead of silently dropping data.
    if (
      column === null ||
      !OPTIONAL_PAYMENT_COLUMNS.has(column) ||
      !payload.some((row) => column in row)
    ) {
      throw new Error(describeError(error));
    }
    payload = payload.map((row) => {
      const next = { ...row };
      delete next[column];
      return next;
    });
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
  changes: OccurrenceVersions,
): Promise<void> {
  const rows = buildOccurrenceRows(paid, amounts, payments, workspaceId, [], changes);
  if (rows.length === 0) {
    return;
  }
  // No unsafe full-row fallback: an older schema must be upgraded before retry.
  const { error } = await supabase.rpc('merge_occurrence_changes', { changes: rows });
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

