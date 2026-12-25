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
 * Колонки, без которых приложение может обойтись при отправке: в старых
 * деплоях их может ещё не быть, а потерять поля напоминания или окна даты
 * всегда лучше, чем заблокировать очередь.
 */
const OPTIONAL_PAYMENT_COLUMNS = new Set([
  'remind_at',
  'remind_time',
  'window_start_date',
]);

/** Воркспейс, который читает и пишет вошедший пользователь. */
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
  /** Локальные id строк occurrences, которые сейчас лежат в облаке. */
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

/** `ensure_workspace()` из schema.sql: воркспейс + членство владельца атомарно. */
async function ensureWorkspaceWithRpc(preferredWorkspaceId?: string): Promise<WorkspaceInfo | null> {
  const { data, error } = preferredWorkspaceId
    ? await supabase.rpc('ensure_workspace', { preferred_workspace: preferredWorkspaceId })
    : await supabase.rpc('ensure_workspace');
  if (error) {
    const code = errorCode(error);
    if (code === 'PGRST202' || code === '42883') {
      // Миграцию ещё не применили: откатываемся на обычную запись.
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

/** Личный воркспейс пользователя, создаётся при первом входе. */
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
  // #24: клиент больше не может вставлять в `workspace_members` — единственный
  // путь создания — функция SECURITY DEFINER выше. Без неё у нового аккаунта
  // нет бюджета, значит SQL так и не применили.
  throw new Error(
    'Не удалось создать бюджет: примени supabase/schema.sql в проекте Supabase',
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
    throw new Error('Код приглашения не найден. Проверь его у партнёра.');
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
  // Страховка: один не-uuid id валит весь upsert с 22P02, и очередь
  // никогда не разгрузится. Вызывающие сначала перевыпускают id; что осталось —
  // пропускаем здесь, не блокируя остальные платежи.
  const valid = rows.filter((row) => isUUID(row.id));
  if (valid.length === 0) {
    return;
  }

  // Поля напоминаний — новые необязательные колонки. Кэш схемы PostgREST, который
  // ещё не перезагрузился, отвечает PGRST204; выкидываем колонку и повторяем —
  // так очередь продолжает разгружаться, а не встаёт навсегда.
  let payload = valid.map((row) => ({ ...row }) as Record<string, unknown>);
  for (;;) {
    const { error } = await supabase.from('payments').upsert(payload, { onConflict: 'id' });
    if (!error) {
      return;
    }
    const column = missingColumnName(error);
    // Обязательная колонка — это настоящая дыра в схеме: держим очередь заблокированной
    // и показываем понятное сообщение, а не тихо теряем данные.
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
  // Никакого небезопасного фолбэка на всю строку: старую схему надо обновить до повтора.
  const { error } = await supabase.rpc('merge_occurrence_changes', { changes: rows });
  if (error) {
    throw new Error(describeError(error));
  }
}

/** Postgres Changes для этого воркспейса: правки партнёра приходят сюда сразу. */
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

