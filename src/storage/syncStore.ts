import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Offline-first sync metadata (#7): which local records still need to be
 * pushed, which deletions must propagate, and when the last pull happened.
 */
export interface SyncMeta {
  lastSyncedAt: string | null;
  /** Payment ids with local edits not yet pushed. */
  dirty: Record<string, true>;
  /** Payment id → deletion timestamp (tombstones). */
  tombstones: Record<string, string>;
  /** Payment ids the cloud knew about after the last successful sync. */
  remote: Record<string, true>;
  /** Period/paid/amounts blob changed locally. */
  stateDirty: boolean;
  stateUpdatedAt: string | null;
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
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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
    const dirty: Record<string, true> = {};
    if (isRecord(parsed.dirty)) {
      for (const key of Object.keys(parsed.dirty)) {
        dirty[key] = true;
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

export function markPaymentDirty(id: string): Promise<void> {
  return enqueue(async () => {
    const meta = await readMeta();
    if (meta.dirty[id]) {
      return;
    }
    await writeMeta({ ...meta, dirty: { ...meta.dirty, [id]: true } });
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
      tombstones: { ...meta.tombstones, [id]: new Date().toISOString() },
    });
  });
}

export function markStateDirty(): Promise<void> {
  return enqueue(async () => {
    const meta = await readMeta();
    await writeMeta({ ...meta, stateDirty: true, stateUpdatedAt: new Date().toISOString() });
  });
}

export function markAllPaymentsDirty(ids: readonly string[]): Promise<void> {
  return enqueue(async () => {
    const meta = await readMeta();
    const dirty = { ...meta.dirty };
    for (const id of ids) {
      dirty[id] = true;
    }
    await writeMeta({ ...meta, dirty, stateDirty: true, stateUpdatedAt: new Date().toISOString() });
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
 * flight survive, because only the ids present in `snapshot` are removed.
 */
export function applyPushResult(snapshot: SyncMeta, at: string): Promise<SyncMeta> {
  return enqueue(async () => {
    const current = await readMeta();

    const dirty = { ...current.dirty };
    for (const id of Object.keys(snapshot.dirty)) {
      delete dirty[id];
    }

    const tombstones = { ...current.tombstones };
    for (const id of Object.keys(snapshot.tombstones)) {
      delete tombstones[id];
    }

    const stateDirty =
      current.stateUpdatedAt === snapshot.stateUpdatedAt ? false : current.stateDirty;

    const next: SyncMeta = { ...current, lastSyncedAt: at, dirty, tombstones, stateDirty };
    await writeMeta(next);
    return next;
  });
}

export function loadCloudLink(): Promise<CloudLink | null> {
  return enqueue(async () => {
    try {
      const raw = await AsyncStorage.getItem(CLOUD_KEY);
      if (raw === null) {
        return null;
      }
      const parsed: unknown = JSON.parse(raw);
      if (!isRecord(parsed)) {
        return null;
      }
      if (
        typeof parsed.userId !== 'string' ||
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
      await AsyncStorage.setItem(CLOUD_KEY, JSON.stringify(link));
    } catch {
      // A lost cache only costs one extra membership lookup on the next launch.
    }
  });
}

export function clearCloudLink(): Promise<void> {
  return enqueue(async () => {
    try {
      await AsyncStorage.removeItem(CLOUD_KEY);
    } catch {
      // Nothing to do: the cache is validated against the signed-in user.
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
