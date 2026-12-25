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
  /** Локальные записи, которых облако ещё не видело; их нужно отправить следующими. */
  forceUpload: string[];
  occurrenceChanges: OccurrenceVersions;
}

/** `true`, когда кэш хранит записи, привязанные к другому облачному воркспейсу. */
export function isForeignWorkspaceCache(payments: readonly Payment[], workspaceId: string): boolean {
  return payments.some((payment) => isUUID(payment.workspaceId) && payment.workspaceId !== workspaceId);
}

/** Автоматический вход может подхватить гостевые записи, но никогда — чужой облачный бюджет. */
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
 * Слияние облачного снапшота с локальным кэшем по принципу last-write-wins.
 *
 * Правила:
 * - запись с ожидающей локальной правкой (dirty) побеждает всегда, пока её не отправят;
 * - надгробная запись никогда не воскресает из облака;
 * - локальная запись, которой облако ещё не знает, остаётся и встаёт в очередь на загрузку;
 * - переопределения occurrences следуют за облаком, если только сам локальный
 *   реестр не стоит в очереди на загрузку — тогда выживают ожидающие локальные значения.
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
      // Облако знало эту запись и больше её не перечисляет: партнёр её удалил.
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
 * Облачные реестры главнее для записей, которые облако знает; переопределения,
 * относящиеся к чисто локальному платежу, должны выжить до отправки этого платежа.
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
    // Старые глобальные флаги не могут различить удаления и конфликты. Восстанавливаем
    // только значения, которых нет ни в облаке, ни в подтверждённых локальных часах.
    if (!localStamp && local[id] !== undefined && remote[id] === undefined &&
      (!remoteStamp || Date.parse(remoteStamp) === 0) && !meta.occurrenceVersions[id]?.[field]) {
      localStamp = meta.stateUpdatedAt ?? '1970-01-01T00:00:00.001Z';
    }
    const localWins = localStamp !== undefined &&
      (!remoteStamp || Date.parse(localStamp) > Date.parse(remoteStamp));
    const value = localWins ? local[id] : remote[id];
    if (value !== undefined) next[id] = value;
    // Отсутствующее локальное значение — намеренная очистка только при своём dirty-токене.
    if (localWins) (changes[id] ??= {})[field] = localStamp;
  }
  return next;
}
