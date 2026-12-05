import type { AmountRegistry, PaidRegistry } from '@/storage/localStore';
import type { Payment } from '@/types';
import type { SyncMeta } from '@/storage/syncStore';

export interface CloudData {
  payments: readonly Payment[];
  paid: PaidRegistry;
  amounts: AmountRegistry;
}

export interface RemoteSnapshot {
  payments: Payment[];
  paid: PaidRegistry;
  amounts: AmountRegistry;
}

export interface MergeResult {
  payments: Payment[];
  paid: PaidRegistry;
  amounts: AmountRegistry;
  /** Local records the cloud has never seen; they must be pushed next. */
  forceUpload: string[];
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
      payments.push(dirty.has(payment.id) ? payment : remotePayment);
      continue;
    }
    if (meta.remote[payment.id] === true) {
      // The cloud knew this record and no longer lists it: a partner deleted it.
      continue;
    }
    seen.add(payment.id);
    payments.push(payment);
    forceUpload.push(payment.id);
  }

  for (const remotePayment of remote.payments) {
    if (seen.has(remotePayment.id) || tombstones.has(remotePayment.id)) {
      continue;
    }
    payments.push(remotePayment);
  }

  if (!meta.stateDirty) {
    return {
      payments,
      paid: keepLocalOnlyOverrides(local.paid, remote.paid, remoteById, payments),
      amounts: keepLocalOnlyOverrides(local.amounts, remote.amounts, remoteById, payments),
      forceUpload,
    };
  }

  return { payments, paid: local.paid, amounts: local.amounts, forceUpload };
}

/**
 * Cloud registries are authoritative for records the cloud knows; overrides
 * that belong to a local-only payment must survive until that payment is pushed.
 */
function keepLocalOnlyOverrides<T>(
  local: Record<string, T>,
  remote: Record<string, T>,
  remoteById: ReadonlyMap<string, Payment>,
  payments: readonly Payment[],
): Record<string, T> {
  const next: Record<string, T> = {};
  const known = new Set(payments.map((payment) => payment.id));
  for (const [occurrenceId, value] of Object.entries(remote)) {
    if (known.has(paymentIdOf(occurrenceId))) {
      next[occurrenceId] = value;
    }
  }
  for (const [occurrenceId, value] of Object.entries(local)) {
    const paymentId = paymentIdOf(occurrenceId);
    if (!known.has(paymentId) || remoteById.has(paymentId)) {
      continue;
    }
    if (next[occurrenceId] === undefined) {
      next[occurrenceId] = value;
    }
  }
  return next;
}
