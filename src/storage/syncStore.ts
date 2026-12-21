import AsyncStorage from '@react-native-async-storage/async-storage';

import { rekeyOccurrenceKey } from '@/lib/ids';

/** Independent clocks prevent a paid toggle from overwriting a confirmed amount. */
export type OccurrenceField = 'paid' | 'amount';
export type OccurrenceVersions = Record<string, Partial<Record<OccurrenceField, string>>>;
const OCCURRENCE_FIELDS = ['paid', 'amount'] as const;

/**
 * Offline-first sync metadata (#7): which local records still need to be
 * pushed, which deletions must propagate, and when the last pull happened.
 */
export interface SyncMeta {
  lastSyncedAt: string | null;
  /** Payment ids with local edits not yet pushed. */
  dirty: Record<string, true | string>;
  /** Payment id → deletion timestamp (tombstones). */
  tombstones: Record<string, string>;
  /** Payment ids the cloud knew about after the last successful sync. */
  remote: Record<string, true>;
  /** Period/paid/amounts blob changed locally. */
  stateDirty: boolean;
  stateUpdatedAt: string | null;
  occurrenceDirty: OccurrenceVersions;
  occurrenceVersions: OccurrenceVersions;
}

const KEY = 'vesper/sync/v1';
const CLOUD_KEY = 'vesper/cloud/v1';

/** Workspace the current session is attached to (cached across launches). */
export interface CloudLink {
  userId: string;
  workspaceId: string;
  inviteCode: string;
  role: string;
  name: string | null;
}

export const EMPTY_SYNC_META: SyncMeta = {
  lastSyncedAt: null,
  dirty: {},
  tombstones: {},
  remote: {},
  stateDirty: false,
  stateUpdatedAt: null,
  occurrenceDirty: {},
  occurrenceVersions: {},
};

/** Queued local work still waiting for the next upload. */
export function countPendingChanges(meta: SyncMeta): number {
  return (
    Object.keys(meta.dirty).length +
    Object.keys(meta.tombstones).length +
    Object.keys(meta.occurrenceDirty).length +
    (meta.stateDirty ? 1 : 0)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readVersions(raw: unknown): OccurrenceVersions {
  const result: OccurrenceVersions = {};
  if (!isRecord(raw)) return result;
  for (const [id, value] of Object.entries(raw)) {
    if (!isRecord(value)) continue;
    for (const field of OCCURRENCE_FIELDS) {
      const stamp = value[field];
      if (typeof stamp === 'string' && Number.isFinite(Date.parse(stamp))) {
        (result[id] ??= {})[field] = new Date(stamp).toISOString();
      }
    }
  }
  return result;
}

async function readMeta(): Promise<SyncMeta> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw === null) {
      return EMPTY_SYNC_META;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return EMPTY_SYNC_META;
    }
    const dirty: SyncMeta['dirty'] = {};
    if (isRecord(parsed.dirty)) {
      for (const [key, value] of Object.entries(parsed.dirty)) {
        dirty[key] = typeof value === 'string' ? value : true;
      }
    }
    const tombstones: Record<string, string> = {};
    if (isRecord(parsed.tombstones)) {
      for (const [key, value] of Object.entries(parsed.tombstones)) {
        if (typeof value === 'string') {
          tombstones[key] = value;
        }
      }
    }
    const remote: Record<string, true> = {};
    if (isRecord(parsed.remote)) {
      for (const key of Object.keys(parsed.remote)) {
        remote[key] = true;
      }
    }
    return {
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
      dirty,
      tombstones,
      remote,
      stateDirty: parsed.stateDirty === true,
      stateUpdatedAt: typeof parsed.stateUpdatedAt === 'string' ? parsed.stateUpdatedAt : null,
      occurrenceDirty: readVersions(parsed.occurrenceDirty),
      occurrenceVersions: readVersions(parsed.occurrenceVersions),
    };
  } catch {
    return EMPTY_SYNC_META;
  }
}

async function writeMeta(meta: SyncMeta): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(meta));
  } catch {
    // Sync retries later; losing a dirty mark only delays the push.
  }
}

// Serialize read-modify-write cycles so parallel marks cannot lose updates.
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task, task);
  queue = result.catch(() => undefined);
  return result;
}

export function loadSyncMeta(): Promise<SyncMeta> {
  return enqueue(readMeta);
}

// A repeated edit in the same millisecond must still get a distinct token.
let lastStamp = 0;
function changeStamp(previous?: string | true | null): string {
  const parsed = typeof previous === 'string' ? Date.parse(previous) : 0;
  lastStamp = Math.max(Date.now(), lastStamp + 1, (Number.isFinite(parsed) ? parsed : 0) + 1);
  return new Date(lastStamp).toISOString();
}

export function markPaymentDirty(id: string): Promise<void> {
  return enqueue(async () => {
    const meta = await readMeta();
    await writeMeta({ ...meta, dirty: { ...meta.dirty, [id]: changeStamp(meta.dirty[id]) } });
  });
}

export function markPaymentDeleted(id: string): Promise<void> {
  return enqueue(async () => {
    const meta = await readMeta();
    const dirty = { ...meta.dirty };
    delete dirty[id];
    await writeMeta({
      ...meta,
      dirty,
      tombstones: { ...meta.tombstones, [id]: changeStamp(meta.tombstones[id]) },
    });
  });
}

export function markStateDirty(): Promise<void> {
  return enqueue(async () => {
    const meta = await readMeta();
    await writeMeta({ ...meta, stateDirty: true, stateUpdatedAt: changeStamp(meta.stateUpdatedAt) });
  });
}

export function markOccurrenceDirty(id: string, field: OccurrenceField): Promise<void> {
  return markOccurrencesDirty(field === 'paid' ? [id] : [], field === 'amount' ? [id] : []);
}

export function markOccurrencesDirty(paidIds: readonly string[], amountIds: readonly string[]): Promise<void> {
  if (paidIds.length === 0 && amountIds.length === 0) return Promise.resolve();
  return enqueue(async () => {
    const meta = await readMeta();
    const dirty = { ...meta.occurrenceDirty };
    const versions = { ...meta.occurrenceVersions };
    for (const [field, ids] of [['paid', paidIds], ['amount', amountIds]] as const) {
      for (const id of ids) {
        const stamp = changeStamp(versions[id]?.[field]);
        dirty[id] = { ...dirty[id], [field]: stamp };
        versions[id] = { ...versions[id], [field]: stamp };
      }
    }
    await writeMeta({ ...meta, occurrenceDirty: dirty, occurrenceVersions: versions,
      stateDirty: true, stateUpdatedAt: changeStamp(meta.stateUpdatedAt) });
  });
}

/** Observe remote clocks and recover only individually identified legacy edits. */
export function trackOccurrences(remote: OccurrenceVersions, recovered: OccurrenceVersions): Promise<void> {
  return enqueue(async () => {
    const meta = await readMeta();
    const versions = { ...meta.occurrenceVersions };
    const dirty = { ...meta.occurrenceDirty };
    for (const [id, fields] of Object.entries(recovered)) {
      dirty[id] = { ...fields, ...dirty[id] };
    }
    for (const source of [remote, recovered]) {
      for (const [id, fields] of Object.entries(source)) {
        for (const field of OCCURRENCE_FIELDS) {
          const stamp = fields[field];
          if (stamp && Date.parse(stamp) > Date.parse(versions[id]?.[field] ?? '1970-01-01')) {
            versions[id] = { ...versions[id], [field]: stamp };
          }
        }
      }
    }
    await writeMeta({ ...meta, occurrenceDirty: dirty, occurrenceVersions: versions });
  });
}

/** Queue a replacement import atomically, including deletions of known cloud rows. */
export function markPaymentsReplaced(previousIds: readonly string[], importedIds: readonly string[]): Promise<void> {
  return enqueue(async () => {
    const meta = await readMeta();
    const imported = new Set(importedIds);
    const dirty = { ...meta.dirty };
    const tombstones = { ...meta.tombstones };
    for (const id of new Set([...previousIds, ...Object.keys(meta.remote), ...Object.keys(dirty)])) {
      if (!imported.has(id)) {
        delete dirty[id];
        tombstones[id] = changeStamp(tombstones[id]);
      }
    }
    for (const id of imported) {
      delete tombstones[id];
      dirty[id] = changeStamp(dirty[id]);
    }
    const occurrenceDirty = Object.fromEntries(Object.entries(meta.occurrenceDirty)
      .filter(([id]) => imported.has(id.slice(0, id.lastIndexOf('@')))));
    await writeMeta({ ...meta, dirty, tombstones, occurrenceDirty });
  });
}

export function markAllPaymentsDirty(ids: readonly string[]): Promise<void> {
  return enqueue(async () => {
    const meta = await readMeta();
    const dirty = { ...meta.dirty };
    for (const id of ids) {
      dirty[id] = changeStamp(meta.dirty[id]);
    }
    await writeMeta({ ...meta, dirty });
  });
}

/**
 * Rewrites every queued key after legacy slug ids were replaced by uuids.
 * Dirty marks, tombstones and the "cloud knows this row" set all address
 * payment ids; leaving one of them on an old id would push nothing (or, for a
 * tombstone, fail with 22P02) while the re-keyed record stayed unsent.
 */
export function rekeySyncEntries(remap: ReadonlyMap<string, string>): Promise<void> {
  if (remap.size === 0) {
    return Promise.resolve();
  }
  return enqueue(async () => {
    const meta = await readMeta();

    const dirty: SyncMeta['dirty'] = {};
    let changed = false;
    for (const [id, stamp] of Object.entries(meta.dirty)) {
      const next = remap.get(id) ?? id;
      changed = changed || next !== id;
      const previous = dirty[next];
      dirty[next] = typeof previous === 'string' && (stamp === true || previous > stamp)
        ? previous : stamp;
    }

    const tombstones: Record<string, string> = {};
    for (const [id, at] of Object.entries(meta.tombstones)) {
      const next = remap.get(id) ?? id;
      changed = changed || next !== id;
      // Keep the newest deletion when both ids end up on the same key.
      const previous = tombstones[next];
      tombstones[next] = previous === undefined || at > previous ? at : previous;
    }

    const remote: Record<string, true> = {};
    for (const id of Object.keys(meta.remote)) {
      const next = remap.get(id) ?? id;
      changed = changed || next !== id;
      remote[next] = true;
    }

    const rekeyVersions = (source: OccurrenceVersions): OccurrenceVersions => {
      const next: OccurrenceVersions = {};
      for (const [id, fields] of Object.entries(source)) {
        const key = rekeyOccurrenceKey(id, remap);
        changed = changed || key !== id;
        for (const field of OCCURRENCE_FIELDS) {
          const stamp = fields[field];
          if (stamp && (!next[key]?.[field] || stamp > next[key]![field]!)) {
            (next[key] ??= {})[field] = stamp;
          }
        }
      }
      return next;
    };
    const occurrenceDirty = rekeyVersions(meta.occurrenceDirty);
    const occurrenceVersions = rekeyVersions(meta.occurrenceVersions);
    if (!changed) {
      return;
    }
    await writeMeta({ ...meta, dirty, tombstones, remote, occurrenceDirty, occurrenceVersions });
  });
}

export function saveSyncMeta(meta: SyncMeta): Promise<void> {
  return enqueue(() => writeMeta(meta));
}

export function resetSyncMeta(): Promise<void> {
  return enqueue(() => writeMeta(EMPTY_SYNC_META));
}

/**
 * Clears the entries a push just uploaded. Marks made while the request was in
 * flight survive, including repeat edits to the same id: tokens must match.
 */
export function applyPushResult(snapshot: SyncMeta, at: string): Promise<SyncMeta> {
  return enqueue(async () => {
    const current = await readMeta();

    const dirty = { ...current.dirty };
    for (const id of Object.keys(snapshot.dirty)) {
      if (current.dirty[id] === snapshot.dirty[id]) delete dirty[id];
    }

    const tombstones = { ...current.tombstones };
    for (const id of Object.keys(snapshot.tombstones)) {
      if (current.tombstones[id] === snapshot.tombstones[id]) delete tombstones[id];
    }

    const stateDirty =
      current.stateUpdatedAt === snapshot.stateUpdatedAt ? false : current.stateDirty;

    const occurrenceDirty = { ...current.occurrenceDirty };
    for (const [id, fields] of Object.entries(snapshot.occurrenceDirty)) {
      const pending = { ...occurrenceDirty[id] };
      for (const field of OCCURRENCE_FIELDS) {
        if (pending[field] === fields[field]) delete pending[field];
      }
      if (Object.keys(pending).length) occurrenceDirty[id] = pending;
      else delete occurrenceDirty[id];
    }
    const next: SyncMeta = { ...current, lastSyncedAt: at, dirty, tombstones,
      stateDirty: stateDirty || Object.keys(occurrenceDirty).length > 0, occurrenceDirty };
    await writeMeta(next);
    return next;
  });
}

export function loadCloudLink(userId?: string): Promise<CloudLink | null> {
  return enqueue(async () => {
    try {
      const raw = (userId ? await AsyncStorage.getItem(`${CLOUD_KEY}/${userId}`) : null)
        ?? await AsyncStorage.getItem(CLOUD_KEY);
      if (raw === null) {
        return null;
      }
      const parsed: unknown = JSON.parse(raw);
      if (!isRecord(parsed)) {
        return null;
      }
      if (
        typeof parsed.userId !== 'string' ||
        (userId !== undefined && parsed.userId !== userId) ||
        typeof parsed.workspaceId !== 'string' ||
        typeof parsed.inviteCode !== 'string'
      ) {
        return null;
      }
      return {
        userId: parsed.userId,
        workspaceId: parsed.workspaceId,
        inviteCode: parsed.inviteCode,
        role: typeof parsed.role === 'string' ? parsed.role : 'member',
        name: typeof parsed.name === 'string' ? parsed.name : null,
      };
    } catch {
      return null;
    }
  });
}

export function saveCloudLink(link: CloudLink): Promise<void> {
  return enqueue(async () => {
    try {
      await AsyncStorage.setItem(`${CLOUD_KEY}/${link.userId}`, JSON.stringify(link));
      await AsyncStorage.setItem(CLOUD_KEY, JSON.stringify(link));
    } catch {
      // A lost cache only costs one extra membership lookup on the next launch.
    }
  });
}

export function clearCloudLink(userId?: string): Promise<void> {
  return enqueue(async () => {
    try {
      if (userId) await AsyncStorage.removeItem(`${CLOUD_KEY}/${userId}`);
      await AsyncStorage.removeItem(CLOUD_KEY);
    } catch {
      // No work to do: the cache is validated against the signed-in user.
    }
  });
}

/** Replaces the set of payment ids known to exist in the cloud right now. */
export function saveRemotePayments(ids: readonly string[]): Promise<void> {
  return enqueue(async () => {
    const meta = await readMeta();
    const remote: Record<string, true> = {};
    for (const id of ids) {
      remote[id] = true;
    }
    await writeMeta({ ...meta, remote });
  });
}
