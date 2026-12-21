import type { AmountRegistry, PaidRegistry } from '@/storage/localStore';
import type { CompatiblePayment, Payment } from '@/types';
import { paymentDefaults } from '@/utils/paymentValues';
import type { OccurrenceField, OccurrenceVersions, SyncMeta } from '@/storage/syncStore';
import { isUUID } from '@/utils/uuid';

export interface CloudData {
  payments: readonly Payment[];
  paid: PaidRegistry;
  amounts: AmountRegistry;
}

export interface RemoteSnapshot {
  payments: CompatiblePayment[];
  paid: PaidRegistry;
  amounts: AmountRegistry;
  occurrenceVersions?: OccurrenceVersions;
}

export interface MergeResult {
  payments: Payment[];
  paid: PaidRegistry;
  amounts: AmountRegistry;
  /** Local records the cloud has never seen; they must be pushed next. */
  forceUpload: string[];
  occurrenceChanges: OccurrenceVersions;
}

/** True when the cache holds records bound to a different cloud workspace. */
export function isForeignWorkspaceCache(payments: readonly Payment[], workspaceId: string): boolean {
  return payments.some((payment) => isUUID(payment.workspaceId) && payment.workspaceId !== workspaceId);
}

/** Automatic sign-in may adopt guest records, never another cloud budget. */
export function assertWorkspaceBinding(payments: readonly Payment[], workspaceId: string): void {
  if (isForeignWorkspaceCache(payments, workspaceId)) {
    throw new Error('The local cache belongs to another workspace. Select that workspace or explicitly clear the local cache before switching.');
  }
}

function paymentIdOf(occurrenceId: string): string {
  const separator = occurrenceId.lastIndexOf('@');
  return separator > 0 ? occurrenceId.slice(0, separator) : occurrenceId;
}

/**
 * Last-write-wins merge of a cloud snapshot into the local cache.
 *
 * Rules:
 * - a record with a pending local edit (dirty) always wins until it is pushed;
 * - a tombstoned record is never resurrected from the cloud;
 * - a local record the cloud does not know yet is kept and queued for upload;
 * - occurrence overrides follow the cloud unless the local registry itself is
 *   queued for upload, in which case the pending local values survive.
 */
export function mergeRemote(
  local: CloudData,
  remote: RemoteSnapshot,
  meta: SyncMeta,
): MergeResult {
  const tombstones = new Set(Object.keys(meta.tombstones));
  const dirty = new Set(Object.keys(meta.dirty));
  const remoteById = new Map(remote.payments.map((payment) => [payment.id, payment]));

  const payments: Payment[] = [];
  const seen = new Set<string>();
  const forceUpload: string[] = [];

  for (const payment of local.payments) {
    if (tombstones.has(payment.id)) {
      continue;
    }
    const remotePayment = remoteById.get(payment.id);
    if (remotePayment) {
      seen.add(payment.id);
      const localWins = dirty.has(payment.id) ||
        Date.parse(payment.updatedAt) > Date.parse(remotePayment.updatedAt);
      const winner = localWins ? payment : remotePayment;
      payments.push({ ...winner, ...paymentDefaults(winner, payment) });
      if (localWins && !dirty.has(payment.id)) forceUpload.push(payment.id);
      continue;
    }
    if (meta.remote[payment.id] === true && !dirty.has(payment.id)) {
      // The cloud knew this record and no longer lists it: a partner deleted it.
      continue;
    }
    seen.add(payment.id);
    payments.push({ ...payment, ...paymentDefaults(payment) });
    forceUpload.push(payment.id);
  }

  for (const remotePayment of remote.payments) {
    if (seen.has(remotePayment.id) || tombstones.has(remotePayment.id)) {
      continue;
    }
    payments.push({ ...remotePayment, ...paymentDefaults(remotePayment) });
  }

  const occurrenceChanges: OccurrenceVersions = {};
  const paid = mergeOverrides('paid', local.paid, remote.paid, remote, meta, payments, occurrenceChanges);
  const amounts = mergeOverrides('amount', local.amounts, remote.amounts, remote, meta, payments, occurrenceChanges);
  return { payments, paid, amounts, forceUpload, occurrenceChanges };
}

/**
 * Cloud registries are authoritative for records the cloud knows; overrides
 * that belong to a local-only payment must survive until that payment is pushed.
 */
function mergeOverrides<T>(
  field: OccurrenceField,
  local: Record<string, T>,
  remote: Record<string, T>,
  snapshot: RemoteSnapshot,
  meta: SyncMeta,
  payments: readonly Payment[],
  changes: OccurrenceVersions,
): Record<string, T> {
  const next: Record<string, T> = {};
  const known = new Set(payments.map((payment) => payment.id));
  const ids = new Set([...Object.keys(remote), ...Object.keys(local), ...Object.keys(meta.occurrenceDirty)]);
  for (const id of ids) {
    if (!known.has(paymentIdOf(id))) continue;
    const remoteStamp = snapshot.occurrenceVersions?.[id]?.[field];
    let localStamp = meta.occurrenceDirty[id]?.[field];
    // Old global flags cannot identify deletions or conflicts. Recover only
    // values absent from both the cloud and the acknowledged local clocks.
    if (!localStamp && local[id] !== undefined && remote[id] === undefined &&
      (!remoteStamp || Date.parse(remoteStamp) === 0) && !meta.occurrenceVersions[id]?.[field]) {
      localStamp = meta.stateUpdatedAt ?? '1970-01-01T00:00:00.001Z';
    }
    const localWins = localStamp !== undefined &&
      (!remoteStamp || Date.parse(localStamp) > Date.parse(remoteStamp));
    const value = localWins ? local[id] : remote[id];
    if (value !== undefined) next[id] = value;
    // An absent local value is a deliberate clear only with its own dirty token.
    if (localWins) (changes[id] ??= {})[field] = localStamp;
  }
  return next;
}
